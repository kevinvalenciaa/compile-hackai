/**
 * Synchronized Editor State Hook
 *
 * Provides React components with synchronized state from the EDL Manager.
 * Ensures both Script Editor and Timeline always render from the same source of truth.
 *
 * Features:
 * - Automatic subscription to EDL state changes
 * - Memoized derived values for performance
 * - Bidirectional sync helpers for edit operations
 * - Validation hooks for debugging sync issues
 */

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import {
  EDLManager,
  EDLState,
  EDLEntry,
  EDLSegmentEntry,
  EDLOperationResult,
  getEDLManager,
  SyncValidationResult,
} from './EDLManager'
import { useEditorStore } from '@/shared/stores/editorStore'
import type { Segment, EditorElement } from '@/shared/types'

// ============================================================================
// Core Sync Hook - Subscribe to EDL State
// ============================================================================

/**
 * Subscribe to EDL Manager state with automatic re-renders
 */
export function useEDLState(): EDLState {
  const manager = getEDLManager()

  const getSnapshot = useCallback(() => manager.getState(), [manager])

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      return manager.subscribe(() => onStoreChange())
    },
    [manager]
  )

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

/**
 * Get EDL Manager instance for operations
 */
export function useEDLManager(): EDLManager {
  return getEDLManager()
}

// ============================================================================
// Derived State Hooks
// ============================================================================

/**
 * Get all entries with computed display state for Timeline
 */
export function useTimelineEntries(): {
  entries: EDLEntry[]
  deletedRanges: Array<{ startMs: number; endMs: number; clipId: string }>
} {
  const edlState = useEDLState()

  return useMemo(() => {
    const deletedRanges: Array<{ startMs: number; endMs: number; clipId: string }> = []

    for (const entry of edlState.entries) {
      if (entry.isDeleted) {
        deletedRanges.push({
          startMs: entry.startMs,
          endMs: entry.endMs,
          clipId: entry.clipId,
        })
      }
    }

    return {
      entries: edlState.entries,
      deletedRanges,
    }
  }, [edlState.entries])
}

/**
 * Get entries grouped by clip for Script Editor
 */
export function useScriptEditorEntries(): Map<string, EDLEntry[]> {
  const edlState = useEDLState()
  return useMemo(() => edlState.entriesByClip, [edlState.entriesByClip])
}

/**
 * Get segment state synchronized with entry deletions
 */
export function useSyncedSegments(): {
  segments: EDLSegmentEntry[]
  brollSegments: EDLSegmentEntry[]
  captionSegments: EDLSegmentEntry[]
  musicSegments: EDLSegmentEntry[]
} {
  const edlState = useEDLState()

  return useMemo(() => {
    const brollSegments = edlState.segments.filter(s => s.type === 'broll')
    const captionSegments = edlState.segments.filter(s => s.type === 'caption')
    const musicSegments = edlState.segments.filter(s => s.type === 'music')

    return {
      segments: edlState.segments,
      brollSegments,
      captionSegments,
      musicSegments,
    }
  }, [edlState.segments])
}

/**
 * Get entries that overlap with a segment (for highlighting in script editor)
 */
export function useSegmentOverlappingEntries(segmentId: string): Set<string> {
  const edlState = useEDLState()

  return useMemo(() => {
    const segment = edlState.segmentById.get(segmentId)
    if (!segment) return new Set<string>()

    return new Set(segment.anchorElementIds)
  }, [edlState.segmentById, segmentId])
}

// ============================================================================
// Time Conversion Hooks
// ============================================================================

/**
 * Hook for accurate time conversions (accounts for deleted ranges)
 */
export function useTimeConversion() {
  const manager = useEDLManager()

  const getEditedTimeFromRaw = useCallback(
    (rawMs: number) => manager.getEditedTimeFromRaw(rawMs),
    [manager]
  )

  const getRawTimeFromEdited = useCallback(
    (editedMs: number) => manager.getRawTimeFromEdited(editedMs),
    [manager]
  )

  return { getEditedTimeFromRaw, getRawTimeFromEdited }
}

/**
 * Hook for duration calculations
 */
export function useDurations() {
  const manager = useEDLManager()
  const edlState = useEDLState()

  return useMemo(() => ({
    totalDuration: manager.getTotalDuration(),
    editedDuration: manager.getEditedDuration(),
    version: edlState.version,
  }), [manager, edlState.version])
}

// ============================================================================
// Sync Operation Hooks
// ============================================================================

/**
 * Hook for performing synchronized edit operations
 * These operations update both EDL and the legacy store for backwards compatibility
 */
