/**
 * Intent Resolver
 *
 * Resolves semantic references from Claude's tool calls into concrete
 * element IDs, clip IDs, and timestamps that can be executed by the action executor.
 */

import type {
  VideoContext,
  ClipContext,
  SilenceInfo,
  FillerWordInfo,
  DeleteContentInput,
  RestoreContentInput,
  TrimClipInput,
  SplitClipInput,
  AddBrollInput,
  AddCaptionStyleInput,
  AddTransitionInput,
  ReorderClipsInput,
  MovePlayheadInput,
  ActionPlan,
  ActionStep,
} from '@/shared/types/ai'
import { formatTime } from './videoContextBuilder'
import {
  CONFIRMATION_ELEMENT_THRESHOLD,
  CONFIRMATION_DURATION_THRESHOLD_MS,
} from '@/shared/types/ai'

// ============================================================================
// Clip Reference Resolution
// ============================================================================

/**
 * Resolve a clip reference like "first", "clip 2", "last", or "Ricky3.mov" to an actual clip
 */
export function resolveClipReference(
  reference: string,
  clips: ClipContext[]
): ClipContext | ClipContext[] | null {
  const normalized = reference.toLowerCase().trim()

  // Handle "all" clips
  if (normalized === 'all') {
    return clips
  }

  // Handle "first" / "last"
  if (normalized === 'first' || normalized === 'the first' || normalized === 'first clip') {
    return clips[0] || null
  }
  if (normalized === 'last' || normalized === 'the last' || normalized === 'last clip') {
    return clips[clips.length - 1] || null
  }

  // Handle "clip 1", "clip 2", etc.
  const clipNumberMatch = normalized.match(/clip\s*(\d+)/)
  if (clipNumberMatch) {
    const index = parseInt(clipNumberMatch[1], 10) - 1 // Convert to 0-indexed
    return clips[index] || null
  }

  // Handle ordinals: "second", "third", etc.
  const ordinals: Record<string, number> = {
    second: 1,
    third: 2,
    fourth: 3,
    fifth: 4,
  }
  for (const [word, index] of Object.entries(ordinals)) {
    if (normalized.includes(word)) {
      return clips[index] || null
    }
  }

  // Try to match by ID
  const byId = clips.find((c) => c.id === reference)
  if (byId) return byId

  // Try to match by filename (e.g., "Ricky3.mov", "Ricky 3", "ricky3")
  // Normalize the reference for filename matching
  const filenameNormalized = normalized
    .replace(/\.mov|\.mp4|\.webm|\.avi/gi, '') // Remove extensions
    .replace(/[^a-z0-9]/gi, '') // Remove non-alphanumeric
    .toLowerCase()

  for (const clip of clips) {
    const clipNameNormalized = clip.name
      .replace(/\.mov|\.mp4|\.webm|\.avi/gi, '')
      .replace(/[^a-z0-9]/gi, '')
      .toLowerCase()

    // Check if the reference matches the clip name
    if (clipNameNormalized.includes(filenameNormalized) ||
        filenameNormalized.includes(clipNameNormalized)) {
      return clip
    }
  }

  // Try partial filename match (e.g., "ricky 3" matches "Ricky 3.mov")
  for (const clip of clips) {
    if (clip.name.toLowerCase().includes(normalized) ||
        normalized.includes(clip.name.toLowerCase().replace(/\.[^.]+$/, ''))) {
      return clip
    }
  }

  return null
}

/**
 * Resolve a clip reference that must be a single clip (not "all")
 */
function resolveSingleClip(
  reference: string,
  clips: ClipContext[]
): ClipContext | null {
  const result = resolveClipReference(reference, clips)
  if (Array.isArray(result)) return null
  return result
}

// ============================================================================
// Silence Resolution
// ============================================================================

/**
 * Find silences matching the given criteria
 */
