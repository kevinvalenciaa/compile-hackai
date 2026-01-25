/**
 * Enhanced Color Grading Module
 *
 * Provides comprehensive color analysis and LUT generation for style cloning.
 * This module replaces the basic colorAnalyzer.ts with proper image processing.
 *
 * Features:
 * - Proper image decoding using Sharp
 * - RGB/HSL histogram analysis
 * - Shadow/midtone/highlight zone analysis
 * - Tone curve extraction
 * - 3D LUT generation (.cube format)
 * - Skin tone detection and preservation
 */

import type { ExtractedFrame } from '../frameExtractor'
import type {
  ColorGradingProfile,
  EnhancedColorGradingProfile,
  FrameHistogram,
  ToneCurve,
  ZoneAnalysis,
  SkinToneRange,
} from '@/shared/types/style'

// Re-export utilities
export * from './histogramAnalyzer'
export * from './zoneAnalyzer'
export * from './toneCurveExtractor'
export * from './lutGenerator'
export * from './skinTonePreserver'

import {
  analyzeFrameHistogram,
  aggregateHistograms,
  extractDominantColors,
  decodeImageToPixels,
} from './histogramAnalyzer'

import {
  analyzeZonesFromPixels,
  aggregateZoneAnalyses,
  detectColorStyle,
} from './zoneAnalyzer'

import {
  extractAllToneCurves,
  aggregateToneCurves,
  analyzeCurveCharacteristics,
  createIdentityCurve,
} from './toneCurveExtractor'

import {
  generateCubeLUT,
  generateCubeLUTBase64,
  type LUTGeneratorOptions,
} from './lutGenerator'

import {
  detectSkinTonesFromPixels,
  aggregateSkinToneResults,
  type SkinToneDetectionResult,
} from './skinTonePreserver'

/**
 * Options for enhanced color grading analysis
 */
export interface EnhancedColorAnalysisOptions {
  /** Generate a 3D LUT file */
  generateLUT?: boolean
  /** LUT size: 17 (fast), 33 (standard), 65 (high quality) */
  lutSize?: 17 | 33 | 65
  /** Name for the generated LUT */
  lutTitle?: string
  /** Detect and preserve skin tones */
  detectSkinTones?: boolean
  /** Intensity of the grade (0-1, for LUT generation) */
  intensity?: number
}

const DEFAULT_OPTIONS: EnhancedColorAnalysisOptions = {
  generateLUT: true,
  lutSize: 17,
  lutTitle: 'Extracted Style',
  detectSkinTones: true,
  intensity: 1.0,
}

/**
 * Analyze color grading from multiple frames (enhanced version)
 *
 * This is the main entry point for color analysis, replacing the
 * basic analyzeColorGrading function with comprehensive analysis.
 */
