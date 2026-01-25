/**
 * LUT Generator
 *
 * Generates 3D LUT (Look-Up Table) files in .cube format.
 * These can be applied via FFmpeg or any video editing software.
 *
 * A 3D LUT maps every RGB input color to an output color,
 * enabling complex color transformations.
 */

import type {
  ToneCurve,
  ZoneAnalysis,
  SkinToneRange,
  RGB,
} from '@/shared/types/style'
import { rgbToHsl } from './histogramAnalyzer'

/**
 * LUT generation options
 */
export interface LUTGeneratorOptions {
  size: 17 | 33 | 65              // 3D cube size (17 = fast, 33 = standard, 65 = high quality)
  title: string                    // LUT title for metadata
  toneCurves: ToneCurve           // Extracted tone curves
  zoneAnalysis: ZoneAnalysis      // Zone color analysis
  skinToneRanges?: SkinToneRange[] // Skin tone ranges to preserve
  intensity?: number               // 0-1, how strong to apply the grade
}

/**
 * Apply tone curves to RGB value
 */
function applyToneCurves(rgb: RGB, curves: ToneCurve): RGB {
  return {
    r: curves.red[Math.round(rgb.r)],
    g: curves.green[Math.round(rgb.g)],
    b: curves.blue[Math.round(rgb.b)],
  }
}

/**
 * Apply zone-based color adjustments
 *
 * This is where we apply the "look" - pushing shadows towards
 * cool colors and highlights towards warm, for example.
 */
function applyZoneAdjustments(
  rgb: RGB,
  zoneAnalysis: ZoneAnalysis,
  intensity: number
): RGB {
  // Calculate luminance to determine which zone this pixel is in
  const luminance = 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b

  // Determine zone weights (smooth transitions between zones)
  const shadowWeight = smoothstep(0, 64, luminance) * (1 - smoothstep(32, 96, luminance))
  const midtoneWeight = smoothstep(32, 96, luminance) * (1 - smoothstep(160, 224, luminance))
  const highlightWeight = smoothstep(160, 224, luminance)

  // Get color cast shifts for each zone
  const shadowShift = getColorShift(zoneAnalysis.shadows.colorCast, intensity)
  const midtoneShift = getColorShift(zoneAnalysis.midtones.colorCast, intensity)
  const highlightShift = getColorShift(zoneAnalysis.highlights.colorCast, intensity)

  // Blend shifts based on zone weights
  const rShift =
    shadowShift.r * shadowWeight +
    midtoneShift.r * midtoneWeight +
    highlightShift.r * highlightWeight

  const gShift =
    shadowShift.g * shadowWeight +
    midtoneShift.g * midtoneWeight +
    highlightShift.g * highlightWeight

  const bShift =
    shadowShift.b * shadowWeight +
    midtoneShift.b * midtoneWeight +
    highlightShift.b * highlightWeight

  return {
    r: clamp(rgb.r + rShift, 0, 255),
    g: clamp(rgb.g + gShift, 0, 255),
    b: clamp(rgb.b + bShift, 0, 255),
  }
}

/**
 * Smoothstep function for smooth zone transitions
 */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

/**
 * Clamp value to range
 */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/**
 * Convert zone color cast to RGB shift values
 *
 * Uses the actual average color deviation from neutral gray rather than
 * a phase-shifted cosine approximation, which was causing blue tint artifacts.
 *
 * ENHANCED: Added protection against purple/magenta shifts which cause unnatural skin tones.
 * The green channel is protected to prevent the R+B > G condition that creates purple.
 */
