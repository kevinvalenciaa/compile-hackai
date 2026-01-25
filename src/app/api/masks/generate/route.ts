import { NextRequest, NextResponse } from 'next/server'
import { IS_MOCK_MODE } from '@/config/data'
import {
  isReplicateConfigured,
  segmentVideoFrames,
  segmentSubjectFromImage,
} from '@/server/integrations/replicate'
import { extractFramesFromUrl } from '@/server/style/frameExtractor'

// Allow longer processing time for mask generation (SAM2 can take a while)
export const maxDuration = 300

/**
 * POST /api/masks/generate - Generate subject masks for video frames
 *
 * Body:
 * - videoUrl: URL to the video (optional if frames provided)
 * - frames: Array of { imageBase64, timestampMs } (optional if videoUrl provided)
 * - frameCount: Number of frames to extract (default: 10)
 * - singleFrame: If true, only process first frame (for preview)
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const {
      videoUrl,
      frames,
      frameCount = 10,
      singleFrame = false,
    } = body as {
      videoUrl?: string
      frames?: Array<{ imageBase64: string; timestampMs: number }>
      frameCount?: number
      singleFrame?: boolean
    }

    // Check if Replicate is configured
    if (!isReplicateConfigured() && !IS_MOCK_MODE) {
      return NextResponse.json(
        {
          error: 'Subject segmentation is not available. REPLICATE_API_TOKEN is not configured.',
          configured: false,
        },
        { status: 503 }
      )
    }

    // Mock mode - return placeholder masks
    if (IS_MOCK_MODE) {
      const mockMasks = Array.from({ length: singleFrame ? 1 : frameCount }, (_, i) => ({
        timestamp: i * 1000,
        maskData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        confidence: 0.95,
        width: 1920,
        height: 1080,
      }))

      return NextResponse.json({
        success: true,
        masks: mockMasks,
        message: 'Mock masks generated',
      })
    }

    // Real mode - authenticate
    const { createClient } = await import('@/database/server')
    const supabase = await createClient()

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Option 1: Process provided frames
    if (frames && frames.length > 0) {
      if (singleFrame) {
        // Single frame mode - faster for previews
        const mask = await segmentSubjectFromImage(frames[0].imageBase64)
        if (!mask) {
          return NextResponse.json(
            { error: 'Failed to segment subject from frame', success: false },
            { status: 500 }
          )
        }

        return NextResponse.json({
          success: true,
          masks: [{ ...mask, timestamp: frames[0].timestampMs }],
        })
      }

      // Multi-frame mode
      const result = await segmentVideoFrames(frames)
      if (!result.success) {
        return NextResponse.json(
          { error: result.error, success: false },
          { status: 500 }
        )
      }

      return NextResponse.json({
        success: true,
        masks: result.masks,
      })
    }

    // Option 2: Extract frames from video URL then process
    if (videoUrl) {
      // Extract frames from video
      const extractedFrames = await extractFramesFromUrl(videoUrl, 30000, {
        frameCount: singleFrame ? 1 : frameCount,
        maxWidth: 1280,  // Higher resolution for better masks
        maxHeight: 720,
        quality: 20,  // Better quality for segmentation
      })

      if (extractedFrames.length === 0) {
        return NextResponse.json(
          { error: 'Failed to extract frames from video', success: false },
          { status: 500 }
        )
      }

      // Convert to the format expected by segmentVideoFrames
      const frameData = extractedFrames.map(f => ({
        imageBase64: f.imageBase64,
        timestampMs: f.timestampMs,
      }))

      if (singleFrame) {
        const mask = await segmentSubjectFromImage(frameData[0].imageBase64)
        if (!mask) {
          return NextResponse.json(
            { error: 'Failed to segment subject', success: false },
            { status: 500 }
          )
        }

        return NextResponse.json({
          success: true,
          masks: [{ ...mask, timestamp: frameData[0].timestampMs }],
        })
      }

      const result = await segmentVideoFrames(frameData)
      if (!result.success) {
        return NextResponse.json(
          { error: result.error, success: false },
          { status: 500 }
        )
      }

      return NextResponse.json({
        success: true,
        masks: result.masks,
        frameCount: result.masks?.length || 0,
      })
    }

    return NextResponse.json(
      { error: 'Either videoUrl or frames must be provided' },
      { status: 400 }
    )
  } catch (error) {
    console.error('Mask generation error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to generate masks' },
      { status: 500 }
    )
  }
}

/**
 * GET /api/masks/generate - Check if mask generation is available
 */
export async function GET() {
  const configured = isReplicateConfigured()

  return NextResponse.json({
    available: configured || IS_MOCK_MODE,
    configured,
    mockMode: IS_MOCK_MODE,
  })
}
