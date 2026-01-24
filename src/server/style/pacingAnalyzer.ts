/**
 * Pacing Analyzer
 *
 * Analyzes video frames to detect scene cuts and calculate pacing metrics.
 * Uses frame difference comparison to identify cut points.
 */

import type { PacingProfile, RhythmPattern } from '@/shared/types/style'
import type { ExtractedFrame } from './frameExtractor'

/**
 * Detected scene cut
 */
interface DetectedCut {
  timestampMs: number
  confidence: number  // 0-1 how confident we are this is a cut
  frameDifference: number  // Raw difference value
}

/**
 * Calculate difference between two frames
 * Returns a value 0-1 where higher means more different
 */
function calculateFrameDifference(frame1Base64: string, frame2Base64: string): number {
  // Simple approach: compare base64 strings at regular intervals
  // More sophisticated would decode and compare pixels

  const minLength = Math.min(frame1Base64.length, frame2Base64.length)

  // Skip first 100 characters (often similar JPEG headers)
  const startPos = Math.min(100, minLength)
  const sampleSize = Math.min(1000, minLength - startPos)

  if (sampleSize <= 0) return 0

  let differences = 0

  for (let i = 0; i < sampleSize; i++) {
    const pos = startPos + Math.floor((i / sampleSize) * (minLength - startPos))
    if (frame1Base64[pos] !== frame2Base64[pos]) {
      differences++
    }
  }

  return differences / sampleSize
}

/**
 * Detect cuts between sequential frames
 * A "cut" is detected when frame difference exceeds threshold
 *
 * @param frames - Sequential video frames
 * @param threshold - Difference threshold for cut detection (default 0.3)
 * @returns Array of detected cuts
 */
export function detectCuts(
  frames: ExtractedFrame[],
  threshold: number = 0.3
): DetectedCut[] {
  if (frames.length < 2) return []

  const cuts: DetectedCut[] = []

  for (let i = 1; i < frames.length; i++) {
    const prevFrame = frames[i - 1]
    const currFrame = frames[i]

    const difference = calculateFrameDifference(
      prevFrame.imageBase64,
      currFrame.imageBase64
    )

    if (difference >= threshold) {
      // Calculate timestamp as midpoint between frames
      const cutTimestamp = Math.round(
        (prevFrame.timestampMs + currFrame.timestampMs) / 2
      )

      cuts.push({
        timestampMs: cutTimestamp,
        confidence: Math.min(1, difference / threshold),
        frameDifference: difference,
      })
    }
  }

  return cuts
}

/**
 * Calculate shot lengths from detected cuts
 *
 * @param cuts - Detected cut points
 * @param videoDurationMs - Total video duration
 * @returns Array of shot lengths in milliseconds
 */
function calculateShotLengths(
  cuts: DetectedCut[],
  videoDurationMs: number
): number[] {
  if (cuts.length === 0) {
    // No cuts detected - entire video is one shot
    return [videoDurationMs]
  }

  const lengths: number[] = []

  // First shot: from start to first cut
  if (cuts[0].timestampMs > 0) {
    lengths.push(cuts[0].timestampMs)
  }

  // Middle shots: between consecutive cuts
  for (let i = 1; i < cuts.length; i++) {
    const length = cuts[i].timestampMs - cuts[i - 1].timestampMs
    if (length > 0) {
      lengths.push(length)
    }
  }

  // Last shot: from last cut to end
  const lastCutTime = cuts[cuts.length - 1].timestampMs
  if (lastCutTime < videoDurationMs) {
    lengths.push(videoDurationMs - lastCutTime)
  }

  return lengths
}

/**
 * Calculate rhythm pattern from shot lengths
 * Groups similar shot lengths into buckets
 */
