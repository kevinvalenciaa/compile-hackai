/**
 * Style Analyzer - Main Orchestrator
 *
 * PRODUCTION GRADE: Coordinates all style extraction components to analyze
 * a reference video and produce a complete StyleProfile.
 *
 * Features:
 * - High-resolution frame extraction (1280x720)
 * - Multi-method font identification
 * - Temporal animation detection
 * - Video resolution-aware scaling
 * - Comprehensive validation
 * - Enhanced color grading with LUT generation
 */

import { nanoid } from 'nanoid'
import type {
  StyleProfile,
  StyleAnalysisProgress,
  StyleAnalysisResult,
  ExtendedCaptionStyle,
  ColorGradingProfile,
  PacingProfile,
  TextPositionProfile,
  EnhancedColorGradingProfile,
  DEFAULT_EXTENDED_CAPTION_STYLE,
  DEFAULT_COLOR_GRADING,
  DEFAULT_PACING,
  DEFAULT_TEXT_POSITIONING,
} from '@/shared/types/style'
import {
  extractFramesFromUrl,
  getVideoDuration,
  type ExtractedFrame,
} from './frameExtractor'
import {
  extractFramesFromBlobServer,
  getVideoDurationFromBlobServer,
} from './serverFrameExtractor'
import { extractCaptionStyle, extractCombinedTextStyle, filterFramesWithText } from './captionExtractor'
import type { TitleOverlayStyle, TextStyleType, TypographyAnalysis } from '@/shared/types/style'
import { analyzeColorGrading } from './colorAnalyzer'
import { analyzePacing, estimateFrameCountForCutDetection } from './pacingAnalyzer'
import {
  analyzeEnhancedColorGrading,
  toBasicColorGradingProfile,
} from './colorGrading'
import {
  analyzeTypography,
  getGoogleFontsUrl,
  type TypographyAnalysisResult,
} from './typography'
import {
  isReplicateConfigured,
  segmentSubjectFromImage,
} from '@/server/integrations/replicate'
import type { SubjectMask } from '@/shared/types/style'

// Phase 2 & 3 Production Grade Modules
import { validateExtendedCaptionStyle, logValidationResults } from './validation'
import { enhanceAnimationDetection } from './temporalAnimationDetector'
import { detectVideoResolution, type VideoResolution } from './videoResolutionDetector'
import { analyzeFont, type FontIdentificationResult } from './enhancedFontAnalyzer'

// Default values for fallbacks when extraction fails
// IMPORTANT: These should be neutral/no-effect values, NOT preset styles
// Cloned styles should use extracted values, these are ONLY for when extraction completely fails
const DEFAULTS = {
  captionStyle: {
    fontFamily: 'Inter',
    fontSize: 28,
    fontWeight: 700,
    fontStyle: 'normal' as const,
    color: '#ffffff',
    strokeColor: null,
    strokeWidth: 0,
    backgroundColor: 'transparent',
    position: 'bottom' as const,
    textAlign: 'center' as const,
    // FIXED: Default to 'none' - NOT 'highlight' which adds blue word animation
    animation: 'none' as const,
    // FIXED: No highlight color - this was causing blue word highlighting in cloned styles
    highlightColor: null,
    letterSpacing: 0,
    lineHeight: 1.2,
    textTransform: 'none' as const,
    textDecoration: 'none' as const,  // NEW: Text decoration (underline/strikethrough)
    shadow: null,
    behindSubject: false,
  },
  colorGrading: {
    lutData: null,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    temperature: 0,
    dominantColors: [],
  },
  pacing: {
    averageCutLengthMs: 2000,
    cutsPerMinute: 30,
    rhythmPattern: [],
  },
  textPositioning: {
    x: 0.5,
    y: 0.85,
    avoidSubject: false,
    subjectMaskEnabled: false,
  },
}

/**
 * Progress callback type
 */
type ProgressCallback = (progress: StyleAnalysisProgress) => void

/**
 * Analyze a video URL and extract its visual style
 *
 * @param videoUrl - URL to the reference video
 * @param name - Name for the style profile
 * @param userId - ID of the user creating this profile
 * @param onProgress - Optional progress callback
 * @returns StyleAnalysisResult with the extracted StyleProfile
 */