export function resolveSilences(
  input: DeleteContentInput,
  context: VideoContext
): SilenceInfo[] {
  let silences = context.silences.filter((s) => !s.isDeleted)

  // Filter by clip
  if (input.clipReference) {
    const clips = resolveClipReference(input.clipReference, context.clips)
    if (clips) {
      const clipIndices = Array.isArray(clips)
        ? clips.map((c) => c.index)
        : [clips.index]
      silences = silences.filter((s) => clipIndices.includes(s.clipIndex))
    }
  }

  // Filter by position
  if (input.silencePosition && input.silencePosition !== 'all') {
    silences = silences.filter((s) => s.position === input.silencePosition)
  }

  // Filter by duration (with tolerance of ±500ms)
  if (input.silenceDuration) {
    const targetMs = input.silenceDuration * 1000
    const tolerance = 500
    silences = silences.filter(
      (s) => Math.abs(s.durationMs - targetMs) <= tolerance
    )
  }

  return silences
}

// ============================================================================
// Filler Word Resolution
// ============================================================================

/**
 * Find filler words matching the given criteria
 */
export function resolveFillerWords(
  input: DeleteContentInput,
  context: VideoContext
): FillerWordInfo[] {
  let fillerWords = context.fillerWords.filter((f) => !f.isDeleted)

  // Filter by specific phrase if provided
  if (input.phrase) {
    const targetWord = input.phrase.toLowerCase().trim()
    fillerWords = fillerWords.filter(
      (f) => f.word.toLowerCase() === targetWord
    )
  }

  // Filter by clip
  if (input.clipReference) {
    const clips = resolveClipReference(input.clipReference, context.clips)
    if (clips) {
      const clipIndices = Array.isArray(clips)
        ? clips.map((c) => c.index)
        : [clips.index]
      fillerWords = fillerWords.filter((f) =>
        clipIndices.includes(f.clipIndex)
      )
    }
  }

  return fillerWords
}

// ============================================================================
// Phrase Resolution
// ============================================================================

/**
 * Find the timestamp of a phrase in the transcript
 */
export function resolvePhraseTimestamp(
  phrase: string,
  context: VideoContext
): { startMs: number; endMs: number } | null {
  // Search in the transcript text
  const normalizedPhrase = phrase.toLowerCase().trim()
  const lines = context.transcript.split('\n')

  for (const line of lines) {
    if (line.toLowerCase().includes(normalizedPhrase)) {
      // Extract timestamp from the line
      const timestampMatch = line.match(/\[(\d+):(\d+\.?\d*)\]/)
      if (timestampMatch) {
        const minutes = parseInt(timestampMatch[1], 10)
        const seconds = parseFloat(timestampMatch[2])
        const startMs = (minutes * 60 + seconds) * 1000

        // Estimate end time based on word count
        const wordCount = phrase.split(/\s+/).length
        const estimatedDurationMs = wordCount * 300 // ~300ms per word
        const endMs = startMs + estimatedDurationMs

        return { startMs, endMs }
      }
    }
  }

  return null
}

// ============================================================================
// Action Plan Builders
// ============================================================================

/**
 * Build an action plan from a delete_content tool call
 */
