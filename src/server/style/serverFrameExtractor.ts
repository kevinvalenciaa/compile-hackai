/**
 * Server-side Frame Extraction Utility
 *
 * Extracts frames from video files using native FFmpeg (fluent-ffmpeg)
 * for server-side processing. This is used when processing uploaded files
 * on the server, as opposed to the client-side FFmpeg WASM version.
 */

import { writeFile, unlink, mkdir, readFile } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { nanoid } from 'nanoid'
import { execSync } from 'child_process'
import ffmpeg from 'fluent-ffmpeg'
import ffmpegStaticPath from 'ffmpeg-static'

// Try to find a working FFmpeg path
function findFFmpegPath(): string | null {
  // Common FFmpeg locations - check these first for production environments
  // since ffmpeg-static may not work in all deployment environments
  const commonPaths = [
    '/usr/bin/ffmpeg',           // Standard Linux location (Docker/Railway/production)
    '/usr/local/bin/ffmpeg',     // Homebrew on Intel Mac, some Linux
    '/opt/homebrew/bin/ffmpeg',  // Homebrew on Apple Silicon Mac
    '/nix/var/nix/profiles/default/bin/ffmpeg', // Railway Nixpacks
    '/root/.nix-profile/bin/ffmpeg',            // Railway Nixpacks alternative
    '/app/.apt/usr/bin/ffmpeg',  // Heroku
    '/var/task/ffmpeg',          // AWS Lambda
  ]

  // Try common paths first (most reliable for production)
  for (const path of commonPaths) {
    try {
      execSync(`"${path}" -version`, { stdio: 'ignore' })
      console.log('[ServerFrameExtractor] Found FFmpeg at common path:', path)
      return path
    } catch {
      // Continue to next path
    }
  }

  // Try system FFmpeg using command -v (more portable than 'which')
  try {
    const systemPath = execSync('command -v ffmpeg 2>/dev/null || which ffmpeg 2>/dev/null', {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'ignore']
    }).trim()
    if (systemPath) {
      execSync(`"${systemPath}" -version`, { stdio: 'ignore' })
      console.log('[ServerFrameExtractor] Found FFmpeg via PATH:', systemPath)
      return systemPath
    }
  } catch {
    console.warn('[ServerFrameExtractor] System FFmpeg not found in PATH')
  }

  // Try ffmpeg-static as last resort (may not work in all environments)
  if (ffmpegStaticPath) {
    try {
      // Verify the binary exists and is executable
      execSync(`"${ffmpegStaticPath}" -version`, { stdio: 'ignore' })
      console.log('[ServerFrameExtractor] Using ffmpeg-static:', ffmpegStaticPath)
      return ffmpegStaticPath
    } catch (e) {
      console.warn('[ServerFrameExtractor] ffmpeg-static binary not accessible:', ffmpegStaticPath)
    }
  }

  return null
}

// Set FFmpeg path at module load time
let ffmpegPath = findFFmpegPath()

// If no FFmpeg found, set a placeholder and try to find it lazily on first use
if (ffmpegPath) {
  console.log('[ServerFrameExtractor] Using FFmpeg at:', ffmpegPath)
  ffmpeg.setFfmpegPath(ffmpegPath)
} else {
  console.error('[ServerFrameExtractor] WARNING: No FFmpeg binary found at startup!')
  console.error('[ServerFrameExtractor] Frame extraction will fail until FFmpeg is available.')
  console.error('[ServerFrameExtractor] Install FFmpeg: apt-get install ffmpeg (Linux) or brew install ffmpeg (Mac)')
}

// Helper to ensure FFmpeg is available before operations
function ensureFFmpegAvailable(): void {
  if (ffmpegPath) return

  // Try to find FFmpeg again (it might have been installed after startup)
  ffmpegPath = findFFmpegPath()
  if (ffmpegPath) {
    console.log('[ServerFrameExtractor] FFmpeg found on retry:', ffmpegPath)
    ffmpeg.setFfmpegPath(ffmpegPath)
  } else {
    throw new Error(
      'FFmpeg is not installed or not accessible. ' +
      'For Railway: Add a nixpacks.toml with [phases.setup] aptPkgs = ["ffmpeg"]. ' +
      'For Docker: RUN apt-get update && apt-get install -y ffmpeg. ' +
      'For Mac: brew install ffmpeg'
    )
  }
}

export interface ExtractedFrame {
  index: number
  timestampMs: number
  imageBase64: string
  width: number
  height: number
}

export interface FrameExtractionOptions {
  frameCount?: number
  quality?: number
  maxWidth?: number
  maxHeight?: number
}

// FIXED: Higher resolution defaults for better accuracy
// 1280x720 provides much better detail for font/stroke/shadow detection
const DEFAULT_OPTIONS: Required<FrameExtractionOptions> = {
  frameCount: 10,
  quality: 2,  // Lower number = better quality (1-31 scale, 2 = high quality)
  maxWidth: 1280,
  maxHeight: 720,
}

/**
 * Get video duration from a file buffer
 */
export async function getVideoDurationFromBuffer(buffer: Buffer): Promise<number> {
  ensureFFmpegAvailable()

  const tempDir = join(tmpdir(), 'compile-style-analysis')
  await mkdir(tempDir, { recursive: true })

  const inputPath = join(tempDir, `input-${nanoid()}.mp4`)

  try {
    await writeFile(inputPath, buffer)

    return new Promise<number>((resolve, reject) => {
      ffmpeg.ffprobe(inputPath, (err, metadata) => {
        if (err) {
          reject(err)
          return
        }

        const durationSec = metadata.format.duration || 30
        resolve(Math.round(durationSec * 1000))
      })
    })
  } finally {
    await unlink(inputPath).catch(() => {})
  }
}

