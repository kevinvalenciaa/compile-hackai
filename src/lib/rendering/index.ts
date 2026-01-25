/**
 * Compile Rendering Engine
 *
 * PIXI.js-based video composition engine adapted from OmniClip.
 * Provides real-time preview rendering for the Compile video editor.
 */

// Core engine components
export { Compositor } from './engine/Compositor'
export { VideoManager } from './engine/VideoManager'
export { ImageManager } from './engine/ImageManager'

// Adapter functions
export {
  compileToEffects,
  compileTimeline,
  getEditedDuration,
  getEffectiveTimeRanges,
  rawTimeToEditedTime,
} from './adapter/compileToEffects'

// Preview engine (high-level API)
export { PreviewEngine, createPreviewEngine } from './PreviewEngine'
export type { PreviewEngineConfig, PreviewState } from './PreviewEngine'

// React hooks
export { usePreviewEngine, isPixiPreviewEnabled } from './hooks/usePreviewEngine'

// Type exports
export type {
  // Effect types
  Effect,
  EffectRect,
  VideoEffect,
  AudioEffect,
  ImageEffect,
  TextEffect,
  AnyEffect,
  VisualEffect,
  // Track types
  RenderTrack,
  // Transition types
  RenderTransition,
  // Animation types
  AnimationInType,
  AnimationOutType,
  RenderAnimation,
  // Filter types
  FilterType,
  RenderFilter,
  // State types
  RenderState,
  PlaybackState,
  RenderSettings,
  // Compiled timeline
  CompiledTimeline,
  CompiledVideoSegment,
  // Events
  CompositorEvents,
} from './types'