export function buildDeleteContentPlan(
  input: DeleteContentInput,
  context: VideoContext
): ActionPlan {
  const planId = `plan_${Date.now()}`
  const elementIds: string[] = []
  let description = ''

  switch (input.target) {
    case 'silence': {
      const silences = resolveSilences(input, context)
      elementIds.push(...silences.map((s) => s.id))

      if (silences.length === 0) {
        description = 'No matching silences found'
      } else if (silences.length === 1) {
        const s = silences[0]
        description = `Delete ${(s.durationMs / 1000).toFixed(1)}s silence at ${formatTime(s.startMs)} (${s.position} of Clip ${s.clipIndex})`
      } else {
        const totalDuration = silences.reduce((sum, s) => sum + s.durationMs, 0)
        description = `Delete ${silences.length} silences (${(totalDuration / 1000).toFixed(1)}s total)`
      }
      break
    }

    case 'filler_words': {
      const fillerWords = resolveFillerWords(input, context)
      elementIds.push(...fillerWords.map((f) => f.elementId))

      if (fillerWords.length === 0) {
        description = 'No filler words found'
      } else {
        const wordCounts: Record<string, number> = {}
        for (const fw of fillerWords) {
          wordCounts[fw.word] = (wordCounts[fw.word] || 0) + 1
        }
        const summary = Object.entries(wordCounts)
          .map(([word, count]) => `${count} "${word}"`)
          .join(', ')
        description = `Delete ${fillerWords.length} filler words (${summary})`
      }
      break
    }

    case 'phrase': {
      if (!input.phrase) {
        description = 'No phrase specified'
        break
      }
      // For phrase deletion, we need to find all elements matching the phrase
      // This is a simplified version - in production, we'd need more sophisticated matching
      const timestamp = resolvePhraseTimestamp(input.phrase, context)
      if (timestamp) {
        description = `Delete phrase "${input.phrase}" at ${formatTime(timestamp.startMs)}`
        // Note: Element IDs would need to be resolved from the editor state
      } else {
        description = `Could not find phrase "${input.phrase}" in transcript`
      }
      break
    }

    case 'time_range': {
      if (!input.timeRange?.startMs || !input.timeRange?.endMs) {
        description = 'Invalid time range specified'
        break
      }
      description = `Delete content from ${formatTime(input.timeRange.startMs)} to ${formatTime(input.timeRange.endMs)}`
      // Note: Element IDs would need to be resolved from the editor state
      break
    }

    case 'elements': {
      if (!input.elementIds || input.elementIds.length === 0) {
        description = 'No elements specified'
        break
      }
      elementIds.push(...input.elementIds)
      description = `Delete ${input.elementIds.length} specified elements`
      break
    }
  }

  // Calculate if confirmation is needed
  const estimatedDurationMs = elementIds.length > 0
    ? context.silences
        .filter((s) => elementIds.includes(s.id))
        .reduce((sum, s) => sum + s.durationMs, 0)
    : 0

  const requiresConfirmation =
    elementIds.length > CONFIRMATION_ELEMENT_THRESHOLD ||
    estimatedDurationMs > CONFIRMATION_DURATION_THRESHOLD_MS

  return {
    id: planId,
    toolName: 'delete_content',
    toolInput: input as unknown as Record<string, unknown>,
    intent: `Delete ${input.target}`,
    steps: [
      {
        type: 'delete_elements',
        description,
        params: { elementIds },
        execute: async () => ({
          success: elementIds.length > 0,
          affectedElementIds: elementIds,
          error: elementIds.length === 0 ? 'No elements to delete' : undefined,
        }),
      },
    ],
    requiresConfirmation,
    previewDescription: description,
    affectedElementIds: elementIds,
    estimatedDurationMs,
  }
}

/**
 * Build an action plan from a restore_content tool call
 */
export function buildRestoreContentPlan(
  input: RestoreContentInput,
  context: VideoContext
): ActionPlan {
  const planId = `plan_${Date.now()}`
  const elementIds: string[] = []
  let description = ''

  switch (input.target) {
    case 'all': {
      elementIds.push(...context.deletedContent.elements.map((e) => e.id))
      description = `Restore all deleted content (${context.deletedContent.silenceCount} silences, ${context.deletedContent.wordCount} words)`
      break
    }

    case 'silences': {
      const deletedSilences = context.deletedContent.elements.filter(
        (e) => e.type === 'silence'
      )
      elementIds.push(...deletedSilences.map((e) => e.id))
      description = `Restore ${deletedSilences.length} deleted silences`
      break
    }

    case 'filler_words': {
      const deletedFillers = context.deletedContent.elements.filter(
        (e) => e.type === 'word'
      )
      elementIds.push(...deletedFillers.map((e) => e.id))
      description = `Restore ${deletedFillers.length} deleted filler words`
      break
    }

    case 'last_deleted': {
      // Would need to track the most recent deletion
      description = 'Restore most recently deleted content'
      break
    }

    case 'elements': {
      if (input.elementIds) {
        elementIds.push(...input.elementIds)
        description = `Restore ${input.elementIds.length} specified elements`
      }
      break
    }
  }

  return {
    id: planId,
    toolName: 'restore_content',
    toolInput: input as unknown as Record<string, unknown>,
    intent: `Restore ${input.target}`,
    steps: [
      {
        type: 'restore_elements',
        description,
        params: { elementIds },
        execute: async () => ({
          success: elementIds.length > 0,
          affectedElementIds: elementIds,
        }),
      },
    ],
    requiresConfirmation: false,
    previewDescription: description,
    affectedElementIds: elementIds,
  }
}

