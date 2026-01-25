/**
 * AI Orchestrator Types
 * Types for the natural language video editing system
 */

import type { Segment, EditAction, TransitionType } from './index'

// ============================================================================
// Video Context Types
// ============================================================================

/**
 * Complete video context passed to Claude for understanding the project state
 */
export interface VideoContext {
  project: ProjectContext
  clips: ClipContext[]
  silences: SilenceInfo[]
  fillerWords: FillerWordInfo[]
  playhead: PlayheadContext
  selection: SelectionContext | null
  deletedContent: DeletedContentInfo
  segments: SegmentsContext
  recentEdits: EditAction[]
  canUndo: boolean
  transcript: string // Formatted with timestamps for Claude
}

export interface ProjectContext {
  id: string
  name: string
  totalDurationMs: number
  editedDurationMs: number
}

export interface ClipContext {
  id: string
  index: number // 1-indexed for natural language ("clip 1", "first clip")
  name: string
  durationMs: number
  startMs: number // Cumulative offset from video start
  endMs: number
  summary: string // First ~10 words of transcript
  wordCount: number
  silenceCount: number
}

export type SilencePosition = 'beginning' | 'middle' | 'end'

export interface SilenceInfo {
  id: string
  durationMs: number
  startMs: number
  endMs: number
  clipId: string
  clipIndex: number // 1-indexed
  position: SilencePosition
  afterWord?: string // For middle silences: context like "after 'hello'"
  beforeWord?: string // For middle silences: context like "before 'world'"
  isDeleted: boolean
}

export interface FillerWordInfo {
  elementId: string
  word: string // "um", "uh", "like", etc.
  startMs: number
  endMs: number
  clipId: string
  clipIndex: number // 1-indexed
  isDeleted: boolean
}

export interface PlayheadContext {
  positionMs: number
  formattedTime: string // "0:32.5"
  currentClipIndex: number | null // 1-indexed
}

export interface SelectionContext {
  text: string
  startMs: number
  endMs: number
  elementIds: string[]
  clipIndex: number // 1-indexed
}

export interface DeletedContentInfo {
  silenceCount: number
  wordCount: number
  totalDurationMs: number
  elements: DeletedElementInfo[]
}

export interface DeletedElementInfo {
  id: string
  type: 'word' | 'silence'
  text: string
  startMs: number
  endMs: number
  clipIndex: number
}

export interface SegmentsContext {
  broll: SegmentSummary[]
  captions: SegmentSummary[]
  transitions: SegmentSummary[]
  music: SegmentSummary[]
}

export interface SegmentSummary {
  id: string
  startMs: number
  endMs: number
  description: string // e.g., "B-roll: 'nature footage'" or "Bold caption on 'amazing'"
}

// ============================================================================
// Tool Input Types (what Claude sends)
// ============================================================================

export interface DeleteContentInput {
  target: 'silence' | 'filler_words' | 'time_range' | 'phrase' | 'elements'
  clipReference?: string // "first", "clip 2", "all", or clip ID
  silenceDuration?: number // Match by duration in seconds
  silencePosition?: 'beginning' | 'middle' | 'end' | 'all'
  phrase?: string // Text to delete
  timeRange?: {
    startMs?: number
    endMs?: number
  }
  elementIds?: string[]
}

export interface RestoreContentInput {
  target: 'all' | 'silences' | 'filler_words' | 'last_deleted' | 'elements'
  elementIds?: string[]
}

export interface TrimClipInput {
  clipReference: string // "first", "clip 2", or clip ID
  trimFrom: 'start' | 'end'
  amountSeconds: number
}

export interface SplitClipInput {
  clipReference: string
  splitAt: {
    timeMs?: number
    phrase?: string
    position?: 'before' | 'after' // relative to phrase
  }
}

export interface AddBrollInput {
  searchQuery: string
  startPhrase?: string // Insert after this phrase
  endPhrase?: string // End before this phrase
  startMs?: number
  endMs?: number
  durationSeconds?: number
}

export interface AddCaptionStyleInput {
  preset: 'minimal' | 'bold' | 'highlight' | 'tiktok' | 'youtube' | 'mrbeast'
  clipReference?: string // Which clip to apply to (filename, "clip 1", "first", etc.)
  phrase?: string // Text to style
  highlightWord?: string // Specific word to highlight
  startMs?: number
  endMs?: number
}

