import { NextRequest, NextResponse } from 'next/server'
import { IS_MOCK_MODE } from '@/config/data'
import { cloneVideoStyleFromBlob } from '@/server/clone/pipeline'
import type { StyleProfile } from '@/shared/types/style'

// Allow up to 100MB file uploads with extended timeout
export const maxDuration = 300 // 5 minute timeout for processing
export const dynamic = 'force-dynamic'

/**
 * POST /api/style/clone/upload - Clone caption style from an uploaded video with pixel-perfect accuracy
 *
 * Body (FormData):
 * - file: The video file (MP4, MOV, etc.)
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
    const formData = await request.formData()
    const file = formData.get('file') as File | null
    const name = formData.get('name') as string | null
    const targetAccuracyStr = formData.get('targetAccuracy') as string | null
    const enableAutoTuningStr = formData.get('enableAutoTuning') as string | null
    const quickStr = formData.get('quick') as string | null

    const targetAccuracy = targetAccuracyStr ? parseFloat(targetAccuracyStr) : 0.98
    const enableAutoTuning = enableAutoTuningStr !== 'false'
    const quick = quickStr === 'true'

    if (!file) {
      return NextResponse.json(
        { error: 'No file uploaded' },
        { status: 400 }
      )
    }

    if (!name) {
      return NextResponse.json(
        { error: 'name is required' },
        { status: 400 }
      )
    }

    // Validate file type
    const allowedTypes = [
      'video/mp4',
      'video/quicktime',
      'video/webm',
      'video/x-msvideo',
      'video/x-matroska',
      'video/x-m4v',
    ]

    if (!allowedTypes.includes(file.type) && !file.name.match(/\.(mp4|mov|webm|avi|mkv|m4v)$/i)) {
      return NextResponse.json(
        { error: 'Invalid file type. Please upload a video file (MP4, MOV, WebM, AVI, MKV, M4V)' },
        { status: 400 }
      )
    }

    // Check file size (limit to 100MB)
    const maxSize = 100 * 1024 * 1024 // 100MB
    if (file.size > maxSize) {
      return NextResponse.json(
        { error: 'File too large. Maximum size is 100MB' },
        { status: 400 }
      )
    }

    // Mock mode - return a mock result
    if (IS_MOCK_MODE) {
      const mockProfile: StyleProfile = {
        id: `cloned-${Date.now()}`,
        user_id: 'mock-user',
        name,
        description: `Pixel-perfect clone from: ${file.name} (MOCK MODE - SSIM: 98.5%)`,
        thumbnail_url: null,
        source_video_url: null,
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

    // Real mode - perform clone operation
    const { createClient, createServiceClient } = await import('@/database/server')
    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    console.log(`[Clone Upload API] Starting ${quick ? 'quick' : 'precision'} clone for: ${file.name}`)

    // Convert File to Blob
    const arrayBuffer = await file.arrayBuffer()
    const blob = new Blob([arrayBuffer], { type: file.type })

    // Run the clone pipeline
    const result = await cloneVideoStyleFromBlob(
      blob,
      name,
      user.id,
      {
        targetSSIM: quick ? 0.95 : targetAccuracy,
        enableAutoTuning: quick ? false : enableAutoTuning,
        validationFrameCount: quick ? 3 : 5,
      },
      (progress) => {
        console.log(`[Clone Upload API] ${progress.stage}: ${progress.message}`)
      }
    )

    console.log(`[Clone Upload API] Clone complete: SSIM = ${(result.averageSSIM * 100).toFixed(1)}%`)

    // Save to database
    const serviceClient = await createServiceClient()

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: savedProfile, error } = await (serviceClient as any)
      .from('style_profiles')
      .insert({
        user_id: user.id,
        name: result.styleProfile.name,
        description: result.styleProfile.description,
        thumbnail_url: result.styleProfile.thumbnail_url,
        source_video_url: null, // No URL for uploaded files
        caption_style: result.styleProfile.caption_style,
        color_grading: result.styleProfile.color_grading,
        pacing: result.styleProfile.pacing,
        text_positioning: result.styleProfile.text_positioning,
      })
      .select()
      .single()

    if (error) {
      console.error('[Clone Upload API] Failed to save style profile:', error)
    } else if (savedProfile) {
      result.styleProfile = {
        ...result.styleProfile,
        id: savedProfile.id,
      }
    }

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
    console.error('[Clone Upload API] Error:', error)

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Clone operation failed',
      },
      { status: 500 }
    )
  }
}
