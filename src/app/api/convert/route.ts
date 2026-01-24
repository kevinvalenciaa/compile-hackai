import { NextRequest, NextResponse } from 'next/server'
import { writeFile, readFile, unlink, mkdir, access, constants } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { nanoid } from 'nanoid'
import { spawn } from 'child_process'

// Find FFmpeg executable path
async function findFFmpeg(): Promise<string> {
  const paths = [
    '/opt/homebrew/bin/ffmpeg',  // macOS Apple Silicon (Homebrew)
    '/usr/local/bin/ffmpeg',     // macOS Intel (Homebrew)
    '/usr/bin/ffmpeg',           // Linux
  ]
  
  for (const path of paths) {
    try {
      await access(path, constants.X_OK)
      return path
    } catch {
      continue
    }
  }
  
  // Fall back to PATH
  return 'ffmpeg'
}

// Route segment config for large file uploads
export const maxDuration = 300 // 5 minutes timeout
export const dynamic = 'force-dynamic'

// Disable body size limit for video uploads (Next.js App Router)
export const fetchCache = 'force-no-store'

// File extensions that need transcoding for browser playback
const NEEDS_TRANSCODING = ['mov', 'mkv', 'avi', 'wmv', 'flv', 'm4v', 'hevc', 'h265', 'webm']

/**
 * POST /api/convert
 * Converts a video file to MP4 (H.264/AAC) for browser playback
 * 
 * Accepts: Raw binary video data with headers:
 *   - X-File-Name: Original filename
 *   - Content-Type: video/* 
 * Returns: The converted MP4 file as a blob
 */
export async function POST(request: NextRequest) {
  const startTime = Date.now()
  let inputPath = ''
  let outputPath = ''
  
  try {
    // Get filename from header
    const fileName = request.headers.get('X-File-Name') || 'video.mov'
    const extension = fileName.toLowerCase().split('.').pop() || 'mov'
    
    console.log('[Convert API] Received request for:', fileName)

    // Check if conversion is needed
    if (!NEEDS_TRANSCODING.includes(extension)) {
      console.log('[Convert API] File does not need conversion:', extension)
      // Return the original file
      const buffer = Buffer.from(await request.arrayBuffer())
      return new NextResponse(buffer, {
        headers: {
          'Content-Type': 'video/mp4',
        },
      })
    }

    // Read the raw body - stream to file to handle large files
    console.log('[Convert API] Reading request body...')
    
    const body = request.body
    if (!body) {
      return NextResponse.json(
        { error: 'Empty request body' },
        { status: 400 }
      )
    }

    // Create temp directory first
    const tempDir = join(tmpdir(), 'compile-convert')
    await mkdir(tempDir, { recursive: true })

    const fileId = nanoid()
    inputPath = join(tempDir, `input-${fileId}.${extension}`)
    outputPath = join(tempDir, `output-${fileId}.mp4`)

    // Stream body directly to file
    const reader = body.getReader()
    const chunks: Uint8Array[] = []
    let totalSize = 0

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        chunks.push(value)
        totalSize += value.length
      }
    }

    const buffer = Buffer.concat(chunks.map(chunk => Buffer.from(chunk)))
    console.log('[Convert API] Received file size:', buffer.length, 'bytes')

    if (buffer.length === 0) {
      return NextResponse.json(
        { error: 'Empty file received' },
        { status: 400 }
      )
    }

    // Write input file
    await writeFile(inputPath, buffer)
    console.log('[Convert API] Input file written:', inputPath)

    // Run FFmpeg conversion using spawn (safer argument handling)
    console.log('[Convert API] Starting FFmpeg conversion...')
    
    // Find FFmpeg executable
    const ffmpegPath = await findFFmpeg()
    console.log('[Convert API] Using FFmpeg at:', ffmpegPath)
    
    const ffmpegArgs = [
      '-i', inputPath,
      '-c:v', 'libx264',           // H.264 video codec
      '-preset', 'fast',           // Good balance of speed/quality
      '-crf', '23',                // Quality (lower = better)
      '-c:a', 'aac',               // AAC audio codec
      '-b:a', '128k',              // Audio bitrate
      '-movflags', '+faststart',   // Optimize for web streaming
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', // Ensure even dimensions
      '-pix_fmt', 'yuv420p',       // Ensure compatibility with all players
      '-y',                        // Overwrite output
      outputPath
    ]

    console.log('[Convert API] FFmpeg args:', ffmpegArgs.join(' '))

    try {
      await new Promise<void>((resolve, reject) => {
        const ffmpeg = spawn(ffmpegPath, ffmpegArgs)
        
        let stderrOutput = ''
        
        ffmpeg.stderr.on('data', (data) => {
          const output = data.toString()
          stderrOutput += output
          // Log progress lines that contain time= or frame=
          if (output.includes('time=') || output.includes('frame=')) {
            console.log('[Convert API] FFmpeg progress:', output.trim().slice(-100))
          }
        })
        
        ffmpeg.on('error', (err) => {
          if (err.message.includes('ENOENT')) {
            reject(new Error('FFmpeg not installed. Run: brew install ffmpeg'))
          } else {
            reject(new Error(`FFmpeg spawn error: ${err.message}`))
          }
        })
        
        ffmpeg.on('close', (code) => {
          if (code === 0) {
            console.log('[Convert API] FFmpeg completed successfully')
            resolve()
          } else {
            console.error('[Convert API] FFmpeg failed with code:', code)
            console.error('[Convert API] FFmpeg stderr:', stderrOutput.slice(-1000))
            reject(new Error(`FFmpeg exited with code ${code}: ${stderrOutput.slice(-500)}`))
          }
        })
      })
    } catch (ffmpegError: unknown) {
      const error = ffmpegError as Error
      console.error('[Convert API] FFmpeg error:', error.message)
      // Clean up
      await unlink(inputPath).catch(() => {})
      return NextResponse.json(
        { error: error.message.includes('not installed') ? error.message : 'FFmpeg conversion failed', details: error.message },
        { status: 500 }
      )
    }

    console.log('[Convert API] FFmpeg conversion complete')

    // Read the converted file
    const convertedBuffer = await readFile(outputPath)
    console.log('[Convert API] Converted file size:', convertedBuffer.length, 'bytes')

    // Clean up temp files
    await unlink(inputPath).catch(() => {})
    await unlink(outputPath).catch(() => {})

    const duration = Date.now() - startTime
    console.log(`[Convert API] Complete in ${duration}ms`)

    // Return the converted file
    return new NextResponse(convertedBuffer, {
      headers: {
        'Content-Type': 'video/mp4',
        'X-Conversion-Time': duration.toString(),
      },
    })
  } catch (error) {
    console.error('[Convert API] Error:', error)
    
    // Clean up on error
    if (inputPath) await unlink(inputPath).catch(() => {})
    if (outputPath) await unlink(outputPath).catch(() => {})
    
    return NextResponse.json(
      { 
        error: 'Failed to convert video',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  }
}
