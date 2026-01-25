/**
 * Color Grading Analyzer
 *
 * Extracts color grading information from video frames.
 * Analyzes brightness, contrast, saturation, color temperature,
 * and dominant color palette.
 *
 * PRODUCTION GRADE: Uses Sharp for proper image decoding
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharp = require('sharp')
import type { ColorGradingProfile } from '@/shared/types/style'
import type { ExtractedFrame } from './frameExtractor'

/**
 * Color in RGB format
 */
interface RGB {
  r: number
  g: number
  b: number
}

/**
 * Color in HSL format
 */
interface HSL {
  h: number  // 0-360
  s: number  // 0-100
  l: number  // 0-100
}

/**
 * Frame color analysis result
 */
interface FrameColorAnalysis {
  brightness: number      // -100 to 100
  contrast: number        // -100 to 100
  saturation: number      // -100 to 100
  temperature: number     // -100 (cool) to 100 (warm)
  dominantColors: string[] // Top 5 hex colors
  // Enhanced metrics
  shadowColorCast: { hue: number; strength: number }
  highlightColorCast: { hue: number; strength: number }
  dynamicRange: number    // 0-255
  colorfulness: number    // 0-100
}

/**
 * Decode base64 image to raw pixel data using Sharp
 * PRODUCTION GRADE: Proper JPEG/PNG decoding with Sharp
 */
async function decodeImageToPixels(base64: string): Promise<RGB[]> {
  try {
    // Remove data URL prefix if present
    const base64Data = base64.replace(/^data:image\/\w+;base64,/, '')
    const buffer = Buffer.from(base64Data, 'base64')

    // Use Sharp to decode and extract raw pixel data
    const image = sharp(buffer)
    const metadata = await image.metadata()

    // Resize for faster processing if image is large (max 800px for analysis)
    const maxDimension = 800
    let processedImage = image

    if (metadata.width && metadata.height) {
      if (metadata.width > maxDimension || metadata.height > maxDimension) {
        processedImage = image.resize(maxDimension, maxDimension, {
          fit: 'inside',
          withoutEnlargement: true,
        })
      }
    }

    // Extract raw RGB data
    const { data, info } = await processedImage
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    const pixels: RGB[] = []

    // Sample pixels for faster processing (every Nth pixel based on total size)
    const totalPixels = info.width * info.height
    const targetSamples = 10000 // Sample ~10k pixels for analysis
    const sampleRate = Math.max(1, Math.floor(totalPixels / targetSamples))

    // Convert raw buffer to RGB array with sampling
    for (let i = 0; i < data.length; i += 3 * sampleRate) {
      if (i + 2 < data.length) {
        pixels.push({
          r: data[i],
          g: data[i + 1],
          b: data[i + 2],
        })
      }
    }

    return pixels
  } catch (error) {
    console.error('Failed to decode image with Sharp:', error)
    return []
  }
}

/**
 * Calculate luminance from RGB using ITU-R BT.709 formula
 */
function calculateLuminance(rgb: RGB): number {
  return 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b
}

/**
 * Analyze a single frame's color properties
 * PRODUCTION GRADE: Enhanced analysis with zone-based color detection
 */
export async function analyzeFrameColors(imageBase64: string): Promise<FrameColorAnalysis> {
  const pixels = await decodeImageToPixels(imageBase64)

  if (pixels.length === 0) {
    return {
      brightness: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      dominantColors: [],
      shadowColorCast: { hue: 0, strength: 0 },
      highlightColorCast: { hue: 0, strength: 0 },
      dynamicRange: 128,
      colorfulness: 50,
    }
  }

  // Calculate all metrics
  const brightness = calculateBrightness(pixels)
  const contrast = calculateContrast(pixels)
  const saturation = calculateSaturation(pixels)
  const temperature = calculateTemperature(pixels)
  const dominantColors = extractDominantColors(pixels, 5)
  const { shadowColorCast, highlightColorCast } = analyzeZoneColorCasts(pixels)
  const dynamicRange = calculateDynamicRange(pixels)
  const colorfulness = calculateColorfulness(pixels)

  return {
    brightness,
    contrast,
    saturation,
    temperature,
    dominantColors,
    shadowColorCast,
    highlightColorCast,
    dynamicRange,
    colorfulness,
  }
}

/**
 * Calculate average brightness (luminance) adjustment
 * Returns value -100 to 100 (0 = neutral)
 */
