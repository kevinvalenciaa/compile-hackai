import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import { NextRequest, NextResponse } from 'next/server'

// Initialize Redis client (use Upstash for serverless compatibility)
// For Railway, you can also use a standard Redis instance
const redis = process.env.UPSTASH_REDIS_REST_URL
  ? new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN!,
    })
  : null

// Define rate limiters for different endpoints
const rateLimiters = {
  // Standard API: 100 requests per minute
  standard: redis
    ? new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(100, '1 m'),
        analytics: true,
        prefix: 'ratelimit:standard',
      })
    : null,

  // Expensive operations: 10 per minute
  expensive: redis
    ? new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(10, '1 m'),
        analytics: true,
        prefix: 'ratelimit:expensive',
      })
    : null,

  // Very expensive (transcription, export): 5 per minute
  veryExpensive: redis
    ? new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(5, '1 m'),
        analytics: true,
        prefix: 'ratelimit:very-expensive',
      })
    : null,

  // Chat/streaming: 30 per minute
  chat: redis
    ? new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(30, '1 m'),
        analytics: true,
        prefix: 'ratelimit:chat',
      })
    : null,

  // Uploads: 20 per hour
  upload: redis
    ? new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(20, '1 h'),
        analytics: true,
        prefix: 'ratelimit:upload',
      })
    : null,
}

export type RateLimitType = keyof typeof rateLimiters

export async function rateLimit(
  request: NextRequest,
  type: RateLimitType = 'standard'
): Promise<{ success: boolean; response?: NextResponse }> {
  const limiter = rateLimiters[type]

  // If Redis not configured, allow request but log warning
  if (!limiter) {
    console.warn('[RateLimit] Redis not configured, skipping rate limit check')
    return { success: true }
  }

  // Use user ID if authenticated, otherwise IP
  const identifier =
    request.headers.get('x-user-id') ||
    request.headers.get('x-forwarded-for')?.split(',')[0] ||
    request.headers.get('x-real-ip') ||
    'anonymous'

  const { success, limit, reset, remaining } = await limiter.limit(identifier)

  if (!success) {
    return {
      success: false,
      response: NextResponse.json(
        {
          error: 'Too many requests',
          message: `Rate limit exceeded. Try again in ${Math.ceil((reset - Date.now()) / 1000)} seconds.`,
        },
        {
          status: 429,
          headers: {
            'X-RateLimit-Limit': limit.toString(),
            'X-RateLimit-Remaining': remaining.toString(),
            'X-RateLimit-Reset': reset.toString(),
            'Retry-After': Math.ceil((reset - Date.now()) / 1000).toString(),
          },
        }
      ),
    }
  }

  return { success: true }
}

// Helper to apply rate limit in API routes
export async function withRateLimit(
  request: NextRequest,
  type: RateLimitType = 'standard'
): Promise<NextResponse | null> {
  const { success, response } = await rateLimit(request, type)
  if (!success && response) {
    return response
  }
  return null
}