/**
 * Build an action plan from a trim_clip tool call
 */
export function buildTrimClipPlan(
  input: TrimClipInput,
  context: VideoContext
): ActionPlan {
  const planId = `plan_${Date.now()}`
  const clip = resolveSingleClip(input.clipReference, context.clips)

  if (!clip) {
    return {
      id: planId,
      toolName: 'trim_clip',
      toolInput: input as unknown as Record<string, unknown>,
      intent: 'Trim clip',
      steps: [],
      requiresConfirmation: false,
      previewDescription: `Could not find clip "${input.clipReference}"`,
      affectedElementIds: [],
    }
  }

  const amountMs = input.amountSeconds * 1000
  const description =
    input.trimFrom === 'start'
      ? `Trim ${input.amountSeconds}s from the start of Clip ${clip.index}`
      : `Trim ${input.amountSeconds}s from the end of Clip ${clip.index}`

  return {
    id: planId,
    toolName: 'trim_clip',
    toolInput: input as unknown as Record<string, unknown>,
    intent: description,
    steps: [
      {
        type: 'trim_clip',
        description,
        params: {
          clipId: clip.id,
          trimFrom: input.trimFrom,
          amountMs,
        },
        execute: async () => ({
          success: true,
          affectedElementIds: [clip.id],
        }),
      },
    ],
    requiresConfirmation: amountMs > 10000, // Confirm if trimming >10s
    previewDescription: description,
    affectedElementIds: [clip.id],
    estimatedDurationMs: amountMs,
  }
}

/**
 * Build an action plan from an add_broll tool call
 */
export function buildAddBrollPlan(
  input: AddBrollInput,
  context: VideoContext
): ActionPlan {
  const planId = `plan_${Date.now()}`

  // Resolve time range
  let startMs: number | undefined = input.startMs
  let endMs: number | undefined = input.endMs

  if (input.startPhrase) {
    const timestamp = resolvePhraseTimestamp(input.startPhrase, context)
    if (timestamp) {
      startMs = timestamp.startMs
    }
  }

  if (input.endPhrase) {
    const timestamp = resolvePhraseTimestamp(input.endPhrase, context)
    if (timestamp) {
      endMs = timestamp.endMs
    }
  }

  // Default duration if only start is specified
  if (startMs !== undefined && endMs === undefined) {
    endMs = startMs + (input.durationSeconds || 3) * 1000
  }

  const description =
    startMs !== undefined && endMs !== undefined
      ? `Add B-roll "${input.searchQuery}" from ${formatTime(startMs)} to ${formatTime(endMs)}`
      : `Add B-roll "${input.searchQuery}"`

  return {
    id: planId,
    toolName: 'add_broll',
    toolInput: input as unknown as Record<string, unknown>,
    intent: `Add B-roll: ${input.searchQuery}`,
    steps: [
      {
        type: 'add_broll',
        description,
        params: {
          searchQuery: input.searchQuery,
          startMs,
          endMs,
        },
        execute: async () => ({
          success: true,
          affectedElementIds: [],
        }),
      },
    ],
    requiresConfirmation: false,
    previewDescription: description,
    affectedElementIds: [],
    estimatedDurationMs: endMs && startMs ? endMs - startMs : 3000,
  }
}