export async function analyzeVideoStyle(
  videoUrl: string,
  name: string,
  userId: string,
  onProgress?: ProgressCallback
): Promise<StyleAnalysisResult> {
  try {
    // Stage 1: Get video duration
    onProgress?.({
      stage: 'uploading',
      progress: 0,
      message: 'Analyzing video...',
    })

    let videoDurationMs: number

    try {
      videoDurationMs = await getVideoDuration(videoUrl)
    } catch {
      // If we can't get duration, estimate based on typical social content
      videoDurationMs = 30000  // 30 seconds default
      console.warn('Could not determine video duration, using default 30s')
    }

    // Limit analysis to first 30 seconds for performance
    const analysisDurationMs = Math.min(videoDurationMs, 30000)

    onProgress?.({
      stage: 'extracting_frames',
      progress: 10,
      message: 'Extracting frames...',
    })

    // Stage 2: Extract frames for analysis
    // Use more frames for pacing analysis
    const frameCount = estimateFrameCountForCutDetection(analysisDurationMs, 40)

    let frames: ExtractedFrame[]

    try {
      frames = await extractFramesFromUrl(videoUrl, analysisDurationMs, {
        frameCount,
        // TRUE PRECISION: Use maximum resolution for 1:1 style cloning
        // Higher resolution = more accurate text measurements
        maxWidth: 2560,  // 2K resolution for precision
        maxHeight: 1440,
        quality: 1,  // Best quality (1-31 scale, 1 = near-lossless)
      })
    } catch (error) {
      console.error('Frame extraction failed:', error)
      return {
        success: false,
        error: 'Failed to extract frames from video. Please check the URL and try again.',
      }
    }

    if (frames.length === 0) {
      return {
        success: false,
        error: 'No frames could be extracted from the video.',
      }
    }

    onProgress?.({
      stage: 'analyzing_captions',
      progress: 30,
      message: 'Analyzing text style and typography...',
    })

    // PRODUCTION GRADE: Detect video resolution for accurate scaling
    let videoResolution: VideoResolution | null = null
    try {
      videoResolution = await detectVideoResolution(frames)
      console.log(`Detected video resolution: ${videoResolution.standardName} (${videoResolution.width}x${videoResolution.height})`)
    } catch (error) {
      console.warn('Resolution detection failed, using 720p default:', error)
    }

    // Stage 3: Extract combined text style (captions OR title overlay) + enhanced typography
    let captionStyle: ExtendedCaptionStyle = { ...DEFAULTS.captionStyle }
    let textStyleType: TextStyleType = 'word_by_word'
    let titleOverlay: TitleOverlayStyle | undefined
    let typographyAnalysis: TypographyAnalysisResult | null = null
    let enhancedFontResult: FontIdentificationResult | null = null

    try {
      // PRODUCTION GRADE: Pre-filter frames for text analysis
      // More frames = better aggregation and reduced impact of outliers
      const candidateFrames = frames.filter((_, i) => i % 2 === 0).slice(0, 50)
      const textFrames = await filterFramesWithText(candidateFrames, 25)
      console.log(`Using ${textFrames.length} pre-filtered frames for text analysis`)

      // Run all analyses in parallel for efficiency
      const [combinedStyle, typography, fontAnalysis, temporalAnimation] = await Promise.all([
        extractCombinedTextStyle(textFrames),
        analyzeTypography(
          textFrames.map(f => ({ imageBase64: f.imageBase64, timestampMs: f.timestampMs })),
          { includeAnimation: true, includeWordTiming: true }
        ).catch(e => {
          console.warn('Typography analysis failed:', e)
          return null
        }),
        // PRODUCTION GRADE: Enhanced multi-source font identification
        analyzeFont(textFrames).catch(e => {
          console.warn('Enhanced font analysis failed:', e)
          return null
        }),
        // PRODUCTION GRADE: Temporal animation detection
        enhanceAnimationDetection(textFrames, 'none').catch(e => {
          console.warn('Temporal animation detection failed:', e)
          return null
        }),
      ])

      typographyAnalysis = typography
      enhancedFontResult = fontAnalysis

      if (combinedStyle) {
        textStyleType = combinedStyle.type

        if (combinedStyle.type === 'title_overlay' && combinedStyle.titleOverlay) {
          titleOverlay = combinedStyle.titleOverlay
          console.log('Detected TITLE OVERLAY style with', titleOverlay.layers.length, 'layers')
          // Also set caption style from the dominant layer for backward compatibility
          if (titleOverlay.layers.length > 0) {
            const dominantLayer = titleOverlay.layers.reduce((a, b) =>
              a.fontSize > b.fontSize ? a : b
            )
            captionStyle = {
              ...DEFAULTS.captionStyle,
              fontFamily: dominantLayer.fontFamily,
              fontSize: dominantLayer.fontSize,
              fontWeight: dominantLayer.fontWeight as number,
              color: dominantLayer.color,
              strokeColor: dominantLayer.strokeColor,
              strokeWidth: dominantLayer.strokeWidth,
              position: titleOverlay.position,
              letterSpacing: dominantLayer.letterSpacing,
              textTransform: dominantLayer.textTransform,
              shadow: dominantLayer.shadow,
              behindSubject: titleOverlay.behindSubject,
            }
          }
        } else if (combinedStyle.captionStyle) {
          captionStyle = combinedStyle.captionStyle
          console.log('Detected word-by-word caption style')
        }
      }

      // PRODUCTION GRADE: Enhanced font identification with multiple sources
      // CRITICAL: Pixel-verified fonts take absolute priority over AI guesses
      if (enhancedFontResult && (enhancedFontResult.primary.source as string) === 'pixel_verified') {
        // Pixel verification is the most accurate - always use it
        console.log(`[Enhanced Font] PIXEL-VERIFIED: ${enhancedFontResult.primary.family} (${Math.round(enhancedFontResult.primary.confidence * 100)}% confidence)`)
        captionStyle.fontFamily = enhancedFontResult.primary.family
        if (enhancedFontResult.characteristics.weight) {
          captionStyle.fontWeight = enhancedFontResult.characteristics.weight
        }
      } else if (enhancedFontResult && enhancedFontResult.primary.confidence > 0.5) {
        console.log(`[Enhanced Font] ${enhancedFontResult.primary.family} (${Math.round(enhancedFontResult.primary.confidence * 100)}% confidence via ${enhancedFontResult.primary.source})`)
        captionStyle.fontFamily = enhancedFontResult.primary.family
        if (enhancedFontResult.characteristics.weight) {
          captionStyle.fontWeight = enhancedFontResult.characteristics.weight
        }
      } else if (typographyAnalysis && typographyAnalysis.font.primaryMatch.confidence > 0.6) {
        console.log(`[Typography] Font identified: ${typographyAnalysis.font.primaryMatch.family} (${Math.round(typographyAnalysis.font.primaryMatch.confidence * 100)}% confidence)`)
        captionStyle.fontFamily = typographyAnalysis.font.primaryMatch.family
      }

      // PRODUCTION GRADE: Apply temporal animation detection results
      if (temporalAnimation && temporalAnimation.confidence > 0.4) {
        console.log(`[Temporal Animation] Detected: ${temporalAnimation.animation} (${Math.round(temporalAnimation.confidence * 100)}% confidence, source: ${temporalAnimation.source})`)
        captionStyle.animation = temporalAnimation.animation
      } else if (typographyAnalysis && typographyAnalysis.animation.confidence > 0.5) {
        captionStyle.animation = typographyAnalysis.animation.type
        console.log(`[Static Animation] Detected: ${typographyAnalysis.animation.type}`)
      }

      // PRODUCTION GRADE: Store video resolution for accurate scaling
      if (videoResolution) {
        captionStyle.sourceVideoHeight = videoResolution.height
      }

      // PRODUCTION GRADE: Validate and sanitize the extracted style
      const validationResult = validateExtendedCaptionStyle(captionStyle)
      if (validationResult.warnings.length > 0 || validationResult.errors.length > 0) {
        logValidationResults(validationResult, 'Caption Style Extraction')
      }
      captionStyle = validationResult.sanitizedStyle

    } catch (error) {
      console.warn('Text style extraction failed, using defaults:', error)
    }

    onProgress?.({
      stage: 'analyzing_colors',
      progress: 50,
      message: 'Analyzing color grading...',
    })

    // Stage 4: Analyze color grading (enhanced with LUT generation)
    let colorGrading: ColorGradingProfile = { ...DEFAULTS.colorGrading }
    let enhancedColorGrading: EnhancedColorGradingProfile | null = null

    try {
      // Try enhanced color analysis with LUT generation first
      enhancedColorGrading = await analyzeEnhancedColorGrading(frames, {
        generateLUT: true,
        lutSize: 17, // Fast 17x17x17 LUT
        lutTitle: `${name} - Style LUT`,
        detectSkinTones: true,
        intensity: 1.0,
      })

      // Convert to basic profile for backward compatibility
      colorGrading = toBasicColorGradingProfile(enhancedColorGrading)

      console.log(`Color analysis complete: ${enhancedColorGrading.colorStyle.name}`)
      if (enhancedColorGrading.lutCubeData) {
        console.log('LUT generated successfully')
      }
    } catch (enhancedError) {
      console.warn('Enhanced color analysis failed, falling back to basic:', enhancedError)

      // Fallback to basic analysis
      try {
        colorGrading = await analyzeColorGrading(frames)
      } catch (basicError) {
        console.warn('Basic color analysis also failed, using defaults:', basicError)
      }
    }

    onProgress?.({
      stage: 'detecting_cuts',
      progress: 70,
      message: 'Analyzing pacing...',
    })

    // Stage 5: Analyze pacing
    let pacing: PacingProfile = { ...DEFAULTS.pacing }

    try {
      pacing = await analyzePacing(frames, analysisDurationMs)
    } catch (error) {
      console.warn('Pacing analysis failed, using defaults:', error)
    }

    onProgress?.({
      stage: 'generating_masks',
      progress: 85,
      message: 'Generating subject masks...',
    })

    // Stage 6: Generate subject mask (for text-behind-subject feature)
    let sampleMask: SubjectMask | null = null

    // Only generate mask if the style uses behindSubject and Replicate is configured
    if (captionStyle.behindSubject && isReplicateConfigured()) {
      try {
        // Generate a sample mask from the first frame to validate the feature works
        const sampleFrame = frames[0]
        if (sampleFrame) {
          console.log('Generating sample subject mask for text-behind-subject feature...')
          sampleMask = await segmentSubjectFromImage(sampleFrame.imageBase64)
          if (sampleMask) {
            console.log(`Subject mask generated with ${Math.round(sampleMask.confidence * 100)}% confidence`)
          }
        }
      } catch (error) {
        console.warn('Subject mask generation failed:', error)
        // Don't fail the analysis, just disable the feature
      }
    } else if (captionStyle.behindSubject && !isReplicateConfigured()) {
      console.warn('behindSubject style detected but REPLICATE_API_TOKEN not configured')
    }

    // Stage 7: Determine text positioning
    const textPositioning: TextPositionProfile = {
      x: 0.5,  // Centered horizontally
      y: captionStyle.position === 'top' ? 0.15 :
         captionStyle.position === 'center' ? 0.5 : 0.85,
      avoidSubject: false,
      // Only enable mask if we successfully generated one
      subjectMaskEnabled: captionStyle.behindSubject && (sampleMask !== null || !isReplicateConfigured()),
    }

    // Stage 8: Create the profile
    onProgress?.({
      stage: 'complete',
      progress: 100,
      message: 'Style profile created!',
    })

    const profile: StyleProfile = {
      id: nanoid(),
      user_id: userId,
      name,
      description: `Extracted from: ${videoUrl}`,
      thumbnail_url: null,  // Could generate from first frame
      source_video_url: videoUrl,
      caption_style: captionStyle,
      color_grading: colorGrading,
      pacing,
      text_positioning: textPositioning,
      text_style_type: textStyleType,
      title_overlay: titleOverlay,
      // Enhanced typography analysis (font ID, animation keyframes, word timing)
      typography: typographyAnalysis ? {
        font: typographyAnalysis.font,
        animation: typographyAnalysis.animation,
        wordTiming: typographyAnalysis.wordTiming,
        fontUrl: typographyAnalysis.fontUrl,
      } : undefined,
      is_public: false,
      use_count: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    return {
      success: true,
      profile,
    }
  } catch (error) {
    console.error('Style analysis error:', error)

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error during analysis',
    }
  }
}

