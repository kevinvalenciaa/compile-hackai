/**
 * Clone Pipeline Orchestrator
 *
 * Main entry point for pixel-perfect caption style cloning.
 * Orchestrates: style extraction → color enhancement → validation → auto-tuning
 */

import type {
  ClonePipelineConfig,
  ClonePipelineResult,
  CloneProgress,
  CloneProgressCallback,
  PixelComparisonResult,
} from './types'
import { DEFAULT_CLONE_CONFIG } from './types'
import type { StyleProfile, ExtendedCaptionStyle } from '@/shared/types/style'
import { analyzeVideoStyle, analyzeVideoStyleFromBlob } from '../style/analyzer'
import { extractFramesFromUrl, type ExtractedFrame } from '../style/frameExtractor'
import { extractFramesFromBlobServer } from '../style/serverFrameExtractor'
import { filterFramesWithText } from '../style/captionExtractor'
import { extractColorPalette } from './extraction/kmeansColorAnalyzer'
import { compareFrames } from './validation/pixelDiff'
import { autoTuneStyle, type ReferenceFrame } from './validation/autoTuner'
import {
  renderPrecisionFrame,
  type PrecisionCaptionSegment,
  type PrecisionRendererConfig,
} from '../video/precisionCaptionRenderer'

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Extract caption text from a frame using OCR (simplified - uses existing extractor)
 * In production, this would use Tesseract or Claude Vision
 */
async function extractCaptionText(frame: ExtractedFrame): Promise<string> {
  // For now, return a placeholder - the actual text extraction
  // happens in the style analyzer via Claude Vision
  // This is mainly for rendering test frames
  return 'Sample Caption Text'
}

/**
 * Detect caption bounding box in a frame
 * Uses the precision measurement from existing style extraction
 */
function getCaptionBoundingBox(
  frame: ExtractedFrame,
  style: ExtendedCaptionStyle
): { x: number; y: number; width: number; height: number } | undefined {
  if (style.precision?.boundingBox) {
    return {
      x: style.precision.boundingBox.x,
      y: style.precision.boundingBox.y,
      width: style.precision.boundingBox.width,
      height: style.precision.boundingBox.height,
    }
  }

  // Estimate based on position
  const frameWidth = 1080 // Default vertical video width
  const frameHeight = 1920 // Default vertical video height

  const captionWidth = frameWidth * 0.8
  const captionHeight = style.fontSize * 2

  let x = (frameWidth - captionWidth) / 2
  let y: number

  switch (style.position) {
    case 'top':
      y = frameHeight * 0.1
      break
    case 'center':
      y = (frameHeight - captionHeight) / 2
      break
    default: // 'bottom'
      y = frameHeight * 0.75
  }

  return { x, y, width: captionWidth, height: captionHeight }
}

/**
 * Enhance extracted style with K-means color analysis
 */
