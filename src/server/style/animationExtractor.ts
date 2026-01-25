/**
 * Animation Keyframe Extraction Module
 *
 * PRODUCTION GRADE: Extracts actual animation keyframe data from temporal frame analysis.
 * This module analyzes changes across multiple frames to detect and reconstruct
 * animation patterns for 1:1 animation cloning.
 *
 * Detects:
 * - Fade animations (opacity changes)
 * - Scale animations (grow/pop effects)
 * - Slide animations (position changes)
 * - Custom easing patterns
 * - Animation timing and duration
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharp = require('sharp')
import type { ExtractedFrame } from './frameExtractor'
import type { TruePrecisionMeasurement } from './truePrecisionMeasurement'
import type { CaptionAnimationType } from '@/shared/types/style'

/**
 * Animation keyframe data
 */
export interface AnimationKeyframe {
  time: number          // 0-1 progress through animation
  opacity: number       // 0-1 opacity value
  scale: {
    x: number           // Scale factor X
    y: number           // Scale factor Y
  }
  position: {
    x: number           // Position X offset from center (in %)
    y: number           // Position Y offset from center (in %)
  }
  rotation: number      // Rotation in degrees
  blur?: number         // Optional blur amount
}

/**
 * Extracted animation data
 */
export interface ExtractedAnimation {
  type: CaptionAnimationType
  detected: boolean
  confidence: number
  durationMs: number
  delayMs: number
  easing: string
  keyframes: AnimationKeyframe[]
  cssAnimation?: string
  rawData?: {
    opacityValues: number[]
    scaleValues: number[]
    positionXValues: number[]
    positionYValues: number[]
    timestamps: number[]
  }
}

/**
 * Analyze opacity changes across frames
 */
function analyzeOpacityChanges(
  measurements: Array<{
    timestamp: number
    avgLuminance: number
    textVisible: boolean
  }>
): { fadeIn: boolean; fadeOut: boolean; opacityPattern: number[] } {
  if (measurements.length < 3) {
    return { fadeIn: false, fadeOut: false, opacityPattern: [] }
  }

  // Sort by timestamp
  const sorted = [...measurements].sort((a, b) => a.timestamp - b.timestamp)

  // Normalize luminance to 0-1 opacity estimate
  const maxLuminance = Math.max(...sorted.map(m => m.avgLuminance))
  const opacityPattern = sorted.map(m => 
    maxLuminance > 0 ? m.avgLuminance / maxLuminance : 1
  )

  // Detect fade patterns
  const fadeThreshold = 0.3
  const first = opacityPattern[0]
  const last = opacityPattern[opacityPattern.length - 1]
  const mid = opacityPattern[Math.floor(opacityPattern.length / 2)]

  // Fade in: starts low, ends high
  const fadeIn = first < mid - fadeThreshold && mid > 0.5

  // Fade out: starts high, ends low
  const fadeOut = last < mid - fadeThreshold && mid > 0.5

  return { fadeIn, fadeOut, opacityPattern }
}

/**
 * Analyze scale changes across frames
 */
function analyzeScaleChanges(
  measurements: Array<{
    timestamp: number
    width: number
    height: number
  }>
): { hasScale: boolean; scalePattern: number[]; scaleType: 'pop' | 'grow' | 'shrink' | 'none' } {
  if (measurements.length < 3) {
    return { hasScale: false, scalePattern: [], scaleType: 'none' }
  }

  // Sort by timestamp
  const sorted = [...measurements].sort((a, b) => a.timestamp - b.timestamp)

  // Calculate relative scale based on median size
  const areas = sorted.map(m => m.width * m.height)
  const medianArea = [...areas].sort((a, b) => a - b)[Math.floor(areas.length / 2)]

  if (medianArea === 0) {
    return { hasScale: false, scalePattern: [], scaleType: 'none' }
  }

  const scalePattern = areas.map(a => Math.sqrt(a / medianArea))

  // Detect scale patterns
  const scaleThreshold = 0.1  // 10% change threshold
  const first = scalePattern[0]
  const last = scalePattern[scalePattern.length - 1]
  const mid = scalePattern[Math.floor(scalePattern.length / 2)]
  const max = Math.max(...scalePattern)
  const min = Math.min(...scalePattern)

  // Pop effect: starts small, peaks, returns to normal
  const isPop = first < mid - scaleThreshold && max > mid + scaleThreshold

  // Grow effect: starts small, grows larger
  const isGrow = first < 0.9 && last > first + scaleThreshold

  // Shrink effect: starts large, shrinks
  const isShrink = first > last + scaleThreshold

  const hasScale = (max - min) > scaleThreshold

  let scaleType: 'pop' | 'grow' | 'shrink' | 'none' = 'none'
  if (isPop) scaleType = 'pop'
  else if (isGrow) scaleType = 'grow'
  else if (isShrink) scaleType = 'shrink'

  return { hasScale, scalePattern, scaleType }
}

