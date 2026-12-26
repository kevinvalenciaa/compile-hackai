/**
 * Video Context Builder
 *
 * Builds comprehensive context for Claude to understand the video project state.
 * This is the core innovation that enables natural language video editing.
 */

import type {
  VideoContext,
  ProjectContext,
  ClipContext,
  SilenceInfo,
  SilencePosition,
  FillerWordInfo,
  PlayheadContext,
  SelectionContext,
  DeletedContentInfo,
  SegmentsContext,
  SegmentSummary,
} from '@/shared/types/ai'
import type { EditorElement, Segment, EditAction } from '@/shared/types'
import {
  FILLER_WORDS,
  SILENCE_THRESHOLD_MS,
  BEGINNING_THRESHOLD,
  END_THRESHOLD,
} from '@/shared/types/ai'

// ============================================================================
// Types for input state (from editorStore)
// ============================================================================

interface EditorClipWithTranscript {
  clip: {
    id: string
    file_name: string
    duration_ms: number | null
  }
  elements: EditorElement[]
}

interface EditorState {
  project: {
    id: string
    name: string
  } | null
  clips: EditorClipWithTranscript[]
  elements: EditorElement[]
  segments: Segment[]
  playheadPosition: number
  editHistory: EditAction[]
  selectionContext?: {
    text: string
    startMs: number
    endMs: number
    elementIds: string[]
  } | null
}

// ============================================================================
// Main Context Builder
// ============================================================================

/**
 * Build complete video context from editor state
 */
