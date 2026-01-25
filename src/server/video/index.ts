/**
 * Video Processing Module
 * 
 * Exports all video processing functionality including:
 * - FFmpeg transcoding and export
 * - Headless caption rendering (98%+ accuracy)
 * - Precision video export pipeline
 */

// FFmpeg utilities
export {
  needsTranscoding,
  initFFmpeg,
  transcodeForPlayback,
  generateDrawtextFilter,
  type CaptionSegmentForExport,
} from './ffmpeg'

// Legacy headless renderer
export {
  renderCaptionFrame,
  renderCaptionFrames,
  renderCaptionFramesForRange,
  renderCaptionPreview,
  batchRenderCaptionsToFiles,
  getFFmpegOverlayCommand,
  closeBrowser,
  type CaptionForHeadlessRender,
  type RenderedCaptionFrame,
  type HeadlessRendererConfig,
} from './headlessCaptionRenderer'

// Precision caption renderer (98%+ accuracy)
export {
  renderPrecisionFrame,
  renderPrecisionCaptionFrames,
  renderPrecisionCaptionsToFiles,
  renderStylePreview,
  generateFFmpegOverlayFilter,
  generateFFmpegExportCommand,
  createTransparentFrame,
  forceCloseBrowser,
  type PrecisionCaptionSegment,
  type CaptionWord,
  type RenderedFrame,
  type PrecisionRendererConfig,
  type RenderProgressCallback,
} from './precisionCaptionRenderer'

// Precision video exporter (complete pipeline)
export {
  exportVideoPrecision,
  convertToPrecisionSegments,
  estimateExportTime,
  validateExportOptions,
  type TranscriptWord,
  type EditorCaptionSegment,
  type PrecisionExportOptions,
  type ExportProgress,
  type ExportResult,
} from './precisionVideoExporter'
