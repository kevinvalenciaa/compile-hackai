/**
 * Compile to Effects Adapter
 *
 * Converts Compile's editor state (clips, elements, segments)
 * into the rendering engine's effect format for PIXI.js composition.
 */

import type { Clip, EditorElement, Segment, SegmentType } from '@/shared/types'
import type {
  AnyEffect,
  VideoEffect,
  ImageEffect,
  AudioEffect,
  EffectRect,
  CompiledTimeline,
  CompiledVideoSegment,
} from '../types'

/**
 * Editor clip with transcript info (from useEditorStore)
 */
interface EditorClipWithTranscript {
  clip: Clip
  localUrl?: string
}

/**
 * Options for the adapter
 */
interface AdapterOptions {
  /** Canvas width for positioning */
  canvasWidth: number
  /** Canvas height for positioning */
  canvasHeight: number
  /** Whether to include deleted elements in calculation */
  includeDeleted?: boolean
}

/**
 * Generate a deterministic ID based on clip and range
 * This ensures the same clip/range always gets the same effect ID,
 * preventing unnecessary video reloading on re-renders.
 */
function generateEffectId(clipId: string, rangeIndex: number): string {
  return `video_${clipId}_${rangeIndex}`
}

/**
 * Generate a deterministic ID for image effects
 */
function generateImageEffectId(segmentId: string): string {
  return `image_${segmentId}`
}

/**
 * Generate a deterministic ID for audio effects
 */
function generateAudioEffectId(segmentId: string): string {
  return `audio_${segmentId}`
}

/**
 * Calculate effective time ranges from elements (accounting for deletions)
 */
export function getEffectiveTimeRanges(
  elements: EditorElement[],
  clipId: string
): { startMs: number; endMs: number }[] {
  const clipElements = elements
    .filter((el) => el.clipId === clipId && !el.isDeleted)
    .sort((a, b) => a.start_ms - b.start_ms)

  if (clipElements.length === 0) return []

  const ranges: { startMs: number; endMs: number }[] = []
  let currentRange: { startMs: number; endMs: number } | null = null

  for (const el of clipElements) {
    if (!currentRange) {
      currentRange = { startMs: el.start_ms, endMs: el.end_ms }
    } else if (el.start_ms <= currentRange.endMs + 10) {
      // Merge if gap is less than 10ms
      currentRange.endMs = Math.max(currentRange.endMs, el.end_ms)
    } else {
      ranges.push(currentRange)
      currentRange = { startMs: el.start_ms, endMs: el.end_ms }
    }
  }

  if (currentRange) {
    ranges.push(currentRange)
  }

  return ranges
}

/**
 * Create default effect rect (centered on canvas)
 */
function createDefaultRect(
  width: number,
  height: number,
  canvasWidth: number,
  canvasHeight: number
): EffectRect {
  return {
    width,
    height,
    scaleX: 1,
    scaleY: 1,
    position_on_canvas: {
      x: canvasWidth / 2,
      y: canvasHeight / 2,
    },
    rotation: 0,
    pivot: {
      x: width / 2,
      y: height / 2,
    },
  }
}

/**
 * Create a video effect from a Compile clip
 */
function createVideoEffect(
  clip: Clip,
  sourceUrl: string,
  timelineStartMs: number,
  sourceStartMs: number,
  sourceEndMs: number,
  track: number,
  canvasWidth: number,
  canvasHeight: number,
  rangeIndex: number = 0
): VideoEffect {
  const width = clip.width ?? 1920
  const height = clip.height ?? 1080

  // Scale to fit canvas while maintaining aspect ratio
  const scaleX = canvasWidth / width
  const scaleY = canvasHeight / height
  const scale = Math.min(scaleX, scaleY)

  return {
    id: generateEffectId(clip.id, rangeIndex),
    kind: 'video',
    sourceUrl,
    clipId: clip.id,
    name: clip.file_name,
    raw_duration: clip.duration_ms ?? 0,
    start_at_position: timelineStartMs,
    start: sourceStartMs,
    end: sourceEndMs,
    duration: sourceEndMs - sourceStartMs,
    track,
    thumbnail: clip.thumbnail_url ?? undefined,
    rect: {
      width,
      height,
      scaleX: scale,
      scaleY: scale,
      position_on_canvas: {
        x: canvasWidth / 2,
        y: canvasHeight / 2,
      },
      rotation: 0,
      pivot: {
        x: width / 2,
        y: height / 2,
      },
    },
  }
}

/**
 * Create an image effect from a B-roll segment
 */
function createImageEffect(
  segment: Segment,
  canvasWidth: number,
  canvasHeight: number
): ImageEffect | null {
  const brollUrl = segment.properties.brollUrl
  if (!brollUrl) return null

  return {
    id: generateImageEffectId(segment.id),
    kind: 'image',
    sourceUrl: brollUrl,
    name: `B-roll ${segment.id}`,
    sourceId: segment.id,
    start_at_position: segment.start_ms,
    start: 0,
    end: segment.end_ms - segment.start_ms,
    duration: segment.end_ms - segment.start_ms,
    track: 1, // B-roll typically on track 1 (above main video)
    rect: createDefaultRect(canvasWidth, canvasHeight, canvasWidth, canvasHeight),
  }
}