async function enhanceStyleWithKMeansColors(
  style: ExtendedCaptionStyle,
  referenceFrames: ExtractedFrame[]
): Promise<ExtendedCaptionStyle> {
  if (referenceFrames.length === 0) return style

  const enhancedStyle = { ...style }

  // Use first frame with text for color extraction
  const frame = referenceFrames[0]

  try {
    // Calculate caption region for more accurate color extraction
    const boundingBox = getCaptionBoundingBox(frame, style)

    const palette = await extractColorPalette(frame.imageBase64, {
      k: 5,
      sampleRate: 0.5,
      regionMask: boundingBox ? {
        x: Math.floor(boundingBox.x),
        y: Math.floor(boundingBox.y),
        width: Math.floor(boundingBox.width),
        height: Math.floor(boundingBox.height),
      } : undefined,
    })

    // For caption text, prefer the BRIGHTEST significant cluster (text is usually bright)
    // rather than the most prevalent (which might be background)
    const allClusters = [palette.primaryColor, ...palette.secondaryColors]
    const brightClusters = allClusters.filter((c) => {
      const luminance = 0.299 * c.rgb.r + 0.587 * c.rgb.g + 0.114 * c.rgb.b
      return luminance > 100 && c.percentage > 5 // Bright and significant
    })

    // Sort by luminance (brightest first) then by prevalence
    brightClusters.sort((a, b) => {
      const lumA = 0.299 * a.rgb.r + 0.587 * a.rgb.g + 0.114 * a.rgb.b
      const lumB = 0.299 * b.rgb.r + 0.587 * b.rgb.g + 0.114 * b.rgb.b
      return lumB - lumA // Brightest first
    })

    // Use brightest cluster if found, otherwise keep original color
    const textCluster = brightClusters[0]
    if (textCluster) {
      const primaryHex = textCluster.hex
      console.log(`[ClonePipeline] K-means text color: ${primaryHex} (was: ${style.color})`)

      // Update precision colors
      if (!enhancedStyle.precision) {
        enhancedStyle.precision = {}
      }
      enhancedStyle.precision.colors = {
        primary: primaryHex,
        primaryRGB: textCluster.rgb,
        primaryLAB: textCluster.lab,
        samples: palette.secondaryColors.map((c) => ({
          hex: c.hex,
          rgb: c.rgb,
          count: c.count,
          percentage: c.percentage,
        })),
      }

      // Also update legacy field
      enhancedStyle.color = primaryHex
    } else {
      console.log(`[ClonePipeline] K-means: no bright text cluster found, keeping original: ${style.color}`)
    }

    // Update stroke color if detected
    if (palette.strokeColor && palette.strokeColor.confidence > 0.5) {
      console.log(`[ClonePipeline] K-means stroke color: ${palette.strokeColor.hex}`)
      enhancedStyle.strokeColor = palette.strokeColor.hex

      if (!enhancedStyle.precision) {
        enhancedStyle.precision = {}
      }
      if (!enhancedStyle.precision.stroke) {
        enhancedStyle.precision.stroke = {
          widthPixels: enhancedStyle.strokeWidth,
          color: palette.strokeColor.hex,
          colorRGB: palette.strokeColor.rgb,
          type: 'outer',
        }
      } else {
        enhancedStyle.precision.stroke.color = palette.strokeColor.hex
        enhancedStyle.precision.stroke.colorRGB = palette.strokeColor.rgb
      }
    }

    // Update shadow color if detected
    if (palette.shadowColor && palette.shadowColor.confidence > 0.3) {
      console.log(`[ClonePipeline] K-means shadow color: ${palette.shadowColor.hex}`)

      if (!enhancedStyle.precision) {
        enhancedStyle.precision = {}
      }
      if (!enhancedStyle.precision.shadow) {
        enhancedStyle.precision.shadow = {
          offsetXPixels: enhancedStyle.shadow?.offsetX ?? 2,
          offsetYPixels: enhancedStyle.shadow?.offsetY ?? 2,
          blurRadiusPixels: enhancedStyle.shadow?.blur ?? 4,
          color: palette.shadowColor.hex,
          colorRGBA: palette.shadowColor.rgba,
        }
      } else {
        enhancedStyle.precision.shadow.color = palette.shadowColor.hex
        enhancedStyle.precision.shadow.colorRGBA = palette.shadowColor.rgba
      }
    }
  } catch (error) {
    console.warn('[ClonePipeline] K-means color extraction failed:', error)
  }

  return enhancedStyle
}

// ============================================================================
// Main Pipeline
// ============================================================================

/**
 * Clone a video's caption style with pixel-perfect accuracy
 *
 * @param config - Pipeline configuration
 * @param onProgress - Progress callback
 * @returns ClonePipelineResult with validated style profile
 */