export function useSyncedOperations() {
  const manager = useEDLManager()
  const legacyStore = useEditorStore()

  /**
   * Delete entries - syncs to both EDL and legacy store
   */
  const deleteEntries = useCallback(
    (entryIds: string[]): EDLOperationResult => {
      // Perform EDL operation
      const result = manager.markEntriesDeleted(entryIds)

      // Sync to legacy store for backwards compatibility
      legacyStore.markElementsDeleted(entryIds)

      // Update any affected segments in legacy store
      for (const [segmentId, update] of result.segmentUpdates) {
        legacyStore.updateSegment(segmentId, {
          start_ms: update.startMs,
          end_ms: update.endMs,
        })
      }

      return result
    },
    [manager, legacyStore]
  )

  /**
   * Restore entries - syncs to both EDL and legacy store
   */
  const restoreEntries = useCallback(
    (entryIds: string[]): EDLOperationResult => {
      // Perform EDL operation
      const result = manager.restoreEntries(entryIds)

      // Sync to legacy store
      legacyStore.restoreElements(entryIds)

      // Update any affected segments
      for (const [segmentId, update] of result.segmentUpdates) {
        legacyStore.updateSegment(segmentId, {
          start_ms: update.startMs,
          end_ms: update.endMs,
        })
      }

      return result
    },
    [manager, legacyStore]
  )

  /**
   * Add segment - syncs to both EDL and legacy store
   */
  const addSegment = useCallback(
    (segment: Segment): EDLOperationResult => {
      const result = manager.addSegment(segment)
      legacyStore.addSegment(segment)
      return result
    },
    [manager, legacyStore]
  )

  /**
   * Remove segment - syncs to both EDL and legacy store
   */
  const removeSegment = useCallback(
    (segmentId: string): EDLOperationResult => {
      const result = manager.removeSegment(segmentId)
      legacyStore.removeSegment(segmentId)
      return result
    },
    [manager, legacyStore]
  )

  /**
   * Update segment - syncs to both EDL and legacy store
   */
  const updateSegment = useCallback(
    (segmentId: string, updates: Partial<Segment>): EDLOperationResult => {
      const result = manager.updateSegment(segmentId, {
        startMs: updates.start_ms,
        endMs: updates.end_ms,
        properties: updates.properties,
      })
      legacyStore.updateSegment(segmentId, updates)
      return result
    },
    [manager, legacyStore]
  )

  return {
    deleteEntries,
    restoreEntries,
    addSegment,
    removeSegment,
    updateSegment,
  }
}

// ============================================================================
// Validation and Debug Hooks
// ============================================================================

/**
 * Hook for sync validation - useful for debugging
 */
export function useSyncValidation(): SyncValidationResult | null {
  const manager = useEDLManager()
  const edlState = useEDLState()
  const validationRef = useRef<SyncValidationResult | null>(null)

  // Validate on state changes (in development only)
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') {
      const result = manager.validateSyncIntegrity()
      validationRef.current = result

      if (!result.isValid) {
        console.warn('[EDL Sync] Validation issues detected:', result.issues)
      }
    }
  }, [manager, edlState.version])

  return validationRef.current
}

/**
 * Debug hook for visualizing sync state
 */
export function useSyncDebugInfo() {
  const edlState = useEDLState()
  const manager = useEDLManager()

  return useMemo(() => {
    if (process.env.NODE_ENV !== 'development') {
      return null
    }

    return {
      version: edlState.version,
      entryCount: edlState.entries.length,
      deletedCount: edlState.deletedEntryIds.size,
      segmentCount: edlState.segments.length,
      clipCount: edlState.clips.length,
      totalDurationMs: manager.getTotalDuration(),
      editedDurationMs: manager.getEditedDuration(),
    }
  }, [edlState, manager])
}

// ============================================================================
// Bridge Hook - Sync EDL with Legacy Store
// ============================================================================

/**
 * Initialize and sync EDL Manager with the existing editor store
 * Call this once when the editor mounts
 */
export function useEDLBridge() {
  const manager = useEDLManager()
  const legacyStore = useEditorStore()
  const initializedRef = useRef(false)

  // Initialize EDL from legacy store on first mount
  useEffect(() => {
    if (initializedRef.current) return
    if (!legacyStore.isInitialized || legacyStore.clips.length === 0) return

    // Build initialization data from legacy store
    const clips = legacyStore.clips.map(c => ({
      clip: c.clip,
      transcript: c.transcript,
      color: c.color,
    }))

    // Get deleted element IDs from the legacy store
    const deletedElementIds = legacyStore.elements
      .filter(e => e.isDeleted)
      .map(e => e.id)

    // Initialize EDL Manager
    manager.initialize(clips, legacyStore.segments, deletedElementIds)
    initializedRef.current = true

    // Validate after initialization
    if (process.env.NODE_ENV === 'development') {
      const validation = manager.validateSyncIntegrity()
      if (!validation.isValid) {
        console.warn('[EDL Bridge] Post-initialization validation issues:', validation.issues)
      } else {
        console.log('[EDL Bridge] Initialized successfully, version:', manager.getState().version)
      }
    }
  }, [manager, legacyStore.isInitialized, legacyStore.clips, legacyStore.segments, legacyStore.elements])

  // Subscribe to legacy store changes and sync to EDL
  useEffect(() => {
    if (!initializedRef.current) return

    // This is a read from Zustand - we need to set up a proper subscription
    // For now, the sync happens through useSyncedOperations which updates both stores
    // Future: add a Zustand subscription here for external mutations

    return () => {
      // Cleanup if needed
    }
  }, [manager, legacyStore])

  return { isInitialized: initializedRef.current }
}

// ============================================================================
// Entry to EditorElement Conversion (for compatibility)
// ============================================================================

/**
 * Convert EDL entries to EditorElement format for legacy component compatibility
 */
export function useEntriesAsElements(): EditorElement[] {
  const edlState = useEDLState()

  return useMemo(() => {
    return edlState.entries.map(entry => ({
      id: entry.id,
      type: entry.type,
      text: entry.text,
      start_ms: entry.startMs,
      end_ms: entry.endMs,
      clipId: entry.clipId,
      clipIndex: entry.clipIndex,
      isDeleted: entry.isDeleted,
      originalIndex: entry.originalIndex,
      confidence: entry.confidence,
    }))
  }, [edlState.entries])
}

/**
 * Convert EDL segments to Segment format for legacy component compatibility
 */
export function useSegmentsAsLegacy(): Segment[] {
  const edlState = useEDLState()

  return useMemo(() => {
    return edlState.segments.map(seg => ({
      id: seg.id,
      project_id: '', // Not tracked in EDL
      clip_id: seg.clipId,
      type: seg.type,
      start_ms: seg.startMs,
      end_ms: seg.endMs,
      order_index: seg.orderIndex,
      properties: seg.properties,
      created_at: '', // Not tracked in EDL
    }))
  }, [edlState.segments])
}