/**
 * Build an action plan from an add_transition tool call
 */
export function buildAddTransitionPlan(
  input: AddTransitionInput,
  context: VideoContext
): ActionPlan {
  const planId = `plan_${Date.now()}`
  const fromClip = resolveSingleClip(input.fromClip, context.clips)

  if (!fromClip) {
    return {
      id: planId,
      toolName: 'add_transition',
      toolInput: input as unknown as Record<string, unknown>,
      intent: 'Add transition',
      steps: [],
      requiresConfirmation: false,
      previewDescription: `Could not find clip "${input.fromClip}"`,
      affectedElementIds: [],
    }
  }

  // Default to next clip
  const toClipIndex = input.toClip
    ? resolveSingleClip(input.toClip, context.clips)?.index || fromClip.index + 1
    : fromClip.index + 1

  // Default transition type to 'fade' if not specified
  const transitionType = input.type || 'fade'

  const description = `Add ${transitionType} transition between Clip ${fromClip.index} and Clip ${toClipIndex}`

  return {
    id: planId,
    toolName: 'add_transition',
    toolInput: input as unknown as Record<string, unknown>,
    intent: description,
    steps: [
      {
        type: 'add_transition',
        description,
        params: {
          fromClipId: fromClip.id,
          transitionType,
          durationMs: input.durationMs || 500,
        },
        execute: async () => ({
          success: true,
          affectedElementIds: [fromClip.id],
        }),
      },
    ],
    requiresConfirmation: false,
    previewDescription: description,
    affectedElementIds: [fromClip.id],
  }
}

/**
 * Build an action plan from an add_caption_style tool call
 */
export function buildAddCaptionStylePlan(
  input: AddCaptionStyleInput,
  context: VideoContext
): ActionPlan {
  const planId = `plan_${Date.now()}`

  // Resolve time range
  let startMs: number | undefined = input.startMs
  let endMs: number | undefined = input.endMs
  let clipName: string | undefined

  // Resolve clip reference first (if provided)
  if (input.clipReference) {
    const clip = resolveSingleClip(input.clipReference, context.clips)
    if (clip) {
      // Use clip's full range if no specific start/end provided
      if (startMs === undefined) startMs = clip.startMs
      if (endMs === undefined) endMs = clip.endMs
      clipName = clip.name
    }
  }

  // Then check for phrase-based time range
  if (input.phrase && !startMs && !endMs) {
    const timestamp = resolvePhraseTimestamp(input.phrase, context)
    if (timestamp) {
      startMs = timestamp.startMs
      endMs = timestamp.endMs
    }
  }

  // Build description based on what we have
  let description: string
  if (clipName) {
    description = `Apply ${input.preset} captions to ${clipName}`
  } else if (input.phrase) {
    description = `Apply ${input.preset} caption style to "${input.phrase}"`
  } else if (startMs !== undefined && endMs !== undefined) {
    description = `Apply ${input.preset} captions from ${formatTime(startMs)} to ${formatTime(endMs)}`
  } else {
    description = `Apply ${input.preset} caption style`
  }

  return {
    id: planId,
    toolName: 'add_caption_style',
    toolInput: input as unknown as Record<string, unknown>,
    intent: description,
    steps: [
      {
        type: 'add_caption',
        description,
        params: {
          preset: input.preset,
          clipReference: input.clipReference,
          startMs,
          endMs,
          highlightWord: input.highlightWord,
        },
        execute: async () => ({
          success: true,
          affectedElementIds: [],
        }),
      },
    ],
    requiresConfirmation: false,
    previewDescription: description,
    affectedElementIds: [],
  }
}

// ============================================================================
// Main Resolver Function
// ============================================================================

/**
 * Resolve a tool call into an action plan
 */