/**
 * Analyze a video Blob/File and extract its visual style
 *
 * @param videoBlob - Blob containing the video data
 * @param name - Name for the style profile
 * @param userId - ID of the user creating this profile
 * @param fileName - Original filename (for description)
 * @param onProgress - Optional progress callback
 * @returns StyleAnalysisResult with the extracted StyleProfile
 */
export async function analyzeVideoStyleFromBlob(
  videoBlob: Blob,
  name: string,
  userId: string,
  fileName?: string,
  onProgress?: ProgressCallback
): Promise<StyleAnalysisResult> {
  try {
    // Stage 1: Get video duration
    onProgress?.({
      stage: 'uploading',
      progress: 0,
      message: 'Processing uploaded video...',
    })

    let videoDurationMs: number

    try {
      videoDurationMs = await getVideoDurationFromBlobServer(videoBlob)
    } catch {
      // If we can't get duration, estimate based on typical social content
      videoDurationMs = 30000  // 30 seconds default
      console.warn('Could not determine video duration, using default 30s')
    }

    // Limit analysis to first 30 seconds for performance
    const analysisDurationMs = Math.min(videoDurationMs, 30000)

    onProgress?.({
      stage: 'extracting_frames',
      progress: 10,
      message: 'Extracting frames...',
    })

    // Stage 2: Extract frames for analysis (using server-side FFmpeg)
    const frameCount = estimateFrameCountForCutDetection(analysisDurationMs, 40)

    let frames: ExtractedFrame[]

    try {
      frames = await extractFramesFromBlobServer(videoBlob, analysisDurationMs, {
        frameCount,
        // TRUE PRECISION: Use maximum resolution for 1:1 style cloning
        maxWidth: 2560,  // 2K resolution for precision
        maxHeight: 1440,
        quality: 1,  // Best quality (1-31 scale, 1 = near-lossless)
      })
    } catch (error) {
      console.error('Frame extraction failed:', error)
      return {
        success: false,
        error: 'Failed to extract frames from video. Please check the file and try again.',
      }
    }

    if (frames.length === 0) {
      return {
        success: false,
        error: 'No frames could be extracted from the video.',
      }
    }

    onProgress?.({
      stage: 'analyzing_captions',
      progress: 30,
      message: 'Analyzing text style and typography...',
    })

    // PRODUCTION GRADE: Detect video resolution for accurate scaling
    let videoResolutionBlob: VideoResolution | null = null
    try {
      videoResolutionBlob = await detectVideoResolution(frames)
      console.log(`Detected video resolution: ${videoResolutionBlob.standardName} (${videoResolutionBlob.width}x${videoResolutionBlob.height})`)
    } catch (error) {
      console.warn('Resolution detection failed, using 720p default:', error)
    }

    // Stage 3: Extract combined text style (captions OR title overlay) + enhanced typography
    let captionStyle: ExtendedCaptionStyle = { ...DEFAULTS.captionStyle }
    let textStyleType: TextStyleType = 'word_by_word'
    let titleOverlay: TitleOverlayStyle | undefined
    let typographyAnalysis: TypographyAnalysisResult | null = null
    let enhancedFontResultBlob: FontIdentificationResult | null = null

    try {
      // PRODUCTION GRADE: Pre-filter frames for text analysis
      const candidateFrames = frames.filter((_, i) => i % 2 === 0).slice(0, 50)
      const textFrames = await filterFramesWithText(candidateFrames, 25)
      console.log(`Using ${textFrames.length} pre-filtered frames for text analysis`)

      // Run all analyses in parallel for efficiency
      const [combinedStyle, typography, fontAnalysis, temporalAnimation] = await Promise.all([
        extractCombinedTextStyle(textFrames),
        analyzeTypography(
          textFrames.map(f => ({ imageBase64: f.imageBase64, timestampMs: f.timestampMs })),
          { includeAnimation: true, includeWordTiming: true }
        ).catch(e => {
          console.warn('Typography analysis failed:', e)
          return null
        }),
        // PRODUCTION GRADE: Enhanced multi-source font identification
        analyzeFont(textFrames).catch(e => {
          console.warn('Enhanced font analysis failed:', e)
          return null
        }),
        // PRODUCTION GRADE: Temporal animation detection
        enhanceAnimationDetection(textFrames, 'none').catch(e => {
          console.warn('Temporal animation detection failed:', e)
          return null
        }),
      ])

      typographyAnalysis = typography
      enhancedFontResultBlob = fontAnalysis

      if (combinedStyle) {
        textStyleType = combinedStyle.type

        if (combinedStyle.type === 'title_overlay' && combinedStyle.titleOverlay) {
          titleOverlay = combinedStyle.titleOverlay
          console.log('Detected TITLE OVERLAY style with', titleOverlay.layers.length, 'layers')
          if (titleOverlay.layers.length > 0) {
            const dominantLayer = titleOverlay.layers.reduce((a, b) =>
              a.fontSize > b.fontSize ? a : b
            )
            captionStyle = {
              ...DEFAULTS.captionStyle,
              fontFamily: dominantLayer.fontFamily,
              fontSize: dominantLayer.fontSize,
              fontWeight: dominantLayer.fontWeight as number,
              color: dominantLayer.color,
              strokeColor: dominantLayer.strokeColor,
              strokeWidth: dominantLayer.strokeWidth,
              position: titleOverlay.position,
              letterSpacing: dominantLayer.letterSpacing,
              textTransform: dominantLayer.textTransform,
              shadow: dominantLayer.shadow,
              behindSubject: titleOverlay.behindSubject,
            }
          }
        } else if (combinedStyle.captionStyle) {
          captionStyle = combinedStyle.captionStyle
          console.log('Detected word-by-word caption style')
        }
      }

      // PRODUCTION GRADE: Enhanced font identification with multiple sources
      // CRITICAL: Pixel-verified fonts take absolute priority over AI guesses
      if (enhancedFontResultBlob && (enhancedFontResultBlob.primary.source as string) === 'pixel_verified') {
        // Pixel verification is the most accurate - always use it
        console.log(`[Enhanced Font] PIXEL-VERIFIED: ${enhancedFontResultBlob.primary.family} (${Math.round(enhancedFontResultBlob.primary.confidence * 100)}% confidence)`)
        captionStyle.fontFamily = enhancedFontResultBlob.primary.family
        if (enhancedFontResultBlob.characteristics.weight) {
          captionStyle.fontWeight = enhancedFontResultBlob.characteristics.weight
        }
      } else if (enhancedFontResultBlob && enhancedFontResultBlob.primary.confidence > 0.5) {
        console.log(`[Enhanced Font] ${enhancedFontResultBlob.primary.family} (${Math.round(enhancedFontResultBlob.primary.confidence * 100)}% confidence via ${enhancedFontResultBlob.primary.source})`)
        captionStyle.fontFamily = enhancedFontResultBlob.primary.family
        if (enhancedFontResultBlob.characteristics.weight) {
          captionStyle.fontWeight = enhancedFontResultBlob.characteristics.weight
        }
      } else if (typographyAnalysis && typographyAnalysis.font.primaryMatch.confidence > 0.6) {
        console.log(`[Typography] Font identified: ${typographyAnalysis.font.primaryMatch.family} (${Math.round(typographyAnalysis.font.primaryMatch.confidence * 100)}% confidence)`)
        captionStyle.fontFamily = typographyAnalysis.font.primaryMatch.family
      }

      // PRODUCTION GRADE: Apply temporal animation detection
      if (temporalAnimation && temporalAnimation.confidence > 0.4) {
        console.log(`[Temporal Animation] Detected: ${temporalAnimation.animation} (${Math.round(temporalAnimation.confidence * 100)}% confidence)`)
        captionStyle.animation = temporalAnimation.animation
      } else if (typographyAnalysis && typographyAnalysis.animation.confidence > 0.5) {
        captionStyle.animation = typographyAnalysis.animation.type
        console.log(`[Static Animation] Detected: ${typographyAnalysis.animation.type}`)
      }

      // PRODUCTION GRADE: Store video resolution for accurate scaling
      if (videoResolutionBlob) {
        captionStyle.sourceVideoHeight = videoResolutionBlob.height
      }

      // PRODUCTION GRADE: Validate and sanitize the extracted style
      const validationResultBlob = validateExtendedCaptionStyle(captionStyle)
      if (validationResultBlob.warnings.length > 0 || validationResultBlob.errors.length > 0) {
        logValidationResults(validationResultBlob, 'Caption Style Extraction (Blob)')
      }
      captionStyle = validationResultBlob.sanitizedStyle

    } catch (error) {
      console.warn('Text style extraction failed, using defaults:', error)
    }

    onProgress?.({
      stage: 'analyzing_colors',
      progress: 50,
      message: 'Analyzing color grading...',
    })

    // Stage 4: Analyze color grading (enhanced with LUT generation)
    let colorGrading: ColorGradingProfile = { ...DEFAULTS.colorGrading }
    let enhancedColorGrading: EnhancedColorGradingProfile | null = null

    try {
      enhancedColorGrading = await analyzeEnhancedColorGrading(frames, {
        generateLUT: true,
        lutSize: 17,
        lutTitle: `${name} - Style LUT`,
        detectSkinTones: true,
        intensity: 1.0,
      })

      colorGrading = toBasicColorGradingProfile(enhancedColorGrading)

      console.log(`Color analysis complete: ${enhancedColorGrading.colorStyle.name}`)
      if (enhancedColorGrading.lutCubeData) {
        console.log('LUT generated successfully')
      }
    } catch (enhancedError) {
      console.warn('Enhanced color analysis failed, falling back to basic:', enhancedError)

      try {
        colorGrading = await analyzeColorGrading(frames)
      } catch (basicError) {
        console.warn('Basic color analysis also failed, using defaults:', basicError)
      }
    }

    onProgress?.({
      stage: 'detecting_cuts',
      progress: 70,
      message: 'Analyzing pacing...',
    })

    // Stage 5: Analyze pacing
    let pacing: PacingProfile = { ...DEFAULTS.pacing }

    try {
      pacing = await analyzePacing(frames, analysisDurationMs)
    } catch (error) {
      console.warn('Pacing analysis failed, using defaults:', error)
    }

    onProgress?.({
      stage: 'generating_masks',
      progress: 85,
      message: 'Generating subject masks...',
    })

    // Stage 6: Generate subject mask (for text-behind-subject feature)
    let sampleMask: SubjectMask | null = null

    if (captionStyle.behindSubject && isReplicateConfigured()) {
      try {
        const sampleFrame = frames[0]
        if (sampleFrame) {
          console.log('Generating sample subject mask for text-behind-subject feature...')
          sampleMask = await segmentSubjectFromImage(sampleFrame.imageBase64)
          if (sampleMask) {
            console.log(`Subject mask generated with ${Math.round(sampleMask.confidence * 100)}% confidence`)
          }
        }
      } catch (error) {
        console.warn('Subject mask generation failed:', error)
      }
    } else if (captionStyle.behindSubject && !isReplicateConfigured()) {
      console.warn('behindSubject style detected but REPLICATE_API_TOKEN not configured')
    }

    // Stage 7: Determine text positioning
    const textPositioning: TextPositionProfile = {
      x: 0.5,
      y: captionStyle.position === 'top' ? 0.15 :
         captionStyle.position === 'center' ? 0.5 : 0.85,
      avoidSubject: false,
      subjectMaskEnabled: captionStyle.behindSubject && (sampleMask !== null || !isReplicateConfigured()),
    }

    // Stage 8: Create the profile
    onProgress?.({
      stage: 'complete',
      progress: 100,
      message: 'Style profile created!',
    })

    const profile: StyleProfile = {
      id: nanoid(),
      user_id: userId,
      name,
      description: fileName ? `Extracted from uploaded file: ${fileName}` : 'Extracted from uploaded video',
      thumbnail_url: null,
      source_video_url: null,
      caption_style: captionStyle,
      color_grading: colorGrading,
      pacing,
      text_positioning: textPositioning,
      text_style_type: textStyleType,
      title_overlay: titleOverlay,
      // Enhanced typography analysis (font ID, animation keyframes, word timing)
      typography: typographyAnalysis ? {
        font: typographyAnalysis.font,
        animation: typographyAnalysis.animation,
        wordTiming: typographyAnalysis.wordTiming,
        fontUrl: typographyAnalysis.fontUrl,
      } : undefined,
      is_public: false,
      use_count: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    return {
      success: true,
      profile,
    }
  } catch (error) {
    console.error('Style analysis error:', error)

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error during analysis',
    }
  }
}

