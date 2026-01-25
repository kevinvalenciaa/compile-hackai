/**
 * Frame Extraction Utility
 *
 * Extracts evenly-spaced frames from a video for style analysis.
 * Uses FFmpeg WASM to decode video and extract JPEG frames.
 */

import { initFFmpeg } from '@/server/video/ffmpeg'
import { fetchFile } from '@ffmpeg/util'

export interface ExtractedFrame {
  index: number
  timestampMs: number
  imageBase64: string
  width: number
  height: number
}

export interface FrameExtractionOptions {
  /** Number of frames to extract (default: 10) */
  frameCount?: number
  /** Output image quality 1-31, lower is better (default: 5) */
  quality?: number
  /** Maximum width for extracted frames (default: 640) */
  maxWidth?: number
  /** Maximum height for extracted frames (default: 360) */
  maxHeight?: number
}

// TRUE PRECISION MODE: Maximum resolution for pixel-perfect text detection
// We extract at the highest resolution the video supports for true 1:1 cloning
// Quality 1 provides lossless-quality JPEG output
const DEFAULT_OPTIONS: Required<FrameExtractionOptions> = {
  frameCount: 15,
  quality: 1, // Best quality (1-31 scale) - 1 for near-lossless
  maxWidth: 3840, // 4K width for true precision
  maxHeight: 2160, // 4K height for true precision
}

// True precision options for 1:1 style cloning - MAXIMUM QUALITY
export const TRUE_PRECISION_OPTIONS: Required<FrameExtractionOptions> = {
  frameCount: 20,
  quality: 1, // Lossless quality
  maxWidth: 3840, // Full 4K
  maxHeight: 2160,
}

// High precision options for style cloning (legacy compatibility)
export const HIGH_PRECISION_OPTIONS: Required<FrameExtractionOptions> = {
  frameCount: 15,
  quality: 1, // Best quality
  maxWidth: 2560, // 2K for maximum detail
  maxHeight: 1440,
}

/**
 * Extract evenly-spaced frames from a video URL
 *
 * @param videoUrl - URL to the video file
 * @param durationMs - Total duration of the video in milliseconds
 * @param options - Extraction options
 * @returns Array of extracted frames with timestamps and base64 image data
 */
export async function extractFramesFromUrl(
  videoUrl: string,
  durationMs: number,
  options: FrameExtractionOptions = {}
): Promise<ExtractedFrame[]> {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const ff = await initFFmpeg()

  try {
    // Download video file
    const videoData = await fetchFile(videoUrl)
    await ff.writeFile('input.mp4', videoData)

    // Calculate frame timestamps (evenly spaced)
    const frameTimestamps: number[] = []
    const interval = durationMs / (opts.frameCount + 1)

    for (let i = 1; i <= opts.frameCount; i++) {
      frameTimestamps.push(Math.round(interval * i))
    }

    // Extract each frame
    const frames: ExtractedFrame[] = []

    for (let i = 0; i < frameTimestamps.length; i++) {
      const timestampMs = frameTimestamps[i]
      const timestampSec = timestampMs / 1000
      const outputFilename = `frame_${i}.jpg`

      try {
        // Extract single frame at timestamp
        await ff.exec([
          '-ss', timestampSec.toString(),
          '-i', 'input.mp4',
          '-vframes', '1',
          '-vf', `scale='min(${opts.maxWidth},iw)':'min(${opts.maxHeight},ih)':force_original_aspect_ratio=decrease`,
          '-q:v', opts.quality.toString(),
          outputFilename,
        ])

        // Read frame data
        const frameData = await ff.readFile(outputFilename)
        const uint8Array = new Uint8Array(frameData as Uint8Array)

        // Convert to base64
        const base64 = arrayBufferToBase64(uint8Array)

        frames.push({
          index: i,
          timestampMs,
          imageBase64: base64,
          width: opts.maxWidth,
          height: opts.maxHeight,
        })

        // Cleanup frame file
        await ff.deleteFile(outputFilename).catch(() => {})
      } catch (error) {
        console.warn(`Failed to extract frame at ${timestampMs}ms:`, error)
        // Continue with other frames
      }
    }

    // Cleanup input file
    await ff.deleteFile('input.mp4').catch(() => {})

    return frames
  } catch (error) {
    console.error('Frame extraction error:', error)
    throw new Error('Failed to extract frames from video')
  }
}

