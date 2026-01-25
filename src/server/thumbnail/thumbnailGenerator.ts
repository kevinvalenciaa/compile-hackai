/**
 * Thumbnail Generator Service
 *
 * Generates Instagram-style thumbnails with text layered BEHIND the subject
 * using Google's Nano Banana Pro (Gemini 3 Pro Image).
 *
 * Pipeline:
 * 1. Extract first frame from video
 * 2. Generate catchy title from transcript using AI
 * 3. Send frame + title to Nano Banana Pro to generate thumbnail with proper layering
 */

import Anthropic from '@anthropic-ai/sdk'
import {
  isGeminiConfigured,
  generateThumbnailWithNanoBanana,
} from '@/server/integrations/gemini'

// Initialize Anthropic client
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
})

// ============================================================================
// TYPES
// ============================================================================

export interface ThumbnailConfig {
  // Video/frame source
  videoUrl?: string
  frameBase64?: string
  frameTimestampMs?: number

  // Title configuration
  title?: string // If not provided, will be generated from transcript
  subtitle?: string // Optional smaller text above main title
  transcript?: string // Full transcript text for title generation

  // Style configuration
  style?: ThumbnailStyle

  // Output configuration
  width?: number // Default: 1080 (Instagram)
  height?: number // Default: 1920 (9:16 vertical)
  format?: 'png' | 'jpeg' | 'webp'
  quality?: number // 1-100
}

export interface ThumbnailStyle {
  // Main title style
  titleColor?: string
}

export interface ThumbnailResult {
  success: boolean
  imageBase64?: string
  imageUrl?: string
  title?: string
  subtitle?: string
  error?: string
  metadata?: {
    width: number
    height: number
    format: string
    maskGenerated: boolean
    titleGenerated: boolean
    method?: 'nano-banana-pro'
  }
}

// Default style
const DEFAULT_STYLE: ThumbnailStyle = {
  titleColor: '#FFF44F', // Bright yellow
}

// ============================================================================
// TITLE GENERATION
// ============================================================================

/**
 * Generate a catchy, brief title from transcript using AI
 */
export async function generateTitleFromTranscript(
  transcript: string,
  options: {
    maxWords?: number
    style?: 'hook' | 'question' | 'statement' | 'how-to'
  } = {}
): Promise<{ title: string; subtitle?: string }> {
  const { maxWords = 4, style = 'hook' } = options

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 256,
      messages: [
        {
          role: 'user',
          content: `You are a viral content expert creating Instagram thumbnail titles.

Given this transcript, create a SUPER BRIEF, attention-grabbing title (max ${maxWords} words).

Style: ${style}
- hook: Create curiosity/intrigue (e.g., "THE TRUTH ABOUT", "NOBODY TELLS YOU")
- question: Ask a compelling question (e.g., "IS THIS WORTH IT?")
- statement: Bold statement (e.g., "GAME CHANGER", "STOP DOING THIS")
- how-to: Tutorial style (e.g., "HOW TO BECOME A")

Transcript:
${transcript.slice(0, 1000)}

Respond ONLY with JSON:
{
  "title": "MAIN TITLE HERE",
  "subtitle": "optional smaller text above" // e.g., "how to become a" before "PART TIME CREATOR"
}

Keep the title SHORT and PUNCHY. Use ALL CAPS for the main title.`,
        },
      ],
    })

    const content = response.content[0]
    if (content.type === 'text') {
      try {
        // Try to parse JSON from response
        const text = content.text.trim()
        const jsonMatch = text.match(/\{[\s\S]*\}/)
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0])
          return {
            title: parsed.title?.toUpperCase() || 'WATCH THIS',
            subtitle: parsed.subtitle?.toLowerCase(),
          }
        }
      } catch {
        // Fallback: extract first few words
        const words = content.text.split(/\s+/).slice(0, maxWords)
        return { title: words.join(' ').toUpperCase() }
      }
    }

    return { title: 'WATCH THIS' }
  } catch (error) {
    console.error('[ThumbnailGenerator] Title generation error:', error)
    return { title: 'WATCH THIS' }
  }
}

// ============================================================================
// MAIN THUMBNAIL GENERATION
// ============================================================================

/**
 * Generate a complete thumbnail with text behind subject using Nano Banana Pro
 */
