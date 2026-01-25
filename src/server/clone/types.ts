/**
 * Clone Pipeline Type Definitions
 *
 * Types for pixel-perfect caption style cloning with validation and auto-tuning.
 */

import type { ExtendedCaptionStyle, StyleProfile } from '@/shared/types/style'

// Re-export for convenience
export type { ExtendedCaptionStyle, StyleProfile }

// ============================================================================
// RGB/LAB Color Types
// ============================================================================

export interface RGB {
  r: number
  g: number
  b: number
}

export interface RGBA extends RGB {
  a: number
}

export interface LAB {
  l: number
  a: number
  b: number
}

// ============================================================================
// Pixel Comparison Types
// ============================================================================

/**
 * Result of comparing two images pixel-by-pixel
 */
export interface PixelComparisonResult {
  /** Structural Similarity Index (0-1, higher is better, target: >= 0.98) */
  ssim: number
  /** Mean Squared Error (lower is better) */
  mse: number
  /** Peak Signal-to-Noise Ratio in dB (higher is better, target: > 40dB) */
  psnr: number
  /** CIE Delta E 2000 color difference (lower is better, target: < 3) */
  colorDeltaE: number
  /** Weighted overall score combining all metrics (0-1) */
  overallScore: number
  /** Whether the comparison passed the threshold */
  passed: boolean
  /** Per-channel SSIM scores */
  channelSSIM?: {
    red: number
    green: number
    blue: number
    luminance: number
  }
  /** Optional diff image as base64 PNG (red = different, green = same) */
  diffImageBase64?: string
}

/**
 * Options for pixel comparison
 */
export interface ComparisonOptions {
  /** SSIM threshold for passing (default: 0.98) */
  ssimThreshold?: number
  /** Delta E tolerance for color matching (default: 3) */
  colorTolerance?: number
  /** Generate a visual diff image */
  generateDiffImage?: boolean
  /** Region of interest to compare (crop before comparing) */
  regionOfInterest?: {
    x: number
    y: number
    width: number
    height: number
  }
  /** Weights for overall score calculation */
  weights?: {
    ssim?: number      // default: 0.5
    colorDeltaE?: number // default: 0.3
    mse?: number       // default: 0.2
  }
}

// ============================================================================
// K-Means Color Extraction Types
// ============================================================================

/**
 * A color cluster from K-means analysis
 */
export interface ColorCluster {
  /** Hex color code */
  hex: string
  /** RGB values */
  rgb: RGB
  /** LAB values for perceptual comparison */
  lab: LAB
  /** Number of pixels in this cluster */
  count: number
  /** Percentage of total pixels */
  percentage: number
  /** Centroid position if tracked */
  centroid?: { x: number; y: number }
}

/**
 * Complete color palette extracted from an image
 */
export interface ExtractedColorPalette {
  /** Primary/dominant text color */
  primaryColor: ColorCluster
  /** Secondary colors in order of prevalence */
  secondaryColors: ColorCluster[]
  /** Detected stroke color (from edge analysis) */
  strokeColor?: {
    hex: string
    rgb: RGB
    confidence: number
  }
  /** Detected shadow color (from offset analysis) */
  shadowColor?: {
    hex: string
    rgba: RGBA
    confidence: number
  }
  /** Background color if detected */
  backgroundColor?: {
    hex: string
    rgb: RGB
    isTransparent: boolean
  }
  /** Total number of colors analyzed */
  totalPixelsAnalyzed: number
}

/**
 * Options for K-means color extraction
 */
export interface KMeansOptions {
  /** Number of clusters (default: 5) */
  k?: number
  /** Maximum iterations for convergence (default: 20) */
  maxIterations?: number
  /** Convergence threshold (default: 0.001) */
  convergenceThreshold?: number
  /** Pixel sampling rate to speed up large images (default: 1.0 = all pixels) */
  sampleRate?: number
  /** Optional mask to focus on specific region */
  regionMask?: {
    x: number
    y: number
    width: number
    height: number
  }
  /** Use K-means++ initialization (default: true) */
  kMeansPlusPlus?: boolean
}

// ============================================================================
// Auto-Tuning Types
// ============================================================================

/**
 * Configuration for the auto-tuning feedback loop
 */
export interface TuningConfig {
  /** Target SSIM score to achieve (default: 0.98) */
  targetSSIM: number
  /** Maximum tuning iterations (default: 10) */
  maxIterations: number
  /** Stop if improvement is less than this (default: 0.001) */
  convergenceThreshold: number
  /** Step sizes for parameter adjustments */
  parameterSteps: {
    fontSize: number        // default: 0.5 (pixels)
    positionX: number       // default: 0.5 (percent)
    positionY: number       // default: 0.5 (percent)
    strokeWidth: number     // default: 0.25 (pixels)
    shadowBlur: number      // default: 0.5 (pixels)
    shadowOffsetX: number   // default: 0.5 (pixels)
    shadowOffsetY: number   // default: 0.5 (pixels)
    letterSpacing: number   // default: 0.01 (em)
  }
  /** Parameters to tune (in priority order) */
  tunableParameters: TunableParameter[]
}

/**
 * A parameter that can be tuned
 */
export type TunableParameter =
  | 'fontSize'
  | 'positionX'
  | 'positionY'
  | 'strokeWidth'
  | 'shadowBlur'
  | 'shadowOffsetX'
  | 'shadowOffsetY'
  | 'letterSpacing'
  | 'color'
  | 'strokeColor'

/**
 * Record of a single parameter adjustment during tuning
 */
