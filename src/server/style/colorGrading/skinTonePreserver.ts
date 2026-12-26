/**
 * Skin Tone Preserver
 *
 * Detects skin tones in video frames to ensure color grading
 * doesn't distort natural skin appearance.
 *
 * Skin tones fall along a specific line in color space (the "skin tone line"
 * or I-line in vectorscope), roughly between orange and yellow hues.
 */

import type { RGB, HSL, SkinToneRange } from '@/shared/types/style'
import { rgbToHsl, type PixelData } from './histogramAnalyzer'

/**
 * Skin tone detection result
 */
export interface SkinToneDetectionResult {
  hasSkinTones: boolean
  percentage: number           // % of pixels that are skin tones
  detectedRanges: SkinToneRange[]
  averageSkinColor: RGB | null
  averageSkinHSL: HSL | null
}

/**
 * Check if a pixel color is likely a skin tone
 * ENHANCED: Expanded ranges to catch more skin tones across all ethnicities
 */
export function isSkinTone(hsl: HSL): boolean {
  // Skin tones are typically:
  // - Hue: 0-55 (red to orange-yellow) - expanded from 50
  // - Saturation: 8-90% (expanded to catch pale and vibrant skin)
  // - Luminance: 10-95% (expanded range)

  const hueValid = hsl.h >= 0 && hsl.h <= 55
  const satValid = hsl.s >= 8 && hsl.s <= 90
  const lumValid = hsl.l >= 10 && hsl.l <= 95

  return hueValid && satValid && lumValid
}

/**
 * Detect skin tones from pixel data
 */
export function detectSkinTonesFromPixels(
  pixelData: PixelData
): SkinToneDetectionResult {
  const { pixels } = pixelData

  if (pixels.length === 0) {
    return {
      hasSkinTones: false,
      percentage: 0,
      detectedRanges: [],
      averageSkinColor: null,
      averageSkinHSL: null,
    }
  }

  // Collect skin tone pixels
  const skinPixels: { rgb: RGB; hsl: HSL }[] = []

  for (const pixel of pixels) {
    const hsl = rgbToHsl(pixel)

    if (isSkinTone(hsl)) {
      skinPixels.push({ rgb: pixel, hsl })
    }
  }

  const percentage = (skinPixels.length / pixels.length) * 100

  // If less than 1% skin tones, consider it no skin tones detected
  if (percentage < 1) {
    return {
      hasSkinTones: false,
      percentage: 0,
      detectedRanges: [],
      averageSkinColor: null,
      averageSkinHSL: null,
    }
  }

  // Calculate average skin color
  let rSum = 0
  let gSum = 0
  let bSum = 0
  let hSin = 0
  let hCos = 0
  let sSum = 0
  let lSum = 0

  for (const { rgb, hsl } of skinPixels) {
    rSum += rgb.r
    gSum += rgb.g
    bSum += rgb.b

    // Circular mean for hue
    const hRadians = (hsl.h * Math.PI) / 180
    hSin += Math.sin(hRadians)
    hCos += Math.cos(hRadians)

    sSum += hsl.s
    lSum += hsl.l
  }

  const count = skinPixels.length

  const averageSkinColor: RGB = {
    r: Math.round(rSum / count),
    g: Math.round(gSum / count),
    b: Math.round(bSum / count),
  }

  const avgHue = ((Math.atan2(hSin, hCos) * 180) / Math.PI + 360) % 360

  const averageSkinHSL: HSL = {
    h: Math.round(avgHue),
    s: Math.round(sSum / count),
    l: Math.round(lSum / count),
  }

  // Detect the specific ranges present
  const detectedRanges = detectSpecificRanges(skinPixels)

  return {
    hasSkinTones: true,
    percentage,
    detectedRanges,
    averageSkinColor,
    averageSkinHSL,
  }
}

/**
 * Detect specific skin tone ranges based on detected pixels
 */