function getColorShift(
  colorCast: { hue: number; strength: number; avgColor: RGB },
  intensity: number
): RGB {
  // Scale strength by intensity - REDUCED multiplier to prevent over-correction
  // Changed from 0.3 to 0.2 for more subtle color grading
  const scaledStrength = colorCast.strength * intensity * 0.2

  // Calculate the neutral gray value for this luminance level
  const avgLuminance = (colorCast.avgColor.r + colorCast.avgColor.g + colorCast.avgColor.b) / 3

  // Calculate deviation from neutral gray - this is the actual color cast direction
  let rDeviation = colorCast.avgColor.r - avgLuminance
  let gDeviation = colorCast.avgColor.g - avgLuminance
  let bDeviation = colorCast.avgColor.b - avgLuminance

  // ANTI-PURPLE PROTECTION: If the shift would reduce green while boosting blue,
  // this creates a purple/magenta cast. Limit this specifically.
  const wouldCreatePurple = gDeviation < 0 && bDeviation > 0
  if (wouldCreatePurple) {
    // Reduce the purple-creating components
    // Allow some blue boost but not at the expense of green
    bDeviation = bDeviation * 0.4  // Significantly reduce blue boost
    gDeviation = gDeviation * 0.3  // Reduce green reduction
  }

  // Also protect against removing green entirely (creates magenta midtones)
  if (gDeviation < -10) {
    gDeviation = Math.max(gDeviation, -10)
  }

  // Normalize the deviation and apply scaled strength
  const maxDeviation = Math.max(Math.abs(rDeviation), Math.abs(gDeviation), Math.abs(bDeviation), 1)
  // REDUCED normFactor from 25 to 18 for more subtle shifts
  const normFactor = scaledStrength * 18 / maxDeviation

  return {
    r: rDeviation * normFactor,
    g: gDeviation * normFactor,
    b: bDeviation * normFactor,
  }
}

/**
 * Check if a color is in skin tone range using both HSL and RGB analysis
 * Enhanced to catch more skin tones and prevent purple/green casts
 */
function isInSkinToneRange(rgb: RGB, ranges: SkinToneRange[]): boolean {
  const hsl = rgbToHsl(rgb)

  // Method 1: Check against detected ranges from source video
  if (ranges.length > 0) {
    for (const range of ranges) {
      const hueMatch = hsl.h >= range.hue.min && hsl.h <= range.hue.max
      const satMatch = hsl.s >= range.saturation.min && hsl.s <= range.saturation.max
      const lumMatch = hsl.l >= range.luminance.min && hsl.l <= range.luminance.max

      if (hueMatch && satMatch && lumMatch) {
        return true
      }
    }
  }

  // Method 2: Universal skin tone detection using RGB ratios
  // Skin tones across all ethnicities share certain RGB relationships
  // R > G > B (red is highest, blue is lowest) or R > G and G close to B
  const isRGBSkinPattern = rgb.r > rgb.g && rgb.g >= rgb.b - 15

  // Additional RGB-based skin detection
  // Based on color science research: skin has R-G difference in specific ranges
  const rgDiff = rgb.r - rgb.g
  const gbDiff = rgb.g - rgb.b

  // Skin typically has: 5 < (R-G) < 100 and -10 < (G-B) < 80
  const hasRGBSkinRatios = rgDiff > 5 && rgDiff < 120 && gbDiff > -15 && gbDiff < 100

  // Check if it's in the typical skin luminance range (not too dark or bright)
  const luminance = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b
  const inSkinLuminanceRange = luminance > 30 && luminance < 235

  // Combine checks: RGB pattern matches AND luminance is reasonable
  if (isRGBSkinPattern && hasRGBSkinRatios && inSkinLuminanceRange) {
    return true
  }

  // Method 3: Expanded HSL fallback for edge cases
  // Skin tones are typically hue 0-55 (red to orange-yellow)
  const hueInSkinRange = hsl.h >= 0 && hsl.h <= 55
  const satInSkinRange = hsl.s >= 8 && hsl.s <= 90
  const lumInSkinRange = hsl.l >= 12 && hsl.l <= 92

  if (hueInSkinRange && satInSkinRange && lumInSkinRange && isRGBSkinPattern) {
    return true
  }

  return false
}