export interface ParameterAdjustment {
  /** Which parameter was adjusted */
  parameter: TunableParameter
  /** Previous value */
  previousValue: number | string
  /** New value after adjustment */
  newValue: number | string
  /** Change in SSIM score from this adjustment */
  ssimDelta: number
  /** Direction of adjustment (-1, 0, +1) */
  direction: number
}

/**
 * Result of a single tuning iteration
 */
export interface TuningIteration {
  /** Iteration number (1-based) */
  iteration: number
  /** SSIM score at start of this iteration */
  ssimBefore: number
  /** SSIM score after adjustments */
  ssimAfter: number
  /** Adjustments made in this iteration */
  adjustments: ParameterAdjustment[]
  /** Style used in this iteration */
  style: ExtendedCaptionStyle
}

/**
 * Final result of the auto-tuning process
 */
export interface TuningResult {
  /** The final tuned style */
  finalStyle: ExtendedCaptionStyle
  /** Total number of iterations performed */
  iterations: number
  /** Whether the tuning converged to target */
  converged: boolean
  /** Final pixel comparison score */
  finalScore: PixelComparisonResult
  /** History of all iterations */
  iterationHistory: TuningIteration[]
  /** Total time taken in milliseconds */
  durationMs: number
}

// ============================================================================
// Clone Pipeline Types
// ============================================================================

/**
 * Configuration for the clone pipeline
 */
export interface ClonePipelineConfig {
  /** URL of the reference video to clone style from */
  referenceVideoUrl: string
  /** Specific frame timestamps to use as reference (optional) */
  referenceFrameTimestamps?: number[]
  /** Target SSIM accuracy (default: 0.98) */
  targetSSIM?: number
  /** Enable auto-tuning feedback loop (default: true) */
  enableAutoTuning?: boolean
  /** Maximum tuning iterations (default: 10) */
  maxTuningIterations?: number
  /** Use K-means for color extraction (default: true) */
  useKMeansColors?: boolean
  /** Number of reference frames to validate against (default: 5) */
  validationFrameCount?: number
}

/**
 * Result of the clone pipeline
 */
export interface ClonePipelineResult {
  /** The extracted and validated style profile */
  styleProfile: StyleProfile
  /** Tuning result if auto-tuning was enabled */
  tuningResult?: TuningResult
  /** Validation results for each reference frame */
  validationResults: PixelComparisonResult[]
  /** Average SSIM across all validated frames */
  averageSSIM: number
  /** Whether the clone met the accuracy target */
  meetsTarget: boolean
  /** Reference frames used for validation (base64 images) */
  referenceFrames: Array<{
    timestamp: number
    imageBase64: string
    boundingBox?: { x: number; y: number; width: number; height: number }
  }>
  /** Total processing time in milliseconds */
  durationMs: number
}

/**
 * Progress stages for the clone pipeline
 */
export type ClonePipelineStage =
  | 'initializing'
  | 'extracting_frames'
  | 'analyzing_style'
  | 'extracting_colors'
  | 'rendering_test'
  | 'validating'
  | 'tuning'
  | 'finalizing'
  | 'complete'
  | 'error'

/**
 * Progress update during clone pipeline execution
 */
export interface CloneProgress {
  /** Current stage */
  stage: ClonePipelineStage
  /** Progress within current stage (0-1) */
  progress: number
  /** Human-readable message */
  message: string
  /** Current tuning iteration if in tuning stage */
  tuningIteration?: number
  /** Current SSIM score if available */
  currentSSIM?: number
  /** Estimated time remaining in seconds */
  estimatedTimeRemaining?: number
}

/**
 * Callback for progress updates
 */
export type CloneProgressCallback = (progress: CloneProgress) => void

// ============================================================================
// Validation Metadata Extension
// ============================================================================

/**
 * Validation metadata to be added to ExtendedCaptionStyle.precision
 */
export interface ValidationMetadata {
  /** SSIM score achieved during validation */
  ssimScore: number
  /** Number of tuning iterations performed */
  iterationsTuned: number
  /** ISO timestamp of last validation */
  lastValidated: string
  /** Average Delta E color difference */
  colorDeltaE?: number
  /** Whether the style passed validation */
  passed: boolean
}

// ============================================================================
// Default Configurations
// ============================================================================

export const DEFAULT_TUNING_CONFIG: TuningConfig = {
  targetSSIM: 0.98,
  maxIterations: 10,
  convergenceThreshold: 0.001,
  parameterSteps: {
    fontSize: 0.5,
    positionX: 0.5,
    positionY: 0.5,
    strokeWidth: 0.25,
    shadowBlur: 0.5,
    shadowOffsetX: 0.5,
    shadowOffsetY: 0.5,
    letterSpacing: 0.01,
  },
  tunableParameters: [
    'fontSize',
    'positionX',
    'positionY',
    'strokeWidth',
    'shadowBlur',
    'shadowOffsetX',
    'shadowOffsetY',
    'letterSpacing',
  ],
}

export const DEFAULT_COMPARISON_OPTIONS: ComparisonOptions = {
  ssimThreshold: 0.98,
  colorTolerance: 3,
  generateDiffImage: false,
  weights: {
    ssim: 0.5,
    colorDeltaE: 0.3,
    mse: 0.2,
  },
}

export const DEFAULT_KMEANS_OPTIONS: KMeansOptions = {
  k: 5,
  maxIterations: 20,
  convergenceThreshold: 0.001,
  sampleRate: 1.0,
  kMeansPlusPlus: true,
}

export const DEFAULT_CLONE_CONFIG: Partial<ClonePipelineConfig> = {
  targetSSIM: 0.98,
  enableAutoTuning: true,
  maxTuningIterations: 10,
  useKMeansColors: true,
  validationFrameCount: 5,
}