export interface AddTransitionInput {
  fromClip: string // Clip reference
  toClip?: string // Optional, defaults to next clip
  type?: TransitionType // Optional, defaults to 'fade'
  durationMs?: number
}

export interface ReorderClipsInput {
  clipReference: string
  newPosition: string // "first", "last", "after clip 2", etc.
}

export interface UndoRedoInput {
  action: 'undo' | 'redo'
  count?: number
}

export interface AskClarificationInput {
  question: string
  options?: string[]
}

export interface MovePlayheadInput {
  position: {
    timeMs?: number
    phrase?: string
    relative?: 'start' | 'end' | string // e.g., "current + 5s"
  }
}

// Union of all tool inputs
export type ToolInput =
  | { tool: 'delete_content'; input: DeleteContentInput }
  | { tool: 'restore_content'; input: RestoreContentInput }
  | { tool: 'trim_clip'; input: TrimClipInput }
  | { tool: 'split_clip'; input: SplitClipInput }
  | { tool: 'add_broll'; input: AddBrollInput }
  | { tool: 'add_caption_style'; input: AddCaptionStyleInput }
  | { tool: 'add_transition'; input: AddTransitionInput }
  | { tool: 'reorder_clips'; input: ReorderClipsInput }
  | { tool: 'undo_redo'; input: UndoRedoInput }
  | { tool: 'ask_clarification'; input: AskClarificationInput }
  | { tool: 'move_playhead'; input: MovePlayheadInput }

// ============================================================================
// Action Types (resolved intents ready for execution)
// ============================================================================

export type ActionType =
  | 'delete_elements'
  | 'restore_elements'
  | 'trim_clip'
  | 'split_clip'
  | 'add_broll'
  | 'add_caption'
  | 'add_transition'
  | 'reorder_clips'
  | 'undo'
  | 'redo'
  | 'ask_clarification'
  | 'move_playhead'

export interface ActionStep {
  type: ActionType
  description: string
  params: Record<string, unknown>
  execute: () => Promise<ActionStepResult>
}

export interface ActionStepResult {
  success: boolean
  error?: string
  affectedElementIds?: string[]
}

export interface ActionPlan {
  id: string
  toolName: string
  toolInput: Record<string, unknown>
  intent: string // Human-readable description
  steps: ActionStep[]
  requiresConfirmation: boolean
  previewDescription: string
  affectedElementIds: string[]
  estimatedDurationMs?: number // How much content will be affected
}

export interface ActionResult {
  planId: string
  success: boolean
  description: string
  affectedElementIds: string[]
  canUndo: boolean
  error?: string
  undoActionId?: string
}

// ============================================================================
// API Response Types
// ============================================================================

export interface ChatResponse {
  type: 'text' | 'tool_call' | 'clarification' | 'error'
  // For text responses
  content?: string
  // For tool calls
  toolName?: string
  toolInput?: Record<string, unknown>
  toolUseId?: string
  explanation?: string
  // For clarification
  question?: string
  options?: string[]
  // For errors
  error?: string
}

export interface ToolCallResponse {
  type: 'tool_call'
  toolName: string
  toolInput: Record<string, unknown>
  toolUseId: string
  explanation?: string
}

// ============================================================================
// UI State Types
// ============================================================================

export type ActionStatus = 'pending' | 'preview' | 'executing' | 'completed' | 'error'

export interface PendingAction {
  plan: ActionPlan
  status: ActionStatus
  previewElements?: string[] // Element IDs to highlight
}

export interface AIActionHistoryItem {
  id: string
  timestamp: number
  plan: ActionPlan
  result: ActionResult
}

// ============================================================================
// Constants
// ============================================================================

export const FILLER_WORDS = [
  'um',
  'uh',
  'like',
  'you know',
  'basically',
  'actually',
  'literally',
  'so',
  'right',
  'i mean',
  'kind of',
  'sort of',
] as const

export type FillerWord = (typeof FILLER_WORDS)[number]

// Silence detection threshold in milliseconds
export const SILENCE_THRESHOLD_MS = 300

// Position thresholds for categorizing silence
export const BEGINNING_THRESHOLD = 0.1 // First 10% of clip
export const END_THRESHOLD = 0.9 // Last 10% of clip

// Confirmation thresholds
export const CONFIRMATION_ELEMENT_THRESHOLD = 10 // Require confirmation for >10 elements
export const CONFIRMATION_DURATION_THRESHOLD_MS = 30000 // Require confirmation for >30s of content