/**
 * Quick analysis - only extracts basic color and pacing info
 * Faster than full analysis, useful for preview
 */
export async function analyzeVideoStyleQuick(
  videoUrl: string,
  onProgress?: ProgressCallback
): Promise<Partial<StyleProfile> | null> {
  try {
    onProgress?.({
      stage: 'extracting_frames',
      progress: 20,
      message: 'Quick analysis...',
    })

    // Extract fewer frames
    const frames = await extractFramesFromUrl(videoUrl, 30000, {
      frameCount: 10,
      maxWidth: 320,
      maxHeight: 180,
      quality: 15,
    })

    if (frames.length === 0) return null

    onProgress?.({
      stage: 'analyzing_colors',
      progress: 50,
      message: 'Analyzing colors...',
    })

    // Use enhanced color grading for quick analysis too
    let colorGrading: ColorGradingProfile

    try {
      const enhanced = await analyzeEnhancedColorGrading(frames, {
        generateLUT: false, // Skip LUT for quick analysis
        detectSkinTones: false,
      })
      colorGrading = toBasicColorGradingProfile(enhanced)
    } catch {
      // Fallback to basic analysis
      colorGrading = await analyzeColorGrading(frames)
    }

    onProgress?.({
      stage: 'detecting_cuts',
      progress: 80,
      message: 'Analyzing pacing...',
    })

    const pacing = await analyzePacing(frames, 30000)

    onProgress?.({
      stage: 'complete',
      progress: 100,
      message: 'Quick analysis complete',
    })

    return {
      color_grading: colorGrading,
      pacing,
    }
  } catch (error) {
    console.error('Quick analysis failed:', error)
    return null
  }
}

