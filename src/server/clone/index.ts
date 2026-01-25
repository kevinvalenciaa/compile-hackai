/**
 * Clone Module - Pixel-Perfect Caption Style Cloning
 *
 * This module provides tools for cloning caption styles from reference videos
 * with 98%+ SSIM accuracy using a validation and auto-tuning feedback loop.
 *
 * Main Components:
 * - Pipeline: End-to-end clone orchestration
 * - Validation: SSIM/MSE/PSNR pixel comparison
 * - Auto-Tuner: Iterative parameter tuning
 * - K-Means: Advanced color extraction
 */

// Pipeline
export {
  cloneVideoStyle,
  quickCloneVideoStyle,
  type ClonePipelineConfig,
  type ClonePipelineResult,
  type CloneProgress,
  type CloneProgressCallback,
} from './pipeline'

// Validation
export {
  compareFrames,
  quickSSIMCheck,
  calculateAverageDeltaE,
} from './validation/pixelDiff'

export {
  autoTuneStyle,
  quickTuneStyle,
  type ReferenceFrame,
} from './validation/autoTuner'

// Color Extraction
export {
  extractColorPalette,
  extractDominantColor,
  comparePalettes,
} from './extraction/kmeansColorAnalyzer'

// Types
export type {
  PixelComparisonResult,
  ComparisonOptions,
  TuningConfig,
  TuningResult,
  TuningIteration,
  ParameterAdjustment,
  TunableParameter,
  ExtractedColorPalette,
  ColorCluster,
  KMeansOptions,
  ValidationMetadata,
  RGB,
  RGBA,
  LAB,
} from './types'

// Default configurations
export {
  DEFAULT_COMPARISON_OPTIONS,
  DEFAULT_TUNING_CONFIG,
  DEFAULT_KMEANS_OPTIONS,
  DEFAULT_CLONE_CONFIG,
} from './types'
