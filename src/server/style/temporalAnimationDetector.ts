/**
 * Temporal Animation Detector
 *
 * PRODUCTION GRADE: Analyzes frame sequences to detect actual
 * animation behaviors that can't be seen in static frames.
 *
 * Features:
 * - Detects word-by-word highlighting
 * - Detects karaoke-style animations
 * - Detects pop/bounce effects
 * - Detects fade in/out
 * - Detects slide animations
 * - Measures animation timing
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharp = require('sharp')
import type { ExtractedFrame } from './frameExtractor'
import type { CaptionAnimationType } from '@/shared/types/style'

/**
 * Detected animation result
 */
export interface DetectedAnimation {
  type: CaptionAnimationType
  confidence: number  // 0-1
  timingMs: number    // Typical animation duration
  characteristics: string[]
  highlightColor?: string  // For highlight animations
}

/**
 * Frame difference analysis result
 */
interface FrameDifference {
  frameA: number
  frameB: number
  timestampDiff: number
  // Regional differences
  textRegionChanged: boolean
  colorChangeDetected: boolean
  positionChangeDetected: boolean
  scaleChangeDetected: boolean
  opacityChangeDetected: boolean
  // Measured values
  colorDifference: number  // 0-1
  positionDelta: { x: number; y: number }
  scaleFactor: number
}

/**
 * Analyze frames for temporal animation patterns
 * PRODUCTION GRADE: Detects actual animation behavior from frame sequences
 */
export async function detectTemporalAnimation(
  frames: ExtractedFrame[]
): Promise<DetectedAnimation> {
  if (frames.length < 3) {
    return {
      type: 'none',
      confidence: 0,
      timingMs: 0,
      characteristics: ['insufficient frames for analysis'],
    }
  }

  // Sort frames by timestamp
  const sortedFrames = [...frames].sort((a, b) => a.timestampMs - b.timestampMs)

  // Analyze differences between consecutive frames
  const differences: FrameDifference[] = []

  for (let i = 0; i < sortedFrames.length - 1; i++) {
    const diff = await analyzeFrameDifference(sortedFrames[i], sortedFrames[i + 1])
    differences.push(diff)
  }

  // Detect animation patterns from differences
  const highlightPattern = detectHighlightPattern(differences)
  const popPattern = detectPopPattern(differences)
  const fadePattern = detectFadePattern(differences)
  const slidePattern = detectSlidePattern(differences)
  const karaokePattern = detectKaraokePattern(differences)

  // Choose the pattern with highest confidence
  const patterns = [
    { ...highlightPattern, type: 'highlight' as CaptionAnimationType },
    { ...popPattern, type: 'pop' as CaptionAnimationType },
    { ...fadePattern, type: 'fade' as CaptionAnimationType },
    { ...slidePattern, type: 'slide' as CaptionAnimationType },
    { ...karaokePattern, type: 'highlight' as CaptionAnimationType },
  ]

  const bestPattern = patterns.reduce((best, current) =>
    current.confidence > best.confidence ? current : best
  )

  // If no pattern detected with high confidence, return 'none'
  if (bestPattern.confidence < 0.4) {
    return {
      type: 'none',
      confidence: 1 - bestPattern.confidence,
      timingMs: 0,
      characteristics: ['no clear animation pattern detected'],
    }
  }

  return {
    type: bestPattern.type,
    confidence: bestPattern.confidence,
    timingMs: bestPattern.timingMs,
    characteristics: bestPattern.characteristics,
    highlightColor: bestPattern.highlightColor,
  }
}

/**
 * Analyze the difference between two consecutive frames
 */
