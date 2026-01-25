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

import { identifyFont, identifyFontWithConsensus, type FontIdentificationResult, getGoogleFontsUrl } from './fontIdentifier'
import { extractAnimationKeyframes, analyzeWordTiming, type DetectedAnimation } from './animationExtractor'
import type { ExtendedCaptionStyle, CaptionAnimationType } from '@/shared/types/style'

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

/**
 * Get CSS animation string for use in components
 */
export function getAnimationCSS(animation: DetectedAnimation): string {
  const name = `caption-${animation.type}`
  const duration = animation.duration
  const easing = animation.easing

  return `${name} ${duration}ms ${easing}`
}

/**
 * Enhance an existing caption style with typography analysis
 */
export async function enhanceCaptionStyle(
  baseStyle: Partial<ExtendedCaptionStyle>,
  frames: Array<{ imageBase64: string; timestampMs: number }>
): Promise<ExtendedCaptionStyle> {
  // Analyze typography
  const analysis = await analyzeTypography(frames, {
    initialFontGuess: baseStyle.fontFamily,
    includeAnimation: !baseStyle.animation || baseStyle.animation === 'none',
    includeWordTiming: true,
  })

  // Merge with base style, keeping user overrides
  return {
    ...analysis.captionStyle,
    ...baseStyle,
    // Always update font if we got a better match
    fontFamily: analysis.font.primaryMatch.confidence > 0.7
      ? analysis.font.primaryMatch.family
      : baseStyle.fontFamily || analysis.captionStyle.fontFamily,
    // Only update animation if not set
    animation: baseStyle.animation || analysis.animation.type,
  }
}