export function resolveToolCall(
  toolName: string,
  toolInput: Record<string, unknown>,
  context: VideoContext
): ActionPlan {
  switch (toolName) {
    case 'delete_content':
      return buildDeleteContentPlan(toolInput as unknown as DeleteContentInput, context)

    case 'restore_content':
      return buildRestoreContentPlan(toolInput as unknown as RestoreContentInput, context)

    case 'trim_clip':
      return buildTrimClipPlan(toolInput as unknown as TrimClipInput, context)

    case 'add_broll':
      return buildAddBrollPlan(toolInput as unknown as AddBrollInput, context)

    case 'add_transition':
      return buildAddTransitionPlan(toolInput as unknown as AddTransitionInput, context)

    case 'add_caption_style':
      return buildAddCaptionStylePlan(toolInput as unknown as AddCaptionStyleInput, context)

    case 'undo_redo': {
      const undoInput = toolInput as { action: 'undo' | 'redo'; count?: number }
      return {
        id: `plan_${Date.now()}`,
        toolName: 'undo_redo',
        toolInput,
        intent: undoInput.action === 'undo' ? 'Undo last action' : 'Redo last action',
        steps: [
          {
            type: undoInput.action,
            description:
              undoInput.action === 'undo'
                ? `Undo ${undoInput.count || 1} action(s)`
                : `Redo ${undoInput.count || 1} action(s)`,
            params: { count: undoInput.count || 1 },
            execute: async () => ({ success: true, affectedElementIds: [] }),
          },
        ],
        requiresConfirmation: false,
        previewDescription:
          undoInput.action === 'undo'
            ? `Undo ${undoInput.count || 1} action(s)`
            : `Redo ${undoInput.count || 1} action(s)`,
        affectedElementIds: [],
      }
    }

    case 'ask_clarification': {
      const clarifyInput = toolInput as { question: string; options?: string[] }
      return {
        id: `plan_${Date.now()}`,
        toolName: 'ask_clarification',
        toolInput,
        intent: 'Ask for clarification',
        steps: [],
        requiresConfirmation: false,
        previewDescription: clarifyInput.question,
        affectedElementIds: [],
      }
    }

    case 'move_playhead': {
      const moveInput = toolInput as unknown as MovePlayheadInput
      let targetMs: number | undefined

      if (moveInput.position.timeMs !== undefined) {
        targetMs = moveInput.position.timeMs
      } else if (moveInput.position.phrase) {
        const timestamp = resolvePhraseTimestamp(moveInput.position.phrase, context)
        if (timestamp) {
          targetMs = timestamp.startMs
        }
      } else if (moveInput.position.relative) {
        if (moveInput.position.relative === 'start') {
          targetMs = 0
        } else if (moveInput.position.relative === 'end') {
          targetMs = context.project.totalDurationMs
        }
        // Handle "+5s" or "-10s" expressions
        const relMatch = moveInput.position.relative.match(/([+-])(\d+)s/)
        if (relMatch) {
          const delta = parseInt(relMatch[2], 10) * 1000
          targetMs =
            context.playhead.positionMs +
            (relMatch[1] === '+' ? delta : -delta)
        }
      }

      return {
        id: `plan_${Date.now()}`,
        toolName: 'move_playhead',
        toolInput,
        intent: 'Move playhead',
        steps: [
          {
            type: 'move_playhead',
            description: targetMs !== undefined
              ? `Move playhead to ${formatTime(targetMs)}`
              : 'Move playhead',
            params: { targetMs },
            execute: async () => ({ success: true, affectedElementIds: [] }),
          },
        ],
        requiresConfirmation: false,
        previewDescription: targetMs !== undefined
          ? `Move playhead to ${formatTime(targetMs)}`
          : 'Move playhead',
        affectedElementIds: [],
      }
    }

    default:
      return {
        id: `plan_${Date.now()}`,
        toolName,
        toolInput,
        intent: `Unknown tool: ${toolName}`,
        steps: [],
        requiresConfirmation: false,
        previewDescription: `Unknown tool: ${toolName}`,
        affectedElementIds: [],
      }
  }
}