function calculateRhythmPattern(shotLengths: number[]): RhythmPattern[] {
  if (shotLengths.length === 0) return []

  // Define buckets for shot lengths (in ms)
  const buckets = [
    { min: 0, max: 500, label: 500 },           // Very fast (< 0.5s)
    { min: 500, max: 1000, label: 800 },        // Fast (0.5-1s)
    { min: 1000, max: 2000, label: 1500 },      // Medium (1-2s)
    { min: 2000, max: 4000, label: 3000 },      // Slow (2-4s)
    { min: 4000, max: Infinity, label: 5000 },  // Very slow (4s+)
  ]

  const bucketCounts = new Map<number, number>()

  // Count shots in each bucket
  for (const length of shotLengths) {
    for (const bucket of buckets) {
      if (length >= bucket.min && length < bucket.max) {
        bucketCounts.set(
          bucket.label,
          (bucketCounts.get(bucket.label) || 0) + 1
        )
        break
      }
    }
  }

  // Convert to rhythm pattern
  const totalShots = shotLengths.length
  const pattern: RhythmPattern[] = []

  for (const [durationMs, count] of bucketCounts) {
    if (count > 0) {
      pattern.push({
        durationMs,
        frequency: count / totalShots,
      })
    }
  }

  // Sort by frequency (most common first)
  pattern.sort((a, b) => b.frequency - a.frequency)

  return pattern
}

/**
 * Analyze video pacing from extracted frames
 *
 * @param frames - Sequential frames from the video
 * @param videoDurationMs - Total video duration in milliseconds
 * @param cutThreshold - Threshold for cut detection (0.2-0.5 recommended)
 * @returns PacingProfile with pacing metrics
 */
export async function analyzePacing(
  frames: ExtractedFrame[],
  videoDurationMs: number,
  cutThreshold: number = 0.3
): Promise<PacingProfile> {
  // Detect cuts
  const cuts = detectCuts(frames, cutThreshold)

  // Calculate shot lengths
  const shotLengths = calculateShotLengths(cuts, videoDurationMs)

  // Calculate average shot length
  const averageCutLengthMs = shotLengths.length > 0
    ? Math.round(shotLengths.reduce((a, b) => a + b, 0) / shotLengths.length)
    : videoDurationMs

  // Calculate cuts per minute
  const durationMinutes = videoDurationMs / 60000
  const cutsPerMinute = durationMinutes > 0
    ? Math.round(cuts.length / durationMinutes)
    : 0

  // Calculate rhythm pattern
  const rhythmPattern = calculateRhythmPattern(shotLengths)

  return {
    averageCutLengthMs,
    cutsPerMinute,
    rhythmPattern,
  }
}

/**
 * Classify pacing style based on metrics
 */
export function classifyPacingStyle(profile: PacingProfile): string {
  const { cutsPerMinute, averageCutLengthMs } = profile

  if (cutsPerMinute >= 40 || averageCutLengthMs <= 1500) {
    return 'high-energy'  // Fast paced, TikTok-style
  } else if (cutsPerMinute >= 20 || averageCutLengthMs <= 3000) {
    return 'dynamic'      // Medium-fast, YouTube-style
  } else if (cutsPerMinute >= 10 || averageCutLengthMs <= 6000) {
    return 'moderate'     // Standard documentary style
  } else {
    return 'slow'         // Cinematic, contemplative
  }
}

/**
 * Estimate optimal frame extraction count for cut detection
 * More frames = better detection but slower processing
 *
 * @param videoDurationMs - Video duration
 * @param estimatedCutsPerMinute - Expected cuts per minute
 * @returns Recommended number of frames to extract
 */
export function estimateFrameCountForCutDetection(
  videoDurationMs: number,
  estimatedCutsPerMinute: number = 30
): number {
  // Extract at least 2 frames per expected cut
  const durationMinutes = videoDurationMs / 60000
  const estimatedCuts = estimatedCutsPerMinute * durationMinutes

  // Minimum 10 frames, maximum 100 frames
  const frameCount = Math.max(10, Math.min(100, Math.ceil(estimatedCuts * 2)))

  return frameCount
}

/**
 * Analyze pacing with adaptive frame extraction
 * Extracts more frames if needed for accurate cut detection
 */
export async function analyzePacingAdaptive(
  extractFramesFn: (count: number) => Promise<ExtractedFrame[]>,
  videoDurationMs: number
): Promise<PacingProfile> {
  // Start with a moderate number of frames
  let frameCount = estimateFrameCountForCutDetection(videoDurationMs, 30)
  let frames = await extractFramesFn(frameCount)

  // First pass analysis
  let profile = await analyzePacing(frames, videoDurationMs)

  // If we detected many cuts, the video might be fast-paced
  // Extract more frames for better accuracy
  if (profile.cutsPerMinute > 40 && frameCount < 60) {
    frameCount = Math.min(100, frameCount * 2)
    frames = await extractFramesFn(frameCount)
    profile = await analyzePacing(frames, videoDurationMs)
  }

  return profile
}
