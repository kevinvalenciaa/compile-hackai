/**
 * Rendering Engine Type Definitions
 *
 * These types bridge Compile's data model with the PIXI.js-based rendering engine.
 * Adapted from OmniClip's effect system.
 */

// ============================================================================
// Core Effect Types (adapted from OmniClip)
// ============================================================================

/**
 * Base effect interface - all effects have these properties
 */
export interface Effect {
  id: string
  /** Position on the timeline in milliseconds */
  start_at_position: number
  /** Total duration of the effect in milliseconds */
  duration: number
  /** In-point within the source media (milliseconds) */
  start: number
  /** Out-point within the source media (milliseconds) */
  end: number
  /** Track index (0 = topmost track) */
  track: number
}

/**
 * Rectangle properties for positioning effects on canvas
 */
export interface EffectRect {
  width: number
  height: number
  scaleX: number
  scaleY: number
  position_on_canvas: {
    x: number
    y: number
  }
  rotation: number
  pivot: {
    x: number
    y: number
  }
}

/**
 * Video effect - represents a video clip on the timeline
 */
export interface VideoEffect extends Effect {
  kind: 'video'
  /** Source URL or blob URL for the video */
  sourceUrl: string
  /** Original source file reference (for Compile clips) */
  clipId: string
  /** Thumbnail for timeline display */
  thumbnail?: string
  /** Original duration before trimming */
  raw_duration: number
  /** Canvas positioning */
  rect: EffectRect
  /** Display name */
  name: string
}

/**
 * Audio effect - represents an audio track
 */
export interface AudioEffect extends Effect {
  kind: 'audio'
  /** Source URL for the audio */
  sourceUrl: string
  /** Volume level (0-1) */
  volume: number
  /** Original duration */
  raw_duration: number
  /** Display name */
  name: string
  /** Fade in duration (ms) */
  fadeInMs?: number
  /** Fade out duration (ms) */
  fadeOutMs?: number
}

/**
 * Image effect - represents B-roll or overlay images
 */
export interface ImageEffect extends Effect {
  kind: 'image'
  /** Source URL for the image */
  sourceUrl: string
  /** Canvas positioning */
  rect: EffectRect
  /** Display name */
  name: string
  /** Optional source reference */
  sourceId?: string
}

/**
 * Text effect - represents captions or text overlays
 * Note: For Compile, we render captions via DOM overlay for CSS precision,
 * but this type is kept for future use or simpler text overlays.
 */
export interface TextEffect extends Effect {
  kind: 'text'
  /** Text content */
  text: string
  /** Font family */
  fontFamily: string
  /** Font size in pixels */
  fontSize: number
  /** Font weight */
  fontWeight: number
  /** Fill color */
  fill: string
  /** Canvas positioning */
  rect: EffectRect
  /** Stroke color (optional) */
  stroke?: string
  /** Stroke thickness */
  strokeThickness?: number
  /** Drop shadow */
  dropShadow?: boolean
  dropShadowColor?: string
  dropShadowBlur?: number
  dropShadowDistance?: number
  dropShadowAngle?: number
}

/**
 * Union type for all effect kinds
 */
export type AnyEffect = VideoEffect | AudioEffect | ImageEffect | TextEffect

/**
 * Visual effects only (excludes audio)
 */
export type VisualEffect = VideoEffect | ImageEffect | TextEffect

// ============================================================================
// Track Types
// ============================================================================

/**
 * Track configuration
 */
export interface RenderTrack {
  id: string
  /** Whether the track is locked for editing */
  locked: boolean
  /** Whether the track is visible in preview */
  visible: boolean
  /** Whether the track's audio is muted */
  muted: boolean
}

// ============================================================================
// Transition Types
// ============================================================================

/**
 * Transition between two effects
 */
export interface RenderTransition {
  id: string
  /** Duration of the transition in milliseconds */
  duration: number
  /** The effect being transitioned from */
  outgoing: VideoEffect | ImageEffect
  /** The effect being transitioned to */
  incoming: VideoEffect | ImageEffect
  /** Name of the gl-transition to use */
  transitionName: string
}

// ============================================================================
// Animation Types
// ============================================================================