/**
 * Analyze position changes across frames
 */
function analyzePositionChanges(
  measurements: Array<{
    timestamp: number
    x: number
    y: number
    frameWidth: number
    frameHeight: number
  }>
): { hasSlide: boolean; slideDirection: 'left' | 'right' | 'up' | 'down' | 'none'; positionPattern: { x: number[]; y: number[] } } {
  if (measurements.length < 3) {
    return { hasSlide: false, slideDirection: 'none', positionPattern: { x: [], y: [] } }
  }

  // Sort by timestamp
  const sorted = [...measurements].sort((a, b) => a.timestamp - b.timestamp)

  // Convert to percentage of frame
  const xPattern = sorted.map(m => m.frameWidth > 0 ? (m.x / m.frameWidth) * 100 : 50)
  const yPattern = sorted.map(m => m.frameHeight > 0 ? (m.y / m.frameHeight) * 100 : 50)

  // Calculate movement
  const xDelta = xPattern[xPattern.length - 1] - xPattern[0]
  const yDelta = yPattern[yPattern.length - 1] - yPattern[0]

  const slideThreshold = 5 // 5% of frame

  const hasXSlide = Math.abs(xDelta) > slideThreshold
  const hasYSlide = Math.abs(yDelta) > slideThreshold
  const hasSlide = hasXSlide || hasYSlide

  let slideDirection: 'left' | 'right' | 'up' | 'down' | 'none' = 'none'
  if (hasXSlide && Math.abs(xDelta) > Math.abs(yDelta)) {
    slideDirection = xDelta > 0 ? 'right' : 'left'
  } else if (hasYSlide) {
    slideDirection = yDelta > 0 ? 'down' : 'up'
  }

  return { hasSlide, slideDirection, positionPattern: { x: xPattern, y: yPattern } }
}

/**
 * Detect animation easing from pattern
 */
function detectEasing(pattern: number[]): string {
  if (pattern.length < 4) return 'ease-out'

  // Analyze acceleration/deceleration patterns
  const diffs: number[] = []
  for (let i = 1; i < pattern.length; i++) {
    diffs.push(pattern[i] - pattern[i - 1])
  }

  // Calculate acceleration (change in velocity)
  const accels: number[] = []
  for (let i = 1; i < diffs.length; i++) {
    accels.push(diffs[i] - diffs[i - 1])
  }

  const avgAccel = accels.reduce((a, b) => a + b, 0) / accels.length

  // Ease-in: accelerates (positive acceleration)
  // Ease-out: decelerates (negative acceleration)
  // Ease-in-out: first positive, then negative
  // Linear: near-zero acceleration

  if (Math.abs(avgAccel) < 0.01) {
    return 'linear'
  }

  // Check for ease-in-out pattern
  const firstHalfAccel = accels.slice(0, Math.floor(accels.length / 2)).reduce((a, b) => a + b, 0)
  const secondHalfAccel = accels.slice(Math.floor(accels.length / 2)).reduce((a, b) => a + b, 0)

  if (firstHalfAccel > 0 && secondHalfAccel < 0) {
    return 'ease-in-out'
  }

  if (avgAccel > 0) {
    return 'ease-in'
  }

  return 'ease-out'
}

/**
 * Generate CSS animation keyframes from extracted data
 */