export async function generateThumbnail(
  config: ThumbnailConfig
): Promise<ThumbnailResult> {
  const {
    frameBase64,
    title: providedTitle,
    subtitle: providedSubtitle,
    transcript,
    style = {},
    width = 1080,
    height = 1920,
    format = 'png',
  } = config

  const mergedStyle = { ...DEFAULT_STYLE, ...style }

  try {
    // 1. Validate we have a frame
    if (!frameBase64) {
      return {
        success: false,
        error: 'No frame provided. Either frameBase64 or videoUrl is required.',
      }
    }

    console.log('[ThumbnailGenerator] Starting thumbnail generation...')

    // 2. Generate title if not provided
    let title = providedTitle || ''
    let subtitle = providedSubtitle

    if (!title && transcript) {
      console.log('[ThumbnailGenerator] Generating title from transcript...')
      const generated = await generateTitleFromTranscript(transcript)
      title = generated.title
      subtitle = subtitle || generated.subtitle
    } else if (!title) {
      title = 'WATCH THIS'
    }

    console.log(`[ThumbnailGenerator] Title: "${title}", Subtitle: "${subtitle || 'none'}"`)

    // 3. Generate thumbnail using Nano Banana Pro
    if (!isGeminiConfigured()) {
      return {
        success: false,
        error: 'GEMINI_API_KEY not configured. Please add your Gemini API key to use thumbnail generation.',
      }
    }

    console.log('[ThumbnailGenerator] Using Nano Banana Pro for thumbnail generation...')

    const result = await generateThumbnailWithNanoBanana(
      frameBase64,
      title,
      subtitle,
      {
        width,
        height,
        titleColor: mergedStyle.titleColor || 'yellow',
      }
    )

    if (!result.success || !result.imageBase64) {
      return {
        success: false,
        error: result.error || 'Nano Banana Pro failed to generate thumbnail',
      }
    }

    console.log('[ThumbnailGenerator] Thumbnail generated successfully')

    return {
      success: true,
      imageBase64: result.imageBase64,
      title,
      subtitle,
      metadata: {
        width,
        height,
        format,
        maskGenerated: false,
        titleGenerated: !providedTitle && !!transcript,
        method: 'nano-banana-pro',
      },
    }
  } catch (error) {
    console.error('[ThumbnailGenerator] Error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Thumbnail generation failed',
    }
  }
}

/**
 * Generate thumbnail from video URL
 * First tries to find a frame with open eyes, then falls back to simple extraction
 */
export async function generateThumbnailFromVideo(
  videoUrl: string,
  config: Omit<ThumbnailConfig, 'videoUrl' | 'frameBase64'> & {
    timestampMs?: number
    useEyeDetection?: boolean
  }
): Promise<ThumbnailResult> {
  try {
    // Try eye detection first if enabled (default: true)
    const useEyeDetection = config.useEyeDetection !== false

    if (useEyeDetection) {
      try {
        const { findBestFrameFromUrl } = await import('./eyeDetection')

        console.log('[ThumbnailGenerator] Finding best frame with open eyes...')

        const eyeResult = await findBestFrameFromUrl(videoUrl, {
          startMs: config.timestampMs || 500,
          maxFrames: 50,
          intervalMs: 200
        })

        if (eyeResult?.image_base64) {
          console.log(`[ThumbnailGenerator] Using frame at ${eyeResult.timestamp_ms}ms (eyes open: ${eyeResult.has_open_eyes})`)

          return generateThumbnail({
            ...config,
            frameBase64: `data:image/jpeg;base64,${eyeResult.image_base64}`,
          })
        } else {
          console.log('[ThumbnailGenerator] Eye detection failed, falling back to simple extraction')
        }
      } catch (eyeError) {
        console.warn('[ThumbnailGenerator] Eye detection error, falling back:', eyeError)
      }
    }

    // Fallback: simple frame extraction
    const { extractFrameFromUrl } = await import('@/server/style/serverFrameExtractor')

    console.log('[ThumbnailGenerator] Extracting frame from video (server-side)...')

    const frame = await extractFrameFromUrl(
      videoUrl,
      config.timestampMs || 500,
      {
        maxWidth: config.width || 1080,
        maxHeight: config.height || 1920,
        quality: 2,
      }
    )

    console.log(`[ThumbnailGenerator] Frame extracted at ${frame.timestampMs}ms`)

    return generateThumbnail({
      ...config,
      frameBase64: frame.imageBase64,
    })
  } catch (error) {
    console.error('[ThumbnailGenerator] Video frame extraction error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to extract frame from video',
    }
  }
}
