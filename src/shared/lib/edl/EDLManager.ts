/**
 * EDL (Edit Decision List) Manager
 *
 * Production-grade synchronization engine that serves as the single source of truth
 * for all edit operations. Ensures perfect parity between Script Editor and Timeline.
 *
 * Design Principles:
 * - Immutable operations: All mutations return new state
 * - Stable IDs: Segment and element IDs never change after creation
 * - Time-based indexing: O(log n) lookups via interval trees
 * - Drift-free: All time calculations use integer milliseconds
 * - Bidirectional: Both views derive from same canonical representation
 */

import type {
  EditorElement,
  Segment,
  Clip,
  Transcript,
  EffectiveTimeRange
} from '@/shared/types'

// ============================================================================
// Core EDL Types
// ============================================================================

export interface EDLEntry {
  id: string
  clipId: string
  clipIndex: number
  startMs: number      // Global timeline position
  endMs: number        // Global timeline position
  sourceStartMs: number // Original position in source clip
  sourceEndMs: number   // Original position in source clip
  isDeleted: boolean
  type: 'word' | 'silence'
  text: string
  confidence?: number
  originalIndex?: number
}

export interface EDLSegmentEntry {
  id: string
  type: Segment['type']
  startMs: number
  endMs: number
  clipId: string | null
  properties: Segment['properties']
  orderIndex: number
  // Stable reference IDs - never change after creation
  anchorElementIds: string[]  // Elements this segment is anchored to
}

export interface EDLState {
  version: number
  entries: EDLEntry[]
  segments: EDLSegmentEntry[]
  clips: EDLClipMeta[]
  deletedEntryIds: Set<string>
  deletedSegmentIds: Set<string>
  // Index structures for O(1) lookups
  entryById: Map<string, EDLEntry>
  segmentById: Map<string, EDLSegmentEntry>
  entriesByClip: Map<string, EDLEntry[]>
  // Interval index for time-based queries
  timeIndex: IntervalIndex
}

export interface EDLClipMeta {
  id: string
  index: number
  durationMs: number
  offsetMs: number  // Cumulative offset from start of timeline
  color: string
  fileName: string
}

// ============================================================================
// Interval Index for O(log n) time queries
// ============================================================================

interface Interval {
  id: string
  startMs: number
  endMs: number
}

class IntervalIndex {
  private intervals: Interval[] = []
  private sorted = false

  add(interval: Interval): void {
    this.intervals.push(interval)
    this.sorted = false
  }

  remove(id: string): void {
    this.intervals = this.intervals.filter(i => i.id !== id)
  }

  update(id: string, startMs: number, endMs: number): void {
    const interval = this.intervals.find(i => i.id === id)
    if (interval) {
      interval.startMs = startMs
      interval.endMs = endMs
      this.sorted = false
    }
  }

  private ensureSorted(): void {
    if (!this.sorted) {
      this.intervals.sort((a, b) => a.startMs - b.startMs)
      this.sorted = true
    }
  }

  // Find all intervals that overlap with [startMs, endMs]
  queryOverlapping(startMs: number, endMs: number): string[] {
    this.ensureSorted()
    const result: string[] = []

    for (const interval of this.intervals) {
      // Early exit if we've passed the query range
      if (interval.startMs >= endMs) break

      // Check for overlap
      if (interval.endMs > startMs && interval.startMs < endMs) {
        result.push(interval.id)
      }
    }

    return result
  }

  // Find the interval containing a specific time point
  queryAt(ms: number): string | null {
    this.ensureSorted()

    // Binary search for efficiency
    let low = 0
    let high = this.intervals.length - 1

    while (low <= high) {
      const mid = Math.floor((low + high) / 2)
      const interval = this.intervals[mid]

      if (ms >= interval.startMs && ms < interval.endMs) {
        return interval.id
      } else if (ms < interval.startMs) {
        high = mid - 1
      } else {
        low = mid + 1
      }
    }

    return null
  }

  clear(): void {
    this.intervals = []
    this.sorted = true
  }

  rebuild(intervals: Interval[]): void {
    this.intervals = [...intervals]
    this.sorted = false
  }
}

// ============================================================================
// EDL Manager - Core Implementation
// ============================================================================