/**
 * Extract frames from a video Blob (for uploaded files)
 */
export async function extractFramesFromBlob(
  videoBlob: Blob,
  durationMs: number,
  options: FrameExtractionOptions = {}
): Promise<ExtractedFrame[]> {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const ff = await initFFmpeg()

  try {
    // Write blob to FFmpeg virtual filesystem
    const videoData = await fetchFile(videoBlob)
    await ff.writeFile('input.mp4', videoData)

    // Use same extraction logic
    const frameTimestamps: number[] = []
    const interval = durationMs / (opts.frameCount + 1)

    for (let i = 1; i <= opts.frameCount; i++) {
      frameTimestamps.push(Math.round(interval * i))
    }

    const frames: ExtractedFrame[] = []

    for (let i = 0; i < frameTimestamps.length; i++) {
      const timestampMs = frameTimestamps[i]
      const timestampSec = timestampMs / 1000
      const outputFilename = `frame_${i}.jpg`

      try {
        await ff.exec([
          '-ss', timestampSec.toString(),
          '-i', 'input.mp4',
          '-vframes', '1',
          '-vf', `scale='min(${opts.maxWidth},iw)':'min(${opts.maxHeight},ih)':force_original_aspect_ratio=decrease`,
          '-q:v', opts.quality.toString(),
          outputFilename,
        ])

        const frameData = await ff.readFile(outputFilename)
        const uint8Array = new Uint8Array(frameData as Uint8Array)
        const base64 = arrayBufferToBase64(uint8Array)

        frames.push({
          index: i,
          timestampMs,
          imageBase64: base64,
          width: opts.maxWidth,
          height: opts.maxHeight,
        })

        await ff.deleteFile(outputFilename).catch(() => {})
      } catch (error) {
        console.warn(`Failed to extract frame at ${timestampMs}ms:`, error)
      }
    }

    await ff.deleteFile('input.mp4').catch(() => {})

    return frames
  } catch (error) {
    console.error('Frame extraction error:', error)
    throw new Error('Failed to extract frames from video')
  }
}

/**
 * Extract frames at specific timestamps
 *
 * Useful for cut detection verification or specific moment analysis
 */
export async function extractFramesAtTimestamps(
  videoUrl: string,
  timestampsMs: number[],
  options: Omit<FrameExtractionOptions, 'frameCount'> = {}
): Promise<ExtractedFrame[]> {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const ff = await initFFmpeg()

  try {
    const videoData = await fetchFile(videoUrl)
    await ff.writeFile('input.mp4', videoData)

    const frames: ExtractedFrame[] = []

    for (let i = 0; i < timestampsMs.length; i++) {
      const timestampMs = timestampsMs[i]
      const timestampSec = timestampMs / 1000
      const outputFilename = `frame_${i}.jpg`

      try {
        await ff.exec([
          '-ss', timestampSec.toString(),
          '-i', 'input.mp4',
          '-vframes', '1',
          '-vf', `scale='min(${opts.maxWidth},iw)':'min(${opts.maxHeight},ih)':force_original_aspect_ratio=decrease`,
          '-q:v', opts.quality.toString(),
          outputFilename,
        ])

        const frameData = await ff.readFile(outputFilename)
        const uint8Array = new Uint8Array(frameData as Uint8Array)
        const base64 = arrayBufferToBase64(uint8Array)

        frames.push({
          index: i,
          timestampMs,
          imageBase64: base64,
          width: opts.maxWidth,
          height: opts.maxHeight,
        })

        await ff.deleteFile(outputFilename).catch(() => {})
      } catch (error) {
        console.warn(`Failed to extract frame at ${timestampMs}ms:`, error)
      }
    }

    await ff.deleteFile('input.mp4').catch(() => {})

    return frames
  } catch (error) {
    console.error('Frame extraction error:', error)
    throw new Error('Failed to extract frames at timestamps')
  }
}