function calculateBrightness(pixels: RGB[]): number {
  if (pixels.length === 0) return 0

  let totalLuminance = 0

  for (const pixel of pixels) {
    totalLuminance += calculateLuminance(pixel)
  }

  const avgLuminance = totalLuminance / pixels.length

  // Normalize to -100 to 100
  // 128 (middle gray) = 0 adjustment
  return Math.round((avgLuminance / 255) * 200 - 100)
}

/**
 * Calculate contrast from luminance distribution
 * Returns value -100 to 100
 */
function calculateContrast(pixels: RGB[]): number {
  if (pixels.length === 0) return 0

  // Calculate luminance values
  const luminances: number[] = []

  for (const pixel of pixels) {
    luminances.push(calculateLuminance(pixel))
  }

  // Calculate mean
  const mean = luminances.reduce((a, b) => a + b, 0) / luminances.length

  // Calculate standard deviation
  const variance = luminances.reduce((sum, l) => sum + Math.pow(l - mean, 2), 0) / luminances.length
  const stdDev = Math.sqrt(variance)

  // Normalize to -100 to 100 scale
  // stdDev of ~60 is considered "normal" contrast
  const normalizedContrast = (stdDev / 60) * 100 - 100

  return Math.round(Math.max(-100, Math.min(100, normalizedContrast)))
}

/**
 * Calculate average saturation
 * Returns value -100 to 100
 */
function calculateSaturation(pixels: RGB[]): number {
  if (pixels.length === 0) return 0

  let totalSaturation = 0

  for (const pixel of pixels) {
    const hsl = rgbToHsl(pixel)
    totalSaturation += hsl.s
  }

  const avgSaturation = totalSaturation / pixels.length

  // Convert to adjustment value (-100 to 100)
  // 50% saturation = 0 adjustment
  return Math.round(avgSaturation - 50)
}

/**
 * Calculate color temperature with improved algorithm
 * Negative = cool (blue), Positive = warm (orange/yellow)
 * Returns -100 to 100
 */
function calculateTemperature(pixels: RGB[]): number {
  if (pixels.length === 0) return 0

  let warmthSum = 0
  let validPixels = 0

  for (const pixel of pixels) {
    // Only consider pixels with reasonable saturation (avoid neutral grays)
    const hsl = rgbToHsl(pixel)
    if (hsl.s < 10) continue // Skip near-neutral pixels

    // Calculate warmth based on color balance
    // Warm colors: red/orange/yellow (hue 0-60, 300-360)
    // Cool colors: cyan/blue (hue 150-270)
    
    if ((hsl.h >= 0 && hsl.h <= 60) || (hsl.h >= 300 && hsl.h <= 360)) {
      // Warm
      warmthSum += (hsl.s / 100) * 0.7
    } else if (hsl.h >= 150 && hsl.h <= 270) {
      // Cool
      warmthSum -= (hsl.s / 100) * 0.7
    }

    // Also factor in R-B difference
    const rbDiff = (pixel.r - pixel.b) / 255
    warmthSum += rbDiff * 0.3

    validPixels++
  }

  if (validPixels === 0) return 0

  const avgWarmth = warmthSum / validPixels

  // Scale to -100 to 100
  return Math.round(Math.max(-100, Math.min(100, avgWarmth * 100)))
}

/**
 * Analyze color casts in shadow and highlight zones
 * PRODUCTION GRADE: Zone-based color analysis for accurate grading
 */
function analyzeZoneColorCasts(pixels: RGB[]): {
  shadowColorCast: { hue: number; strength: number }
  highlightColorCast: { hue: number; strength: number }
} {
  const shadows: RGB[] = []
  const highlights: RGB[] = []

  for (const pixel of pixels) {
    const luminance = calculateLuminance(pixel)
    
    if (luminance < 64) {
      shadows.push(pixel)
    } else if (luminance > 192) {
      highlights.push(pixel)
    }
  }

  return {
    shadowColorCast: analyzeColorCast(shadows),
    highlightColorCast: analyzeColorCast(highlights),
  }
}

/**
 * Analyze the dominant color cast of a set of pixels
 */
function analyzeColorCast(pixels: RGB[]): { hue: number; strength: number } {
  if (pixels.length === 0) return { hue: 0, strength: 0 }

  let totalHueX = 0
  let totalHueY = 0
  let totalStrength = 0

  for (const pixel of pixels) {
    const hsl = rgbToHsl(pixel)
    // Convert hue to radians for circular averaging
    const hueRad = (hsl.h * Math.PI) / 180
    totalHueX += Math.cos(hueRad) * (hsl.s / 100)
    totalHueY += Math.sin(hueRad) * (hsl.s / 100)
    totalStrength += hsl.s / 100
  }

  const avgHueRad = Math.atan2(totalHueY, totalHueX)
  const avgHue = ((avgHueRad * 180) / Math.PI + 360) % 360
  const avgStrength = totalStrength / pixels.length

  return {
    hue: Math.round(avgHue),
    strength: Math.round(avgStrength * 100) / 100,
  }
}

