/**
 * Style Extraction Module Index
 *
 * PRODUCTION GRADE: Exports all style extraction utilities
 * for comprehensive video style cloning.
 */

// Main orchestrator
export {
  analyzeVideoStyle,
  analyzeVideoStyleFromBlob,
  analyzeVideoStyleQuick,
  validateVideoUrl,
} from './analyzer'

// Frame extraction
export {
  extractFramesFromUrl,
  extractFramesFromBlob,
  extractFramesAtTimestamps,
  getVideoDuration,
  getVideoDurationFromBlob,
  base64ToDataUrl,
  type ExtractedFrame,
  type FrameExtractionOptions,
} from './frameExtractor'

// Caption extraction
export {
  extractCaptionStyle,
  extractCombinedTextStyle,
  filterFramesWithText,
  hasVisibleCaptions,
  getGoogleFontUrl,
  getRequiredFontUrls,
} from './captionExtractor'

// Color analysis
export {
  analyzeFrameColors,
  analyzeColorGrading,
  generateColorGradingFilter,
} from './colorAnalyzer'

// Enhanced color grading
export {
  analyzeEnhancedColorGrading,
  toBasicColorGradingProfile,
} from './colorGrading'

// Pacing analysis
export {
  analyzePacing,
  estimateFrameCountForCutDetection,
} from './pacingAnalyzer'

// Typography analysis
export {
  analyzeTypography,
  getGoogleFontsUrl,
  type TypographyAnalysisResult,
} from './typography'

// PRODUCTION GRADE MODULES

// Validation
export {
  validateExtendedCaptionStyle,
  validateFontSize,
  validateFontWeight,
  validateHexColor,
  validatePercentage,
  validatePositionOffset,
  validateAnimation,
  validateTextShadow,
  clampNumber,
  logValidationResults,
  type ValidationResult,
} from './validation'

// Temporal animation detection
export {
  detectTemporalAnimation,
  enhanceAnimationDetection,
  type DetectedAnimation,
} from './temporalAnimationDetector'

// Video resolution detection
export {
  detectVideoResolution,
  calculateFontScaleFactor,
  scaleFontSize,
  fontSizePercentToPixels,
  fontSizePixelsToPercent,
  getRecommendedFontSizeRange,
  adjustStrokeWidth,
  adjustShadowBlur,
  adjustStyleForResolution,
  estimateSourceResolution,
  type VideoResolution,
} from './videoResolutionDetector'

// Enhanced font analysis
export {
  analyzeFont,
  verifyFontMatch,
  type FontIdentificationResult,
} from './enhancedFontAnalyzer'

// Pixel-level font verification (95%+ accuracy)
export {
  verifyFonts,
  enhanceFontIdentification,
  identifyFontWithVerification,
  extractTextFromFrame,
  closeFontVerificationBrowser,
  type FontCandidate,
  type VerifiedFont,
  type FontVerificationResult,
  type FontVerificationOptions,
} from './fontVerification'