export type AnimationInType =
  | 'slide-in'
  | 'fade-in'
  | 'spin-in'
  | 'bounce-in'
  | 'wipe-in'
  | 'blur-in'
  | 'zoom-in'

export type AnimationOutType =
  | 'slide-out'
  | 'fade-out'
  | 'spin-out'
  | 'bounce-out'
  | 'wipe-out'
  | 'blur-out'
  | 'zoom-out'

export interface RenderAnimation {
  id: string
  /** The effect this animation applies to */
  targetEffectId: string
  /** Animation name */
  name: AnimationInType | AnimationOutType
  /** Whether it's an entrance or exit animation */
  type: 'in' | 'out'
  /** Duration of the animation in milliseconds */
  duration: number
}

// ============================================================================
// Filter Types
// ============================================================================

export type FilterType =
  | 'AdjustmentFilter'
  | 'BlurFilter'
  | 'ColorMatrixFilter'
  | 'DropShadowFilter'
  | 'GlowFilter'
  | 'PixelateFilter'
  | 'NoiseFilter'
  | 'VignetteFilter'

export interface RenderFilter {
  id: string
  /** The effect this filter applies to */
  targetEffectId: string
  /** Filter type */
  type: FilterType
  /** Filter-specific parameters */
  params?: Record<string, number | string | boolean>
}

// ============================================================================
// State Types
// ============================================================================

/**
 * Complete rendering state - everything needed to render a frame
 */
export interface RenderState {
  /** All effects to render */
  effects: AnyEffect[]
  /** Track configuration */
  tracks: RenderTrack[]
  /** Transitions between effects */
  transitions: RenderTransition[]
  /** Animations on effects */
  animations: RenderAnimation[]
  /** Filters applied to effects */
  filters: RenderFilter[]
}

/**
 * Playback state for the compositor
 */
export interface PlaybackState {
  /** Current playhead position in milliseconds */
  timecode: number
  /** Whether playback is active */
  isPlaying: boolean
  /** Frames per second */
  timebase: number
  /** Canvas width */
  width: number
  /** Canvas height */
  height: number
}

/**
 * Settings for the rendering engine
 */
export interface RenderSettings {
  /** Canvas width */
  width: number
  /** Canvas height */
  height: number
  /** Background color */
  backgroundColor: number
  /** Device pixel ratio for high-DPI displays */
  resolution?: number
  /** Whether to use WebGL */
  preferWebGL?: boolean
}

// ============================================================================
// Compiled Timeline Types (from Compile's editor state)
// ============================================================================

/**
 * Represents a contiguous segment of video after accounting for deletions
 */
export interface CompiledVideoSegment {
  clipId: string
  sourceUrl: string
  /** Start time in the original source video (ms) */
  sourceStartMs: number
  /** End time in the original source video (ms) */
  sourceEndMs: number
  /** Position on the final timeline (ms) */
  timelineStartMs: number
  /** Duration on the final timeline (ms) */
  timelineDurationMs: number
  /** Track index */
  track: number
}

/**
 * Compiled timeline - the result of processing Compile's editor state
 */
export interface CompiledTimeline {
  /** Main video track segments */
  videoSegments: CompiledVideoSegment[]
  /** B-roll overlay segments */
  brollSegments: CompiledVideoSegment[]
  /** Music/audio segments */
  audioSegments: {
    sourceUrl: string
    startMs: number
    durationMs: number
    volume: number
    fadeInMs?: number
    fadeOutMs?: number
  }[]
  /** Transitions between clips */
  transitions: {
    fromClipId: string
    toClipId: string
    type: string
    duration: number
  }[]
  /** Total duration */
  totalDurationMs: number
}

// ============================================================================
// Event Types
// ============================================================================

export interface CompositorEvents {
  /** Fired when playback starts/stops */
  playbackChange: (isPlaying: boolean) => void
  /** Fired on each frame during playback */
  timeUpdate: (timecode: number) => void
  /** Fired when seeking completes */
  seeked: (timecode: number) => void
  /** Fired when an effect is selected on canvas */
  effectSelected: (effect: VisualEffect | null) => void
  /** Fired when canvas rendering encounters an error */
  error: (error: Error) => void
}