function generateCSSAnimation(
  type: CaptionAnimationType,
  keyframes: AnimationKeyframe[],
  durationMs: number,
  easing: string
): string {
  const name = `caption-${type}-${Date.now()}`

  let keyframeCSS = `@keyframes ${name} {\n`

  for (const kf of keyframes) {
    const percent = Math.round(kf.time * 100)
    const transforms: string[] = []

    if (kf.scale.x !== 1 || kf.scale.y !== 1) {
      transforms.push(`scale(${kf.scale.x.toFixed(3)}, ${kf.scale.y.toFixed(3)})`)
    }
    if (kf.position.x !== 0 || kf.position.y !== 0) {
      transforms.push(`translate(${kf.position.x.toFixed(1)}%, ${kf.position.y.toFixed(1)}%)`)
    }
    if (kf.rotation !== 0) {
      transforms.push(`rotate(${kf.rotation.toFixed(1)}deg)`)
    }

    keyframeCSS += `  ${percent}% {\n`
    keyframeCSS += `    opacity: ${kf.opacity.toFixed(3)};\n`
    if (transforms.length > 0) {
      keyframeCSS += `    transform: ${transforms.join(' ')};\n`
    }
    if (kf.blur !== undefined && kf.blur > 0) {
      keyframeCSS += `    filter: blur(${kf.blur.toFixed(1)}px);\n`
    }
    keyframeCSS += `  }\n`
  }

  keyframeCSS += '}\n'

  return keyframeCSS
}

/**
 * Convert patterns to keyframes
 */
function patternToKeyframes(
  opacityPattern: number[],
  scalePattern: number[],
  positionXPattern: number[],
  positionYPattern: number[]
): AnimationKeyframe[] {
  const length = Math.max(
    opacityPattern.length,
    scalePattern.length,
    positionXPattern.length,
    positionYPattern.length
  )

  if (length === 0) {
    // Default keyframes for 'none' animation
    return [
      { time: 0, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
      { time: 1, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
    ]
  }

  const keyframes: AnimationKeyframe[] = []

  for (let i = 0; i < length; i++) {
    const time = i / (length - 1 || 1)
    keyframes.push({
      time,
      opacity: opacityPattern[Math.min(i, opacityPattern.length - 1)] || 1,
      scale: {
        x: scalePattern[Math.min(i, scalePattern.length - 1)] || 1,
        y: scalePattern[Math.min(i, scalePattern.length - 1)] || 1,
      },
      position: {
        x: positionXPattern[Math.min(i, positionXPattern.length - 1)] - 50 || 0,
        y: positionYPattern[Math.min(i, positionYPattern.length - 1)] - 50 || 0,
      },
      rotation: 0,
    })
  }

  return keyframes
}

/**
 * Analyze luminance from a region
 */
async function analyzeLuminance(
  imageBuffer: Buffer,
  region?: { left: number; top: number; width: number; height: number }
): Promise<number> {
  try {
    let img = sharp(imageBuffer)
    
    if (region && region.width > 0 && region.height > 0) {
      img = img.extract({
        left: Math.max(0, Math.round(region.left)),
        top: Math.max(0, Math.round(region.top)),
        width: Math.max(1, Math.round(region.width)),
        height: Math.max(1, Math.round(region.height)),
      })
    }

    const { data, info } = await img
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true })

    // Calculate average luminance
    let sum = 0
    for (let i = 0; i < data.length; i++) {
      sum += data[i]
    }
    
    return sum / data.length
  } catch {
    return 128 // Default mid-luminance
  }
}

/**
 * Extract animation keyframe data from multiple frames with precision measurements
 *
 * PRODUCTION GRADE: Analyzes temporal changes across frames to extract
 * actual animation patterns for 1:1 replication.
 */
