/**
 * POST /api/style/clone/upload/stream - Clone caption style with real-time progress streaming
 *
 * This endpoint uses Server-Sent Events (SSE) to stream progress updates to the client.
 * The final event contains the cloned style profile.
 */

import { NextRequest } from 'next/server'
import { IS_MOCK_MODE } from '@/config/data'
import { cloneVideoStyleFromBlob } from '@/server/clone/pipeline'
import type { StyleProfile } from '@/shared/types/style'
import type { CloneProgress } from '@/server/clone/types'

// Allow up to 100MB file uploads with extended timeout
export const maxDuration = 300 // 5 minute timeout for processing
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const encoder = new TextEncoder()

  // Create a TransformStream for SSE
  const stream = new TransformStream()
  const writer = stream.writable.getWriter()

  // Helper to send SSE events
  const sendEvent = async (event: string, data: unknown) => {
    const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
    await writer.write(encoder.encode(message))
  }

  // Start processing in the background
  ;(async () => {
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
        await sendEvent('error', { error: 'No file uploaded' })
        await writer.close()
        return
      }

      if (!name) {
        await sendEvent('error', { error: 'name is required' })
        await writer.close()
        return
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
        await sendEvent('error', { error: 'Invalid file type. Please upload a video file (MP4, MOV, WebM, AVI, MKV, M4V)' })
        await writer.close()
        return
      }

      // Check file size (limit to 100MB)
      const maxSize = 100 * 1024 * 1024 // 100MB
      if (file.size > maxSize) {
        await sendEvent('error', { error: 'File too large. Maximum size is 100MB' })
        await writer.close()
        return
      }

      // Track timing for ETA calculation
      const startTime = Date.now()
      let lastProgress = 0
      let lastProgressTime = startTime

      // Send initial progress
      await sendEvent('progress', {
        stage: 'uploading',
        progress: 0,
        message: 'Starting pixel-perfect clone...',
        eta: null,
      })

      // Mock mode - return a mock result with simulated progress
      if (IS_MOCK_MODE) {
        // Simulate progress updates
        const stages = [
          { progress: 10, stage: 'extracting_frames', message: 'Extracting frames from video...' },
          { progress: 25, stage: 'extracting_frames', message: 'Filtering frames with captions...' },
          { progress: 40, stage: 'analyzing_style', message: 'Analyzing caption style...' },
          { progress: 55, stage: 'extracting_colors', message: 'Enhancing color extraction...' },
          { progress: 70, stage: 'rendering_test', message: 'Rendering test frames...' },
          { progress: 85, stage: 'validating', message: 'Running validation...' },
          { progress: 95, stage: 'finalizing', message: 'Building final style profile...' },
        ]

        for (const stage of stages) {
          await new Promise(resolve => setTimeout(resolve, 500))
          await sendEvent('progress', {
            ...stage,
            eta: Math.round((100 - stage.progress) / 20), // Mock ETA
          })
        }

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

        await sendEvent('complete', {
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

        await writer.close()
        return
      }

      // Real mode - perform clone operation
      const { createClient, createServiceClient } = await import('@/database/server')
      const supabase = await createClient()

      const { data: { user } } = await supabase.auth.getUser()

      if (!user) {
        await sendEvent('error', { error: 'Unauthorized' })
        await writer.close()
        return
      }

      console.log(`[Clone Stream API] Starting ${quick ? 'quick' : 'precision'} clone for: ${file.name}`)

      // Convert File to Blob
      const arrayBuffer = await file.arrayBuffer()
      const blob = new Blob([arrayBuffer], { type: file.type })

      // Run the clone pipeline with progress streaming
      const result = await cloneVideoStyleFromBlob(
        blob,
        name,
        user.id,
        {
          targetSSIM: quick ? 0.95 : targetAccuracy,
          enableAutoTuning: quick ? false : enableAutoTuning,
          validationFrameCount: quick ? 3 : 5,
        },
        async (progress: CloneProgress) => {
          // Calculate ETA based on elapsed time and progress
          const elapsed = Date.now() - startTime
          let eta: number | null = null

          // Use exponential moving average for smoother ETA
          if (progress.progress > 0.05 && progress.progress > lastProgress) {
            const progressDelta = progress.progress - lastProgress
            const timeDelta = Date.now() - lastProgressTime
            const remainingProgress = 1 - progress.progress

            // Calculate time per progress unit
            const timePerProgress = timeDelta / progressDelta
            eta = Math.round((timePerProgress * remainingProgress) / 1000) // seconds

            // Also use overall elapsed time for stability
            const overallEta = Math.round(((elapsed / progress.progress) * remainingProgress) / 1000)

            // Blend both estimates (favor recent rate but include overall)
            eta = Math.round(eta * 0.7 + overallEta * 0.3)

            lastProgressTime = Date.now()
          }

          lastProgress = progress.progress

          console.log(`[Clone Stream API] ${progress.stage}: ${progress.message} (${Math.round(progress.progress * 100)}%)`)

          // Send progress event
          await sendEvent('progress', {
            stage: progress.stage,
            progress: Math.round(progress.progress * 100),
            message: progress.message,
            eta,
            currentSSIM: progress.currentSSIM,
          })
        }
      )

      console.log(`[Clone Stream API] Clone complete: SSIM = ${(result.averageSSIM * 100).toFixed(1)}%`)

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
          source_video_url: null,
          caption_style: result.styleProfile.caption_style,
          color_grading: result.styleProfile.color_grading,
          pacing: result.styleProfile.pacing,
          text_positioning: result.styleProfile.text_positioning,
        })
        .select()
        .single()

      if (error) {
        console.error('[Clone Stream API] Failed to save style profile:', error)
      } else if (savedProfile) {
        result.styleProfile = {
          ...result.styleProfile,
          id: savedProfile.id,
        }
      }

      // Send completion event
      await sendEvent('complete', {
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

      await writer.close()
    } catch (error) {
      console.error('[Clone Stream API] Error:', error)
      try {
        await sendEvent('error', {
          error: error instanceof Error ? error.message : 'Clone operation failed'
        })
      } catch {
        // Ignore if already closed
      }
      try {
        await writer.close()
      } catch {
        // Ignore if already closed
      }
    }
  })()

  // Return SSE response immediately
  return new Response(stream.readable, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  })
}