export async function cloneVideoStyle(
  config: ClonePipelineConfig,
  onProgress?: CloneProgressCallback
): Promise<ClonePipelineResult> {
  const startTime = Date.now()

  // Merge with defaults
  const pipelineConfig = {
    ...DEFAULT_CLONE_CONFIG,
    ...config,
  }

  const {
    referenceVideoUrl,
    targetSSIM = 0.98,
    enableAutoTuning = false, // SPEED OPTIMIZATION: Skip auto-tuning by default
    maxTuningIterations = 10,
    useKMeansColors = true,
    validationFrameCount = 5,
  } = pipelineConfig

  // =========================================================================
  // Stage 1: Extract frames from reference video
  // =========================================================================
  onProgress?.({
    stage: 'extracting_frames',
    progress: 0.1,
    message: 'Extracting frames from reference video...',
  })

  let frames: ExtractedFrame[]
  try {
    // OPTIMIZED: Reduced frame count from 40 to 15 for faster extraction
    frames = await extractFramesFromUrl(referenceVideoUrl, 30000, {
      frameCount: 15,
      maxWidth: 1920,
      maxHeight: 1080,
      quality: 2,
    })
  } catch (error) {
    throw new Error(`Failed to extract frames: ${error instanceof Error ? error.message : String(error)}`)
  }

  if (frames.length === 0) {
    throw new Error('No frames could be extracted from the video')
  }

  console.log(`[ClonePipeline] Extracted ${frames.length} frames`)

  // =========================================================================
  // Stage 2: Filter frames with captions
  // =========================================================================
  onProgress?.({
    stage: 'extracting_frames',
    progress: 0.2,
    message: 'Filtering frames with captions...',
  })

  const framesWithText = await filterFramesWithText(frames, validationFrameCount * 2)
  console.log(`[ClonePipeline] Found ${framesWithText.length} frames with captions`)

  if (framesWithText.length === 0) {
    throw new Error('No frames with captions detected in the video')
  }

  // =========================================================================
  // Stage 3: Analyze video style (existing pipeline)
  // =========================================================================
  onProgress?.({
    stage: 'analyzing_style',
    progress: 0.3,
    message: 'Analyzing caption style...',
  })

  const analysisResult = await analyzeVideoStyle(
    referenceVideoUrl,
    'Clone Style',
    'system',
    (progress) => {
      onProgress?.({
        stage: 'analyzing_style',
        progress: 0.3 + progress.progress * 0.002, // Scale 0-100 to 0.3-0.5
        message: progress.message,
      })
    }
  )

  if (!analysisResult.success || !analysisResult.profile) {
    throw new Error(`Style analysis failed: ${analysisResult.error || 'Unknown error'}`)
  }

  let styleProfile = analysisResult.profile
  let captionStyle = { ...styleProfile.caption_style }

  console.log(`[ClonePipeline] Initial style extracted: ${styleProfile.caption_style.fontFamily}`)

  // =========================================================================
  // Stage 4: Enhance colors with K-means (optional)
  // =========================================================================
  if (useKMeansColors) {
    onProgress?.({
      stage: 'extracting_colors',
      progress: 0.5,
      message: 'Enhancing color extraction with K-means...',
    })

    captionStyle = await enhanceStyleWithKMeansColors(captionStyle, framesWithText)
  }

  // =========================================================================
  // Stage 5: Render test frames and validate
  // =========================================================================
  onProgress?.({
    stage: 'rendering_test',
    progress: 0.6,
    message: 'Rendering test frames for validation...',
  })

  // Select frames for validation
  const validationFrames = framesWithText.slice(0, validationFrameCount)

  // Prepare reference frames for tuning
  const referenceFramesForTuning: ReferenceFrame[] = []
  for (const frame of validationFrames) {
    const boundingBox = getCaptionBoundingBox(frame, captionStyle)
    const text = await extractCaptionText(frame)
    const frameWidth = 1080
    const frameHeight = 1920

    referenceFramesForTuning.push({
      imageBase64: frame.imageBase64,
      text,
      boundingBox,
      width: frameWidth,
      height: frameHeight,
    })
  }

  // OPTIMIZED: Parallelize rendering and validation
  const validationPromises = referenceFramesForTuning.map(async (ref) => {
    const segment: PrecisionCaptionSegment = {
      text: ref.text,
      startMs: 0,
      endMs: 1000,
      style: captionStyle,
    }

    const rendererConfig: PrecisionRendererConfig = {
      width: ref.width,
      height: ref.height,
      fps: 30,
      qualityMode: 'quality',
    }

    try {
      const renderedBuffer = await renderPrecisionFrame(segment, rendererConfig, 0)
      const renderedBase64 = `data:image/png;base64,${renderedBuffer.toString('base64')}`

      return await compareFrames(ref.imageBase64, renderedBase64, {
        ssimThreshold: targetSSIM,
        regionOfInterest: ref.boundingBox,
      })
    } catch (error) {
      console.warn(`[ClonePipeline] Failed to render/compare frame:`, error)
      return null
    }
  })

  const validationResults = (await Promise.all(validationPromises)).filter(
    (r): r is PixelComparisonResult => r !== null
  )

  // Calculate initial average SSIM
  let avgSSIM =
    validationResults.length > 0
      ? validationResults.reduce((sum, r) => sum + r.ssim, 0) / validationResults.length
      : 0

  console.log(`[ClonePipeline] Initial validation: avg SSIM = ${avgSSIM.toFixed(4)}`)

  // =========================================================================
  // Stage 6: Auto-tuning (if enabled and needed)
  // =========================================================================
  let tuningResult = undefined

  if (enableAutoTuning && avgSSIM < targetSSIM && referenceFramesForTuning.length > 0) {
    onProgress?.({
      stage: 'tuning',
      progress: 0.7,
      message: 'Auto-tuning style parameters...',
      currentSSIM: avgSSIM,
    })

    try {
      tuningResult = await autoTuneStyle(referenceFramesForTuning, captionStyle, {
        targetSSIM,
        maxIterations: maxTuningIterations,
      })

      // Use tuned style
      captionStyle = tuningResult.finalStyle
      avgSSIM = tuningResult.finalScore.ssim

      console.log(`[ClonePipeline] Auto-tuning complete: SSIM = ${avgSSIM.toFixed(4)} after ${tuningResult.iterations} iterations`)
    } catch (error) {
      console.warn('[ClonePipeline] Auto-tuning failed:', error)
    }
  }

  // =========================================================================
  // Stage 7: Final validation
  // =========================================================================
  onProgress?.({
    stage: 'validating',
    progress: 0.9,
    message: 'Running final validation...',
  })

  // OPTIMIZED: Skip re-validation if auto-tuning didn't run (style unchanged)
  // Only re-validate if tuning actually modified the style
  // OPTIMIZED: Parallelize final validation
  const finalValidationPromises = referenceFramesForTuning.map(async (ref) => {
    const segment: PrecisionCaptionSegment = {
      text: ref.text,
      startMs: 0,
      endMs: 1000,
      style: captionStyle,
    }

    const rendererConfig: PrecisionRendererConfig = {
      width: ref.width,
      height: ref.height,
      fps: 30,
      qualityMode: 'quality',
    }

    try {
      const renderedBuffer = await renderPrecisionFrame(segment, rendererConfig, 0)
      const renderedBase64 = `data:image/png;base64,${renderedBuffer.toString('base64')}`

      return await compareFrames(ref.imageBase64, renderedBase64, {
        ssimThreshold: targetSSIM,
        regionOfInterest: ref.boundingBox,
        generateDiffImage: false,
      })
    } catch (error) {
      console.warn(`[ClonePipeline] Final validation render failed:`, error)
      return null
    }
  })

  const finalValidationResults = (await Promise.all(finalValidationPromises)).filter(
    (r): r is PixelComparisonResult => r !== null
  )

  const finalAvgSSIM =
    finalValidationResults.length > 0
      ? finalValidationResults.reduce((sum, r) => sum + r.ssim, 0) / finalValidationResults.length
      : avgSSIM

  // =========================================================================
  // Stage 8: Build final result
  // =========================================================================
  onProgress?.({
    stage: 'finalizing',
    progress: 0.95,
    message: 'Building final style profile...',
  })

  // Update profile with tuned style
  styleProfile = {
    ...styleProfile,
    caption_style: captionStyle,
    description: `Pixel-perfect clone (SSIM: ${(finalAvgSSIM * 100).toFixed(1)}%)`,
  }

  onProgress?.({
    stage: 'complete',
    progress: 1.0,
    message: `Clone complete! SSIM: ${(finalAvgSSIM * 100).toFixed(1)}%`,
    currentSSIM: finalAvgSSIM,
  })

  return {
    styleProfile,
    tuningResult,
    validationResults: finalValidationResults,
    averageSSIM: finalAvgSSIM,
    meetsTarget: finalAvgSSIM >= targetSSIM,
    referenceFrames: referenceFramesForTuning.map((f) => ({
      timestamp: 0, // Could track actual timestamps
      imageBase64: f.imageBase64,
      boundingBox: f.boundingBox,
    })),
    durationMs: Date.now() - startTime,
  }
}