/**
 * Calculate dynamic range (difference between darkest and brightest pixels)
 */
function calculateDynamicRange(pixels: RGB[]): number {
  if (pixels.length === 0) return 128

  let minLuminance = 255
  let maxLuminance = 0

  for (const pixel of pixels) {
    const luminance = calculateLuminance(pixel)
    minLuminance = Math.min(minLuminance, luminance)
    maxLuminance = Math.max(maxLuminance, luminance)
  }

  return maxLuminance - minLuminance
}

/**
 * Calculate colorfulness (how vibrant the image is)
 * Based on simplified Hasler-Süsstrunk metric
 */
function calculateColorfulness(pixels: RGB[]): number {
  if (pixels.length === 0) return 50

  let rg = 0
  let yb = 0

  for (const pixel of pixels) {
    rg += Math.abs(pixel.r - pixel.g)
    yb += Math.abs((pixel.r + pixel.g) / 2 - pixel.b)
  }

  const avgRg = rg / pixels.length
  const avgYb = yb / pixels.length

  // Colorfulness metric
  const colorfulness = Math.sqrt(avgRg * avgRg + avgYb * avgYb) + 0.3 * Math.sqrt(avgRg + avgYb)

  // Normalize to 0-100
  return Math.round(Math.min(100, colorfulness / 2))
}

/**
 * Extract dominant colors using k-means-like clustering
 * PRODUCTION GRADE: Better color quantization
 */
function extractDominantColors(pixels: RGB[], count: number): string[] {
  if (pixels.length === 0) return []

  // Quantize colors to reduce palette (32 levels per channel = 5-bit color)
  const quantizedColors = new Map<string, { color: RGB; count: number }>()

  for (const pixel of pixels) {
    // Skip very dark or very bright pixels (they're less interesting for color palette)
    const luminance = calculateLuminance(pixel)
    if (luminance < 20 || luminance > 240) continue

    const qr = Math.round(pixel.r / 16) * 16
    const qg = Math.round(pixel.g / 16) * 16
    const qb = Math.round(pixel.b / 16) * 16

    const key = `${qr},${qg},${qb}`
    const existing = quantizedColors.get(key)
    
    if (existing) {
      existing.count++
    } else {
      quantizedColors.set(key, { color: { r: qr, g: qg, b: qb }, count: 1 })
    }
  }

  // Sort by frequency
  const sortedColors = Array.from(quantizedColors.values())
    .sort((a, b) => b.count - a.count)

  // Filter out colors that are too similar to already selected ones
  const selectedColors: RGB[] = []
  
  for (const entry of sortedColors) {
    if (selectedColors.length >= count) break

    // Check if this color is distinct enough from already selected colors
    const isDistinct = selectedColors.every(selected => 
      colorDistance(entry.color, selected) > 50
    )

    if (isDistinct) {
      selectedColors.push(entry.color)
    }
  }

  // Convert to hex
  return selectedColors.map(rgbToHex)
}

/**
 * Calculate Euclidean distance between two colors in RGB space
 */
function colorDistance(a: RGB, b: RGB): number {
  return Math.sqrt(
    Math.pow(a.r - b.r, 2) +
    Math.pow(a.g - b.g, 2) +
    Math.pow(a.b - b.b, 2)
  )
}

/**
 * Convert RGB to HSL
 */
function rgbToHsl(rgb: RGB): HSL {
  const r = rgb.r / 255
  const g = rgb.g / 255
  const b = rgb.b / 255

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2

  let h = 0
  let s = 0

  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)

    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6
        break
      case g:
        h = ((b - r) / d + 2) / 6
        break
      case b:
        h = ((r - g) / d + 4) / 6
        break
    }
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  }
}

/**
 * Convert RGB to hex string
 */
