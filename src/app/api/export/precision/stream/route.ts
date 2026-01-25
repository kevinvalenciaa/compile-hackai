/**
 * POST /api/export/precision/stream - Export video with real-time progress streaming
 *
 * This endpoint uses Server-Sent Events (SSE) to stream progress updates to the client.
 * The final event contains the video file as a base64-encoded blob.
 */

import { NextRequest } from 'next/server'
import {
  exportVideoPrecision,
  validateExportOptions,
  type PrecisionExportOptions,
  type EditorCaptionSegment,
  type ColorGradingOptions,
} from '@/server/video/precisionVideoExporter'
import type { MusicSegmentForExport } from '@/server/video/ffmpeg'
import type { ExtendedCaptionStyle } from '@/shared/types/style'
import path from 'path'
import os from 'os'
import fs from 'fs/promises'

interface ColorGradingRequest {
  enabled: boolean
  intensity?: number
  brightness?: number
  contrast?: number
  saturation?: number
  temperature?: number
  lutCubeData?: string | null
  lutSize?: 17 | 33 | 65
}

interface ClipSegment {
  url: string
  ranges: Array<{ startMs: number; endMs: number }>
  /** Global timeline offset for this clip (for caption timestamp remapping) */
  globalOffsetMs?: number
}

interface ExportRequestBody {
  sourceVideoUrl: string
  outputFilename?: string
  style: ExtendedCaptionStyle
  segments: EditorCaptionSegment[]
  options?: {
    width?: number
    height?: number
    fps?: number
    codec?: 'h264' | 'h265' | 'vp9'
    quality?: number
    preset?: 'ultrafast' | 'fast' | 'medium' | 'slow' | 'veryslow'
    wordHighlighting?: boolean
    enableAnimations?: boolean
  }
  colorGrading?: ColorGradingRequest
  musicSegments?: MusicSegmentForExport[]
  /** Thumbnail URL to prepend as first frame (shown for thumbnailDuration seconds) */
  thumbnailUrl?: string
  /** Duration to show thumbnail in seconds (default: 2) */
  thumbnailDuration?: number
  /** Time ranges to include (for trimming deleted sections) - DEPRECATED, use clipSegments */
  trimRanges?: Array<{ startMs: number; endMs: number }>
  /** Per-clip video segments with their time ranges (NEW) */
  clipSegments?: ClipSegment[]
  /** B-roll video segments to overlay on top of the main video */
  brollSegments?: Array<{
    url: string
    startMs: number
    endMs: number
  }>
  /** Clip transitions for smooth cuts between clips */
  clipTransitions?: Array<{
    fromClipIndex: number
    type: 'fade' | 'fadeBlack' | 'fadeWhite' | 'cut'
    durationMs: number
  }>
  /**
   * Use the first frame of the video as the thumbnail for social media platforms
   * When enabled:
   * - Extracts the first frame from the source video
   * - Prepends it as a brief freeze frame at the start
   * - Forces a keyframe at position 0 for optimal thumbnail quality
   * - Ensures Instagram, TikTok, and other platforms show the intended thumbnail
   */
  useFirstFrameAsThumbnail?: boolean
  /**
   * Duration in milliseconds to hold/freeze the first frame at the start of the video
   * Only applies when useFirstFrameAsThumbnail is true
   * Default: 100ms (3 frames at 30fps) - brief enough to not be noticeable during playback
   * Set to 0 to just force keyframe at frame 0 without any frame hold
   */
  firstFrameHoldDurationMs?: number
}

/**
 * Prepend a thumbnail image as a video intro
 */