function detectSpecificRanges(
  skinPixels: { rgb: RGB; hsl: HSL }[]
): SkinToneRange[] {
  if (skinPixels.length === 0) return []

  // Find min/max values for each property
  let hueMin = 360
  let hueMax = 0
  let satMin = 100
  let satMax = 0
  let lumMin = 100
  let lumMax = 0

  for (const { hsl } of skinPixels) {
    hueMin = Math.min(hueMin, hsl.h)
    hueMax = Math.max(hueMax, hsl.h)
    satMin = Math.min(satMin, hsl.s)
    satMax = Math.max(satMax, hsl.s)
    lumMin = Math.min(lumMin, hsl.l)
    lumMax = Math.max(lumMax, hsl.l)
  }

  // Add some padding to the ranges
  const huePadding = 5
  const satPadding = 10
  const lumPadding = 10

  return [
    {
      hue: {
        min: Math.max(0, hueMin - huePadding),
        max: Math.min(360, hueMax + huePadding),
      },
      saturation: {
        min: Math.max(0, satMin - satPadding),
        max: Math.min(100, satMax + satPadding),
      },
      luminance: {
        min: Math.max(0, lumMin - lumPadding),
        max: Math.min(100, lumMax + lumPadding),
      },
    },
  ]
}

/**
 * Aggregate skin tone detection results from multiple frames
 */
export function aggregateSkinToneResults(
  results: SkinToneDetectionResult[]
): SkinToneDetectionResult {
  const validResults = results.filter(r => r.hasSkinTones)

  if (validResults.length === 0) {
    return {
      hasSkinTones: false,
      percentage: 0,
      detectedRanges: [],
      averageSkinColor: null,
      averageSkinHSL: null,
    }
  }

  // Average the percentages
  const avgPercentage =
    validResults.reduce((sum, r) => sum + r.percentage, 0) / validResults.length

  // Aggregate colors
  let rSum = 0
  let gSum = 0
  let bSum = 0
  let hSin = 0
  let hCos = 0
  let sSum = 0
  let lSum = 0

  for (const result of validResults) {
    if (result.averageSkinColor && result.averageSkinHSL) {
      rSum += result.averageSkinColor.r
      gSum += result.averageSkinColor.g
      bSum += result.averageSkinColor.b

      const hRadians = (result.averageSkinHSL.h * Math.PI) / 180
      hSin += Math.sin(hRadians)
      hCos += Math.cos(hRadians)

      sSum += result.averageSkinHSL.s
      lSum += result.averageSkinHSL.l
    }
  }

  const count = validResults.length

  // Merge all detected ranges
  const allRanges = validResults.flatMap(r => r.detectedRanges)
  const mergedRanges = mergeRanges(allRanges)

  return {
    hasSkinTones: true,
    percentage: avgPercentage,
    detectedRanges: mergedRanges,
    averageSkinColor: {
      r: Math.round(rSum / count),
      g: Math.round(gSum / count),
      b: Math.round(bSum / count),
    },
    averageSkinHSL: {
      h: Math.round(((Math.atan2(hSin, hCos) * 180) / Math.PI + 360) % 360),
      s: Math.round(sSum / count),
      l: Math.round(lSum / count),
    },
  }
}

/**
 * Merge overlapping skin tone ranges
 */
function mergeRanges(ranges: SkinToneRange[]): SkinToneRange[] {
  if (ranges.length <= 1) return ranges

  // Find overall min/max
  const hueMin = Math.min(...ranges.map(r => r.hue.min))
  const hueMax = Math.max(...ranges.map(r => r.hue.max))
  const satMin = Math.min(...ranges.map(r => r.saturation.min))
  const satMax = Math.max(...ranges.map(r => r.saturation.max))
  const lumMin = Math.min(...ranges.map(r => r.luminance.min))
  const lumMax = Math.max(...ranges.map(r => r.luminance.max))

  return [
    {
      hue: { min: hueMin, max: hueMax },
      saturation: { min: satMin, max: satMax },
      luminance: { min: lumMin, max: lumMax },
    },
  ]
}