export function buildVideoContext(state: EditorState): VideoContext {
  const { project, clips, elements, segments, playheadPosition, editHistory, selectionContext } =
    state

  // Calculate cumulative offsets for clips
  const clipOffsets = calculateClipOffsets(clips)

  // Build clip contexts
  const clipContexts = buildClipContexts(clips, clipOffsets)

  // Detect silences
  const silences = detectSilences(elements, clips, clipOffsets)

  // Detect filler words
  const fillerWords = detectFillerWords(elements, clips)

  // Build playhead context
  const playhead = buildPlayheadContext(playheadPosition, clipContexts)

  // Build selection context
  const selection = buildSelectionContext(selectionContext, elements, clips)

  // Build deleted content info
  const deletedContent = buildDeletedContentInfo(elements, clips)

  // Build segments context
  const segmentsContext = buildSegmentsContext(segments)

  // Calculate durations
  const totalDurationMs = clips.reduce((sum, c) => sum + (c.clip.duration_ms || 0), 0)
  const editedDurationMs = calculateEditedDuration(elements)

  // Build formatted transcript
  const transcript = buildTranscriptWithTimestamps(elements, clips, clipOffsets)

  return {
    project: {
      id: project?.id || '',
      name: project?.name || 'Untitled',
      totalDurationMs,
      editedDurationMs,
    },
    clips: clipContexts,
    silences,
    fillerWords,
    playhead,
    selection,
    deletedContent,
    segments: segmentsContext,
    recentEdits: editHistory.slice(-5),
    canUndo: editHistory.length > 0,
    transcript,
  }
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Calculate cumulative offsets for each clip
 */
function calculateClipOffsets(clips: EditorClipWithTranscript[]): number[] {
  const offsets: number[] = []
  let cumulative = 0

  for (const clip of clips) {
    offsets.push(cumulative)
    cumulative += clip.clip.duration_ms || 0
  }

  return offsets
}

/**
 * Build clip context for each clip
 */
function buildClipContexts(
  clips: EditorClipWithTranscript[],
  offsets: number[]
): ClipContext[] {
  return clips.map((clip, index) => {
    const durationMs = clip.clip.duration_ms || 0
    const wordElements = clip.elements.filter((el) => el.type === 'word')
    const silenceElements = clip.elements.filter((el) => el.type === 'silence')

    // Get first ~10 words for summary
    const summaryWords = wordElements
      .filter((el) => !el.isDeleted)
      .slice(0, 10)
      .map((el) => el.text)
    const summary =
      summaryWords.length > 0
        ? summaryWords.join(' ') + (wordElements.length > 10 ? '...' : '')
        : '(no transcript)'

    return {
      id: clip.clip.id,
      index: index + 1, // 1-indexed for natural language
      name: clip.clip.file_name,
      durationMs,
      startMs: offsets[index],
      endMs: offsets[index] + durationMs,
      summary,
      wordCount: wordElements.length,
      silenceCount: silenceElements.length,
    }
  })
}

/**
 * Detect and categorize silences in the video
 */
function detectSilences(
  elements: EditorElement[],
  clips: EditorClipWithTranscript[],
  offsets: number[]
): SilenceInfo[] {
  const silences: SilenceInfo[] = []

  // Get all silence elements
  const silenceElements = elements.filter((el) => el.type === 'silence')

  for (const silence of silenceElements) {
    const clipIndex = silence.clipIndex
    const clip = clips[clipIndex]
    if (!clip) continue

    const clipDuration = clip.clip.duration_ms || 0
    const clipOffset = offsets[clipIndex]

    // Calculate position relative to clip
    const relativeStart = silence.start_ms - clipOffset
    const position = categorizeSilencePosition(relativeStart, clipDuration)

    // Get surrounding words for middle silences
    let afterWord: string | undefined
    let beforeWord: string | undefined

    if (position === 'middle') {
      const clipElements = clip.elements.filter((el) => el.type === 'word')
      const silenceStartMs = silence.start_ms

      // Find word before silence
      const wordBefore = clipElements
        .filter((el) => el.end_ms <= silenceStartMs)
        .sort((a, b) => b.end_ms - a.end_ms)[0]
      if (wordBefore) {
        afterWord = wordBefore.text
      }

      // Find word after silence
      const wordAfter = clipElements
        .filter((el) => el.start_ms >= silence.end_ms)
        .sort((a, b) => a.start_ms - b.start_ms)[0]
      if (wordAfter) {
        beforeWord = wordAfter.text
      }
    }

    silences.push({
      id: silence.id,
      durationMs: silence.end_ms - silence.start_ms,
      startMs: silence.start_ms,
      endMs: silence.end_ms,
      clipId: silence.clipId,
      clipIndex: clipIndex + 1, // 1-indexed
      position,
      afterWord,
      beforeWord,
      isDeleted: silence.isDeleted,
    })
  }

  return silences
}

/**
 * Categorize silence position within a clip
 */
function categorizeSilencePosition(relativeStartMs: number, clipDurationMs: number): SilencePosition {
  if (clipDurationMs === 0) return 'middle'

  const relativePosition = relativeStartMs / clipDurationMs

  if (relativePosition < BEGINNING_THRESHOLD) {
    return 'beginning'
  } else if (relativePosition > END_THRESHOLD) {
    return 'end'
  } else {
    return 'middle'
  }
}

/**
 * Detect filler words in the transcript.
 * Each element is one word, so phrases such as "kind of" never match: cutting them
 * would also break sentences like "a kind of tool".
 */
function detectFillerWords(
  elements: EditorElement[],
  clips: EditorClipWithTranscript[]
): FillerWordInfo[] {
  const fillerWordInfos: FillerWordInfo[] = []

  const wordElements = elements.filter((el) => el.type === 'word')

  for (const element of wordElements) {
    const word = normalizeWord(element.text)

    if (FILLER_WORDS.some((filler) => filler === word)) {
      fillerWordInfos.push({
        elementId: element.id,
        word,
        startMs: element.start_ms,
        endMs: element.end_ms,
        clipId: element.clipId,
        clipIndex: element.clipIndex + 1, // 1-indexed
        isDeleted: element.isDeleted,
      })
    }
  }

  return fillerWordInfos
}

/** Lower-cases a transcript word and drops the punctuation around it: "Um," becomes "um" */
function normalizeWord(text: string): string {
  return text.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
}

/**
 * Build playhead context
 */
function buildPlayheadContext(positionMs: number, clips: ClipContext[]): PlayheadContext {
  // Find which clip the playhead is in
  let currentClipIndex: number | null = null
  for (const clip of clips) {
    if (positionMs >= clip.startMs && positionMs < clip.endMs) {
      currentClipIndex = clip.index
      break
    }
  }

  return {
    positionMs,
    formattedTime: formatTime(positionMs),
    currentClipIndex,
  }
}

/**
 * Build selection context from editor selection
 */
function buildSelectionContext(
  selectionContext: EditorState['selectionContext'],
  elements: EditorElement[],
  clips: EditorClipWithTranscript[]
): SelectionContext | null {
  if (!selectionContext) return null

  // Use passed elementIds if available, otherwise compute from time range
  const elementIds =
    selectionContext.elementIds.length > 0
      ? selectionContext.elementIds
      : elements
          .filter(
            (el) => el.start_ms >= selectionContext.startMs && el.end_ms <= selectionContext.endMs
          )
          .map((el) => el.id)

  // Find which clip the selection is in
  const firstSelectedElement = elements.find((el) => elementIds.includes(el.id))
  const clipIndex = firstSelectedElement ? firstSelectedElement.clipIndex + 1 : 1

  return {
    text: selectionContext.text,
    startMs: selectionContext.startMs,
    endMs: selectionContext.endMs,
    elementIds,
    clipIndex,
  }
}

/**
 * Build deleted content information
 */
function buildDeletedContentInfo(
  elements: EditorElement[],
  clips: EditorClipWithTranscript[]
): DeletedContentInfo {
  const deletedElements = elements.filter((el) => el.isDeleted)

  const silenceCount = deletedElements.filter((el) => el.type === 'silence').length
  const wordCount = deletedElements.filter((el) => el.type === 'word').length

  const totalDurationMs = deletedElements.reduce(
    (sum, el) => sum + (el.end_ms - el.start_ms),
    0
  )

  return {
    silenceCount,
    wordCount,
    totalDurationMs,
    elements: deletedElements.map((el) => ({
      id: el.id,
      type: el.type,
      text: el.text,
      startMs: el.start_ms,
      endMs: el.end_ms,
      clipIndex: el.clipIndex + 1, // 1-indexed
    })),
  }
}

/**
 * Build segments context summary
 */
function buildSegmentsContext(segments: Segment[]): SegmentsContext {
  const broll: SegmentSummary[] = []
  const captions: SegmentSummary[] = []
  const transitions: SegmentSummary[] = []
  const music: SegmentSummary[] = []

  for (const segment of segments) {
    const summary: SegmentSummary = {
      id: segment.id,
      startMs: segment.start_ms,
      endMs: segment.end_ms,
      description: getSegmentDescription(segment),
    }

    switch (segment.type) {
      case 'broll':
        broll.push(summary)
        break
      case 'caption':
        captions.push(summary)
        break
      case 'transition':
        transitions.push(summary)
        break
      case 'music':
        music.push(summary)
        break
    }
  }

  return { broll, captions, transitions, music }
}

/**
 * Get human-readable description for a segment
 */
function getSegmentDescription(segment: Segment): string {
  const props = segment.properties

  switch (segment.type) {
    case 'broll':
      return `B-roll${props.brollSource === 'pexels' ? ` (Pexels)` : ''}`
    case 'caption':
      return `Caption: "${props.text?.slice(0, 30) || ''}${(props.text?.length || 0) > 30 ? '...' : ''}" (${props.presetName || 'custom'})`
    case 'transition':
      return `Transition: ${props.transitionType || 'unknown'}`
    case 'music':
      return `Music: ${props.musicTitle || 'Unknown track'}`
    default:
      return segment.type
  }
}

/**
 * Calculate edited duration (excluding deleted content)
 */
function calculateEditedDuration(elements: EditorElement[]): number {
  const activeElements = elements.filter((el) => !el.isDeleted)

  if (activeElements.length === 0) return 0

  // Find the effective end time
  const sortedElements = activeElements.sort((a, b) => b.end_ms - a.end_ms)
  return sortedElements[0].end_ms
}

/**
 * Build transcript with timestamps for Claude
 */
function buildTranscriptWithTimestamps(
  elements: EditorElement[],
  clips: EditorClipWithTranscript[],
  offsets: number[]
): string {
  const lines: string[] = []

  for (let clipIndex = 0; clipIndex < clips.length; clipIndex++) {
    const clip = clips[clipIndex]
    const clipElements = elements.filter((el) => el.clipIndex === clipIndex)

    lines.push(`[Clip ${clipIndex + 1}]`)

    // Group elements into lines (roughly every 5-8 words)
    let currentLine = ''
    let wordCount = 0

    for (const element of clipElements) {
      if (element.isDeleted) continue

      // Add timestamp periodically
      if (wordCount === 0) {
        currentLine += `[${formatTime(element.start_ms)}] `
      }

      if (element.type === 'word') {
        currentLine += element.text + ' '
        wordCount++

        // Start new line after ~8 words
        if (wordCount >= 8) {
          lines.push(currentLine.trim())
          currentLine = ''
          wordCount = 0
        }
      } else if (element.type === 'silence') {
        // Include silences in transcript for visibility
        if (currentLine.trim()) {
          lines.push(currentLine.trim())
          currentLine = ''
          wordCount = 0
        }
        const durationSec = ((element.end_ms - element.start_ms) / 1000).toFixed(1)
        lines.push(`[${formatTime(element.start_ms)}] [SILENCE ${durationSec}s]`)
      }
    }

    // Add remaining content
    if (currentLine.trim()) {
      lines.push(currentLine.trim())
    }

    lines.push('') // Empty line between clips
  }

  return lines.join('\n')
}

/**
 * Format time in mm:ss.s format
 */
export function formatTime(ms: number): string {
  const totalSeconds = ms / 1000
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toFixed(1).padStart(4, '0')}`
}

// ============================================================================
// Format Context for Claude
// ============================================================================

/**
 * Format video context as a token-efficient string for Claude's system prompt
 */
export function formatContextForClaude(context: VideoContext): string {
  const lines: string[] = []

  // Project state
  lines.push('=== PROJECT STATE ===')
  lines.push(`Name: ${context.project.name}`)
  lines.push(
    `Duration: ${formatTime(context.project.totalDurationMs)} total (${formatTime(context.project.editedDurationMs)} after edits)`
  )
  lines.push(`Playhead: ${context.playhead.formattedTime}`)
  if (context.selection) {
    lines.push(
      `Selection: "${context.selection.text}" (${formatTime(context.selection.startMs)} - ${formatTime(context.selection.endMs)})`
    )
  }
  lines.push('')

  // Clips
  lines.push('=== CLIPS ===')
  for (const clip of context.clips) {
    lines.push(
      `[${clip.index}] ${formatTime(clip.startMs)}-${formatTime(clip.endMs)} "${clip.summary}"`
    )
    // Show silences in this clip
    const clipSilences = context.silences.filter(
      (s) => s.clipIndex === clip.index && !s.isDeleted
    )
    for (const silence of clipSilences) {
      const durationSec = (silence.durationMs / 1000).toFixed(1)
      lines.push(`    └─ SILENCE: ${durationSec}s at ${silence.position} (id:${silence.id})`)
    }
  }
  lines.push('')

  // Silences summary
  const activeSilences = context.silences.filter((s) => !s.isDeleted)
  if (activeSilences.length > 0) {
    lines.push(`=== SILENCES (${activeSilences.length} detected) ===`)
    for (const silence of activeSilences) {
      const durationSec = (silence.durationMs / 1000).toFixed(1)
      let description = `${durationSec}s at ${formatTime(silence.startMs)}`

      if (silence.position === 'beginning') {
        description += ` (beginning of Clip ${silence.clipIndex})`
      } else if (silence.position === 'end') {
        description += ` (end of Clip ${silence.clipIndex})`
      } else if (silence.afterWord) {
        description += ` (after "${silence.afterWord}")`
      }

      lines.push(`• ${description} → id:${silence.id}`)
    }
    lines.push('')
  }

  // Filler words
  const activeFillers = context.fillerWords.filter((f) => !f.isDeleted)
  if (activeFillers.length > 0) {
    lines.push('=== FILLER WORDS ===')

    // Group by word
    const fillerGroups: Record<string, FillerWordInfo[]> = {}
    for (const filler of activeFillers) {
      const key = filler.word.toLowerCase()
      if (!fillerGroups[key]) fillerGroups[key] = []
      fillerGroups[key].push(filler)
    }

    for (const [word, fillers] of Object.entries(fillerGroups)) {
      const times = fillers.map((f) => formatTime(f.startMs)).join(', ')
      lines.push(`• "${word}" at ${times} (${fillers.length} total)`)
    }
    lines.push('')
  }

  // Deleted content
  if (context.deletedContent.silenceCount > 0 || context.deletedContent.wordCount > 0) {
    lines.push('=== DELETED CONTENT ===')
    if (context.deletedContent.silenceCount > 0) {
      lines.push(`• ${context.deletedContent.silenceCount} silence(s) deleted`)
    }
    if (context.deletedContent.wordCount > 0) {
      lines.push(`• ${context.deletedContent.wordCount} word(s) deleted`)
    }
    lines.push('')
  }

  // Segments
  const hasSegments =
    context.segments.broll.length > 0 ||
    context.segments.captions.length > 0 ||
    context.segments.transitions.length > 0 ||
    context.segments.music.length > 0

  if (hasSegments) {
    lines.push('=== SEGMENTS ===')
    for (const broll of context.segments.broll) {
      lines.push(
        `B-roll: [${formatTime(broll.startMs)}-${formatTime(broll.endMs)}] ${broll.description}`
      )
    }
    for (const caption of context.segments.captions) {
      lines.push(`Captions: ${caption.description}`)
    }
    for (const transition of context.segments.transitions) {
      lines.push(`Transitions: ${transition.description}`)
    }
    for (const music of context.segments.music) {
      lines.push(`Music: ${music.description}`)
    }
    lines.push('')
  }

  // Recent edits
  if (context.recentEdits.length > 0) {
    lines.push('=== RECENT EDITS ===')
    for (let i = 0; i < context.recentEdits.length; i++) {
      const edit = context.recentEdits[i]
      lines.push(`${i + 1}. ${edit.type}`)
    }
    lines.push(`Can undo: ${context.canUndo ? 'Yes' : 'No'}`)
    lines.push('')
  }

  // Transcript
  lines.push('=== TRANSCRIPT (with timestamps) ===')
  lines.push(context.transcript)

  return lines.join('\n')
}
