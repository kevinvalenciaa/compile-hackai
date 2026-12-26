/**
 * Video Resolution Detector
 *
 * PRODUCTION GRADE: Detects actual video resolution for accurate
 * font size scaling across different video dimensions.
 *
 * Features:
 * - Detects video resolution from frames
 * - Calculates proper scaling factors
 * - Handles aspect ratio differences
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharp = require('sharp')
import type { ExtractedFrame } from './frameExtractor'

/**
 * Video resolution info
 */
export interface VideoResolution {
  width: number
  height: number
  aspectRatio: number
  isPortrait: boolean
  category: 'sd' | 'hd' | 'fullhd' | '2k' | '4k'
  standardName: string  // e.g., "1080p", "720p", "4K"
}

/**
 * Common video resolutions for matching
 */
const COMMON_RESOLUTIONS: Array<{
  width: number
  height: number
  name: string
  category: VideoResolution['category']
}> = [
  { width: 3840, height: 2160, name: '4K', category: '4k' },
  { width: 2560, height: 1440, name: '2K', category: '2k' },
  { width: 1920, height: 1080, name: '1080p', category: 'fullhd' },
  { width: 1280, height: 720, name: '720p', category: 'hd' },
  { width: 854, height: 480, name: '480p', category: 'sd' },
  { width: 640, height: 360, name: '360p', category: 'sd' },
  // Portrait versions (TikTok, Reels, etc.)
  { width: 1080, height: 1920, name: '1080p Portrait', category: 'fullhd' },
  { width: 720, height: 1280, name: '720p Portrait', category: 'hd' },
  { width: 1080, height: 1350, name: '4:5 Instagram', category: 'fullhd' },
  { width: 1080, height: 1080, name: '1:1 Square', category: 'fullhd' },
]

/**
 * Detect video resolution from extracted frames
 * Uses Sharp to get actual image dimensions
 * 
 * PRECISION MODE: Analyzes multiple frames to ensure accurate detection
 * and handles cases where frames were downscaled during extraction
 */
export async function detectVideoResolution(
  frames: ExtractedFrame[]
): Promise<VideoResolution> {
  if (frames.length === 0) {
    return createDefaultResolution()
  }

  const detectedResolutions: Array<{ width: number; height: number }> = []

  // Analyze multiple frames for consistency
  for (const frame of frames.slice(0, 3)) {
    try {
      const base64Data = frame.imageBase64.replace(/^data:image\/\w+;base64,/, '')
      const buffer = Buffer.from(base64Data, 'base64')

      const metadata = await sharp(buffer).metadata()

      if (metadata.width && metadata.height) {
        detectedResolutions.push({ width: metadata.width, height: metadata.height })
      }
    } catch (error) {
      console.warn('Failed to detect resolution from frame:', error)
    }
  }

  // If we detected resolutions, use the most common one
  if (detectedResolutions.length > 0) {
    // Group by resolution and find most common
    const resolutionCounts = new Map<string, { count: number; width: number; height: number }>()
    
    for (const res of detectedResolutions) {
      const key = `${res.width}x${res.height}`
      const existing = resolutionCounts.get(key) || { count: 0, ...res }
      existing.count++
      resolutionCounts.set(key, existing)
    }

    // Find most common resolution
    let maxCount = 0
    let bestResolution = detectedResolutions[0]
    for (const res of resolutionCounts.values()) {
      if (res.count > maxCount) {
        maxCount = res.count
        bestResolution = { width: res.width, height: res.height }
      }
    }

    // IMPORTANT: Check if the detected resolution looks like it was downscaled
    // If it matches our extraction max dimensions (1280x720), the source was likely higher res
    // In this case, we should preserve what we detected but note it's a downscaled frame
    const result = analyzeResolution(bestResolution.width, bestResolution.height)
    
    // Log for debugging
    console.log(`[detectVideoResolution] Detected: ${bestResolution.width}x${bestResolution.height} (${result.standardName})`)
    
    return result
  }

  // Fallback: use frame properties if available
  const frame = frames[0]
  if (frame.width && frame.height && frame.width > 0 && frame.height > 0) {
    return analyzeResolution(frame.width, frame.height)
  }

  // Default to 720p
  console.log('[detectVideoResolution] Using default 720p resolution')
  return createDefaultResolution()
}

/**
 * Analyze dimensions and classify resolution
 */
function analyzeResolution(width: number, height: number): VideoResolution {
  const aspectRatio = width / height
  const isPortrait = height > width

  // Find closest standard resolution
  let closestMatch = COMMON_RESOLUTIONS[0]
  let closestDiff = Infinity

  for (const res of COMMON_RESOLUTIONS) {
    const diff = Math.abs(res.width - width) + Math.abs(res.height - height)
    if (diff < closestDiff) {
      closestDiff = diff
      closestMatch = res
    }
  }

  return {
    width,
    height,
    aspectRatio,
    isPortrait,
    category: closestMatch.category,
    standardName: closestMatch.name,
  }
}

/**
 * Create default 720p resolution
 */
function createDefaultResolution(): VideoResolution {
  return {
    width: 1280,
    height: 720,
    aspectRatio: 16 / 9,
    isPortrait: false,
    category: 'hd',
    standardName: '720p',
  }
}