function rgbToHex(rgb: RGB): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0')

  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`
}

/**
 * Analyze multiple frames and aggregate results
 * PRODUCTION GRADE: Robust aggregation with outlier handling
 */
export async function analyzeColorGrading(
  frames: ExtractedFrame[]
): Promise<ColorGradingProfile> {
  if (frames.length === 0) {
    return {
      lutData: null,
      brightness: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      dominantColors: [],
    }
  }

  const analyses: FrameColorAnalysis[] = []

  // Analyze each frame
  for (const frame of frames) {
    try {
      const analysis = await analyzeFrameColors(frame.imageBase64)
      analyses.push(analysis)
    } catch (error) {
      console.warn(`Failed to analyze frame ${frame.index}:`, error)
    }
  }

  if (analyses.length === 0) {
    return {
      lutData: null,
      brightness: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      dominantColors: [],
    }
  }

  // Remove outliers before aggregation (using IQR method)
  const removeOutliers = (values: number[]): number[] => {
    if (values.length < 4) return values
    
    const sorted = [...values].sort((a, b) => a - b)
    const q1 = sorted[Math.floor(sorted.length * 0.25)]
    const q3 = sorted[Math.floor(sorted.length * 0.75)]
    const iqr = q3 - q1
    const lowerBound = q1 - 1.5 * iqr
    const upperBound = q3 + 1.5 * iqr
    
    return values.filter(v => v >= lowerBound && v <= upperBound)
  }

  // Calculate robust averages (trimmed mean)
  const brightnessValues = removeOutliers(analyses.map(a => a.brightness))
  const contrastValues = removeOutliers(analyses.map(a => a.contrast))
  const saturationValues = removeOutliers(analyses.map(a => a.saturation))
  const temperatureValues = removeOutliers(analyses.map(a => a.temperature))

  const avgBrightness = Math.round(
    brightnessValues.reduce((sum, v) => sum + v, 0) / brightnessValues.length
  )
  const avgContrast = Math.round(
    contrastValues.reduce((sum, v) => sum + v, 0) / contrastValues.length
  )
  const avgSaturation = Math.round(
    saturationValues.reduce((sum, v) => sum + v, 0) / saturationValues.length
  )
  const avgTemperature = Math.round(
    temperatureValues.reduce((sum, v) => sum + v, 0) / temperatureValues.length
  )

  // Aggregate dominant colors
  const allColors = analyses.flatMap(a => a.dominantColors)
  const colorCounts = new Map<string, number>()

  for (const color of allColors) {
    colorCounts.set(color, (colorCounts.get(color) || 0) + 1)
  }

  const dominantColors = Array.from(colorCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([color]) => color)

  return {
    lutData: null,  // LUT generation handled by enhanced module
    brightness: avgBrightness,
    contrast: avgContrast,
    saturation: avgSaturation,
    temperature: avgTemperature,
    dominantColors,
  }
}

/**
 * Generate FFmpeg filter string from color grading profile
 * PRODUCTION GRADE: Complete filter chain for accurate color reproduction
 */
export function generateColorGradingFilter(profile: ColorGradingProfile): string {
  const filters: string[] = []

  // Brightness and contrast (using eq filter)
  if (profile.brightness !== 0 || profile.contrast !== 0) {
    // eq filter: brightness is -1.0 to 1.0, contrast is 0.0 to 2.0
    const brightness = profile.brightness / 200 // Scale from -100..100 to -0.5..0.5
    const contrast = 1 + (profile.contrast / 200) // Scale from -100..100 to 0.5..1.5
    filters.push(`eq=brightness=${brightness.toFixed(3)}:contrast=${contrast.toFixed(3)}`)
  }

  // Saturation (using eq filter)
  if (profile.saturation !== 0) {
    // saturation is 0.0 to 3.0, 1.0 is neutral
    const saturation = 1 + (profile.saturation / 100)
    if (filters.length > 0 && filters[filters.length - 1].startsWith('eq=')) {
      // Append to existing eq filter
      filters[filters.length - 1] += `:saturation=${saturation.toFixed(3)}`
    } else {
      filters.push(`eq=saturation=${saturation.toFixed(3)}`)
    }
  }

  // Temperature (using colortemperature or colorbalance)
  if (profile.temperature !== 0) {
    const temp = profile.temperature / 100
    if (temp > 0) {
      // Warm: add red/yellow to shadows and midtones
      filters.push(`colorbalance=rs=${(temp * 0.25).toFixed(3)}:gs=${(temp * 0.1).toFixed(3)}:bs=${(-temp * 0.2).toFixed(3)}:rm=${(temp * 0.15).toFixed(3)}:gm=${(temp * 0.05).toFixed(3)}:bm=${(-temp * 0.1).toFixed(3)}`)
    } else {
      // Cool: add blue to shadows and midtones
      filters.push(`colorbalance=rs=${(temp * 0.2).toFixed(3)}:gs=${(temp * 0.05).toFixed(3)}:bs=${(-temp * 0.25).toFixed(3)}:rm=${(temp * 0.1).toFixed(3)}:gm=${(temp * 0.05).toFixed(3)}:bm=${(-temp * 0.15).toFixed(3)}`)
    }
  }

  return filters.join(',')
}