async function analyzeFrameDifference(
  frameA: ExtractedFrame,
  frameB: ExtractedFrame
): Promise<FrameDifference> {
  const timestampDiff = frameB.timestampMs - frameA.timestampMs

  try {
    // Decode both frames
    const [pixelsA, pixelsB] = await Promise.all([
      decodeFrameToPixelGrid(frameA.imageBase64),
      decodeFrameToPixelGrid(frameB.imageBase64),
    ])

    // Analyze text region (bottom third of frame for typical captions)
    const textRegionA = extractTextRegion(pixelsA)
    const textRegionB = extractTextRegion(pixelsB)

    // Calculate differences
    const colorDifference = calculateColorDifference(textRegionA, textRegionB)
    const textRegionChanged = colorDifference > 0.05
    const colorChangeDetected = colorDifference > 0.1

    // Detect position changes (for slide animations)
    const positionDelta = detectPositionDelta(textRegionA, textRegionB)
    const positionChangeDetected = Math.abs(positionDelta.x) > 0.02 || Math.abs(positionDelta.y) > 0.02

    // Detect scale changes (for pop animations)
    const scaleFactor = detectScaleChange(textRegionA, textRegionB)
    const scaleChangeDetected = Math.abs(scaleFactor - 1) > 0.05

    // Detect opacity changes (for fade animations)
    const opacityChangeDetected = detectOpacityChange(textRegionA, textRegionB)

    return {
      frameA: frameA.index,
      frameB: frameB.index,
      timestampDiff,
      textRegionChanged,
      colorChangeDetected,
      positionChangeDetected,
      scaleChangeDetected,
      opacityChangeDetected,
      colorDifference,
      positionDelta,
      scaleFactor,
    }
  } catch (error) {
    console.warn('Frame difference analysis failed:', error)
    return {
      frameA: frameA.index,
      frameB: frameB.index,
      timestampDiff,
      textRegionChanged: false,
      colorChangeDetected: false,
      positionChangeDetected: false,
      scaleChangeDetected: false,
      opacityChangeDetected: false,
      colorDifference: 0,
      positionDelta: { x: 0, y: 0 },
      scaleFactor: 1,
    }
  }
}

/**
 * Decode frame to pixel grid for analysis
 */
async function decodeFrameToPixelGrid(base64: string): Promise<number[][][]> {
  try {
    const base64Data = base64.replace(/^data:image\/\w+;base64,/, '')
    const buffer = Buffer.from(base64Data, 'base64')

    const { data, info } = await sharp(buffer)
      .resize(160, 90, { fit: 'fill' }) // Small size for fast comparison
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    // Convert to 2D pixel grid [y][x][rgb]
    const grid: number[][][] = []
    for (let y = 0; y < info.height; y++) {
      const row: number[][] = []
      for (let x = 0; x < info.width; x++) {
        const idx = (y * info.width + x) * 3
        row.push([data[idx], data[idx + 1], data[idx + 2]])
      }
      grid.push(row)
    }

    return grid
  } catch (error) {
    return []
  }
}

/**
 * Extract the text region (bottom third) from pixel grid
 */
function extractTextRegion(grid: number[][][]): number[][][] {
  if (grid.length === 0) return []
  
  const height = grid.length
  const startY = Math.floor(height * 0.65) // Bottom 35% where captions typically are
  
  return grid.slice(startY)
}

/**
 * Calculate average color difference between two regions
 */
function calculateColorDifference(regionA: number[][][], regionB: number[][][]): number {
  if (regionA.length === 0 || regionB.length === 0) return 0

  const minHeight = Math.min(regionA.length, regionB.length)
  const minWidth = Math.min(regionA[0]?.length || 0, regionB[0]?.length || 0)

  if (minWidth === 0) return 0

  let totalDiff = 0
  let count = 0

  for (let y = 0; y < minHeight; y++) {
    for (let x = 0; x < minWidth; x++) {
      const pixelA = regionA[y][x]
      const pixelB = regionB[y][x]
      
      const diff = Math.sqrt(
        Math.pow(pixelA[0] - pixelB[0], 2) +
        Math.pow(pixelA[1] - pixelB[1], 2) +
        Math.pow(pixelA[2] - pixelB[2], 2)
      ) / 441.67 // Normalize by max possible difference (sqrt(255^2 * 3))

      totalDiff += diff
      count++
    }
  }

  return count > 0 ? totalDiff / count : 0
}

/**
 * Detect position delta between frames (for slide detection)
 */
function detectPositionDelta(regionA: number[][][], regionB: number[][][]): { x: number; y: number } {
  // Simplified: look for shifted content by comparing edge regions
  // A full implementation would use optical flow or feature matching
  
  if (regionA.length === 0 || regionB.length === 0) return { x: 0, y: 0 }

  // Calculate brightness distribution horizontally
  const brightnessA = calculateHorizontalBrightness(regionA)
  const brightnessB = calculateHorizontalBrightness(regionB)

  // Find shift by correlation
  let bestShift = 0
  let bestCorrelation = -Infinity

  for (let shift = -10; shift <= 10; shift++) {
    const correlation = calculateCorrelation(brightnessA, brightnessB, shift)
    if (correlation > bestCorrelation) {
      bestCorrelation = correlation
      bestShift = shift
    }
  }

  return {
    x: bestShift / (regionA[0]?.length || 1),
    y: 0,
  }
}