export async function extractAnimationKeyframes(
  frames: ExtractedFrame[],
  precisionMeasurements: TruePrecisionMeasurement[]
): Promise<ExtractedAnimation> {
  // Default result for no animation detected
  const noAnimation: ExtractedAnimation = {
    type: 'none',
    detected: false,
    confidence: 0.5,
    durationMs: 0,
    delayMs: 0,
    easing: 'ease-out',
    keyframes: [
      { time: 0, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
      { time: 1, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
    ],
  }

  if (frames.length < 3 || precisionMeasurements.length < 3) {
    return noAnimation
  }

  try {
    // Match frames to precision measurements by timestamp
    const frameData: Array<{
      timestamp: number
      frame: ExtractedFrame
      measurement: TruePrecisionMeasurement
    }> = []

    for (let i = 0; i < Math.min(frames.length, precisionMeasurements.length); i++) {
      if (precisionMeasurements[i]) {
        frameData.push({
          timestamp: frames[i].timestampMs,
          frame: frames[i],
          measurement: precisionMeasurements[i],
        })
      }
    }

    if (frameData.length < 3) {
      return noAnimation
    }

    // Sort by timestamp
    frameData.sort((a, b) => a.timestamp - b.timestamp)

    // Extract opacity data by analyzing text region luminance
    const opacityData: Array<{
      timestamp: number
      avgLuminance: number
      textVisible: boolean
    }> = []

    for (const fd of frameData) {
      const base64Data = fd.frame.imageBase64.replace(/^data:image\/\w+;base64,/, '')
      const imageBuffer = Buffer.from(base64Data, 'base64')
      
      const bb = fd.measurement.boundingBox
      const region = {
        left: bb.x,
        top: bb.y,
        width: bb.width,
        height: bb.height,
      }

      const luminance = await analyzeLuminance(imageBuffer, region)
      
      opacityData.push({
        timestamp: fd.timestamp,
        avgLuminance: luminance,
        textVisible: luminance > 30, // Threshold for visible text
      })
    }

    // Extract scale data from bounding box changes
    const scaleData = frameData.map(fd => ({
      timestamp: fd.timestamp,
      width: fd.measurement.boundingBox.width,
      height: fd.measurement.boundingBox.height,
    }))

    // Extract position data from bounding box centers
    const positionData = frameData.map(fd => ({
      timestamp: fd.timestamp,
      x: fd.measurement.boundingBox.x + fd.measurement.boundingBox.width / 2,
      y: fd.measurement.boundingBox.y + fd.measurement.boundingBox.height / 2,
      frameWidth: fd.measurement.frameInfo.width,
      frameHeight: fd.measurement.frameInfo.height,
    }))

    // Analyze patterns
    const opacity = analyzeOpacityChanges(opacityData)
    const scale = analyzeScaleChanges(scaleData)
    const position = analyzePositionChanges(positionData)

    // Determine animation type
    let type: CaptionAnimationType = 'none'
    let confidence = 0.3

    if (opacity.fadeIn && opacity.fadeOut) {
      type = 'fade'
      confidence = 0.85
    } else if (opacity.fadeIn) {
      type = 'fade'
      confidence = 0.8
    } else if (scale.scaleType === 'pop') {
      type = 'pop'
      confidence = 0.85
    } else if (scale.hasScale) {
      type = 'pop'
      confidence = 0.7
    } else if (position.slideDirection !== 'none') {
      type = 'slide'
      confidence = 0.75
    } else if (opacity.fadeOut) {
      type = 'fade'
      confidence = 0.7
    }

    // Calculate duration and timing
    const firstTimestamp = frameData[0].timestamp
    const lastTimestamp = frameData[frameData.length - 1].timestamp
    const durationMs = lastTimestamp - firstTimestamp

    // Detect easing from opacity or scale pattern
    const patternToAnalyze = opacity.opacityPattern.length > 0 
      ? opacity.opacityPattern 
      : scale.scalePattern
    const easing = detectEasing(patternToAnalyze)

    // Generate keyframes
    const keyframes = patternToKeyframes(
      opacity.opacityPattern,
      scale.scalePattern,
      position.positionPattern.x,
      position.positionPattern.y
    )

    // Generate CSS animation
    const cssAnimation = type !== 'none' 
      ? generateCSSAnimation(type, keyframes, durationMs, easing)
      : undefined

    return {
      type,
      detected: type !== 'none',
      confidence,
      durationMs,
      delayMs: 0,
      easing,
      keyframes,
      cssAnimation,
      rawData: {
        opacityValues: opacity.opacityPattern,
        scaleValues: scale.scalePattern,
        positionXValues: position.positionPattern.x,
        positionYValues: position.positionPattern.y,
        timestamps: frameData.map(fd => fd.timestamp),
      },
    }
  } catch (error) {
    console.error('Animation extraction error:', error)
    return noAnimation
  }
}

/**
 * Aggregate animation data from multiple detection passes
 */
export function aggregateAnimations(
  animations: ExtractedAnimation[]
): ExtractedAnimation {
  if (animations.length === 0) {
    return {
      type: 'none',
      detected: false,
      confidence: 0,
      durationMs: 0,
      delayMs: 0,
      easing: 'ease-out',
      keyframes: [],
    }
  }

  if (animations.length === 1) {
    return animations[0]
  }

  // Find the animation with highest confidence
  const best = animations.reduce((prev, curr) =>
    curr.confidence > prev.confidence ? curr : prev
  )

  // Average the duration
  const avgDuration = animations.reduce((sum, a) => sum + a.durationMs, 0) / animations.length

  return {
    ...best,
    durationMs: Math.round(avgDuration),
  }
}
