/**
 * Zone Analyzer
 *
 * Analyzes shadow/midtone/highlight zones to detect color casts
 * and tonal characteristics. This is crucial for understanding
 * "the look" of a video (e.g., "Orange & Teal" style).
 */

import type { RGB, ZoneAnalysis, ZoneColorCast } from '@/shared/types/style'
import {
  decodeImageToPixels,
  calculateLuminance,
  rgbToHsl,
  rgbToHex,
  type PixelData,
} from './histogramAnalyzer'

/**
 * Zone boundaries for shadow/midtone/highlight separation
 */
const ZONE_BOUNDARIES = {
  shadows: { min: 0, max: 64 },      // 0-25% luminance
  midtones: { min: 64, max: 192 },   // 25-75% luminance
  highlights: { min: 192, max: 255 }, // 75-100% luminance
}

/**
 * Describe a hue value in human-readable terms
 */
function describeHue(hue: number): string {
  // Normalize hue to 0-360
  const h = ((hue % 360) + 360) % 360

  if (h >= 0 && h < 15) return 'red'
  if (h >= 15 && h < 45) return 'orange'
  if (h >= 45 && h < 75) return 'yellow'
  if (h >= 75 && h < 150) return 'green'
  if (h >= 150 && h < 210) return 'cyan'
  if (h >= 210 && h < 270) return 'blue'
  if (h >= 270 && h < 330) return 'purple'
  return 'red'
}

/**
 * Describe temperature based on color cast
 */
function describeTemperature(hue: number, strength: number): string {
  if (strength < 0.1) return 'neutral'

  const hueName = describeHue(hue)

  // Warm colors: red, orange, yellow
  if (['red', 'orange', 'yellow'].includes(hueName)) {
    return strength > 0.3 ? `warm ${hueName}` : `slightly warm`
  }

  // Cool colors: cyan, blue, purple
  if (['cyan', 'blue', 'purple'].includes(hueName)) {
    return strength > 0.3 ? `cool ${hueName}` : `slightly cool`
  }

  // Green is considered neutral-cool
  if (hueName === 'green') {
    return strength > 0.3 ? `green tint` : `slightly green`
  }

  return 'neutral'
}

/**
 * Calculate the color cast for a set of pixels in a zone
 */
function calculateColorCast(pixels: RGB[]): ZoneColorCast {
  if (pixels.length === 0) {
    return {
      hue: 0,
      strength: 0,
      description: 'neutral',
      avgColor: { r: 128, g: 128, b: 128 },
    }
  }

  // Calculate average RGB
  let totalR = 0
  let totalG = 0
  let totalB = 0

  for (const pixel of pixels) {
    totalR += pixel.r
    totalG += pixel.g
    totalB += pixel.b
  }

  const avgColor: RGB = {
    r: Math.round(totalR / pixels.length),
    g: Math.round(totalG / pixels.length),
    b: Math.round(totalB / pixels.length),
  }

  // Calculate hue and saturation for color cast
  const hsl = rgbToHsl(avgColor)

  // Calculate deviation from neutral gray
  // Neutral gray has equal R, G, B values
  const avgValue = (avgColor.r + avgColor.g + avgColor.b) / 3
  const deviation = Math.sqrt(
    Math.pow(avgColor.r - avgValue, 2) +
    Math.pow(avgColor.g - avgValue, 2) +
    Math.pow(avgColor.b - avgValue, 2)
  ) / 255

  // Strength is based on saturation and deviation from neutral
  const strength = Math.min(1, (hsl.s / 100) * 0.5 + deviation * 0.5)

  return {
    hue: hsl.h,
    strength,
    description: describeTemperature(hsl.h, strength),
    avgColor,
  }
}

/**
 * Analyze zone characteristics from pixel data
 */
