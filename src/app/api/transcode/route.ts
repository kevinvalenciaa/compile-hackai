import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/database/server'
import { writeFile, unlink, mkdir } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { nanoid } from 'nanoid'
import ffmpeg from 'fluent-ffmpeg'
import ffmpegPath from 'ffmpeg-static'

// Set FFmpeg path from ffmpeg-static
if (ffmpegPath) {
  ffmpeg.setFfmpegPath(ffmpegPath)
}

// File extensions that need transcoding
const TRANSCODE_EXTENSIONS = ['mov', 'mkv', 'avi', 'wmv', 'flv', 'm4v', 'hevc', 'h265', 'webm']

/**
 * Check if a file needs transcoding based on extension
 */
function needsTranscoding(filePath: string): boolean {
  const extension = filePath.toLowerCase().split('.').pop() || ''
  return TRANSCODE_EXTENSIONS.includes(extension)
}

/**
 * POST /api/transcode
 * Transcodes a video file to H.264/MP4 format server-side
 * 
 * Body: { clipId: string }
 */
export async function POST(request: NextRequest) {
  const startTime = Date.now()
  
  try {
    const body = await request.json()
    const { clipId } = body

    if (!clipId) {
      return NextResponse.json(
        { error: 'clipId is required' },
        { status: 400 }
      )
    }

    console.log('[Transcode API] Starting transcode for clip:', clipId)

    const supabase = await createClient()

    // Get the clip from database
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: clip, error: clipError } = await (supabase as any)
      .from('clips')
      .select('*')
      .eq('id', clipId)
      .single()

    if (clipError || !clip) {
      console.error('[Transcode API] Clip not found:', clipError)
      return NextResponse.json(
        { error: 'Clip not found' },
        { status: 404 }
      )
    }

    // Check if transcoding is needed
    if (!needsTranscoding(clip.file_path)) {
      console.log('[Transcode API] File does not need transcoding:', clip.file_path)
      return NextResponse.json({
        success: true,
        message: 'File does not need transcoding',
        clip,
      })
    }

    console.log('[Transcode API] Downloading video from storage:', clip.file_path)

    // Download the video from Supabase storage
    const { data: fileData, error: downloadError } = await supabase.storage
      .from('videos')
      .download(clip.file_path)

    if (downloadError || !fileData) {
      console.error('[Transcode API] Failed to download video:', downloadError)
      return NextResponse.json(
        { error: 'Failed to download video from storage' },
        { status: 500 }
      )
    }

    // Create temp directory for processing
    const tempDir = join(tmpdir(), 'compile-transcode')
    await mkdir(tempDir, { recursive: true })

    const inputExt = clip.file_path.split('.').pop() || 'mov'
    const inputPath = join(tempDir, `input-${nanoid()}.${inputExt}`)
    const outputPath = join(tempDir, `output-${nanoid()}.mp4`)

    // Write input file to temp directory
    const buffer = Buffer.from(await fileData.arrayBuffer())
    await writeFile(inputPath, buffer)
    
    console.log('[Transcode API] Input file written:', inputPath, 'size:', buffer.length)

    // Transcode using FFmpeg
    console.log('[Transcode API] Starting FFmpeg transcode...')
    
    await new Promise<void>((resolve, reject) => {
      ffmpeg(inputPath)
        .outputOptions([
          '-c:v libx264',           // H.264 video codec
          '-preset fast',           // Good balance of speed/quality
          '-crf 23',                // Quality (lower = better, 23 is default)
          '-c:a aac',               // AAC audio codec
          '-b:a 128k',              // Audio bitrate
          '-movflags +faststart',   // Optimize for web streaming
          '-vf scale=trunc(iw/2)*2:trunc(ih/2)*2', // Ensure even dimensions
        ])
        .output(outputPath)
        .on('start', (cmd) => {
          console.log('[Transcode API] FFmpeg command:', cmd)
        })
        .on('progress', (progress) => {
          if (progress.percent) {
            console.log('[Transcode API] Progress:', Math.round(progress.percent), '%')
          }
        })
        .on('end', () => {
          console.log('[Transcode API] FFmpeg transcode complete')
          resolve()
        })
        .on('error', (err) => {
          console.error('[Transcode API] FFmpeg error:', err.message)
          reject(err)
        })
        .run()
    })

    // Read the transcoded file
    const { readFile } = await import('fs/promises')
    const transcodedBuffer = await readFile(outputPath)
    
    console.log('[Transcode API] Transcoded file size:', transcodedBuffer.length)

    // Generate new file path with .mp4 extension
    const pathParts = clip.file_path.split('/')
    const oldFilename = pathParts.pop() || ''
    const newFilename = oldFilename.replace(/\.[^/.]+$/, '') + '-transcoded.mp4'
    const newFilePath = [...pathParts, newFilename].join('/')

    console.log('[Transcode API] Uploading transcoded file:', newFilePath)

    // Upload transcoded file to Supabase
    const { error: uploadError } = await supabase.storage
      .from('videos')
      .upload(newFilePath, transcodedBuffer, {
        contentType: 'video/mp4',
        upsert: false,
      })

    if (uploadError) {
      console.error('[Transcode API] Failed to upload transcoded video:', uploadError)
      // Clean up temp files
      await unlink(inputPath).catch(() => {})
      await unlink(outputPath).catch(() => {})
      return NextResponse.json(
        { error: 'Failed to upload transcoded video' },
        { status: 500 }
      )
    }

    // Delete the original file from storage
    console.log('[Transcode API] Deleting original file:', clip.file_path)
    await supabase.storage
      .from('videos')
      .remove([clip.file_path])
      .catch((err) => {
        console.warn('[Transcode API] Failed to delete original file:', err)
      })

    // Update the clip record with new file path
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: updatedClip, error: updateError } = await (supabase as any)
      .from('clips')
      .update({
        file_path: newFilePath,
        // Keep original file_name for display
      })
      .eq('id', clipId)
      .select()
      .single()

    if (updateError) {
      console.error('[Transcode API] Failed to update clip record:', updateError)
      return NextResponse.json(
        { error: 'Failed to update clip record' },
        { status: 500 }
      )
    }

    // Clean up temp files
    await unlink(inputPath).catch(() => {})
    await unlink(outputPath).catch(() => {})

    const duration = Date.now() - startTime
    console.log(`[Transcode API] Complete in ${duration}ms`)

    return NextResponse.json({
      success: true,
      message: 'Video transcoded successfully',
      clip: updatedClip,
      originalPath: clip.file_path,
      newPath: newFilePath,
      duration,
    })
  } catch (error) {
    console.error('[Transcode API] Error:', error)
    return NextResponse.json(
      { 
        error: 'Failed to transcode video',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  }
}