/**
 * Create an audio effect from a music segment
 */
function createAudioEffect(segment: Segment): AudioEffect | null {
  const musicUrl = segment.properties.musicUrl
  if (!musicUrl) return null

  return {
    id: generateAudioEffectId(segment.id),
    kind: 'audio',
    sourceUrl: musicUrl,
    name: segment.properties.musicTitle ?? 'Music',
    raw_duration: segment.properties.musicDuration ?? segment.end_ms - segment.start_ms,
    start_at_position: segment.start_ms,
    start: 0,
    end: segment.end_ms - segment.start_ms,
    duration: segment.end_ms - segment.start_ms,
    track: 4, // Music on bottom track
    volume: segment.properties.musicVolume ?? 0.5,
    fadeInMs: segment.properties.musicFadeInMs,
    fadeOutMs: segment.properties.musicFadeOutMs,
  }
}

/**
 * Convert Compile's editor state to rendering effects
 *
 * This is the main adapter function that bridges Compile's data model
 * with the PIXI.js rendering engine.
 */
export function compileToEffects(
  clips: EditorClipWithTranscript[],
  elements: EditorElement[],
  segments: Segment[],
  options: AdapterOptions
): AnyEffect[] {
  const effects: AnyEffect[] = []
  const { canvasWidth, canvasHeight } = options

  console.log('[compileToEffects] Processing', clips.length, 'clips, CANVAS DIMENSIONS:', canvasWidth, 'x', canvasHeight)

  // Validate canvas dimensions
  if (canvasWidth < 100 || canvasHeight < 50) {
    console.warn('[compileToEffects] WARNING: Canvas dimensions too small!', canvasWidth, 'x', canvasHeight)
  }

  // Track the current timeline position
  let timelinePosition = 0

  // Process clips in order
  const sortedClips = [...clips].sort((a, b) => a.clip.order_index - b.clip.order_index)

  for (const { clip, localUrl } of sortedClips) {
    const sourceUrl = localUrl ?? clip.file_path
    console.log('[compileToEffects] Clip:', clip.id, 'localUrl:', !!localUrl, 'file_path:', clip.file_path?.substring(0, 50), 'sourceUrl:', sourceUrl?.substring(0, 80))
    if (!sourceUrl) {
      console.warn('[compileToEffects] Skipping clip - no source URL')
      continue
    }

    // Get effective time ranges for this clip (accounting for deletions)
    const clipElements = elements.filter((el) => el.clipId === clip.id)
    const ranges = getEffectiveTimeRanges(clipElements, clip.id)

    if (ranges.length === 0) {
      // If no non-deleted elements, use full clip duration
      const duration = clip.duration_ms ?? 0
      if (duration > 0) {
        const videoEffect = createVideoEffect(
          clip,
          sourceUrl,
          timelinePosition,
          0,
          duration,
          0, // Main video track
          canvasWidth,
          canvasHeight,
          0 // Range index for deterministic ID
        )
        effects.push(videoEffect)
        timelinePosition += duration
      }
    } else {
      // Create video effects for each contiguous range
      for (let rangeIdx = 0; rangeIdx < ranges.length; rangeIdx++) {
        const range = ranges[rangeIdx]
        // Convert from absolute timeline to source-relative times
        const clipOffset = clipElements[0]?.start_ms ?? 0
        const sourceStart = range.startMs - clipOffset
        const sourceEnd = range.endMs - clipOffset

        const videoEffect = createVideoEffect(
          clip,
          sourceUrl,
          timelinePosition,
          sourceStart,
          sourceEnd,
          0, // Main video track
          canvasWidth,
          canvasHeight,
          rangeIdx // Range index for deterministic ID
        )
        effects.push(videoEffect)
        timelinePosition += sourceEnd - sourceStart
      }
    }
  }

  // Process B-roll segments
  const brollSegments = segments.filter((s) => s.type === 'broll')
  for (const segment of brollSegments) {
    const imageEffect = createImageEffect(segment, canvasWidth, canvasHeight)
    if (imageEffect) {
      effects.push(imageEffect)
    }
  }

  // Process music segments
  const musicSegments = segments.filter((s) => s.type === 'music')
  for (const segment of musicSegments) {
    const audioEffect = createAudioEffect(segment)
    if (audioEffect) {
      effects.push(audioEffect)
    }
  }

  console.log('[compileToEffects] Generated', effects.length, 'effects:', effects.map(e => ({ kind: e.kind, id: e.id.substring(0, 20), start: e.start_at_position, duration: e.duration })))

  return effects
}

