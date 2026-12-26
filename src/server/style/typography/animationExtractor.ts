/**
 * Animation Keyframe Extractor
 *
 * Extracts animation characteristics from video frames by tracking
 * text position, scale, and opacity changes across frames.
 */

import { createMessageWithRetry } from '@/server/integrations/anthropic'
import type { CaptionAnimationType } from '@/shared/types/style'

/**
 * Animation keyframe data
 */
export interface AnimationKeyframe {
  time: number           // Relative time in animation (0-1)
  opacity: number        // 0-1
  scale: { x: number; y: number }
  position: { x: number; y: number }  // Relative offset from center
  rotation: number       // Degrees
}

/**
 * Detected animation style
 */
export interface DetectedAnimation {
  type: CaptionAnimationType
  duration: number         // Estimated duration in ms
  easing: string          // CSS easing function
  keyframes: AnimationKeyframe[]
  cssAnimation: string    // Generated CSS @keyframes
  confidence: number      // 0-1
  description: string
}

/**
 * Analyze text animation across multiple frames
 *
 * OPTIMIZATION: Skip Claude Vision analysis and return default animation.
 * Animation detection via Claude Vision is slow and often rate-limited.
 * The animation type is also detected in captionExtractor via simpler heuristics.
 */
export async function extractAnimationKeyframes(
  frames: Array<{ imageBase64: string; timestampMs: number }>
): Promise<DetectedAnimation> {
  // SPEED OPTIMIZATION: Skip slow Claude Vision analysis
  // Return default 'fade' animation which works well for most captions
  // Animation type is also detected in captionExtractor via simpler methods
  console.log('[AnimationExtractor] Skipping slow analysis, using default fade animation')
  return createDefaultAnimation()
}

/**
 * Create default animation
 */
function createDefaultAnimation(): DetectedAnimation {
  return {
    type: 'pop',
    duration: 300,
    easing: 'ease-out',
    keyframes: [
      { time: 0, opacity: 0.5, scale: { x: 0.9, y: 0.9 }, position: { x: 0, y: 0 }, rotation: 0 },
      { time: 0.6, opacity: 1, scale: { x: 1.02, y: 1.02 }, position: { x: 0, y: 0 }, rotation: 0 },
      { time: 1, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
    ],
    cssAnimation: `@keyframes caption-pop {
  0% {
    opacity: 0.5;
    transform: scale(0.9);
  }
  60% {
    opacity: 1;
    transform: scale(1.02);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}`,
    confidence: 0.5,
    description: 'Default pop animation',
  }
}

/**
 * Analyze word-by-word timing patterns
 */
export async function analyzeWordTiming(
  frames: Array<{ imageBase64: string; timestampMs: number }>
): Promise<{
  style: 'simultaneous' | 'sequential' | 'word-by-word' | 'karaoke'
  averageDelay: number
  confidence: number
}> {
  if (frames.length < 3) {
    return {
      style: 'simultaneous',
      averageDelay: 0,
      confidence: 0.3,
    }
  }

  // Analyze frames for word appearance patterns
  // This is a simplified version - a more sophisticated approach would
  // track individual words across frames

  try {
    const response = await createMessageWithRetry({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 512,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: frames[0].imageBase64,
              },
            },
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: frames[Math.floor(frames.length / 2)].imageBase64,
              },
            },
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: frames[frames.length - 1].imageBase64,
              },
            },
            {
              type: 'text',
              text: `Analyze these 3 sequential video frames to determine how the captions appear.

Caption appearance styles:
- simultaneous: All words appear at once
- sequential: Words appear one after another, left to right
- word-by-word: Current word is highlighted/emphasized, others dimmed
- karaoke: Words progressively highlight as they're spoken

Return JSON only (no markdown):
{
  "style": "simultaneous|sequential|word-by-word|karaoke",
  "confidence": 0.0-1.0,
  "observation": "brief description of what you see"
}

Return ONLY the JSON object.`,
            },
          ],
        },
      ],
    })

    const content = response.content[0]
    if (content.type !== 'text') {
      return { style: 'simultaneous', averageDelay: 0, confidence: 0.3 }
    }

    let jsonStr = content.text.trim()
    if (jsonStr.startsWith('```')) {
      jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
    }

    try {
      const parsed = JSON.parse(jsonStr)
      const style = parsed.style || 'simultaneous'

      // Estimate delay based on style
      let averageDelay = 0
      if (style === 'sequential') {
        averageDelay = 150
      } else if (style === 'word-by-word' || style === 'karaoke') {
        averageDelay = 100
      }

      return {
        style,
        averageDelay,
        confidence: parsed.confidence || 0.5,
      }
    } catch {
      return { style: 'simultaneous', averageDelay: 0, confidence: 0.3 }
    }
  } catch (error) {
    console.error('Word timing analysis error:', error)
    return { style: 'simultaneous', averageDelay: 0, confidence: 0.3 }
  }
}