/**
 * Extract frames from a video buffer (server-side)
 */
export async function extractFramesFromBuffer(
  buffer: Buffer,
  durationMs: number,
  options: FrameExtractionOptions = {}
): Promise<ExtractedFrame[]> {
  ensureFFmpegAvailable()

  const opts = { ...DEFAULT_OPTIONS, ...options }

  const tempDir = join(tmpdir(), 'compile-style-analysis')
  await mkdir(tempDir, { recursive: true })

  const sessionId = nanoid()
  const inputPath = join(tempDir, `input-${sessionId}.mp4`)
  const outputPattern = join(tempDir, `frame-${sessionId}-%03d.jpg`)

  try {
    // Write input buffer to temp file
    await writeFile(inputPath, buffer)

    // Calculate frame timestamps (evenly spaced)
    const interval = durationMs / (opts.frameCount + 1)
    const frameTimestamps: number[] = []

    for (let i = 1; i <= opts.frameCount; i++) {
      frameTimestamps.push(Math.round(interval * i))
    }

    // Extract frames using FFmpeg
    // Using fps filter to get evenly distributed frames
    const fps = opts.frameCount / (durationMs / 1000)

    await new Promise<void>((resolve, reject) => {
      ffmpeg(inputPath)
        .outputOptions([
          `-vf fps=${fps.toFixed(4)},scale='min(${opts.maxWidth},iw)':'min(${opts.maxHeight},ih)':force_original_aspect_ratio=decrease`,
          `-q:v ${opts.quality}`,
          '-frames:v', opts.frameCount.toString(),
        ])
        .output(outputPattern)
        .on('end', () => resolve())
        .on('error', (err) => reject(err))
        .run()
    })

    // Read extracted frames
    const frames: ExtractedFrame[] = []

    for (let i = 0; i < opts.frameCount; i++) {
      const frameNumber = String(i + 1).padStart(3, '0')
      const framePath = join(tempDir, `frame-${sessionId}-${frameNumber}.jpg`)

      try {
        const frameData = await readFile(framePath)
        const base64 = frameData.toString('base64')

        frames.push({
          index: i,
          timestampMs: frameTimestamps[i] || Math.round((i + 1) * interval),
          imageBase64: base64,
          width: opts.maxWidth,
          height: opts.maxHeight,
        })

        // Clean up frame file
        await unlink(framePath).catch(() => {})
      } catch {
        // Frame might not exist if video is shorter than expected
        console.warn(`Frame ${i} not found, skipping`)
      }
    }

    return frames
  } finally {
    // Clean up input file
    await unlink(inputPath).catch(() => {})
  }
}

/**
 * Extract frames from a Blob (server-side)
 */
export async function extractFramesFromBlobServer(
  blob: Blob,
  durationMs: number,
  options: FrameExtractionOptions = {}
): Promise<ExtractedFrame[]> {
  const arrayBuffer = await blob.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)
  return extractFramesFromBuffer(buffer, durationMs, options)
}

/**
 * Get video duration from a Blob (server-side)
 */
export async function getVideoDurationFromBlobServer(blob: Blob): Promise<number> {
  const arrayBuffer = await blob.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)
  return getVideoDurationFromBuffer(buffer)
}

/**
 * Extract a single frame from a video URL (server-side)
 * Used for thumbnail generation and similar server-side tasks
 */
export async function extractFrameFromUrl(
  videoUrl: string,
  timestampMs: number = 0,
  options: Omit<FrameExtractionOptions, 'frameCount'> = {}
): Promise<ExtractedFrame> {
  ensureFFmpegAvailable()

  const opts = {
    quality: options.quality ?? 2,
    maxWidth: options.maxWidth ?? 1080,
    maxHeight: options.maxHeight ?? 1920,
  }

  const tempDir = join(tmpdir(), 'compile-thumbnail')
  await mkdir(tempDir, { recursive: true })

  const sessionId = nanoid()
  const inputPath = join(tempDir, `input-${sessionId}.mp4`)
  const outputPath = join(tempDir, `frame-${sessionId}.jpg`)

  try {
    console.log('[ServerFrameExtractor] Downloading video from URL...')
    
    // Download video to temp file
    const response = await fetch(videoUrl)
    if (!response.ok) {
      throw new Error(`Failed to download video: ${response.status}`)
    }
    
    const arrayBuffer = await response.arrayBuffer()
    await writeFile(inputPath, Buffer.from(arrayBuffer))
    
    console.log('[ServerFrameExtractor] Video downloaded, extracting frame...')

    // Get video duration if timestamp is 0 (extract first frame that's not black)
    let seekTime = timestampMs / 1000
    if (seekTime === 0) {
      // Seek to 0.5 seconds to avoid potential black frames at start
      seekTime = 0.5
    }

    // Extract single frame at timestamp
    await new Promise<void>((resolve, reject) => {
      ffmpeg(inputPath)
        .seekInput(seekTime)
        .outputOptions([
          `-vf scale='min(${opts.maxWidth},iw)':'min(${opts.maxHeight},ih)':force_original_aspect_ratio=decrease`,
          `-q:v ${opts.quality}`,
          '-frames:v', '1',
        ])
        .output(outputPath)
        .on('end', () => resolve())
        .on('error', (err) => reject(err))
        .run()
    })

    // Read extracted frame
    const frameData = await readFile(outputPath)
    const base64 = frameData.toString('base64')

    console.log('[ServerFrameExtractor] Frame extracted successfully')

    return {
      index: 0,
      timestampMs: Math.round(seekTime * 1000),
      imageBase64: base64,
      width: opts.maxWidth,
      height: opts.maxHeight,
    }
  } finally {
    // Clean up temp files
    await unlink(inputPath).catch(() => {})
    await unlink(outputPath).catch(() => {})
  }
}