/**
 * Get video duration from URL
 * Returns duration in milliseconds
 */
export async function getVideoDuration(videoUrl: string): Promise<number> {
  const ff = await initFFmpeg()

  try {
    const videoData = await fetchFile(videoUrl)
    await ff.writeFile('input.mp4', videoData)

    // FFprobe-like command to get duration
    // Unfortunately FFmpeg WASM doesn't have ffprobe, so we use a workaround
    // We'll extract one frame and read the duration from logs

    let durationSec = 0

    // Temporary override of log handler to capture duration
    const originalLog = console.log
    const logs: string[] = []

    console.log = (...args) => {
      logs.push(args.join(' '))
      originalLog(...args)
    }

    try {
      await ff.exec([
        '-i', 'input.mp4',
        '-f', 'null',
        '-t', '0.001',  // Process minimal amount
        '-',
      ])
    } catch {
      // Expected to fail, but we got the logs
    }

    console.log = originalLog

    // Parse duration from logs
    // Format: "Duration: 00:00:25.50"
    const durationMatch = logs.join('\n').match(/Duration:\s*(\d+):(\d+):(\d+\.?\d*)/i)

    if (durationMatch) {
      const hours = parseInt(durationMatch[1], 10)
      const minutes = parseInt(durationMatch[2], 10)
      const seconds = parseFloat(durationMatch[3])
      durationSec = hours * 3600 + minutes * 60 + seconds
    }

    await ff.deleteFile('input.mp4').catch(() => {})

    return Math.round(durationSec * 1000)
  } catch (error) {
    console.error('Duration extraction error:', error)
    throw new Error('Failed to get video duration')
  }
}

/**
 * Get video duration from Blob
 * Returns duration in milliseconds
 */
export async function getVideoDurationFromBlob(videoBlob: Blob): Promise<number> {
  const ff = await initFFmpeg()

  try {
    const videoData = await fetchFile(videoBlob)
    await ff.writeFile('input.mp4', videoData)

    let durationSec = 0

    // Temporary override of log handler to capture duration
    const originalLog = console.log
    const logs: string[] = []

    console.log = (...args) => {
      logs.push(args.join(' '))
      originalLog(...args)
    }

    try {
      await ff.exec([
        '-i', 'input.mp4',
        '-f', 'null',
        '-t', '0.001',
        '-',
      ])
    } catch {
      // Expected to fail, but we got the logs
    }

    console.log = originalLog

    // Parse duration from logs
    const durationMatch = logs.join('\n').match(/Duration:\s*(\d+):(\d+):(\d+\.?\d*)/i)

    if (durationMatch) {
      const hours = parseInt(durationMatch[1], 10)
      const minutes = parseInt(durationMatch[2], 10)
      const seconds = parseFloat(durationMatch[3])
      durationSec = hours * 3600 + minutes * 60 + seconds
    }

    await ff.deleteFile('input.mp4').catch(() => {})

    return Math.round(durationSec * 1000)
  } catch (error) {
    console.error('Duration extraction error:', error)
    throw new Error('Failed to get video duration from blob')
  }
}

/**
 * Convert Uint8Array to base64 string
 */
function arrayBufferToBase64(buffer: Uint8Array): string {
  let binary = ''
  const len = buffer.byteLength

  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(buffer[i])
  }

  return btoa(binary)
}

/**
 * Convert base64 string to data URL
 */
export function base64ToDataUrl(base64: string, mimeType: string = 'image/jpeg'): string {
  return `data:${mimeType};base64,${base64}`
}