export async function analyzeEnhancedColorGrading(
  frames: ExtractedFrame[],
  options: EnhancedColorAnalysisOptions = {}
): Promise<EnhancedColorGradingProfile> {
  const opts = { ...DEFAULT_OPTIONS, ...options }

  if (frames.length === 0) {
    return createEmptyProfile()
  }

  // Analyze each frame
  const frameResults = await Promise.all(
    frames.map(async (frame) => {
      const pixelData = await decodeImageToPixels(frame.imageBase64)

      if (pixelData.pixels.length === 0) {
        return null
      }

      const histogram = await analyzeFrameHistogram(frame.imageBase64)
      const zones = await analyzeZonesFromPixels(pixelData)
      const skinTones = opts.detectSkinTones
        ? detectSkinTonesFromPixels(pixelData)
        : null

      return {
        histogram,
        zones,
        skinTones,
        pixels: pixelData.pixels,
      }
    })
  )

  // Filter out failed analyses
  const validResults = frameResults.filter(
    (r): r is NonNullable<typeof r> => r !== null && r.histogram !== null
  )

  if (validResults.length === 0) {
    return createEmptyProfile()
  }

  // Aggregate results
  const histograms = validResults
    .map((r) => r.histogram)
    .filter((h): h is FrameHistogram => h !== null)
  const zones = validResults.map((r) => r.zones)
  const skinToneResults = validResults
    .map((r) => r.skinTones)
    .filter((s): s is SkinToneDetectionResult => s !== null)
  const allPixels = validResults.flatMap((r) => r.pixels)

  // Aggregate histograms
  const aggregatedHistogram = aggregateHistograms(histograms)

  // Aggregate zone analyses
  const aggregatedZones = aggregateZoneAnalyses(zones)

  // Extract tone curves from aggregated histogram
  const toneCurves = extractAllToneCurves(aggregatedHistogram)

  // Aggregate skin tone detection
  const aggregatedSkinTones = aggregateSkinToneResults(skinToneResults)

  // Detect color style
  const colorStyle = detectColorStyle(aggregatedZones)

  // Extract dominant colors from all pixels
  const dominantColors = extractDominantColors(allPixels, 5)

  // Calculate basic adjustments from curves
  const curveCharacteristics = analyzeCurveCharacteristics(toneCurves.master)

  // Calculate color consistency (how similar histograms are across frames)
  const colorConsistency = calculateColorConsistency(histograms)

  // Generate LUT if requested
  let lutCubeData: string | null = null

  if (opts.generateLUT) {
    const lutOptions: LUTGeneratorOptions = {
      size: opts.lutSize || 17,
      title: opts.lutTitle || 'Extracted Style',
      toneCurves,
      zoneAnalysis: aggregatedZones,
      skinToneRanges: aggregatedSkinTones.detectedRanges,
      intensity: opts.intensity,
    }

    lutCubeData = generateCubeLUTBase64(lutOptions)
  }

  return {
    // Basic ColorGradingProfile fields
    lutData: lutCubeData,
    brightness: curveCharacteristics.brightness,
    contrast: curveCharacteristics.contrast,
    saturation: calculateSaturation(aggregatedZones),
    temperature: calculateTemperature(aggregatedZones),
    dominantColors,

    // Enhanced fields
    histogram: aggregatedHistogram,
    toneCurves,
    zoneAnalysis: aggregatedZones,
    skinToneRanges: aggregatedSkinTones.detectedRanges,
    hasSkinTones: aggregatedSkinTones.hasSkinTones,
    lutSize: opts.lutSize || 17,
    lutCubeData,
    colorConsistency,
    colorStyle,
  }
}

/**
 * Calculate saturation from zone analysis
 */
function calculateSaturation(zones: ZoneAnalysis): number {
  // Average saturation strength across zones
  const avgStrength =
    (zones.shadows.colorCast.strength +
      zones.midtones.colorCast.strength +
      zones.highlights.colorCast.strength) /
    3

  // Convert to -100 to 100 scale
  // Higher strength means more saturated
  return Math.round((avgStrength - 0.3) * 100)
}

/**
 * Calculate temperature from zone analysis
 */
function calculateTemperature(zones: ZoneAnalysis): number {
  // Warm colors: hue 0-60 (red to yellow)
  // Cool colors: hue 180-270 (cyan to blue)

  const midtoneHue = zones.midtones.colorCast.hue
  const strength = zones.midtones.colorCast.strength

  // Determine if warm or cool
  const isWarm =
    (midtoneHue >= 0 && midtoneHue <= 60) ||
    (midtoneHue >= 300 && midtoneHue <= 360)
  const isCool = midtoneHue >= 180 && midtoneHue <= 270

  if (isWarm) {
    return Math.round(strength * 100)
  } else if (isCool) {
    return Math.round(-strength * 100)
  }

  return 0
}

/**
 * Calculate color consistency across frames
 */