/**
 * Validate a video URL before analysis
 */
export async function validateVideoUrl(url: string): Promise<{
  valid: boolean
  error?: string
}> {
  try {
    // Basic URL validation
    const parsed = new URL(url)

    // Check for supported protocols
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { valid: false, error: 'Only HTTP/HTTPS URLs are supported' }
    }

    // Check if URL looks like a video by extension
    const videoExtensions = ['.mp4', '.mov', '.webm', '.mkv', '.avi', '.m4v', '.flv', '.wmv']
    const hasVideoExtension = videoExtensions.some(ext =>
      parsed.pathname.toLowerCase().includes(ext)
    )

    // If URL has video extension, accept immediately without HEAD check
    // This avoids issues with CDNs that block HEAD requests
    if (hasVideoExtension) {
      return { valid: true }
    }

    // For URLs without video extension, try HEAD request
    try {
      const response = await fetch(url, {
        method: 'HEAD',
      })

      // Accept any successful response - let FFmpeg handle format validation
      if (response.ok) {
        return { valid: true }
      }

      // If HEAD fails, still allow - FFmpeg will fail gracefully if not a video
      console.warn(`HEAD request failed (${response.status}), allowing anyway - FFmpeg will validate`)
      return { valid: true }
    } catch (fetchError) {
      // Network error - still allow, FFmpeg will validate
      console.warn('HEAD request failed, allowing anyway - FFmpeg will validate')
      return { valid: true }
    }

    return { valid: true }
  } catch (error) {
    return {
      valid: false,
      error: error instanceof Error ? error.message : 'Invalid URL',
    }
  }
}