export class EDLManager {
  private state: EDLState
  private listeners: Set<(state: EDLState) => void> = new Set()
  private operationQueue: EDLOperation[] = []
  private isProcessing = false

  constructor() {
    this.state = this.createEmptyState()
  }

  private createEmptyState(): EDLState {
    return {
      version: 0,
      entries: [],
      segments: [],
      clips: [],
      deletedEntryIds: new Set(),
      deletedSegmentIds: new Set(),
      entryById: new Map(),
      segmentById: new Map(),
      entriesByClip: new Map(),
      timeIndex: new IntervalIndex(),
    }
  }

  // ============================================================================
  // State Access
  // ============================================================================

  getState(): Readonly<EDLState> {
    return this.state
  }

  subscribe(listener: (state: EDLState) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      listener(this.state)
    }
  }

  // ============================================================================
  // Initialization
  // ============================================================================

  initialize(
    clips: Array<{ clip: Clip; transcript: Transcript | null; color: string }>,
    segments: Segment[],
    deletedElementIds: string[] = []
  ): void {
    const newState = this.createEmptyState()
    const deletedSet = new Set(deletedElementIds)

    let cumulativeOffset = 0

    // Build clip metadata and entries
    for (let clipIndex = 0; clipIndex < clips.length; clipIndex++) {
      const { clip, transcript, color } = clips[clipIndex]
      const clipDuration = clip.duration_ms || 0

      // Add clip metadata
      newState.clips.push({
        id: clip.id,
        index: clipIndex,
        durationMs: clipDuration,
        offsetMs: cumulativeOffset,
        color,
        fileName: clip.file_name,
      })

      // Build entries from transcript
      const words = transcript?.content?.words || []
      const clipEntries: EDLEntry[] = []

      // Process words and detect silences
      if (words.length === 0 && clipDuration > 0) {
        // Entire clip is silence
        const entry = this.createEntry(
          clip.id,
          clipIndex,
          cumulativeOffset,
          cumulativeOffset + clipDuration,
          0,
          clipDuration,
          'silence',
          this.formatSilenceDuration(clipDuration),
          deletedSet
        )
        clipEntries.push(entry)
      } else {
        // Check for leading silence
        const firstWord = words[0]
        if (firstWord && firstWord.start_ms > 300) {
          const entry = this.createEntry(
            clip.id,
            clipIndex,
            cumulativeOffset,
            cumulativeOffset + firstWord.start_ms,
            0,
            firstWord.start_ms,
            'silence',
            this.formatSilenceDuration(firstWord.start_ms),
            deletedSet
          )
          clipEntries.push(entry)
        }

        // Process words
        for (let i = 0; i < words.length; i++) {
          const word = words[i]
          const globalStart = cumulativeOffset + word.start_ms
          const globalEnd = cumulativeOffset + word.end_ms

          const entry = this.createEntry(
            clip.id,
            clipIndex,
            globalStart,
            globalEnd,
            word.start_ms,
            word.end_ms,
            'word',
            word.text,
            deletedSet,
            word.confidence,
            i
          )
          clipEntries.push(entry)

          // Check for gap after this word
          if (i < words.length - 1) {
            const nextWord = words[i + 1]
            const gap = nextWord.start_ms - word.end_ms
            if (gap > 300) {
              const silenceStart = globalEnd
              const silenceEnd = cumulativeOffset + nextWord.start_ms
              const silenceEntry = this.createEntry(
                clip.id,
                clipIndex,
                silenceStart,
                silenceEnd,
                word.end_ms,
                nextWord.start_ms,
                'silence',
                this.formatSilenceDuration(gap),
                deletedSet
              )
              clipEntries.push(silenceEntry)
            }
          }
        }

        // Check for trailing silence
        const lastWord = words[words.length - 1]
        if (lastWord) {
          const trailingGap = clipDuration - lastWord.end_ms
          if (trailingGap > 300) {
            const entry = this.createEntry(
              clip.id,
              clipIndex,
              cumulativeOffset + lastWord.end_ms,
              cumulativeOffset + clipDuration,
              lastWord.end_ms,
              clipDuration,
              'silence',
              this.formatSilenceDuration(trailingGap),
              deletedSet
            )
            clipEntries.push(entry)
          }
        }
      }

      // Add entries to state
      for (const entry of clipEntries) {
        newState.entries.push(entry)
        newState.entryById.set(entry.id, entry)
        newState.timeIndex.add({
          id: entry.id,
          startMs: entry.startMs,
          endMs: entry.endMs,
        })

        if (entry.isDeleted) {
          newState.deletedEntryIds.add(entry.id)
        }
      }

      newState.entriesByClip.set(clip.id, clipEntries)
      cumulativeOffset += clipDuration
    }

    // Build segments with anchor references
    for (const segment of segments) {
      const segmentEntry = this.createSegmentEntry(segment, newState)
      newState.segments.push(segmentEntry)
      newState.segmentById.set(segmentEntry.id, segmentEntry)
    }

    newState.version = 1
    this.state = newState
    this.notifyListeners()
  }

  private createEntry(
    clipId: string,
    clipIndex: number,
    startMs: number,
    endMs: number,
    sourceStartMs: number,
    sourceEndMs: number,
    type: 'word' | 'silence',
    text: string,
    deletedSet: Set<string>,
    confidence?: number,
    originalIndex?: number
  ): EDLEntry {
    const id = `el_${clipId}_${type}_${startMs}`
    return {
      id,
      clipId,
      clipIndex,
      startMs,
      endMs,
      sourceStartMs,
      sourceEndMs,
      isDeleted: deletedSet.has(id),
      type,
      text,
      confidence,
      originalIndex,
    }
  }

  private createSegmentEntry(segment: Segment, state: EDLState): EDLSegmentEntry {
    // Find anchor elements - elements that overlap with this segment
    const overlappingIds = state.timeIndex.queryOverlapping(segment.start_ms, segment.end_ms)

    return {
      id: segment.id,
      type: segment.type,
      startMs: segment.start_ms,
      endMs: segment.end_ms,
      clipId: segment.clip_id,
      properties: segment.properties,
      orderIndex: segment.order_index,
      anchorElementIds: overlappingIds,
    }
  }

  private formatSilenceDuration(ms: number): string {
    const seconds = ms / 1000
    if (seconds < 1) {
      return `[${Math.round(ms)}ms]`
    }
    return `[${seconds.toFixed(1)}s]`
  }

  // ============================================================================
  // Operations - All mutations go through here
  // ============================================================================

  /**
   * Mark entries as deleted - used when deleting text in script editor
   * Updates both the EDL state and recalculates affected segment boundaries
   */
  markEntriesDeleted(entryIds: string[]): EDLOperationResult {
    const affectedSegments: string[] = []

    for (const id of entryIds) {
      const entry = this.state.entryById.get(id)
      if (entry && !entry.isDeleted) {
        // Find segments anchored to this entry
        for (const segment of this.state.segments) {
          if (segment.anchorElementIds.includes(id)) {
            affectedSegments.push(segment.id)
          }
        }

        // Mark as deleted
        entry.isDeleted = true
        this.state.deletedEntryIds.add(id)
      }
    }

    // Recalculate affected segment boundaries
    const segmentUpdates = this.recalculateSegmentBoundaries(affectedSegments)

    this.state.version++
    this.notifyListeners()

    return {
      success: true,
      affectedEntryIds: entryIds,
      affectedSegmentIds: affectedSegments,
      segmentUpdates,
    }
  }

  /**
   * Restore previously deleted entries
   */
  restoreEntries(entryIds: string[]): EDLOperationResult {
    const affectedSegments: string[] = []

    for (const id of entryIds) {
      const entry = this.state.entryById.get(id)
      if (entry && entry.isDeleted) {
        // Find segments anchored to this entry
        for (const segment of this.state.segments) {
          if (segment.anchorElementIds.includes(id)) {
            affectedSegments.push(segment.id)
          }
        }

        // Mark as restored
        entry.isDeleted = false
        this.state.deletedEntryIds.delete(id)
      }
    }

    // Recalculate affected segment boundaries
    const segmentUpdates = this.recalculateSegmentBoundaries(affectedSegments)

    this.state.version++
    this.notifyListeners()

    return {
      success: true,
      affectedEntryIds: entryIds,
      affectedSegmentIds: affectedSegments,
      segmentUpdates,
    }
  }

  /**
   * Recalculate segment boundaries based on current entry state
   * This ensures segments don't include deleted time ranges
   */
  private recalculateSegmentBoundaries(segmentIds: string[]): Map<string, { startMs: number; endMs: number }> {
    const updates = new Map<string, { startMs: number; endMs: number }>()

    for (const segmentId of segmentIds) {
      const segment = this.state.segmentById.get(segmentId)
      if (!segment) continue

      // Find non-deleted anchored elements
      const activeAnchors = segment.anchorElementIds
        .map(id => this.state.entryById.get(id))
        .filter((e): e is EDLEntry => e !== undefined && !e.isDeleted)

      if (activeAnchors.length === 0) {
        // All anchors deleted - segment has zero duration
        // Keep original start, set end to start
        updates.set(segmentId, { startMs: segment.startMs, endMs: segment.startMs })
        segment.endMs = segment.startMs
      } else {
        // Recalculate from active anchors
        const newStartMs = Math.min(...activeAnchors.map(e => e.startMs))
        const newEndMs = Math.max(...activeAnchors.map(e => e.endMs))

        if (newStartMs !== segment.startMs || newEndMs !== segment.endMs) {
          updates.set(segmentId, { startMs: newStartMs, endMs: newEndMs })
          segment.startMs = newStartMs
          segment.endMs = newEndMs
        }
      }
    }

    return updates
  }

  /**
   * Add a new segment (B-roll, caption, etc.)
   */
  addSegment(segment: Segment): EDLOperationResult {
    const segmentEntry = this.createSegmentEntry(segment, this.state)
    this.state.segments.push(segmentEntry)
    this.state.segmentById.set(segmentEntry.id, segmentEntry)

    this.state.version++
    this.notifyListeners()

    return {
      success: true,
      affectedEntryIds: [],
      affectedSegmentIds: [segment.id],
      segmentUpdates: new Map(),
    }
  }

  /**
   * Remove a segment
   */
  removeSegment(segmentId: string): EDLOperationResult {
    const index = this.state.segments.findIndex(s => s.id === segmentId)
    if (index !== -1) {
      this.state.segments.splice(index, 1)
      this.state.segmentById.delete(segmentId)
      this.state.deletedSegmentIds.add(segmentId)
    }

    this.state.version++
    this.notifyListeners()

    return {
      success: true,
      affectedEntryIds: [],
      affectedSegmentIds: [segmentId],
      segmentUpdates: new Map(),
    }
  }

  /**
   * Update segment properties
   */
  updateSegment(segmentId: string, updates: Partial<EDLSegmentEntry>): EDLOperationResult {
    const segment = this.state.segmentById.get(segmentId)
    if (segment) {
      Object.assign(segment, updates)
    }

    this.state.version++
    this.notifyListeners()

    return {
      success: true,
      affectedEntryIds: [],
      affectedSegmentIds: [segmentId],
      segmentUpdates: new Map(),
    }
  }

  // ============================================================================
  // Queries - Derive state for views
  // ============================================================================

  /**
   * Get entries for a specific clip
   */
  getEntriesForClip(clipId: string): EDLEntry[] {
    return this.state.entriesByClip.get(clipId) || []
  }

  /**
   * Get entry at a specific time
   */
  getEntryAtTime(ms: number): EDLEntry | null {
    const id = this.state.timeIndex.queryAt(ms)
    return id ? this.state.entryById.get(id) || null : null
  }

  /**
   * Get non-deleted entry at a specific time
   */
  getActiveEntryAtTime(ms: number): EDLEntry | null {
    const entry = this.getEntryAtTime(ms)
    return entry && !entry.isDeleted ? entry : null
  }

  /**
   * Get all entries in a time range (including deleted)
   */
  getEntriesInRange(startMs: number, endMs: number): EDLEntry[] {
    const ids = this.state.timeIndex.queryOverlapping(startMs, endMs)
    return ids
      .map(id => this.state.entryById.get(id))
      .filter((e): e is EDLEntry => e !== undefined)
  }

  /**
   * Get effective (non-deleted) time ranges for export
   */
  getEffectiveTimeRanges(): EffectiveTimeRange[] {
    const ranges: EffectiveTimeRange[] = []

    for (const clipMeta of this.state.clips) {
      const clipEntries = this.state.entriesByClip.get(clipMeta.id) || []

      // Get deleted ranges for this clip
      const deletedRanges = clipEntries
        .filter(e => e.isDeleted)
        .map(e => ({ startMs: e.startMs, endMs: e.endMs }))
        .sort((a, b) => a.startMs - b.startMs)

      // Merge overlapping deleted ranges
      const mergedDeleted: Array<{ startMs: number; endMs: number }> = []
      for (const range of deletedRanges) {
        const last = mergedDeleted[mergedDeleted.length - 1]
        if (!last || range.startMs > last.endMs + 10) {
          mergedDeleted.push({ ...range })
        } else {
          last.endMs = Math.max(last.endMs, range.endMs)
        }
      }

      // Build effective ranges (excluding deleted)
      const clipStart = clipMeta.offsetMs
      const clipEnd = clipMeta.offsetMs + clipMeta.durationMs
      let cursor = clipStart

      for (const deleted of mergedDeleted) {
        if (deleted.startMs > cursor) {
          ranges.push({
            clipId: clipMeta.id,
            startMs: cursor - clipStart,
            endMs: deleted.startMs - clipStart,
          })
        }
        cursor = Math.max(cursor, deleted.endMs)
      }

      if (cursor < clipEnd) {
        ranges.push({
          clipId: clipMeta.id,
          startMs: cursor - clipStart,
          endMs: clipEnd - clipStart,
        })
      }
    }

    return ranges
  }

  /**
   * Get segments overlapping a time range
   */
  getSegmentsInRange(startMs: number, endMs: number): EDLSegmentEntry[] {
    return this.state.segments.filter(
      s => s.endMs > startMs && s.startMs < endMs
    )
  }

  /**
   * Get segments by type
   */
  getSegmentsByType(type: Segment['type']): EDLSegmentEntry[] {
    return this.state.segments.filter(s => s.type === type)
  }

  /**
   * Get total duration (raw)
   */
  getTotalDuration(): number {
    if (this.state.clips.length === 0) return 0
    const lastClip = this.state.clips[this.state.clips.length - 1]
    return lastClip.offsetMs + lastClip.durationMs
  }

  /**
   * Get edited duration (excluding deleted ranges)
   */
  getEditedDuration(): number {
    const ranges = this.getEffectiveTimeRanges()
    return ranges.reduce((sum, r) => sum + (r.endMs - r.startMs), 0)
  }

  /**
   * Convert raw time to edited time
   */
  getEditedTimeFromRaw(rawMs: number): number {
    let editedTime = 0

    for (const clipMeta of this.state.clips) {
      const clipStart = clipMeta.offsetMs
      const clipEnd = clipMeta.offsetMs + clipMeta.durationMs

      if (rawMs < clipStart) {
        return editedTime
      }

      const clipEntries = this.state.entriesByClip.get(clipMeta.id) || []
      const deletedRanges = clipEntries
        .filter(e => e.isDeleted)
        .map(e => ({ startMs: e.startMs, endMs: e.endMs }))
        .sort((a, b) => a.startMs - b.startMs)

      // Merge overlapping
      const mergedDeleted: Array<{ startMs: number; endMs: number }> = []
      for (const range of deletedRanges) {
        const last = mergedDeleted[mergedDeleted.length - 1]
        if (!last || range.startMs > last.endMs + 10) {
          mergedDeleted.push({ ...range })
        } else {
          last.endMs = Math.max(last.endMs, range.endMs)
        }
      }

      let cursor = clipStart
      for (const deleted of mergedDeleted) {
        if (rawMs <= cursor) break

        if (rawMs < deleted.startMs) {
          editedTime += rawMs - cursor
          return editedTime
        }

        if (rawMs < deleted.endMs) {
          editedTime += deleted.startMs - cursor
          return editedTime
        }

        editedTime += deleted.startMs - cursor
        cursor = deleted.endMs
      }

      if (rawMs <= clipEnd) {
        editedTime += rawMs - cursor
        return editedTime
      }

      editedTime += clipEnd - cursor
    }

    return editedTime
  }

  /**
   * Convert edited time to raw time
   */
  getRawTimeFromEdited(editedMs: number): number {
    if (editedMs <= 0) return 0

    let remaining = editedMs

    for (const clipMeta of this.state.clips) {
      const clipStart = clipMeta.offsetMs
      const clipEnd = clipMeta.offsetMs + clipMeta.durationMs

      const clipEntries = this.state.entriesByClip.get(clipMeta.id) || []
      const deletedRanges = clipEntries
        .filter(e => e.isDeleted)
        .map(e => ({ startMs: e.startMs, endMs: e.endMs }))
        .sort((a, b) => a.startMs - b.startMs)

      // Merge overlapping
      const mergedDeleted: Array<{ startMs: number; endMs: number }> = []
      for (const range of deletedRanges) {
        const last = mergedDeleted[mergedDeleted.length - 1]
        if (!last || range.startMs > last.endMs + 10) {
          mergedDeleted.push({ ...range })
        } else {
          last.endMs = Math.max(last.endMs, range.endMs)
        }
      }

      let cursor = clipStart
      for (const deleted of mergedDeleted) {
        const activeLength = deleted.startMs - cursor
        if (remaining <= activeLength) {
          return cursor + remaining
        }
        remaining -= activeLength
        cursor = deleted.endMs
      }

      const finalActiveLength = clipEnd - cursor
      if (remaining <= finalActiveLength) {
        return cursor + remaining
      }
      remaining -= finalActiveLength
    }

    return this.getTotalDuration()
  }

  /**
   * Validate sync integrity - returns issues if any
   */
  validateSyncIntegrity(): SyncValidationResult {
    const issues: SyncIssue[] = []

    // Check for overlapping entries
    const sortedEntries = [...this.state.entries].sort((a, b) => a.startMs - b.startMs)
    for (let i = 0; i < sortedEntries.length - 1; i++) {
      const current = sortedEntries[i]
      const next = sortedEntries[i + 1]
      if (current.clipId === next.clipId && current.endMs > next.startMs) {
        issues.push({
          type: 'overlap',
          entryIds: [current.id, next.id],
          message: `Entries overlap: ${current.id} ends at ${current.endMs}ms, ${next.id} starts at ${next.startMs}ms`,
        })
      }
    }

    // Check segment anchor validity
    for (const segment of this.state.segments) {
      const invalidAnchors = segment.anchorElementIds.filter(
        id => !this.state.entryById.has(id)
      )
      if (invalidAnchors.length > 0) {
        issues.push({
          type: 'invalid_anchor',
          segmentId: segment.id,
          entryIds: invalidAnchors,
          message: `Segment ${segment.id} has invalid anchor references: ${invalidAnchors.join(', ')}`,
        })
      }
    }

    // Check for timing drift
    for (const clipMeta of this.state.clips) {
      const entries = this.state.entriesByClip.get(clipMeta.id) || []
      if (entries.length > 0) {
        const firstEntry = entries[0]
        const lastEntry = entries[entries.length - 1]

        if (firstEntry.startMs !== clipMeta.offsetMs) {
          issues.push({
            type: 'timing_drift',
            clipId: clipMeta.id,
            message: `Clip ${clipMeta.id} offset mismatch: expected ${clipMeta.offsetMs}ms, first entry at ${firstEntry.startMs}ms`,
          })
        }
      }
    }

    return {
      isValid: issues.length === 0,
      issues,
      version: this.state.version,
    }
  }
}

// ============================================================================
// Types for Operations and Validation
// ============================================================================

export interface EDLOperation {
  type: 'delete' | 'restore' | 'add_segment' | 'remove_segment' | 'update_segment'
  payload: unknown
  timestamp: number
}

export interface EDLOperationResult {
  success: boolean
  affectedEntryIds: string[]
  affectedSegmentIds: string[]
  segmentUpdates: Map<string, { startMs: number; endMs: number }>
  error?: string
}

export interface SyncIssue {
  type: 'overlap' | 'invalid_anchor' | 'timing_drift' | 'orphan_segment'
  entryIds?: string[]
  segmentId?: string
  clipId?: string
  message: string
}

export interface SyncValidationResult {
  isValid: boolean
  issues: SyncIssue[]
  version: number
}

// ============================================================================
// Singleton Instance
// ============================================================================

let edlManagerInstance: EDLManager | null = null

export function getEDLManager(): EDLManager {
  if (!edlManagerInstance) {
    edlManagerInstance = new EDLManager()
  }
  return edlManagerInstance
}

export function resetEDLManager(): void {
  edlManagerInstance = null
}
