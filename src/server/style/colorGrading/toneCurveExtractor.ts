/**
 * Tone Curve Extractor
 *
 * Extracts RGB tone curves from analyzed video frames.
 * Tone curves map input luminance values to output values,
 * enabling us to recreate the color grade.
 */

import type { ToneCurve, ChannelHistogram, FrameHistogram } from '@/shared/types/style'

/**
 * Reference histogram representing a "neutral" or standard distribution
 * This is used to compare against the analyzed video
 */
function createNeutralHistogram(): number[] {
  // A neutral histogram has a roughly gaussian distribution centered at 128
  const bins = new Array(256).fill(0)

  // Create a bell curve centered at 128 with sigma of 60
  const sigma = 60
  const mean = 128

  for (let i = 0; i < 256; i++) {
    const exponent = -Math.pow(i - mean, 2) / (2 * Math.pow(sigma, 2))
    bins[i] = Math.exp(exponent) * 1000
  }

  return bins
}

/**
 * Calculate cumulative distribution function (CDF) from histogram
 */
function calculateCDF(bins: number[]): number[] {
  const total = bins.reduce((sum, count) => sum + count, 0)
  const cdf = new Array(256).fill(0)

  if (total === 0) {
    // Linear fallback
    for (let i = 0; i < 256; i++) {
      cdf[i] = i / 255
    }
    return cdf
  }

  let cumulative = 0
  for (let i = 0; i < 256; i++) {
    cumulative += bins[i]
    cdf[i] = cumulative / total
  }

  return cdf
}

/**
 * Extract tone curve by comparing source histogram to a neutral reference
 *
 * This uses histogram matching to derive the transformation curve.
 * The idea is: if we know how the source histogram differs from neutral,
 * we can derive the curve that was applied.
 */
export function extractToneCurve(histogram: ChannelHistogram): number[] {
  const sourceBins = histogram.bins
  const neutralBins = createNeutralHistogram()

  // Calculate CDFs
  const sourceCDF = calculateCDF(sourceBins)
  const neutralCDF = calculateCDF(neutralBins)

  // For each source value, find the neutral value that has the same CDF
  // This gives us the "forward" curve (what value to use to match source)
  const curve = new Array(256).fill(0)

  for (let i = 0; i < 256; i++) {
    const sourceProb = sourceCDF[i]

    // Find the neutral value with the closest CDF
    let bestMatch = 0
    let minDiff = 1

    for (let j = 0; j < 256; j++) {
      const diff = Math.abs(neutralCDF[j] - sourceProb)
      if (diff < minDiff) {
        minDiff = diff
        bestMatch = j
      }
    }

    curve[i] = bestMatch
  }

  // Smooth the curve to reduce noise
  return smoothCurve(curve)
}

/**
 * Smooth a curve using a simple moving average
 */
function smoothCurve(curve: number[], windowSize: number = 5): number[] {
  const smoothed = new Array(256).fill(0)
  const halfWindow = Math.floor(windowSize / 2)

  for (let i = 0; i < 256; i++) {
    let sum = 0
    let count = 0

    for (let j = -halfWindow; j <= halfWindow; j++) {
      const idx = i + j
      if (idx >= 0 && idx < 256) {
        sum += curve[idx]
        count++
      }
    }

    smoothed[i] = Math.round(sum / count)
  }

  // Ensure monotonicity (curve should always increase or stay same)
  for (let i = 1; i < 256; i++) {
    if (smoothed[i] < smoothed[i - 1]) {
      smoothed[i] = smoothed[i - 1]
    }
  }

  return smoothed
}

/**
 * Extract all tone curves (R, G, B, Master) from a frame histogram
 */
export function extractAllToneCurves(histogram: FrameHistogram): ToneCurve {
  return {
    red: extractToneCurve(histogram.red),
    green: extractToneCurve(histogram.green),
    blue: extractToneCurve(histogram.blue),
    master: extractToneCurve(histogram.luminance),
  }
}

/**
 * Analyze curve characteristics
 */
export function analyzeCurveCharacteristics(curve: number[]): {
  contrast: number       // -100 to 100 (S-curve strength)
  brightness: number     // -100 to 100 (overall shift)
  blackPoint: number     // 0-255 (input value mapped to 0)
  whitePoint: number     // 0-255 (input value mapped to 255)
  gamma: number          // Midtone adjustment factor
} {
  // Find black point (first input that maps to > 0)
  let blackPoint = 0
  for (let i = 0; i < 256; i++) {
    if (curve[i] > 0) {
      blackPoint = i
      break
    }
  }

  // Find white point (first input that maps to 255)
  let whitePoint = 255
  for (let i = 255; i >= 0; i--) {
    if (curve[i] < 255) {
      whitePoint = i + 1
      break
    }
  }

  // Calculate brightness as deviation from identity
  // Identity curve: curve[i] = i
  let brightnessSum = 0
  for (let i = 0; i < 256; i++) {
    brightnessSum += curve[i] - i
  }
  const brightness = Math.round((brightnessSum / 256) * 100 / 127.5)

  // Calculate contrast (how much the curve deviates from linear in an S shape)
  // An S-curve has outputs above identity in highlights and below in shadows
  let shadowDeviation = 0
  let highlightDeviation = 0

  for (let i = 0; i < 64; i++) {
    shadowDeviation += curve[i] - i
  }
  for (let i = 192; i < 256; i++) {
    highlightDeviation += curve[i] - i
  }

  // Contrast increases when shadows are darker and highlights brighter
  const contrast = Math.round(
    ((highlightDeviation / 64 - shadowDeviation / 64) / 127.5) * 100
  )

  // Calculate gamma (midtone adjustment)
  // Gamma > 1 = darker midtones, < 1 = brighter midtones
  const midInput = 128
  const midOutput = curve[midInput]

  // Avoid division by zero
  const normalizedMidInput = midInput / 255
  const normalizedMidOutput = midOutput / 255

  let gamma = 1
  if (normalizedMidInput > 0 && normalizedMidOutput > 0) {
    gamma = Math.log(normalizedMidOutput) / Math.log(normalizedMidInput)
    gamma = Math.max(0.1, Math.min(10, gamma)) // Clamp to reasonable range
  }

  return {
    contrast: Math.max(-100, Math.min(100, contrast)),
    brightness: Math.max(-100, Math.min(100, brightness)),
    blackPoint,
    whitePoint,
    gamma,
  }
}

/**
 * Create an identity curve (no change)
 */
export function createIdentityCurve(): number[] {
  return Array.from({ length: 256 }, (_, i) => i)
}
