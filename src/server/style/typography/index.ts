/**
 * Typography Analysis Module
 *
 * Provides comprehensive typography analysis including:
 * - Font identification with 100+ Google Fonts
 * - Animation keyframe extraction
 * - Word timing pattern detection
 */

export * from './fontIdentifier'
export * from './animationExtractor'

import { identifyFont, identifyFontWithConsensus, type FontIdentificationResult } from './fontIdentifier'
import { extractAnimationKeyframes, analyzeWordTiming, type DetectedAnimation } from './animationExtractor'
import type { ExtendedCaptionStyle } from '@/shared/types/style'

/**
 * Complete typography analysis result
 */
export interface TypographyAnalysisResult {
  font: FontIdentificationResult
  animation: DetectedAnimation
  wordTiming: {
    style: 'simultaneous' | 'sequential' | 'word-by-word' | 'karaoke'
    averageDelay: number
    confidence: number
  }
  captionStyle: ExtendedCaptionStyle
  fontUrl: string
}

/**
 * Analyze typography from video frames
 *
 * This is the main entry point for typography analysis.
 * It combines font identification, animation extraction, and word timing.
 */
export async function analyzeTypography(
  frames: Array<{ imageBase64: string; timestampMs: number }>,
  options: {
    initialFontGuess?: string
    includeAnimation?: boolean
    includeWordTiming?: boolean
    useConsensus?: boolean // Use multi-source consensus for higher accuracy
  } = {}
): Promise<TypographyAnalysisResult> {
  const {
    initialFontGuess,
    includeAnimation = true,
    includeWordTiming = true,
    useConsensus = false, // Default to faster single-source for normal analysis
  } = options

  // Choose font identification method
  const fontIdentificationMethod = useConsensus
    ? () => identifyFontWithConsensus(frames, initialFontGuess)
    : () => identifyFont(frames, initialFontGuess)

  // Run analyses in parallel where possible
  const [fontResult, animationResult, wordTimingResult] = await Promise.all([
    fontIdentificationMethod(),
    includeAnimation ? extractAnimationKeyframes(frames) : createDefaultAnimation(),
    includeWordTiming ? analyzeWordTiming(frames) : { style: 'simultaneous' as const, averageDelay: 0, confidence: 0.5 },
  ])

  // Build caption style from results
  const captionStyle = buildCaptionStyle(fontResult, animationResult)

  return {
    font: fontResult,
    animation: animationResult,
    wordTiming: wordTimingResult,
    captionStyle,
    fontUrl: fontResult.googleFontsUrl,
  }
}

/**
 * Build ExtendedCaptionStyle from analysis results
 *
 * IMPORTANT: Always uses 'transparent' for backgroundColor.
 * We never add fake backgrounds - only use what's actually detected in the video.
 */
function buildCaptionStyle(
  font: FontIdentificationResult,
  animation: DetectedAnimation
): ExtendedCaptionStyle {
  // Map weight string to number
  const weightMap: Record<string, number> = {
    thin: 100,
    light: 300,
    regular: 400,
    medium: 500,
    semibold: 600,
    bold: 700,
    black: 900,
  }

  const weight = weightMap[font.detectedCharacteristics.weight] || 700

  // Determine position based on common patterns
  // (This would ideally come from frame analysis)
  const position: 'top' | 'center' | 'bottom' = 'bottom'

  return {
    fontFamily: font.primaryMatch.family,
    fontSize: 36, // Default, would be refined by frame analysis
    fontWeight: weight,
    fontStyle: 'normal',
    color: '#ffffff',
    strokeColor: null, // Only set if explicitly detected
    strokeWidth: 0,
    backgroundColor: 'transparent', // NEVER add fake backgrounds
    position,
    textAlign: 'center',
    animation: animation.type,
    highlightColor: null, // Only set if explicitly detected
    letterSpacing: font.detectedCharacteristics.isCondensed ? -1 : 0,
    lineHeight: 1.2,
    textTransform: 'none',
    textDecoration: 'none',
    shadow: null, // Only set if explicitly detected
    behindSubject: false,
  }
}

/**
 * Create default animation for cases where extraction fails
 */
function createDefaultAnimation(): DetectedAnimation {
  return {
    type: 'pop',
    duration: 300,
    easing: 'ease-out',
    keyframes: [
      { time: 0, opacity: 0.5, scale: { x: 0.9, y: 0.9 }, position: { x: 0, y: 0 }, rotation: 0 },
      { time: 1, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
    ],
    cssAnimation: '',
    confidence: 0.5,
    description: 'Default pop animation',
  }
}