function calculateColorConsistency(histograms: FrameHistogram[]): number {
  if (histograms.length <= 1) return 1.0

  // Compare each histogram to the average
  const avgHistogram = aggregateHistograms(histograms)

  let totalDifference = 0

  for (const histogram of histograms) {
    // Calculate mean squared difference for luminance
    for (let i = 0; i < 256; i++) {
      const diff = histogram.luminance.bins[i] - avgHistogram.luminance.bins[i]
      totalDifference += diff * diff
    }
  }

  // Normalize to 0-1 (1 = perfectly consistent)
  const avgDiff = totalDifference / (histograms.length * 256)
  const normalizedDiff = Math.min(1, avgDiff / 10000)

  return 1 - normalizedDiff
}

/**
 * Create empty profile for error cases
 */
function createEmptyProfile(): EnhancedColorGradingProfile {
  const emptyHistogram: FrameHistogram = {
    red: {
      bins: new Array(256).fill(0),
      min: 0,
      max: 255,
      mean: 128,
      stdDev: 0,
      percentiles: { p1: 0, p5: 0, p25: 64, p50: 128, p75: 192, p95: 255, p99: 255 },
    },
    green: {
      bins: new Array(256).fill(0),
      min: 0,
      max: 255,
      mean: 128,
      stdDev: 0,
      percentiles: { p1: 0, p5: 0, p25: 64, p50: 128, p75: 192, p95: 255, p99: 255 },
    },
    blue: {
      bins: new Array(256).fill(0),
      min: 0,
      max: 255,
      mean: 128,
      stdDev: 0,
      percentiles: { p1: 0, p5: 0, p25: 64, p50: 128, p75: 192, p95: 255, p99: 255 },
    },
    luminance: {
      bins: new Array(256).fill(0),
      min: 0,
      max: 255,
      mean: 128,
      stdDev: 0,
      percentiles: { p1: 0, p5: 0, p25: 64, p50: 128, p75: 192, p95: 255, p99: 255 },
    },
  }

  const identityCurve = createIdentityCurve()

  return {
    lutData: null,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    temperature: 0,
    dominantColors: [],
    histogram: emptyHistogram,
    toneCurves: {
      red: identityCurve,
      green: identityCurve,
      blue: identityCurve,
      master: identityCurve,
    },
    zoneAnalysis: {
      shadows: {
        range: { min: 0, max: 64 },
        pixelPercentage: 33.3,
        colorCast: {
          hue: 0,
          strength: 0,
          description: 'neutral',
          avgColor: { r: 32, g: 32, b: 32 },
        },
      },
      midtones: {
        range: { min: 64, max: 192 },
        pixelPercentage: 33.3,
        colorCast: {
          hue: 0,
          strength: 0,
          description: 'neutral',
          avgColor: { r: 128, g: 128, b: 128 },
        },
      },
      highlights: {
        range: { min: 192, max: 255 },
        pixelPercentage: 33.3,
        colorCast: {
          hue: 0,
          strength: 0,
          description: 'neutral',
          avgColor: { r: 224, g: 224, b: 224 },
        },
      },
      blackPoint: 0,
      whitePoint: 255,
      dynamicRange: 255,
    },
    skinToneRanges: [],
    hasSkinTones: false,
    lutSize: 17,
    lutCubeData: null,
    colorConsistency: 1.0,
    colorStyle: {
      name: 'Natural',
      description: 'Clean, balanced color grading',
      characteristics: ['balanced'],
    },
  }
}

/**
 * Convert EnhancedColorGradingProfile to basic ColorGradingProfile
 * for backward compatibility
 */
export function toBasicColorGradingProfile(
  enhanced: EnhancedColorGradingProfile
): ColorGradingProfile {
  return {
    lutData: enhanced.lutData,
    brightness: enhanced.brightness,
    contrast: enhanced.contrast,
    saturation: enhanced.saturation,
    temperature: enhanced.temperature,
    dominantColors: enhanced.dominantColors,
  }
}