/**
 * Compile a full timeline structure from editor state
 *
 * This provides more detailed information for export and advanced rendering.
 */
export function compileTimeline(
  clips: EditorClipWithTranscript[],
  elements: EditorElement[],
  segments: Segment[]
): CompiledTimeline {
  const videoSegments: CompiledVideoSegment[] = []
  const brollSegments: CompiledVideoSegment[] = []
  const audioSegments: CompiledTimeline['audioSegments'] = []
  const transitions: CompiledTimeline['transitions'] = []

  let timelinePosition = 0
  let previousClipId: string | null = null

  // Process clips
  const sortedClips = [...clips].sort((a, b) => a.clip.order_index - b.clip.order_index)

  for (const { clip, localUrl } of sortedClips) {
    const sourceUrl = localUrl ?? clip.file_path
    if (!sourceUrl) continue

    const clipElements = elements.filter((el) => el.clipId === clip.id)
    const ranges = getEffectiveTimeRanges(clipElements, clip.id)

    if (ranges.length === 0 && clip.duration_ms) {
      videoSegments.push({
        clipId: clip.id,
        sourceUrl,
        sourceStartMs: 0,
        sourceEndMs: clip.duration_ms,
        timelineStartMs: timelinePosition,
        timelineDurationMs: clip.duration_ms,
        track: 0,
      })
      timelinePosition += clip.duration_ms
    } else {
      for (const range of ranges) {
        const clipOffset = clipElements[0]?.start_ms ?? 0
        const sourceStart = range.startMs - clipOffset
        const sourceEnd = range.endMs - clipOffset
        const duration = sourceEnd - sourceStart

        videoSegments.push({
          clipId: clip.id,
          sourceUrl,
          sourceStartMs: sourceStart,
          sourceEndMs: sourceEnd,
          timelineStartMs: timelinePosition,
          timelineDurationMs: duration,
          track: 0,
        })
        timelinePosition += duration
      }
    }

    // Check for transitions
    if (previousClipId) {
      const transitionSegment = segments.find(
        (s) =>
          s.type === 'transition' &&
          s.clip_id === previousClipId &&
          s.properties.transitionType
      )
      if (transitionSegment && transitionSegment.properties.transitionType) {
        transitions.push({
          fromClipId: previousClipId,
          toClipId: clip.id,
          type: transitionSegment.properties.transitionType,
          duration: transitionSegment.properties.duration ?? 500,
        })
      }
    }

    previousClipId = clip.id
  }

  // Process B-roll
  for (const segment of segments.filter((s) => s.type === 'broll')) {
    if (segment.properties.brollUrl) {
      brollSegments.push({
        clipId: segment.id,
        sourceUrl: segment.properties.brollUrl,
        sourceStartMs: 0,
        sourceEndMs: segment.end_ms - segment.start_ms,
        timelineStartMs: segment.start_ms,
        timelineDurationMs: segment.end_ms - segment.start_ms,
        track: 1,
      })
    }
  }

  // Process music
  for (const segment of segments.filter((s) => s.type === 'music')) {
    if (segment.properties.musicUrl) {
      audioSegments.push({
        sourceUrl: segment.properties.musicUrl,
        startMs: segment.start_ms,
        durationMs: segment.end_ms - segment.start_ms,
        volume: segment.properties.musicVolume ?? 0.5,
        fadeInMs: segment.properties.musicFadeInMs,
        fadeOutMs: segment.properties.musicFadeOutMs,
      })
    }
  }

  return {
    videoSegments,
    brollSegments,
    audioSegments,
    transitions,
    totalDurationMs: timelinePosition,
  }
}

/**
 * Get the total edited duration (accounting for deletions)
 */
export function getEditedDuration(
  clips: EditorClipWithTranscript[],
  elements: EditorElement[]
): number {
  let totalDuration = 0

  for (const { clip } of clips) {
    const ranges = getEffectiveTimeRanges(elements, clip.id)
    for (const range of ranges) {
      totalDuration += range.endMs - range.startMs
    }
  }

  return totalDuration
}

/**
 * Convert raw time (in source video) to edited time (on timeline)
 */
export function rawTimeToEditedTime(
  rawTimeMs: number,
  elements: EditorElement[],
  clipId: string
): number {
  const clipElements = elements
    .filter((el) => el.clipId === clipId)
    .sort((a, b) => a.start_ms - b.start_ms)

  let editedTime = 0
  let lastEnd = clipElements[0]?.start_ms ?? 0

  for (const el of clipElements) {
    if (el.isDeleted) continue

    // Add time from gaps before this element
    if (el.start_ms > lastEnd) {
      // This is a deleted section - skip it
    }

    if (rawTimeMs >= el.start_ms && rawTimeMs <= el.end_ms) {
      // We're within this element
      return editedTime + (rawTimeMs - el.start_ms)
    }

    editedTime += el.end_ms - el.start_ms
    lastEnd = el.end_ms
  }

  return editedTime
}
