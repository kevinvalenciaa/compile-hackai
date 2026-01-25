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
import { decodeImageToPixels, rgbToHsl, type PixelData } from './histogramAnalyzer'

/**
 * Default skin tone ranges covering various skin tones
 * These are based on the I-line in color theory
 * EXPANDED ranges to catch more skin tones and prevent purple casts
 */
export const DEFAULT_SKIN_TONE_RANGES: SkinToneRange[] = [
  // Very light/pale skin tones (expanded range)
  {
    hue: { min: 0, max: 55 },
    saturation: { min: 8, max: 55 },
    luminance: { min: 70, max: 95 },
  },
  // Light skin tones (expanded range)
  {
    hue: { min: 0, max: 55 },
    saturation: { min: 12, max: 65 },
    luminance: { min: 55, max: 85 },
  },
  // Medium skin tones (expanded range)
  {
    hue: { min: 0, max: 50 },
    saturation: { min: 18, max: 75 },
    luminance: { min: 30, max: 60 },
  },
  // Dark skin tones (expanded range)
  {
    hue: { min: 0, max: 45 },
    saturation: { min: 20, max: 85 },
    luminance: { min: 12, max: 38 },
  },
  // Very dark skin tones (new range)
  {
    hue: { min: 0, max: 40 },
    saturation: { min: 15, max: 80 },
    luminance: { min: 5, max: 20 },
  },
]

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
 * Check if a pixel color is likely a skin tone using RGB values
 * This is more reliable than HSL for certain skin tones
 */
export function isSkinToneRGB(rgb: RGB): boolean {
  // Universal skin tone detection using RGB relationships
  // Skin tones across all ethnicities have: R > G >= B (with some tolerance)
  const hasRGBSkinPattern = rgb.r > rgb.g && rgb.g >= rgb.b - 15

  // Check RGB ratios typical of skin
  const rgDiff = rgb.r - rgb.g
  const gbDiff = rgb.g - rgb.b

  // Expanded ranges for better detection
  const hasRGBSkinRatios = rgDiff > 3 && rgDiff < 130 && gbDiff > -20 && gbDiff < 110

  // Check luminance range
  const luminance = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b
  const inSkinLuminanceRange = luminance > 25 && luminance < 240

  return hasRGBSkinPattern && hasRGBSkinRatios && inSkinLuminanceRange
}

/**
 * Detect skin tones in an image
 */
export async function detectSkinTones(
  imageBase64: string
): Promise<SkinToneDetectionResult> {
  const pixelData = await decodeImageToPixels(imageBase64)
  return detectSkinTonesFromPixels(pixelData)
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
  let hueMin = Math.min(...ranges.map(r => r.hue.min))
  let hueMax = Math.max(...ranges.map(r => r.hue.max))
  let satMin = Math.min(...ranges.map(r => r.saturation.min))
  let satMax = Math.max(...ranges.map(r => r.saturation.max))
  let lumMin = Math.min(...ranges.map(r => r.luminance.min))
  let lumMax = Math.max(...ranges.map(r => r.luminance.max))

  return [
    {
      hue: { min: hueMin, max: hueMax },
      saturation: { min: satMin, max: satMax },
      luminance: { min: lumMin, max: lumMax },
    },
  ]
}

/**
 * Calculate skin tone line angle in vectorscope
 *
 * The I-line (skin tone line) is at approximately 123 degrees in
 * a vectorscope. This measures how well the detected skin tones
 * align with this line.
 */
export function calculateSkinToneLineAngle(
  averageSkinHSL: HSL
): { angle: number; deviation: number } {
  // The ideal I-line angle is around 123 degrees
  // (between orange and yellow on the color wheel)
  const idealAngle = 123

  // HSL hue 0-50 maps to vectorscope ~90-130 degrees approximately
  // This is a simplified mapping
  const vectorscopeAngle = 90 + (averageSkinHSL.h / 50) * 40

  const deviation = Math.abs(vectorscopeAngle - idealAngle)

  return {
    angle: vectorscopeAngle,
    deviation,
  }
}

/**
 * Determine if skin tones are being preserved well in a color grade
 * ENHANCED: More sensitive detection of purple/magenta shifts
 */
export function assessSkinTonePreservation(
  originalHSL: HSL,
  gradedHSL: HSL
): {
  preserved: boolean
  hueShift: number
  saturationShift: number
  luminanceShift: number
  issues: string[]
  severity: 'none' | 'minor' | 'moderate' | 'severe'
} {
  const hueShift = gradedHSL.h - originalHSL.h
  const saturationShift = gradedHSL.s - originalHSL.s
  const luminanceShift = gradedHSL.l - originalHSL.l

  const issues: string[] = []
  let severity: 'none' | 'minor' | 'moderate' | 'severe' = 'none'

  // Check for problematic shifts - REDUCED THRESHOLDS for earlier detection
  if (Math.abs(hueShift) > 10) {
    issues.push('Hue shift detected - skin may appear unnatural')
    severity = Math.abs(hueShift) > 20 ? 'severe' : 'moderate'
  }

  if (saturationShift > 15) {
    issues.push('Oversaturation detected - skin may appear too vivid')
    severity = saturationShift > 30 ? 'severe' : severity === 'none' ? 'minor' : severity
  }

  if (saturationShift < -25) {
    issues.push('Desaturation detected - skin may appear too pale/gray')
    severity = saturationShift < -40 ? 'severe' : severity === 'none' ? 'minor' : severity
  }

  // CRITICAL: Check for purple/magenta shift (hue > 300 or shifted towards blue)
  if (gradedHSL.h > 300 || gradedHSL.h > 320) {
    issues.push('CRITICAL: Purple/magenta shift detected - skin looks unnatural')
    severity = 'severe'
  }

  // Check for hue pushed outside natural skin range
  if (gradedHSL.h > 55 && gradedHSL.h < 300) {
    issues.push('Hue pushed outside skin tone range - may appear green/yellow')
    severity = gradedHSL.h > 80 ? 'severe' : 'moderate'
  }

  // Check for negative hue wrap (shifted to magenta from red)
  // Hue 350-360 is very close to magenta territory for skin
  if (gradedHSL.h > 340 && gradedHSL.h <= 360) {
    issues.push('Hue shifted towards magenta/purple - skin may look bruised')
    severity = 'moderate'
  }

  return {
    preserved: issues.length === 0,
    hueShift,
    saturationShift,
    luminanceShift,
    issues,
    severity,
  }
}
