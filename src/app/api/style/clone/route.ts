import { NextRequest, NextResponse } from 'next/server'
import { IS_MOCK_MODE } from '@/config/data'
import { cloneVideoStyle, quickCloneVideoStyle } from '@/server/clone/pipeline'
import { validateVideoUrl } from '@/server/style/analyzer'
import type { StyleProfile } from '@/shared/types/style'

// Extend timeout for long-running clone operations
export const maxDuration = 300 // 5 minutes

/**
 * POST /api/style/clone - Clone caption style from a reference video with pixel-perfect accuracy
 *
 * Body:
 * - videoUrl: URL of the reference video to clone style from
 * - name: Name for the cloned style profile
 * - targetAccuracy: Target SSIM score (0-1, default: 0.98)
 * - enableAutoTuning: Whether to run auto-tuning loop (default: true)
 * - quick: Use quick mode for faster but less accurate cloning (default: false)
 *
 * Response:
 * - success: boolean
 * - profile: StyleProfile
 * - validationReport: {
 *     averageSSIM: number
 *     perFrameResults: Array<{ ssim, mse, psnr, colorDeltaE, passed }>
 *     tuningIterations: number
 *     converged: boolean
 *     durationMs: number
 *   }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const {
      videoUrl,
      name,
      targetAccuracy = 0.98,
      enableAutoTuning = true,
      quick = false,
    } = body

    // Validate required fields
    if (!videoUrl) {
      return NextResponse.json(
        { error: 'videoUrl is required' },
        { status: 400 }
      )
    }

    if (!name) {
      return NextResponse.json(
        { error: 'name is required' },
        { status: 400 }
      )
    }

    // Validate URL
    const validation = await validateVideoUrl(videoUrl)
    if (!validation.valid) {
      return NextResponse.json(
        { error: validation.error || 'Invalid video URL' },
        { status: 400 }
      )
    }

    // Mock mode - return a mock result
    if (IS_MOCK_MODE) {
      const mockProfile: StyleProfile = {
        id: `cloned-${Date.now()}`,
        user_id: 'mock-user',
        name,
        description: `Pixel-perfect clone from: ${videoUrl} (MOCK MODE - SSIM: 98.5%)`,
        thumbnail_url: null,
        source_video_url: videoUrl,
        caption_style: {
          fontFamily: 'Montserrat',
          fontSize: 36,
          fontWeight: 800,
          fontStyle: 'normal',
          color: '#ffffff',
          strokeColor: '#000000',
          strokeWidth: 2,
          backgroundColor: 'transparent',
          position: 'bottom',
          textAlign: 'center',
          animation: 'none',
          highlightColor: null,
          letterSpacing: 0,
          lineHeight: 1.2,
          textTransform: 'uppercase',
          textDecoration: 'none',
          shadow: {
            offsetX: 2,
            offsetY: 2,
            blur: 4,
            color: 'rgba(0,0,0,0.5)',
          },
          behindSubject: false,
          precision: {
            boundingBox: { x: 140, y: 1600, width: 800, height: 80, xSubPixel: 0, ySubPixel: 0 },
            positionPercent: { x: 50, y: 85 },
            font: { heightPixels: 36, widthPixels: 400 },
            colors: {
              primary: '#ffffff',
              primaryRGB: { r: 255, g: 255, b: 255 },
            },
            stroke: {
              widthPixels: 2,
              color: '#000000',
              colorRGB: { r: 0, g: 0, b: 0 },
              type: 'outer',
            },
            validation: {
              ssimScore: 0.985,
              iterationsTuned: 3,
              lastValidated: new Date().toISOString(),
              passed: true,
            },
          },
        },
        color_grading: {
          lutData: null,
          brightness: 5,
          contrast: 10,
          saturation: 5,
          temperature: 0,
          dominantColors: ['#1a1a2e', '#16213e', '#0f3460'],
        },
        pacing: {
          averageCutLengthMs: 1500,
          cutsPerMinute: 40,
          rhythmPattern: [],
        },
        text_positioning: {
          x: 0.5,
          y: 0.85,
          avoidSubject: false,
          subjectMaskEnabled: false,
        },
        is_public: false,
        use_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }

      return NextResponse.json({
        success: true,
        profile: mockProfile,
        validationReport: {
          averageSSIM: 0.985,
          perFrameResults: [
            { ssim: 0.987, mse: 12.3, psnr: 47.2, colorDeltaE: 1.2, passed: true },
            { ssim: 0.983, mse: 15.1, psnr: 46.3, colorDeltaE: 1.5, passed: true },
            { ssim: 0.986, mse: 13.2, psnr: 46.9, colorDeltaE: 1.3, passed: true },
          ],
          tuningIterations: 3,
          converged: true,
          durationMs: 5420,
        },
      })
    }

    // Real mode - run the clone pipeline
    console.log(`[Clone API] Starting ${quick ? 'quick' : 'precision'} clone for: ${videoUrl}`)

    const result = quick
      ? await quickCloneVideoStyle(videoUrl, (progress) => {
          console.log(`[Clone API] ${progress.stage}: ${progress.message}`)
        })
      : await cloneVideoStyle(
          {
            referenceVideoUrl: videoUrl,
            targetSSIM: targetAccuracy,
            enableAutoTuning,
          },
          (progress) => {
            console.log(`[Clone API] ${progress.stage}: ${progress.message}`)
          }
        )

    // Update profile name
    result.styleProfile.name = name

    console.log(`[Clone API] Clone complete: SSIM = ${(result.averageSSIM * 100).toFixed(1)}%`)

    return NextResponse.json({
      success: true,
      profile: result.styleProfile,
      validationReport: {
        averageSSIM: result.averageSSIM,
        perFrameResults: result.validationResults.map((r) => ({
          ssim: r.ssim,
          mse: r.mse,
          psnr: r.psnr,
          colorDeltaE: r.colorDeltaE,
          passed: r.passed,
        })),
        tuningIterations: result.tuningResult?.iterations ?? 0,
        converged: result.meetsTarget,
        durationMs: result.durationMs,
      },
    })
  } catch (error) {
    console.error('[Clone API] Error:', error)

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Clone operation failed',
      },
      { status: 500 }
    )
  }
}

/**
 * GET /api/style/clone - Get information about the clone endpoint
 */
export async function GET() {
  return NextResponse.json({
    endpoint: '/api/style/clone',
    method: 'POST',
    description: 'Clone caption style from a reference video with pixel-perfect accuracy (98%+ SSIM)',
    parameters: {
      videoUrl: {
        type: 'string',
        required: true,
        description: 'URL of the reference video to clone style from',
      },
      name: {
        type: 'string',
        required: true,
        description: 'Name for the cloned style profile',
      },
      targetAccuracy: {
        type: 'number',
        required: false,
        default: 0.98,
        description: 'Target SSIM score (0-1)',
      },
      enableAutoTuning: {
        type: 'boolean',
        required: false,
        default: true,
        description: 'Whether to run auto-tuning feedback loop',
      },
      quick: {
        type: 'boolean',
        required: false,
        default: false,
        description: 'Use quick mode for faster but less accurate cloning',
      },
    },
    response: {
      success: 'boolean',
      profile: 'StyleProfile',
      validationReport: {
        averageSSIM: 'number (0-1)',
        perFrameResults: 'Array of per-frame validation results',
        tuningIterations: 'number',
        converged: 'boolean',
        durationMs: 'number',
      },
    },
  })
}