/**
 * Check if a color shift would create an unnatural skin tone (purple, green, etc.)
 * Returns a safety factor to reduce the shift (0 = full reduction, 1 = no reduction)
 */
function getSkinSafetyFactor(inputRgb: RGB, outputRgb: RGB): number {
  // If input isn't skin-like, apply minimal safety
  const isInputSkinLike = inputRgb.r > inputRgb.g && inputRgb.g >= inputRgb.b - 20
  if (!isInputSkinLike) return 0.95

  // Check if output has unnatural skin characteristics

  // Purple/Magenta skin: blue > green (magenta shift) - MOST COMMON ISSUE
  const isPurpleShift = outputRgb.b > outputRgb.g + 3

  // Green skin: green significantly higher than expected for skin
  const isGreenShift = outputRgb.g > outputRgb.r + 5

  // Cyan skin: green and blue dominate red
  const isCyanShift = outputRgb.g > outputRgb.r && outputRgb.b > outputRgb.r + 10

  // Calculate how severe the unnatural shift is
  if (isPurpleShift) {
    // Purple is the most unnatural for skin - aggressively reduce
    const purpleSeverity = (outputRgb.b - outputRgb.g) / 30
    return Math.max(0.1, 1 - Math.min(0.9, purpleSeverity * 3))
  }

  if (isGreenShift) {
    const greenSeverity = (outputRgb.g - outputRgb.r) / 40
    return Math.max(0.15, 1 - Math.min(0.85, greenSeverity * 2))
  }

  if (isCyanShift) {
    const cyanSeverity = ((outputRgb.g - outputRgb.r) + (outputRgb.b - outputRgb.r)) / 80
    return Math.max(0.2, 1 - Math.min(0.8, cyanSeverity * 1.5))
  }

  return 1.0
}

/**
 * Apply anti-purple correction to prevent magenta color casts
 * This is critical for preserving natural skin tones
 */
function applyAntiPurpleCorrection(rgb: RGB, inputRgb: RGB): RGB {
  // Check if output is shifting towards purple (B > G when input wasn't purple)
  const inputWasPurple = inputRgb.b > inputRgb.g + 10
  const outputIsPurple = rgb.b > rgb.g + 5

  // If input wasn't purple but output is becoming purple, correct it
  if (!inputWasPurple && outputIsPurple) {
    const purpleAmount = rgb.b - rgb.g
    // Reduce blue or boost green to eliminate the purple cast
    const correction = Math.min(purpleAmount * 0.7, 30)

    return {
      r: rgb.r,
      g: Math.min(255, rgb.g + correction * 0.4), // Slight green boost
      b: Math.max(0, rgb.b - correction * 0.6),   // Reduce blue
    }
  }

  return rgb
}

/**
 * Apply black point and white point adjustments
 */
function applyDynamicRange(
  rgb: RGB,
  zoneAnalysis: ZoneAnalysis,
  intensity: number
): RGB {
  // Apply lifted blacks if detected
  const blackLift = zoneAnalysis.blackPoint * intensity

  // Apply soft highlights if detected
  const whiteCompress = (255 - zoneAnalysis.whitePoint) * intensity

  // Remap values
  const factor = (255 - blackLift - whiteCompress) / 255

  return {
    r: clamp(rgb.r * factor + blackLift, 0, 255),
    g: clamp(rgb.g * factor + blackLift, 0, 255),
    b: clamp(rgb.b * factor + blackLift, 0, 255),
  }
}

/**
 * Process a single RGB color through the full grading pipeline
 * Enhanced with anti-purple protection and improved skin tone preservation
 */