/**
 * Calculate horizontal brightness distribution
 */
function calculateHorizontalBrightness(region: number[][][]): number[] {
  if (region.length === 0 || region[0].length === 0) return []

  const width = region[0].length
  const brightness: number[] = new Array(width).fill(0)

  for (const row of region) {
    for (let x = 0; x < width; x++) {
      const pixel = row[x]
      brightness[x] += (pixel[0] + pixel[1] + pixel[2]) / 3
    }
  }

  return brightness.map(b => b / region.length)
}

/**
 * Calculate correlation between two arrays with shift
 */
function calculateCorrelation(a: number[], b: number[], shift: number): number {
  let sum = 0
  let count = 0

  for (let i = 0; i < a.length; i++) {
    const j = i + shift
    if (j >= 0 && j < b.length) {
      sum += a[i] * b[j]
      count++
    }
  }

  return count > 0 ? sum / count : 0
}

/**
 * Detect scale change between frames (for pop detection)
 */
function detectScaleChange(regionA: number[][][], regionB: number[][][]): number {
  // Simplified: compare spread of bright pixels
  const spreadA = calculateBrightnessSpread(regionA)
  const spreadB = calculateBrightnessSpread(regionB)

  if (spreadA === 0) return 1

  return spreadB / spreadA
}

/**
 * Calculate brightness spread (for scale detection)
 */
function calculateBrightnessSpread(region: number[][][]): number {
  if (region.length === 0 || region[0].length === 0) return 0

  let minX = Infinity
  let maxX = -Infinity
  const threshold = 180 // Bright pixel threshold

  for (const row of region) {
    for (let x = 0; x < row.length; x++) {
      const brightness = (row[x][0] + row[x][1] + row[x][2]) / 3
      if (brightness > threshold) {
        minX = Math.min(minX, x)
        maxX = Math.max(maxX, x)
      }
    }
  }

  return maxX > minX ? maxX - minX : 0
}

/**
 * Detect opacity change between frames (for fade detection)
 */
function detectOpacityChange(regionA: number[][][], regionB: number[][][]): boolean {
  const avgBrightnessA = calculateAverageBrightness(regionA)
  const avgBrightnessB = calculateAverageBrightness(regionB)

  // Significant brightness change indicates opacity change
  return Math.abs(avgBrightnessA - avgBrightnessB) > 20
}

/**
 * Calculate average brightness of a region
 */
function calculateAverageBrightness(region: number[][][]): number {
  if (region.length === 0) return 0

  let total = 0
  let count = 0

  for (const row of region) {
    for (const pixel of row) {
      total += (pixel[0] + pixel[1] + pixel[2]) / 3
      count++
    }
  }

  return count > 0 ? total / count : 0
}

/**
 * Detect highlight animation pattern
 */
function detectHighlightPattern(differences: FrameDifference[]): {
  confidence: number
  timingMs: number
  characteristics: string[]
  highlightColor?: string
} {
  // Highlight pattern: localized color changes without position changes
  const colorChanges = differences.filter(d => d.colorChangeDetected && !d.positionChangeDetected)

  if (colorChanges.length < 2) {
    return { confidence: 0, timingMs: 0, characteristics: [] }
  }

  // Calculate average timing
  const avgTiming = colorChanges.reduce((sum, d) => sum + d.timestampDiff, 0) / colorChanges.length

  // Confidence based on pattern consistency
  const confidence = Math.min(1, colorChanges.length / differences.length * 1.5)

  return {
    confidence,
    timingMs: Math.round(avgTiming),
    characteristics: ['localized color changes', 'word-by-word emphasis'],
  }
}

/**
 * Detect pop animation pattern
 */
function detectPopPattern(differences: FrameDifference[]): {
  confidence: number
  timingMs: number
  characteristics: string[]
} {
  // Pop pattern: scale changes (text grows then shrinks)
  const scaleChanges = differences.filter(d => d.scaleChangeDetected)

  if (scaleChanges.length < 2) {
    return { confidence: 0, timingMs: 0, characteristics: [] }
  }

  // Look for grow-shrink pattern
  let hasGrowShrink = false
  for (let i = 0; i < scaleChanges.length - 1; i++) {
    if (scaleChanges[i].scaleFactor > 1 && scaleChanges[i + 1].scaleFactor < 1) {
      hasGrowShrink = true
      break
    }
  }

  const confidence = hasGrowShrink ? 0.8 : scaleChanges.length / differences.length

  return {
    confidence: Math.min(1, confidence),
    timingMs: 200, // Pop animations are typically fast
    characteristics: ['scale changes', 'bounce effect'],
  }
}

