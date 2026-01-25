/**
 * Eye Detection Service
 *
 * Uses Python + OpenCV to find frames where the subject's eyes are open.
 * This ensures better thumbnails by avoiding blinks.
 */

import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs'
import os from 'os'

interface EyeDetectionResult {
  timestamp_ms: number
  has_open_eyes: boolean
  num_eyes_detected: number
  frame_number: number
  image_base64: string
  frames_checked: number
}

/**
 * Find the best frame for a thumbnail by detecting open eyes
 */
export async function findBestFrameWithOpenEyes(
  videoPath: string,
  options: {
    startMs?: number
    maxFrames?: number
    intervalMs?: number
  } = {}
): Promise<EyeDetectionResult | null> {
  const { startMs = 500, maxFrames = 50, intervalMs = 200 } = options

  const scriptPath = path.join(process.cwd(), 'scripts', 'find_open_eyes_frame.py')

  // Check if script exists
  if (!fs.existsSync(scriptPath)) {
    console.warn('[EyeDetection] Python script not found at', scriptPath)
    return null
  }

  return new Promise((resolve) => {
    const args = [
      scriptPath,
      videoPath,
      '--start', startMs.toString(),
      '--max-frames', maxFrames.toString(),
      '--interval', intervalMs.toString()
    ]

    console.log('[EyeDetection] Running eye detection on video...')

    const python = spawn('python3', args)

    let stdout = ''
    let stderr = ''

    python.stdout.on('data', (data) => {
      stdout += data.toString()
    })

    python.stderr.on('data', (data) => {
      stderr += data.toString()
      // Log progress (stderr is used for progress messages)
      const lines = data.toString().trim().split('\n')
      for (const line of lines) {
        if (line.includes('Found good frame') || line.includes('Video:')) {
          console.log('[EyeDetection]', line)
        }
      }
    })

    python.on('close', (code) => {
      if (code === 0 && stdout) {
        try {
          const result = JSON.parse(stdout) as EyeDetectionResult
          console.log(`[EyeDetection] Found frame at ${result.timestamp_ms}ms (eyes_open: ${result.has_open_eyes})`)
          resolve(result)
        } catch (e) {
          console.error('[EyeDetection] Failed to parse result:', e)
          resolve(null)
        }
      } else {
        if (stderr) {
          console.warn('[EyeDetection] Script output:', stderr)
        }
        resolve(null)
      }
    })

    python.on('error', (err) => {
      console.error('[EyeDetection] Failed to run Python script:', err.message)
      resolve(null)
    })
  })
}

/**
 * Find best frame from a video URL by downloading first
 */
export async function findBestFrameFromUrl(
  videoUrl: string,
  options: {
    startMs?: number
    maxFrames?: number
    intervalMs?: number
  } = {}
): Promise<EyeDetectionResult | null> {
  // Download video to temp file
  const tempDir = os.tmpdir()
  const tempFile = path.join(tempDir, `video_${Date.now()}.mp4`)

  try {
    console.log('[EyeDetection] Downloading video for eye detection...')

    const response = await fetch(videoUrl)
    if (!response.ok) {
      throw new Error(`Failed to download video: ${response.status}`)
    }

    const buffer = await response.arrayBuffer()
    fs.writeFileSync(tempFile, Buffer.from(buffer))

    console.log('[EyeDetection] Video downloaded, analyzing frames...')

    const result = await findBestFrameWithOpenEyes(tempFile, options)

    return result
  } catch (error) {
    console.error('[EyeDetection] Error:', error)
    return null
  } finally {
    // Clean up temp file
    if (fs.existsSync(tempFile)) {
      fs.unlinkSync(tempFile)
    }
  }
}