export async function analyzeZonesFromPixels(
  pixelData: PixelData
): Promise<ZoneAnalysis> {
  const { pixels } = pixelData

  if (pixels.length === 0) {
    return createEmptyZoneAnalysis()
  }

  // Separate pixels into zones based on luminance
  const shadowPixels: RGB[] = []
  const midtonePixels: RGB[] = []
  const highlightPixels: RGB[] = []

  let minLuminance = 255
  let maxLuminance = 0

  for (const pixel of pixels) {
    const luminance = calculateLuminance(pixel)

    minLuminance = Math.min(minLuminance, luminance)
    maxLuminance = Math.max(maxLuminance, luminance)

    if (luminance < ZONE_BOUNDARIES.shadows.max) {
      shadowPixels.push(pixel)
    } else if (luminance < ZONE_BOUNDARIES.midtones.max) {
      midtonePixels.push(pixel)
    } else {
      highlightPixels.push(pixel)
    }
  }

  const totalPixels = pixels.length

  return {
    shadows: {
      range: ZONE_BOUNDARIES.shadows,
      pixelPercentage: (shadowPixels.length / totalPixels) * 100,
      colorCast: calculateColorCast(shadowPixels),
    },
    midtones: {
      range: ZONE_BOUNDARIES.midtones,
      pixelPercentage: (midtonePixels.length / totalPixels) * 100,
      colorCast: calculateColorCast(midtonePixels),
    },
    highlights: {
      range: ZONE_BOUNDARIES.highlights,
      pixelPercentage: (highlightPixels.length / totalPixels) * 100,
      colorCast: calculateColorCast(highlightPixels),
    },
    blackPoint: minLuminance,
    whitePoint: maxLuminance,
    dynamicRange: maxLuminance - minLuminance,
  }
}

/**
 * Analyze zones from a base64 encoded image
 */
export async function analyzeZonesFromImage(
  imageBase64: string
): Promise<ZoneAnalysis> {
  const pixelData = await decodeImageToPixels(imageBase64)
  return analyzeZonesFromPixels(pixelData)
}

/**
 * Aggregate zone analyses from multiple frames
 */
export function aggregateZoneAnalyses(
  analyses: ZoneAnalysis[]
): ZoneAnalysis {
  if (analyses.length === 0) {
    return createEmptyZoneAnalysis()
  }

  if (analyses.length === 1) {
    return analyses[0]
  }

  // Average all numeric values
  const avgShadowPercentage = analyses.reduce((sum, a) => sum + a.shadows.pixelPercentage, 0) / analyses.length
  const avgMidtonePercentage = analyses.reduce((sum, a) => sum + a.midtones.pixelPercentage, 0) / analyses.length
  const avgHighlightPercentage = analyses.reduce((sum, a) => sum + a.highlights.pixelPercentage, 0) / analyses.length

  // Average black and white points
  const avgBlackPoint = Math.round(analyses.reduce((sum, a) => sum + a.blackPoint, 0) / analyses.length)
  const avgWhitePoint = Math.round(analyses.reduce((sum, a) => sum + a.whitePoint, 0) / analyses.length)

  // Average color casts (using circular mean for hue)
  const shadowCast = averageColorCasts(analyses.map(a => a.shadows.colorCast))
  const midtoneCast = averageColorCasts(analyses.map(a => a.midtones.colorCast))
  const highlightCast = averageColorCasts(analyses.map(a => a.highlights.colorCast))

  return {
    shadows: {
      range: ZONE_BOUNDARIES.shadows,
      pixelPercentage: avgShadowPercentage,
      colorCast: shadowCast,
    },
    midtones: {
      range: ZONE_BOUNDARIES.midtones,
      pixelPercentage: avgMidtonePercentage,
      colorCast: midtoneCast,
    },
    highlights: {
      range: ZONE_BOUNDARIES.highlights,
      pixelPercentage: avgHighlightPercentage,
      colorCast: highlightCast,
    },
    blackPoint: avgBlackPoint,
    whitePoint: avgWhitePoint,
    dynamicRange: avgWhitePoint - avgBlackPoint,
  }
}

/**
 * Average multiple color casts (using circular mean for hue)
 */
function averageColorCasts(casts: ZoneColorCast[]): ZoneColorCast {
  if (casts.length === 0) {
    return {
      hue: 0,
      strength: 0,
      description: 'neutral',
      avgColor: { r: 128, g: 128, b: 128 },
    }
  }

  // Use circular mean for hue
  let sinSum = 0
  let cosSum = 0
  let strengthSum = 0

  let rSum = 0
  let gSum = 0
  let bSum = 0

  for (const cast of casts) {
    const radians = (cast.hue * Math.PI) / 180
    sinSum += Math.sin(radians) * cast.strength
    cosSum += Math.cos(radians) * cast.strength
    strengthSum += cast.strength

    rSum += cast.avgColor.r
    gSum += cast.avgColor.g
    bSum += cast.avgColor.b
  }

  // Calculate average hue using circular mean
  const avgHue = Math.round(
    ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360
  )

  const avgStrength = strengthSum / casts.length

  const avgColor: RGB = {
    r: Math.round(rSum / casts.length),
    g: Math.round(gSum / casts.length),
    b: Math.round(bSum / casts.length),
  }

  return {
    hue: avgHue,
    strength: avgStrength,
    description: describeTemperature(avgHue, avgStrength),
    avgColor,
  }
}