async function prependThumbnailToVideo(
  thumbnailUrl: string,
  mainVideoPath: string,
  outputDir: string,
  duration: number,
  width: number,
  height: number,
  fps: number
): Promise<string> {
  const { spawn } = await import('child_process')

  // Download thumbnail
  const thumbnailResponse = await fetch(thumbnailUrl)
  if (!thumbnailResponse.ok) {
    throw new Error(`Failed to fetch thumbnail: ${thumbnailResponse.status}`)
  }
  const thumbnailBuffer = Buffer.from(await thumbnailResponse.arrayBuffer())
  const thumbnailPath = path.join(outputDir, 'thumbnail_input.png')
  await fs.writeFile(thumbnailPath, thumbnailBuffer)

  // Create video from thumbnail
  const thumbnailVideoPath = path.join(outputDir, 'thumbnail_video.mp4')
  await new Promise<void>((resolve, reject) => {
    const ffmpeg = spawn('ffmpeg', [
      '-y',
      '-loop', '1',
      '-i', thumbnailPath,
      '-c:v', 'libx264',
      '-t', String(duration),
      '-pix_fmt', 'yuv420p',
      '-vf', `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`,
      '-r', String(fps),
      thumbnailVideoPath,
    ])

    ffmpeg.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`FFmpeg thumbnail conversion failed with code ${code}`))
    })
    ffmpeg.on('error', reject)
  })

  // Create concat file
  const concatFilePath = path.join(outputDir, 'concat_list.txt')
  const concatContent = `file '${thumbnailVideoPath}'\nfile '${mainVideoPath}'`
  await fs.writeFile(concatFilePath, concatContent)

  // Concatenate videos
  const finalOutputPath = path.join(outputDir, 'final_with_thumbnail.mp4')
  await new Promise<void>((resolve, reject) => {
    const ffmpeg = spawn('ffmpeg', [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', concatFilePath,
      '-c', 'copy',
      finalOutputPath,
    ])

    ffmpeg.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`FFmpeg concat failed with code ${code}`))
    })
    ffmpeg.on('error', reject)
  })

  // Cleanup temp files
  try {
    await fs.unlink(thumbnailPath)
    await fs.unlink(thumbnailVideoPath)
    await fs.unlink(concatFilePath)
    await fs.unlink(mainVideoPath)
  } catch {
    // Ignore cleanup errors
  }

  return finalOutputPath
}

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
      const body: ExportRequestBody = await request.json()

      // Validate required fields
      if (!body.sourceVideoUrl) {
        await sendEvent('error', { error: 'sourceVideoUrl is required' })
        await writer.close()
        return
      }

      if (!body.style) {
        await sendEvent('error', { error: 'style is required' })
        await writer.close()
        return
      }

      if (!body.segments || body.segments.length === 0) {
        await sendEvent('error', { error: 'At least one caption segment is required' })
        await writer.close()
        return
      }

      // Track timing for ETA calculation
      const startTime = Date.now()
      let lastProgress = 0

      // Generate output path
      const outputFilename = body.outputFilename || `export_${Date.now()}.mp4`
      const outputDir = path.join(os.tmpdir(), 'precision-exports')
      await fs.mkdir(outputDir, { recursive: true })
      const outputPath = path.join(outputDir, outputFilename)

      // Build color grading options if provided
      let colorGrading: ColorGradingOptions | undefined
      if (body.colorGrading?.enabled) {
        colorGrading = {
          enabled: true,
          intensity: body.colorGrading.intensity ?? 1.0,
          brightness: body.colorGrading.brightness,
          contrast: body.colorGrading.contrast,
          saturation: body.colorGrading.saturation,
          temperature: body.colorGrading.temperature,
          lutCubeData: body.colorGrading.lutCubeData,
          lutSize: body.colorGrading.lutSize,
        }
      }

      // Build export options
      const exportOptions: PrecisionExportOptions = {
        sourceVideo: body.sourceVideoUrl,
        outputPath,
        style: body.style,
        segments: body.segments,
        width: body.options?.width || 1920,
        height: body.options?.height || 1080,
        fps: body.options?.fps || 30,
        codec: body.options?.codec || 'h264',
        quality: body.options?.quality || 23,
        preset: body.options?.preset || 'medium',
        wordHighlighting: body.options?.wordHighlighting ?? true,
        enableAnimations: body.options?.enableAnimations ?? false,
        colorGrading,
        musicSegments: body.musicSegments,
        // Use clipSegments if available, otherwise fall back to trimRanges for backwards compatibility
        clipSegments: body.clipSegments,
        trimRanges: body.trimRanges,
        // B-roll video overlays
        brollSegments: body.brollSegments,
        // Clip transitions for smooth cuts between clips
        clipTransitions: body.clipTransitions,
        // Social media thumbnail: use first frame as the video thumbnail
        // This ensures Instagram, TikTok, etc. display the intended thumbnail
        useFirstFrameAsThumbnail: body.useFirstFrameAsThumbnail,
        firstFrameHoldDurationMs: body.firstFrameHoldDurationMs,
      }

      // Validate options
      const validationErrors = validateExportOptions(exportOptions)
      if (validationErrors.length > 0) {
        await sendEvent('error', { error: 'Validation failed', details: validationErrors })
        await writer.close()
        return
      }

      // Send initial progress
      await sendEvent('progress', {
        stage: 'preparing',
        progress: 0,
        message: 'Starting precision export...',
        eta: null,
      })

      // Export video with progress streaming
      const result = await exportVideoPrecision(exportOptions, async (progress) => {
        // Calculate ETA based on elapsed time and progress
        const elapsed = Date.now() - startTime
        let eta: number | null = null

        if (progress.progress > 0.05 && progress.progress > lastProgress) {
          // Only calculate ETA after 5% progress to get a stable estimate
          const remainingProgress = 1 - progress.progress
          const timePerProgress = elapsed / progress.progress
          eta = Math.round((timePerProgress * remainingProgress) / 1000) // seconds
        }

        lastProgress = progress.progress

        // Send progress event
        await sendEvent('progress', {
          stage: progress.stage,
          progress: Math.round(progress.progress * 100),
          message: progress.message,
          eta,
        })
      })

      if (!result.success) {
        await sendEvent('error', { error: result.error || 'Export failed' })
        await writer.close()
        return
      }

      // If thumbnail URL is provided, prepend it to the video
      let finalOutputPath = outputPath
      if (body.thumbnailUrl) {
        try {
          await sendEvent('progress', {
            stage: 'finalizing',
            progress: 95,
            message: 'Adding thumbnail intro...',
            eta: null,
          })

          const thumbnailDuration = body.thumbnailDuration || 2
          finalOutputPath = await prependThumbnailToVideo(
            body.thumbnailUrl,
            outputPath,
            outputDir,
            thumbnailDuration,
            exportOptions.width,
            exportOptions.height,
            exportOptions.fps || 30
          )
        } catch (thumbnailError) {
          console.warn('[PrecisionExport] Failed to prepend thumbnail:', thumbnailError)
          // Continue with original video if thumbnail fails
        }
      }

      // Read the output file
      const videoBuffer = await fs.readFile(finalOutputPath)

      // Cleanup output file
      try {
        await fs.unlink(outputPath)
      } catch {
        // Ignore cleanup errors
      }

      // Send completion event with video data
      await sendEvent('complete', {
        filename: outputFilename,
        size: videoBuffer.length,
        stats: result.stats,
        // Send video as base64 in chunks to avoid memory issues
        videoBase64: videoBuffer.toString('base64'),
      })

      await writer.close()
    } catch (error) {
      console.error('[PrecisionExport Stream] Error:', error)
      try {
        await sendEvent('error', {
          error: error instanceof Error ? error.message : 'Export failed'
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