function processColor(
  inputRgb: RGB,
  options: LUTGeneratorOptions
): RGB {
  const intensity = options.intensity ?? 1.0

  let rgb = { ...inputRgb }

  // Step 1: Apply tone curves
  rgb = applyToneCurves(rgb, options.toneCurves)

  // Step 2: Apply dynamic range (black/white points)
  rgb = applyDynamicRange(rgb, options.zoneAnalysis, intensity)

  // Step 3: Apply zone-based color adjustments
  rgb = applyZoneAdjustments(rgb, options.zoneAnalysis, intensity)

  // Step 4: Apply anti-purple correction BEFORE skin preservation
  // This prevents magenta/purple color casts that look unnatural
  rgb = applyAntiPurpleCorrection(rgb, inputRgb)

  // Step 5: Check for unnatural skin color shifts and apply safety factor
  const skinSafetyFactor = getSkinSafetyFactor(inputRgb, rgb)
  if (skinSafetyFactor < 1.0) {
    // Blend back towards original based on how unnatural the shift is
    rgb = {
      r: rgb.r * skinSafetyFactor + inputRgb.r * (1 - skinSafetyFactor),
      g: rgb.g * skinSafetyFactor + inputRgb.g * (1 - skinSafetyFactor),
      b: rgb.b * skinSafetyFactor + inputRgb.b * (1 - skinSafetyFactor),
    }
  }

  // Step 6: Preserve skin tones (enhanced detection and preservation)
  const isSkinTone = isInSkinToneRange(inputRgb, options.skinToneRanges || [])
  if (isSkinTone) {
    // Use stronger preservation factor (85%) for detected skin tones
    // This ensures skin always looks natural even with aggressive color grades
    const preservationFactor = 0.85
    rgb = {
      r: rgb.r * (1 - preservationFactor) + inputRgb.r * preservationFactor,
      g: rgb.g * (1 - preservationFactor) + inputRgb.g * preservationFactor,
      b: rgb.b * (1 - preservationFactor) + inputRgb.b * preservationFactor,
    }
  }

  // Ensure values are in valid range
  return {
    r: clamp(Math.round(rgb.r), 0, 255),
    g: clamp(Math.round(rgb.g), 0, 255),
    b: clamp(Math.round(rgb.b), 0, 255),
  }
}

/**
 * Generate a 3D LUT in .cube format
 *
 * The .cube format is an industry standard supported by:
 * - FFmpeg (lut3d filter)
 * - DaVinci Resolve
 * - Adobe Premiere/After Effects
 * - Final Cut Pro
 */
export function generateCubeLUT(options: LUTGeneratorOptions): string {
  const { size, title } = options

  // Build .cube file content
  const lines: string[] = []

  // Header
  lines.push(`TITLE "${title}"`)
  lines.push(`LUT_3D_SIZE ${size}`)
  lines.push(`DOMAIN_MIN 0.0 0.0 0.0`)
  lines.push(`DOMAIN_MAX 1.0 1.0 1.0`)
  lines.push('')

  // Generate LUT values
  // Order: B varies fastest, then G, then R
  for (let r = 0; r < size; r++) {
    for (let g = 0; g < size; g++) {
      for (let b = 0; b < size; b++) {
        // Convert grid position to input RGB (0-255)
        const inputRgb: RGB = {
          r: (r / (size - 1)) * 255,
          g: (g / (size - 1)) * 255,
          b: (b / (size - 1)) * 255,
        }

        // Process through grading pipeline
        const outputRgb = processColor(inputRgb, options)

        // Convert to 0-1 range for .cube format
        const rOut = (outputRgb.r / 255).toFixed(6)
        const gOut = (outputRgb.g / 255).toFixed(6)
        const bOut = (outputRgb.b / 255).toFixed(6)

        lines.push(`${rOut} ${gOut} ${bOut}`)
      }
    }
  }

  return lines.join('\n')
}

/**
 * Generate LUT and return as base64 encoded string
 */
export function generateCubeLUTBase64(options: LUTGeneratorOptions): string {
  const cubeContent = generateCubeLUT(options)
  return Buffer.from(cubeContent).toString('base64')
}

/**
 * Create a simple LUT from just tone curves (no zone adjustments)
 */