/**
 * Detect common color grading styles based on zone analysis
 */
export function detectColorStyle(
  zoneAnalysis: ZoneAnalysis
): { name: string; description: string; characteristics: string[] } {
  const characteristics: string[] = []

  // Check for lifted blacks
  if (zoneAnalysis.blackPoint > 10) {
    characteristics.push('lifted blacks')
  }

  // Check for crushed blacks
  if (zoneAnalysis.shadows.pixelPercentage < 5 && zoneAnalysis.blackPoint < 5) {
    characteristics.push('crushed blacks')
  }

  // Check for clipped highlights
  if (zoneAnalysis.whitePoint < 245) {
    characteristics.push('soft highlights')
  }

  // Check for high dynamic range
  if (zoneAnalysis.dynamicRange > 230) {
    characteristics.push('high dynamic range')
  }

  // Check for low dynamic range (flat/log look)
  if (zoneAnalysis.dynamicRange < 180) {
    characteristics.push('low contrast')
  }

  // Detect "Orange & Teal" look
  const shadowHue = zoneAnalysis.shadows.colorCast.hue
  const highlightHue = zoneAnalysis.highlights.colorCast.hue
  const shadowStrength = zoneAnalysis.shadows.colorCast.strength
  const highlightStrength = zoneAnalysis.highlights.colorCast.strength

  // Orange in highlights (15-45), teal/cyan in shadows (150-210)
  const isOrangeInHighlights = highlightHue >= 15 && highlightHue <= 60 && highlightStrength > 0.15
  const isTealInShadows = shadowHue >= 150 && shadowHue <= 220 && shadowStrength > 0.15

  if (isOrangeInHighlights && isTealInShadows) {
    return {
      name: 'Orange & Teal',
      description: 'Popular cinematic look with warm highlights and cool shadows',
      characteristics: ['split toning', 'complementary colors', ...characteristics],
    }
  }

  // Detect warm vintage look
  const allWarm =
    zoneAnalysis.shadows.colorCast.description.includes('warm') &&
    zoneAnalysis.midtones.colorCast.description.includes('warm')

  if (allWarm && characteristics.includes('lifted blacks')) {
    return {
      name: 'Warm Vintage',
      description: 'Nostalgic look with warm tones and faded blacks',
      characteristics: ['warm tones', ...characteristics],
    }
  }

  // Detect cool/moody look
  const allCool =
    zoneAnalysis.shadows.colorCast.description.includes('cool') &&
    zoneAnalysis.midtones.colorCast.description.includes('cool')

  if (allCool) {
    return {
      name: 'Cool Moody',
      description: 'Desaturated look with cool blue tones',
      characteristics: ['cool tones', 'desaturated', ...characteristics],
    }
  }

  // Detect high contrast cinematic
  if (zoneAnalysis.dynamicRange > 220 && !characteristics.includes('lifted blacks')) {
    return {
      name: 'High Contrast Cinematic',
      description: 'Bold look with deep blacks and bright highlights',
      characteristics: ['high contrast', ...characteristics],
    }
  }

  // Default: Natural/Clean
  return {
    name: 'Natural',
    description: 'Clean, balanced color grading',
    characteristics: characteristics.length > 0 ? characteristics : ['balanced'],
  }
}

/**
 * Create empty zone analysis for error cases
 */
function createEmptyZoneAnalysis(): ZoneAnalysis {
  const neutralCast: ZoneColorCast = {
    hue: 0,
    strength: 0,
    description: 'neutral',
    avgColor: { r: 128, g: 128, b: 128 },
  }

  return {
    shadows: {
      range: ZONE_BOUNDARIES.shadows,
      pixelPercentage: 33.3,
      colorCast: neutralCast,
    },
    midtones: {
      range: ZONE_BOUNDARIES.midtones,
      pixelPercentage: 33.3,
      colorCast: neutralCast,
    },
    highlights: {
      range: ZONE_BOUNDARIES.highlights,
      pixelPercentage: 33.3,
      colorCast: neutralCast,
    },
    blackPoint: 0,
    whitePoint: 255,
    dynamicRange: 255,
  }
}