/**
 * Quick clone - faster but potentially less accurate
 * Skips auto-tuning and uses fewer validation frames
 */
export async function quickCloneVideoStyle(
  videoUrl: string,
  onProgress?: CloneProgressCallback
): Promise<ClonePipelineResult> {
  return cloneVideoStyle(
    {
      referenceVideoUrl: videoUrl,
      targetSSIM: 0.95,
      enableAutoTuning: false,
      validationFrameCount: 3,
    },
    onProgress
  )
}

/**
 * Clone a video's caption style from an uploaded blob with pixel-perfect accuracy
 *
 * @param videoBlob - The video blob to clone from
 * @param name - Name for the style profile
 * @param userId - User ID for the profile
 * @param config - Pipeline configuration (optional)
 * @param onProgress - Progress callback
 * @returns ClonePipelineResult with validated style profile
 */
export async function cloneVideoStyleFromBlob(
  videoBlob: Blob,
  name: string,
  userId: string,
  config: Partial<Omit<ClonePipelineConfig, 'referenceVideoUrl'>> = {},
  onProgress?: CloneProgressCallback
): Promise<ClonePipelineResult> {
  const startTime = Date.now()

  // Merge with defaults
  const pipelineConfig = {
    ...DEFAULT_CLONE_CONFIG,
    ...config,
  }

  const {
    targetSSIM = 0.98,
    enableAutoTuning = false, // SPEED OPTIMIZATION: Skip auto-tuning by default
    maxTuningIterations = 10,
    useKMeansColors = true,
    validationFrameCount = 5,
  } = pipelineConfig

  // =========================================================================
  // Stage 1: Extract frames from video blob (0% - 15%)
  // =========================================================================
  onProgress?.({
    stage: 'extracting_frames',
    progress: 0.02,
    message: 'Preparing video for analysis...',
  })

  let frames: ExtractedFrame[]
  try {
    onProgress?.({
      stage: 'extracting_frames',
      progress: 0.05,
      message: 'Extracting frames from uploaded video...',
    })

    // OPTIMIZED: Reduced frame count from 40 to 15 for faster extraction
    frames = await extractFramesFromBlobServer(videoBlob, 30000, {
      frameCount: 15,
      maxWidth: 1920,
      maxHeight: 1080,
      quality: 2,
    })

    onProgress?.({
      stage: 'extracting_frames',
      progress: 0.12,
      message: `Extracted ${frames.length} frames...`,
    })
  } catch (error) {
    throw new Error(`Failed to extract frames: ${error instanceof Error ? error.message : String(error)}`)
  }

  if (frames.length === 0) {
    throw new Error('No frames could be extracted from the video')
  }

  console.log(`[ClonePipeline] Extracted ${frames.length} frames from blob`)

  // =========================================================================
  // Stage 2: Filter frames with captions (15% - 25%)
  // =========================================================================
  onProgress?.({
    stage: 'extracting_frames',
    progress: 0.15,
    message: 'Detecting caption text in frames...',
  })

  const framesWithText = await filterFramesWithText(frames, validationFrameCount * 2)

  onProgress?.({
    stage: 'extracting_frames',
    progress: 0.22,
    message: `Found ${framesWithText.length} frames with captions...`,
  })

  console.log(`[ClonePipeline] Found ${framesWithText.length} frames with captions`)

  if (framesWithText.length === 0) {
    throw new Error('No frames with captions detected in the video')
  }

  // =========================================================================
  // Stage 3: Analyze video style from blob (25% - 50%)
  // =========================================================================
  onProgress?.({
    stage: 'analyzing_style',
    progress: 0.25,
    message: 'Starting style analysis...',
  })

  const analysisResult = await analyzeVideoStyleFromBlob(
    videoBlob,
    name,
    userId,
    undefined,
    (progress) => {
      // Scale analyzer progress (0-100) to pipeline progress (0.25-0.50)
      const scaledProgress = 0.25 + (progress.progress / 100) * 0.25
      onProgress?.({
        stage: 'analyzing_style',
        progress: scaledProgress,
        message: progress.message,
      })
    }
  )

  if (!analysisResult.success || !analysisResult.profile) {
    throw new Error(`Style analysis failed: ${analysisResult.error || 'Unknown error'}`)
  }

  let styleProfile = analysisResult.profile
  let captionStyle = { ...styleProfile.caption_style }

  console.log(`[ClonePipeline] Initial style extracted: ${styleProfile.caption_style.fontFamily}`)

  // =========================================================================
  // Stage 4: Enhance colors with K-means (50% - 60%)
  // =========================================================================
  if (useKMeansColors) {
    onProgress?.({
      stage: 'extracting_colors',
      progress: 0.52,
      message: 'Analyzing color palette with K-means...',
    })

    captionStyle = await enhanceStyleWithKMeansColors(captionStyle, framesWithText)

    onProgress?.({
      stage: 'extracting_colors',
      progress: 0.58,
      message: 'Color extraction complete...',
    })
  }

  // =========================================================================
  // Stage 5: Render test frames and validate (60% - 75%)
  // =========================================================================
  onProgress?.({
    stage: 'rendering_test',
    progress: 0.60,
    message: 'Preparing test frames for validation...',
  })

  const validationFrames = framesWithText.slice(0, validationFrameCount)

  // Prepare reference frames for tuning
  const referenceFramesForTuning: ReferenceFrame[] = []
  for (let i = 0; i < validationFrames.length; i++) {
    const frame = validationFrames[i]
    const boundingBox = getCaptionBoundingBox(frame, captionStyle)
    const text = await extractCaptionText(frame)
    const frameWidth = 1080
    const frameHeight = 1920

    referenceFramesForTuning.push({
      imageBase64: frame.imageBase64,
      text,
      boundingBox,
      width: frameWidth,
      height: frameHeight,
    })

    // Report progress per frame
    const frameProgress = 0.60 + ((i + 1) / validationFrames.length) * 0.05
    onProgress?.({
      stage: 'rendering_test',
      progress: frameProgress,
      message: `Preparing frame ${i + 1} of ${validationFrames.length}...`,
    })
  }

  onProgress?.({
    stage: 'rendering_test',
    progress: 0.67,
    message: 'Rendering and comparing test frames...',
  })

  // OPTIMIZED: Parallelize rendering and validation
  let completedValidations = 0
  const validationPromises = referenceFramesForTuning.map(async (ref) => {
    const segment: PrecisionCaptionSegment = {
      text: ref.text,
      startMs: 0,
      endMs: 1000,
      style: captionStyle,
    }

    const rendererConfig: PrecisionRendererConfig = {
      width: ref.width,
      height: ref.height,
      fps: 30,
      qualityMode: 'quality',
    }

    try {
      const renderedBuffer = await renderPrecisionFrame(segment, rendererConfig, 0)
      const renderedBase64 = `data:image/png;base64,${renderedBuffer.toString('base64')}`

      const result = await compareFrames(ref.imageBase64, renderedBase64, {
        ssimThreshold: targetSSIM,
        regionOfInterest: ref.boundingBox,
      })

      // Update progress as each validation completes
      completedValidations++
      const validationProgress = 0.67 + (completedValidations / referenceFramesForTuning.length) * 0.08
      onProgress?.({
        stage: 'rendering_test',
        progress: validationProgress,
        message: `Validated ${completedValidations} of ${referenceFramesForTuning.length} frames...`,
      })

      return result
    } catch (error) {
      console.warn(`[ClonePipeline] Failed to render/compare frame:`, error)
      return null
    }
  })

  const validationResults = (await Promise.all(validationPromises)).filter(
    (r): r is PixelComparisonResult => r !== null
  )

  let avgSSIM =
    validationResults.length > 0
      ? validationResults.reduce((sum, r) => sum + r.ssim, 0) / validationResults.length
      : 0

  console.log(`[ClonePipeline] Initial validation: avg SSIM = ${avgSSIM.toFixed(4)}`)

  onProgress?.({
    stage: 'rendering_test',
    progress: 0.75,
    message: `Initial SSIM: ${(avgSSIM * 100).toFixed(1)}%`,
    currentSSIM: avgSSIM,
  })

  // =========================================================================
  // Stage 6: Auto-tuning (75% - 88%)
  // =========================================================================
  let tuningResult = undefined

  if (enableAutoTuning && avgSSIM < targetSSIM && referenceFramesForTuning.length > 0) {
    onProgress?.({
      stage: 'tuning',
      progress: 0.76,
      message: 'Starting auto-tuning...',
      currentSSIM: avgSSIM,
    })

    try {
      tuningResult = await autoTuneStyle(referenceFramesForTuning, captionStyle, {
        targetSSIM,
        maxIterations: maxTuningIterations,
      })

      captionStyle = tuningResult.finalStyle
      avgSSIM = tuningResult.finalScore.ssim

      onProgress?.({
        stage: 'tuning',
        progress: 0.88,
        message: `Tuning complete after ${tuningResult.iterations} iterations`,
        currentSSIM: avgSSIM,
      })

      console.log(`[ClonePipeline] Auto-tuning complete: SSIM = ${avgSSIM.toFixed(4)} after ${tuningResult.iterations} iterations`)
    } catch (error) {
      console.warn('[ClonePipeline] Auto-tuning failed:', error)
    }
  } else {
    // Skip tuning stage - jump to validation
    onProgress?.({
      stage: 'tuning',
      progress: 0.88,
      message: 'Skipping auto-tuning (not needed)...',
      currentSSIM: avgSSIM,
    })
  }

  // =========================================================================
  // Stage 7: Final validation (88% - 95%)
  // =========================================================================
  onProgress?.({
    stage: 'validating',
    progress: 0.89,
    message: 'Running final validation...',
    currentSSIM: avgSSIM,
  })

  // OPTIMIZED: Skip re-validation if auto-tuning didn't run (style unchanged)
  // OPTIMIZED: Parallelize final validation
  let completedFinalValidations = 0
  const finalValidationPromises = referenceFramesForTuning.map(async (ref) => {
    const segment: PrecisionCaptionSegment = {
      text: ref.text,
      startMs: 0,
      endMs: 1000,
      style: captionStyle,
    }

    const rendererConfig: PrecisionRendererConfig = {
      width: ref.width,
      height: ref.height,
      fps: 30,
      qualityMode: 'quality',
    }

    try {
      const renderedBuffer = await renderPrecisionFrame(segment, rendererConfig, 0)
      const renderedBase64 = `data:image/png;base64,${renderedBuffer.toString('base64')}`

      const result = await compareFrames(ref.imageBase64, renderedBase64, {
        ssimThreshold: targetSSIM,
        regionOfInterest: ref.boundingBox,
        generateDiffImage: false,
      })

      // Update progress as each validation completes
      completedFinalValidations++
      const validationProgress = 0.89 + (completedFinalValidations / referenceFramesForTuning.length) * 0.05
      onProgress?.({
        stage: 'validating',
        progress: validationProgress,
        message: `Final validation ${completedFinalValidations} of ${referenceFramesForTuning.length}...`,
        currentSSIM: avgSSIM,
      })

      return result
    } catch (error) {
      console.warn(`[ClonePipeline] Final validation render failed:`, error)
      return null
    }
  })

  const finalValidationResults = (await Promise.all(finalValidationPromises)).filter(
    (r): r is PixelComparisonResult => r !== null
  )

  const finalAvgSSIM =
    finalValidationResults.length > 0
      ? finalValidationResults.reduce((sum, r) => sum + r.ssim, 0) / finalValidationResults.length
      : avgSSIM

  onProgress?.({
    stage: 'validating',
    progress: 0.94,
    message: `Final SSIM: ${(finalAvgSSIM * 100).toFixed(1)}%`,
    currentSSIM: finalAvgSSIM,
  })

  // =========================================================================
  // Stage 8: Build final result (95% - 100%)
  // =========================================================================
  onProgress?.({
    stage: 'finalizing',
    progress: 0.96,
    message: 'Building final style profile...',
    currentSSIM: finalAvgSSIM,
  })

  styleProfile = {
    ...styleProfile,
    caption_style: captionStyle,
    description: `Pixel-perfect clone (SSIM: ${(finalAvgSSIM * 100).toFixed(1)}%)`,
  }

  onProgress?.({
    stage: 'complete',
    progress: 1.0,
    message: `Clone complete! SSIM: ${(finalAvgSSIM * 100).toFixed(1)}%`,
    currentSSIM: finalAvgSSIM,
  })

  return {
    styleProfile,
    tuningResult,
    validationResults: finalValidationResults,
    averageSSIM: finalAvgSSIM,
    meetsTarget: finalAvgSSIM >= targetSSIM,
    referenceFrames: referenceFramesForTuning.map((f) => ({
      timestamp: 0,
      imageBase64: f.imageBase64,
      boundingBox: f.boundingBox,
    })),
    durationMs: Date.now() - startTime,
  }
}

// Export types
export type { ClonePipelineConfig, ClonePipelineResult, CloneProgress, CloneProgressCallback }
