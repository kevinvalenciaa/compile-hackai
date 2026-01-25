/**
 * Replicate API Integration
 *
 * Used for AI-powered subject segmentation via SAM2 (Segment Anything Model 2).
 * This enables the "text behind subject" effect in video captions.
 */

import type { SubjectMask, MaskingResult } from '@/shared/types/style'

const REPLICATE_API_URL = 'https://api.replicate.com/v1'

// SAM2 model for subject segmentation
// Using the official Meta SAM2 model on Replicate (for images, not video)
// Latest version hash from: https://replicate.com/meta/sam-2/versions
const SAM2_MODEL_VERSION = 'fe97b453a6455861e3bac769b441ca1f1086110da7466dbb65cf1eecfd60dc83'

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
 * Create a prediction on Replicate using the unified predictions endpoint
 * Works for both official models (e.g., "meta/sam-2") and versioned models
 */
async function createModelPrediction(
  modelPath: string,
  input: Record<string, unknown>
): Promise<ReplicatePrediction | null> {
  const apiToken = getApiToken()

  if (!apiToken) {
    console.warn('REPLICATE_API_TOKEN not configured')
    return null
  }

  try {
    // Use unified /v1/predictions endpoint with model name in version field
    // This works for official models like "meta/sam-2"
    const response = await fetch(`${REPLICATE_API_URL}/predictions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
        'Prefer': 'wait',  // Wait for result (up to 60s)
      },
      body: JSON.stringify({ 
        version: modelPath,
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
 * SAM2 requires point prompts to identify what to segment.
 * For portrait/selfie thumbnails, we assume the subject is centered.
 * We use multiple points around the center-upper area where a person's face/body typically is.
 *
 * @param imageBase64 - Base64 encoded image (JPEG or PNG)
 * @param imageWidth - Width of the image (for calculating point coords)
 * @param imageHeight - Height of the image (for calculating point coords)
 * @returns SubjectMask with mask data and confidence
 */
export async function segmentSubjectFromImage(
  imageBase64: string,
  imageWidth: number = 1080,
  imageHeight: number = 1920
): Promise<SubjectMask | null> {
  if (!isReplicateConfigured()) {
    console.warn('Replicate not configured, skipping subject segmentation')
    return null
  }

  // Convert base64 to data URL if needed
  const imageUrl = imageBase64.startsWith('data:')
    ? imageBase64
    : `data:image/jpeg;base64,${imageBase64}`

  console.log('[Replicate] Calling SAM2 for subject segmentation...')

  // For portrait videos (9:16 aspect ratio), the subject is typically:
  // - Horizontally centered
  // - In the upper-middle portion of the frame (face/torso area)
  // We use multiple foreground points to ensure we capture the full subject
  const centerX = Math.round(imageWidth / 2)
  const upperY = Math.round(imageHeight * 0.3)  // Upper third (face area)
  const midY = Math.round(imageHeight * 0.5)    // Center (torso area)

  // Point coordinates: center-upper (face) and center-middle (torso)
  const pointCoords = `[${centerX},${upperY}],[${centerX},${midY}]`
  // Both points are foreground (1 = foreground, 0 = background)
  const pointLabels = '1,1'

  console.log(`[Replicate] Using point prompts: ${pointCoords}`)

  const prediction = await createModelPrediction(SAM2_MODEL_VERSION, {
    image: imageUrl,
    // Point coordinates for where to look for the subject
    point_coords: pointCoords,
    // All points are foreground (the subject we want to segment)
    point_labels: pointLabels,
    // Output a binary mask (black/white)
    mask_type: 'binary',
    // Return mask annotation
    annotation_type: 'mask',
    // Single mask output
    multimask_output: false,
  })

  if (!prediction) {
    console.error('[Replicate] SAM2 prediction failed')
    return null
  }

  if (prediction.status !== 'succeeded') {
    // If initial request didn't complete, poll for result
    if (prediction.id && (prediction.status === 'processing' || prediction.status === 'starting')) {
      console.log('[Replicate] Waiting for SAM2 prediction to complete...')
      const finalPrediction = await waitForPrediction(prediction.id)
      if (!finalPrediction) {
        console.error('[Replicate] SAM2 prediction timed out')
        return null
      }

      console.log('[Replicate] SAM2 prediction succeeded')
      return parseSAM2Output(finalPrediction.output as SAM2Output, 0)
    }
    console.error('[Replicate] SAM2 prediction failed with status:', prediction.status)
    return null
  }

  console.log('[Replicate] SAM2 prediction succeeded immediately')
  return parseSAM2Output(prediction.output as SAM2Output, 0)
}

/**
 * Parse SAM2 output into SubjectMask format
 */
function parseSAM2Output(
  output: SAM2Output | unknown,
  timestamp: number
): SubjectMask | null {
  console.log('[Replicate] SAM2 raw output:', JSON.stringify(output, null, 2))

  if (!output || typeof output !== 'object') {
    console.log('[Replicate] Output is null or not an object')
    return null
  }

  // Handle different output formats from SAM2
  // The output can be a URL, base64 string, or array of masks
  let maskData: string | null = null
  let confidence = 0.9  // Default high confidence

  if (Array.isArray(output)) {
    console.log('[Replicate] Output is array with', output.length, 'items')
    // Array of mask URLs/data
    if (output.length > 0) {
      maskData = typeof output[0] === 'string' ? output[0] : output[0]?.mask
      confidence = output[0]?.score || 0.9
    }
  } else if (typeof output === 'string') {
    console.log('[Replicate] Output is string')
    // Direct mask URL or base64
    maskData = output
  } else if ('individual_masks' in (output as { individual_masks: string[] })) {
    // SAM2 returns separate masks for different parts (face, torso, etc.)
    // We need to combine the first few masks to get the full subject
    console.log('[Replicate] Output has individual_masks property')
    const masks = (output as { individual_masks: string[] }).individual_masks
    if (masks.length > 0) {
      // Return comma-separated URLs for the first few masks to combine later
      // Take up to 3 masks (typically face + torso + arms)
      const masksToUse = masks.slice(0, Math.min(3, masks.length))
      maskData = masksToUse.join(',')
      console.log(`[Replicate] Using first ${masksToUse.length} of ${masks.length} individual masks`)
    }
  } else if ('combined_mask' in (output as { combined_mask: string })) {
    // Fallback to combined_mask (though it's usually a visualization)
    console.log('[Replicate] Output has combined_mask property (fallback)')
    maskData = (output as { combined_mask: string }).combined_mask
  } else if ('masks' in (output as SAM2Output)) {
    console.log('[Replicate] Output has masks property')
    const sam2Output = output as SAM2Output
    if (sam2Output.masks.length > 0) {
      maskData = sam2Output.masks[0].mask
      confidence = sam2Output.masks[0].score
    }
  } else if ('mask' in (output as { mask: string })) {
    console.log('[Replicate] Output has mask property')
    maskData = (output as { mask: string }).mask
  } else {
    console.log('[Replicate] Output structure not recognized, keys:', Object.keys(output as object))
  }

  if (!maskData) {
    console.log('[Replicate] No maskData found in output')
    return null
  }

  console.log('[Replicate] Mask data type:', maskData.startsWith('http') ? 'URL' : maskData.startsWith('data:') ? 'data URL' : 'base64')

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
    // Note: SAM2 on Replicate currently only supports images, not video
    // For video, we would need to extract frames and process each one
    // For now, just return an error
    console.warn('[Replicate] Video segmentation not yet supported - use image segmentation instead')
    
    // Placeholder - video support not available
    const prediction = await createModelPrediction(SAM2_MODEL_VERSION, {
      // This won't work for video, but keeping for future compatibility
      image: videoUrl,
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