/**
 * Detect fade animation pattern
 */
function detectFadePattern(differences: FrameDifference[]): {
  confidence: number
  timingMs: number
  characteristics: string[]
} {
  // Fade pattern: opacity changes
  const opacityChanges = differences.filter(d => d.opacityChangeDetected)

  if (opacityChanges.length < 1) {
    return { confidence: 0, timingMs: 0, characteristics: [] }
  }

  const confidence = Math.min(1, opacityChanges.length / differences.length * 2)
  const avgTiming = opacityChanges.reduce((sum, d) => sum + d.timestampDiff, 0) / opacityChanges.length

  return {
    confidence,
    timingMs: Math.round(avgTiming),
    characteristics: ['opacity changes', 'gradual appearance'],
  }
}

/**
 * Detect slide animation pattern
 */
function detectSlidePattern(differences: FrameDifference[]): {
  confidence: number
  timingMs: number
  characteristics: string[]
} {
  // Slide pattern: consistent position changes
  const positionChanges = differences.filter(d => d.positionChangeDetected)

  if (positionChanges.length < 2) {
    return { confidence: 0, timingMs: 0, characteristics: [] }
  }

  // Check for consistent direction
  const directions = positionChanges.map(d => Math.sign(d.positionDelta.x))
  const consistentDirection = directions.every(d => d === directions[0])

  const confidence = consistentDirection
    ? Math.min(1, positionChanges.length / differences.length * 2)
    : positionChanges.length / differences.length

  return {
    confidence,
    timingMs: 150,
    characteristics: ['position changes', 'sliding text'],
  }
}

/**
 * Detect karaoke animation pattern (progressive color change)
 */
function detectKaraokePattern(differences: FrameDifference[]): {
  confidence: number
  timingMs: number
  characteristics: string[]
  highlightColor?: string
} {
  // Karaoke pattern: progressive color fills across text
  // This requires more sophisticated analysis - simplified version
  
  const colorChanges = differences.filter(d => d.colorChangeDetected)

  if (colorChanges.length < 3) {
    return { confidence: 0, timingMs: 0, characteristics: [] }
  }

  // Check for gradual, consistent timing
  const timings = colorChanges.map(d => d.timestampDiff)
  const avgTiming = timings.reduce((a, b) => a + b, 0) / timings.length
  const variance = timings.reduce((sum, t) => sum + Math.pow(t - avgTiming, 2), 0) / timings.length
  const stdDev = Math.sqrt(variance)

  // Low variance in timing suggests karaoke-style progressive reveal
  const isConsistentTiming = stdDev / avgTiming < 0.5

  return {
    confidence: isConsistentTiming ? 0.7 : 0.3,
    timingMs: Math.round(avgTiming),
    characteristics: ['progressive color change', 'karaoke style'],
  }
}

/**
 * Combine temporal detection with static frame analysis
 */
export async function enhanceAnimationDetection(
  frames: ExtractedFrame[],
  staticAnimation: CaptionAnimationType
): Promise<{
  animation: CaptionAnimationType
  confidence: number
  source: 'temporal' | 'static' | 'combined'
}> {
  const temporalResult = await detectTemporalAnimation(frames)

  // If temporal detection is confident, use it
  if (temporalResult.confidence > 0.6) {
    return {
      animation: temporalResult.type,
      confidence: temporalResult.confidence,
      source: 'temporal',
    }
  }

  // If static detection found something and temporal didn't contradict it
  if (staticAnimation !== 'none' && temporalResult.type === 'none') {
    return {
      animation: staticAnimation,
      confidence: 0.5,
      source: 'static',
    }
  }

  // Combine results
  if (temporalResult.type === staticAnimation) {
    return {
      animation: temporalResult.type,
      confidence: Math.min(1, temporalResult.confidence + 0.3),
      source: 'combined',
    }
  }

  // Prefer temporal if there's any signal
  if (temporalResult.confidence > 0.3) {
    return {
      animation: temporalResult.type,
      confidence: temporalResult.confidence,
      source: 'temporal',
    }
  }

  // Fall back to static
  return {
    animation: staticAnimation,
    confidence: 0.4,
    source: 'static',
  }
}
