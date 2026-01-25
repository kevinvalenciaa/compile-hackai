/**
 * Anthropic API Client with Retry Logic
 *
 * Provides a centralized Anthropic client with:
 * - Exponential backoff for rate limits (429 errors)
 * - Automatic retry using retry-after header
 * - Request queuing to prevent parallel rate limit hits
 */

import Anthropic from '@anthropic-ai/sdk'
import type { MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/messages'

// Singleton client instance
let anthropicClient: Anthropic | null = null

function getClient(): Anthropic {
  if (!anthropicClient) {
    anthropicClient = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
    })
  }
  return anthropicClient
}

// Configuration
const DEFAULT_MAX_RETRIES = 5
const DEFAULT_INITIAL_DELAY_MS = 1000
const DEFAULT_MAX_DELAY_MS = 60000

interface RetryOptions {
  maxRetries?: number
  initialDelayMs?: number
  maxDelayMs?: number
}

/**
 * Sleep for a given duration
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Extract retry-after value from error headers or use exponential backoff
 */
function getRetryDelay(
  error: unknown,
  attempt: number,
  options: Required<RetryOptions>
): number {
  // Try to get retry-after from error response
  if (
    error &&
    typeof error === 'object' &&
    'headers' in error &&
    error.headers instanceof Headers
  ) {
    const retryAfter = error.headers.get('retry-after')
    if (retryAfter) {
      const seconds = parseInt(retryAfter, 10)
      if (!isNaN(seconds)) {
        // Add small jitter to prevent thundering herd
        return seconds * 1000 + Math.random() * 500
      }
    }
  }

  // Exponential backoff with jitter
  const exponentialDelay = options.initialDelayMs * Math.pow(2, attempt)
  const jitter = Math.random() * options.initialDelayMs
  return Math.min(exponentialDelay + jitter, options.maxDelayMs)
}

/**
 * Check if error is a rate limit error
 */
function isRateLimitError(error: unknown): boolean {
  if (error && typeof error === 'object') {
    if ('status' in error && error.status === 429) {
      return true
    }
    if (
      'error' in error &&
      typeof error.error === 'object' &&
      error.error !== null &&
      'type' in error.error &&
      error.error.type === 'rate_limit_error'
    ) {
      return true
    }
  }
  return false
}

/**
 * Check if error is retryable (rate limit or transient server error)
 */
function isRetryableError(error: unknown): boolean {
  if (isRateLimitError(error)) {
    return true
  }

  // Also retry on 5xx server errors
  if (error && typeof error === 'object' && 'status' in error) {
    const status = error.status as number
    return status >= 500 && status < 600
  }

  return false
}

// Request queue for serializing requests during rate limiting
let requestQueue: Promise<unknown> = Promise.resolve()
let isRateLimited = false
let rateLimitResetTime = 0

/**
 * Create a message with automatic retry on rate limits
 *
 * @param params - The message creation parameters
 * @param options - Retry configuration options
 * @returns The API response
 */
export async function createMessageWithRetry(
  params: MessageCreateParamsNonStreaming,
  options: RetryOptions = {}
): Promise<Anthropic.Message> {
  const opts: Required<RetryOptions> = {
    maxRetries: options.maxRetries ?? DEFAULT_MAX_RETRIES,
    initialDelayMs: options.initialDelayMs ?? DEFAULT_INITIAL_DELAY_MS,
    maxDelayMs: options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS,
  }

  // If we're currently rate limited, wait for the reset
  if (isRateLimited && Date.now() < rateLimitResetTime) {
    const waitTime = rateLimitResetTime - Date.now()
    console.log(`[Anthropic] Rate limited, waiting ${waitTime}ms before request`)
    await sleep(waitTime)
  }

  // Queue this request to prevent parallel rate limit hits
  const executeRequest = async (): Promise<Anthropic.Message> => {
    const client = getClient()
    let lastError: unknown

    for (let attempt = 0; attempt <= opts.maxRetries; attempt++) {
      try {
        const response = await client.messages.create(params)
        // Reset rate limit flag on success
        isRateLimited = false
        return response
      } catch (error) {
        lastError = error

        if (!isRetryableError(error)) {
          throw error
        }

        if (attempt === opts.maxRetries) {
          console.error(
            `[Anthropic] Max retries (${opts.maxRetries}) exceeded, giving up`
          )
          throw error
        }

        const delay = getRetryDelay(error, attempt, opts)

        // Set global rate limit state
        if (isRateLimitError(error)) {
          isRateLimited = true
          rateLimitResetTime = Date.now() + delay
        }

        console.log(
          `[Anthropic] Rate limit hit, retry ${attempt + 1}/${opts.maxRetries} after ${Math.round(delay)}ms`
        )
        await sleep(delay)
      }
    }

    throw lastError
  }

  // Chain requests to prevent parallel execution during rate limiting
  requestQueue = requestQueue.then(
    () => executeRequest(),
    () => executeRequest()
  )

  return requestQueue as Promise<Anthropic.Message>
}

/**
 * Get the singleton Anthropic client for direct access
 * Note: Prefer using createMessageWithRetry for automatic retry handling
 */
export function getAnthropicClient(): Anthropic {
  return getClient()
}

/**
 * Re-export the Anthropic type for convenience
 */
export type { Anthropic }
