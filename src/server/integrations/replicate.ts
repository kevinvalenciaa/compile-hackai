/**
 * Replicate API Integration
 *
 * Used for AI-powered subject segmentation via SAM2 (Segment Anything Model 2).
 * This enables the "text behind subject" effect in video captions.
 */

import type { SubjectMask, MaskingResult } from '@/shared/types/style'

const REPLICATE_API_URL = 'https://api.replicate.com/v1'

// SAM2 model for subject segmentation
// Using the official Meta SAM2 model on Replicate
const SAM2_MODEL_VERSION = 'meta/sam-2-video:latest'

interface ReplicatePrediction {
  id: string
  version: string
  status: 'starting' | 'processing' | 'succeeded' | 'failed' | 'canceled'
  output: unknown
  error: string | null
  logs: string | null
  metrics?: {
    predict_time: number
  }
}

interface SAM2Output {
  masks: Array<{
    mask: string  // Base64 PNG or URL
    score: number
  }>
}

/**
 * Get the Replicate API token from environment
 */
function getApiToken(): string | null {
  return process.env.REPLICATE_API_TOKEN || null
}

/**
 * Check if Replicate integration is available
 */
export function isReplicateConfigured(): boolean {
  return !!getApiToken()
}

/**
 * Create a prediction on Replicate
 */
