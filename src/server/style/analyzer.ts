/**
 * Style Analyzer - Main Orchestrator
 *
 * Coordinates all style extraction components to analyze a reference video
 * and produce a complete StyleProfile.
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
import { extractCaptionStyle } from './captionExtractor'
import { analyzeColorGrading } from './colorAnalyzer'
import { analyzePacing, estimateFrameCountForCutDetection } from './pacingAnalyzer'

// Default values for fallbacks
const DEFAULTS = {
  captionStyle: {
    fontFamily: 'Inter, sans-serif',
    fontSize: 24,
    fontWeight: 700,
    color: '#ffffff',
    strokeColor: null,
    strokeWidth: 0,
    backgroundColor: 'transparent',
    position: 'bottom' as const,
    animation: 'highlight' as const,
    highlightColor: '#3b82f6',
    letterSpacing: 0,
    textTransform: 'none' as const,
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
        maxWidth: 640,
        maxHeight: 360,
        quality: 10,  // Lower quality for faster processing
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
      message: 'Analyzing caption style...',
    })

    // Stage 3: Extract caption style
    let captionStyle: ExtendedCaptionStyle = { ...DEFAULTS.captionStyle }

    try {
      // Use a subset of frames for caption analysis (Claude Vision)
      const captionFrames = frames.filter((_, i) => i % 3 === 0).slice(0, 5)
      const extractedCaptionStyle = await extractCaptionStyle(captionFrames)

      if (extractedCaptionStyle) {
        captionStyle = extractedCaptionStyle
      }
    } catch (error) {
      console.warn('Caption extraction failed, using defaults:', error)
    }

    onProgress?.({
      stage: 'analyzing_colors',
      progress: 50,
      message: 'Analyzing color grading...',
    })

    // Stage 4: Analyze color grading
    let colorGrading: ColorGradingProfile = { ...DEFAULTS.colorGrading }

    try {
      // Use all frames for color analysis
      colorGrading = await analyzeColorGrading(frames)
    } catch (error) {
      console.warn('Color analysis failed, using defaults:', error)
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
      message: 'Finalizing style profile...',
    })

    // Stage 6: Determine text positioning
    const textPositioning: TextPositionProfile = {
      x: 0.5,  // Centered horizontally
      y: captionStyle.position === 'top' ? 0.15 :
         captionStyle.position === 'center' ? 0.5 : 0.85,
      avoidSubject: false,
      subjectMaskEnabled: captionStyle.behindSubject,
    }

    // Stage 7: Create the profile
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

    const colorGrading = await analyzeColorGrading(frames)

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

    // Try to fetch headers to verify it's accessible
    const response = await fetch(url, { method: 'HEAD' })

    if (!response.ok) {
      return { valid: false, error: `Video not accessible (${response.status})` }
    }

    // Check content type
    const contentType = response.headers.get('content-type')

    if (contentType && !contentType.includes('video')) {
      return { valid: false, error: 'URL does not point to a video file' }
    }

    return { valid: true }
  } catch (error) {
    return {
      valid: false,
      error: error instanceof Error ? error.message : 'Invalid URL',
    }
  }
}