export function generateSimpleCubeLUT(
  toneCurves: ToneCurve,
  size: 17 | 33 | 65 = 17,
  title: string = 'Extracted Grade'
): string {
  const lines: string[] = []

  // Header
  lines.push(`TITLE "${title}"`)
  lines.push(`LUT_3D_SIZE ${size}`)
  lines.push(`DOMAIN_MIN 0.0 0.0 0.0`)
  lines.push(`DOMAIN_MAX 1.0 1.0 1.0`)
  lines.push('')

  // Generate LUT values using only tone curves
  for (let r = 0; r < size; r++) {
    for (let g = 0; g < size; g++) {
      for (let b = 0; b < size; b++) {
        // Convert grid position to input values (0-255)
        const rIn = Math.round((r / (size - 1)) * 255)
        const gIn = Math.round((g / (size - 1)) * 255)
        const bIn = Math.round((b / (size - 1)) * 255)

        // Apply tone curves
        const rOut = toneCurves.red[rIn] / 255
        const gOut = toneCurves.green[gIn] / 255
        const bOut = toneCurves.blue[bIn] / 255

        lines.push(`${rOut.toFixed(6)} ${gOut.toFixed(6)} ${bOut.toFixed(6)}`)
      }
    }
  }

  return lines.join('\n')
}

/**
 * Validate a .cube LUT string
 */
export function validateCubeLUT(cubeContent: string): {
  valid: boolean
  errors: string[]
  size?: number
} {
  const errors: string[] = []
  const lines = cubeContent.split('\n').filter(line => line.trim() && !line.startsWith('#'))

  // Find LUT_3D_SIZE
  let size = 0
  for (const line of lines) {
    if (line.startsWith('LUT_3D_SIZE')) {
      const match = line.match(/LUT_3D_SIZE\s+(\d+)/)
      if (match) {
        size = parseInt(match[1], 10)
      }
      break
    }
  }

  if (size === 0) {
    errors.push('Missing LUT_3D_SIZE declaration')
    return { valid: false, errors }
  }

  if (![17, 33, 65].includes(size)) {
    errors.push(`Invalid LUT size: ${size}. Must be 17, 33, or 65`)
  }

  // Count data lines (lines with 3 floating point values)
  const dataLines = lines.filter(line => {
    const parts = line.trim().split(/\s+/)
    return parts.length === 3 && parts.every(p => !isNaN(parseFloat(p)))
  })

  const expectedDataLines = size * size * size
  if (dataLines.length !== expectedDataLines) {
    errors.push(
      `Expected ${expectedDataLines} data lines, found ${dataLines.length}`
    )
  }

  // Check for out-of-range values
  for (const line of dataLines) {
    const [r, g, b] = line.trim().split(/\s+/).map(parseFloat)
    if (r < 0 || r > 1 || g < 0 || g > 1 || b < 0 || b > 1) {
      errors.push(`Out of range value found: ${line}`)
      break // Only report first error
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    size,
  }
}

/**
 * Create an identity LUT (no change)
 */
export function createIdentityLUT(size: 17 | 33 | 65 = 17): string {
  const lines: string[] = []

  lines.push(`TITLE "Identity"`)
  lines.push(`LUT_3D_SIZE ${size}`)
  lines.push(`DOMAIN_MIN 0.0 0.0 0.0`)
  lines.push(`DOMAIN_MAX 1.0 1.0 1.0`)
  lines.push('')

  for (let r = 0; r < size; r++) {
    for (let g = 0; g < size; g++) {
      for (let b = 0; b < size; b++) {
        const rOut = (r / (size - 1)).toFixed(6)
        const gOut = (g / (size - 1)).toFixed(6)
        const bOut = (b / (size - 1)).toFixed(6)

        lines.push(`${rOut} ${gOut} ${bOut}`)
      }
    }
  }

  return lines.join('\n')
}