async function createPrediction(
  modelVersion: string,
  input: Record<string, unknown>
): Promise<ReplicatePrediction | null> {
  const apiToken = getApiToken()

  if (!apiToken) {
    console.warn('REPLICATE_API_TOKEN not configured')
    return null
  }

  try {
    const response = await fetch(`${REPLICATE_API_URL}/predictions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
        'Prefer': 'wait',  // Wait for result (up to 60s)
      },
      body: JSON.stringify({
        version: modelVersion,
        input,
      }),
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error('Replicate API error:', response.status, errorText)
      return null
    }

    return await response.json()
  } catch (error) {
    console.error('Replicate prediction error:', error)
    return null
  }
}

/**
 * Wait for a prediction to complete (polling)
 */
async function waitForPrediction(
  predictionId: string,
  maxWaitMs: number = 120000
): Promise<ReplicatePrediction | null> {
  const apiToken = getApiToken()

  if (!apiToken) return null

  const startTime = Date.now()
  const pollInterval = 1000  // 1 second

  while (Date.now() - startTime < maxWaitMs) {
    try {
      const response = await fetch(
        `${REPLICATE_API_URL}/predictions/${predictionId}`,
        {
          headers: {
            'Authorization': `Bearer ${apiToken}`,
          },
        }
      )

      if (!response.ok) {
        console.error('Replicate polling error:', response.status)
        return null
      }

      const prediction: ReplicatePrediction = await response.json()

      if (prediction.status === 'succeeded') {
        return prediction
      }

      if (prediction.status === 'failed' || prediction.status === 'canceled') {
        console.error('Replicate prediction failed:', prediction.error)
        return null
      }

      // Still processing, wait and poll again
      await new Promise(resolve => setTimeout(resolve, pollInterval))
    } catch (error) {
      console.error('Replicate polling error:', error)
      return null
    }
  }

  console.error('Replicate prediction timed out')
  return null
}

/**
 * Segment the subject from a single image frame
 *
 * @param imageBase64 - Base64 encoded image (JPEG or PNG)
 * @returns SubjectMask with mask data and confidence
 */
export async function segmentSubjectFromImage(
  imageBase64: string
): Promise<SubjectMask | null> {
  if (!isReplicateConfigured()) {
    console.warn('Replicate not configured, skipping subject segmentation')
    return null
  }

  // Convert base64 to data URL if needed
  const imageUrl = imageBase64.startsWith('data:')
    ? imageBase64
    : `data:image/jpeg;base64,${imageBase64}`

  const prediction = await createPrediction(SAM2_MODEL_VERSION, {
    image: imageUrl,
    // Use automatic subject detection (person detection)
    use_m2m: true,
    // Return high-quality mask
    multimask_output: false,
  })

  if (!prediction || prediction.status !== 'succeeded') {
    // If initial request didn't complete, poll for result
    if (prediction?.id && prediction.status === 'processing') {
      const finalPrediction = await waitForPrediction(prediction.id)
      if (!finalPrediction) return null

      return parseSAM2Output(finalPrediction.output as SAM2Output, 0)
    }
    return null
  }

  return parseSAM2Output(prediction.output as SAM2Output, 0)
}

/**
 * Parse SAM2 output into SubjectMask format
 */
function parseSAM2Output(
  output: SAM2Output | unknown,
  timestamp: number
): SubjectMask | null {
  if (!output || typeof output !== 'object') {
    return null
  }

  // Handle different output formats from SAM2
  // The output can be a URL, base64 string, or array of masks
  let maskData: string | null = null
  let confidence = 0.9  // Default high confidence

  if (Array.isArray(output)) {
    // Array of mask URLs/data
    if (output.length > 0) {
      maskData = typeof output[0] === 'string' ? output[0] : output[0]?.mask
      confidence = output[0]?.score || 0.9
    }
  } else if (typeof output === 'string') {
    // Direct mask URL or base64
    maskData = output
  } else if ('masks' in (output as SAM2Output)) {
    const sam2Output = output as SAM2Output
    if (sam2Output.masks.length > 0) {
      maskData = sam2Output.masks[0].mask
      confidence = sam2Output.masks[0].score
    }
  } else if ('mask' in (output as { mask: string })) {
    maskData = (output as { mask: string }).mask
  }

  if (!maskData) {
    return null
  }

  return {
    timestamp,
    maskData,
    confidence,
    width: 0,   // Will be determined when processing
    height: 0,
  }
}

/**
 * Segment subjects from multiple video frames
 *
 * @param frameImages - Array of base64 encoded frames with timestamps
 * @returns MaskingResult with masks for each frame
 */
export async function segmentVideoFrames(
  frameImages: Array<{ imageBase64: string; timestampMs: number }>
): Promise<MaskingResult> {
  if (!isReplicateConfigured()) {
    return {
      success: false,
      error: 'Replicate API not configured. Please set REPLICATE_API_TOKEN.',
    }
  }

  try {
    const masks: SubjectMask[] = []

    // Process frames sequentially to avoid rate limiting
    // In production, you might want to batch these or use SAM2's video mode
    for (const frame of frameImages) {
      const mask = await segmentSubjectFromImage(frame.imageBase64)

      if (mask) {
        mask.timestamp = frame.timestampMs
        masks.push(mask)
      } else {
        // If segmentation fails for a frame, create a null mask
        // This allows the video to continue without the effect for that frame
        console.warn(`Segmentation failed for frame at ${frame.timestampMs}ms`)
      }
    }

    if (masks.length === 0) {
      return {
        success: false,
        error: 'Failed to segment any frames',
      }
    }

    return {
      success: true,
      masks,
    }
  } catch (error) {
    console.error('Video frame segmentation error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}

/**
 * Segment subject from a video URL using SAM2's video mode
 * This is more efficient for full videos as it tracks the subject across frames
 *
 * @param videoUrl - URL to the video file
 * @param frameCount - Number of frames to extract masks for
 * @returns MaskingResult with masks
 */
export async function segmentVideoFromUrl(
  videoUrl: string,
  frameCount: number = 10
): Promise<MaskingResult> {
  if (!isReplicateConfigured()) {
    return {
      success: false,
      error: 'Replicate API not configured. Please set REPLICATE_API_TOKEN.',
    }
  }

  try {
    // Use SAM2's video segmentation mode
    const prediction = await createPrediction(SAM2_MODEL_VERSION, {
      video: videoUrl,
      // Number of frames to process
      num_frames: frameCount,
      // Use automatic person detection
      use_m2m: true,
    })

    if (!prediction) {
      return {
        success: false,
        error: 'Failed to create Replicate prediction',
      }
    }

    // Poll for completion if not immediate
    let finalPrediction = prediction
    if (prediction.status !== 'succeeded') {
      const result = await waitForPrediction(prediction.id)
      if (!result) {
        return {
          success: false,
          error: 'Prediction timed out or failed',
        }
      }
      finalPrediction = result
    }

    // Parse the video segmentation output
    const output = finalPrediction.output as Array<{
      frame: number
      mask: string
      score: number
    }> | unknown

    if (!output || !Array.isArray(output)) {
      return {
        success: false,
        error: 'Invalid output format from SAM2',
      }
    }

    const masks: SubjectMask[] = output.map((frame, index) => ({
      timestamp: (index / frameCount) * 1000,  // Approximate timestamp
      maskData: typeof frame === 'string' ? frame : frame.mask,
      confidence: typeof frame === 'object' ? (frame.score || 0.9) : 0.9,
      width: 0,
      height: 0,
    }))

    return {
      success: true,
      masks,
    }
  } catch (error) {
    console.error('Video segmentation error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}
