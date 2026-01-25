/**
 * Sync Validation Hook
 *
 * Provides end-to-end validation that ensures Script Editor and Timeline
 * are always showing identical data. Detects drift, stale state, and
 * orphaned segments.
 */

import { useEffect, useCallback, useRef } from 'react'
import { useEditorStore } from '@/shared/stores/editorStore'
import { getEDLManager, SyncValidationResult, SyncIssue } from './EDLManager'

export interface SyncHealth {
  isHealthy: boolean
  lastValidated: number
  issueCount: number
  issues: SyncIssue[]
  driftDetected: boolean
  staleSegments: string[]
  orphanedAnchors: string[]
}

/**
 * Compare EDL state with legacy store state to detect drift
 */
export function useDriftDetection(): {
  detectDrift: () => DriftReport
  getLastReport: () => DriftReport | null
} {
  const lastReportRef = useRef<DriftReport | null>(null)

  const detectDrift = useCallback((): DriftReport => {
    const edlManager = getEDLManager()
    const edlState = edlManager.getState()
    const legacyStore = useEditorStore.getState()

    const issues: DriftIssue[] = []

    // Compare element counts
    if (edlState.entries.length !== legacyStore.elements.length) {
      issues.push({
        type: 'count_mismatch',
        category: 'elements',
        edlValue: edlState.entries.length,
        legacyValue: legacyStore.elements.length,
        message: `Element count mismatch: EDL has ${edlState.entries.length}, legacy has ${legacyStore.elements.length}`,
      })
    }

    // Compare deleted element counts
    const edlDeletedCount = edlState.deletedEntryIds.size
    const legacyDeletedCount = legacyStore.elements.filter(e => e.isDeleted).length
    if (edlDeletedCount !== legacyDeletedCount) {
      issues.push({
        type: 'count_mismatch',
        category: 'deleted_elements',
        edlValue: edlDeletedCount,
        legacyValue: legacyDeletedCount,
        message: `Deleted element count mismatch: EDL has ${edlDeletedCount}, legacy has ${legacyDeletedCount}`,
      })
    }

    // Compare segment counts
    if (edlState.segments.length !== legacyStore.segments.length) {
      issues.push({
        type: 'count_mismatch',
        category: 'segments',
        edlValue: edlState.segments.length,
        legacyValue: legacyStore.segments.length,
        message: `Segment count mismatch: EDL has ${edlState.segments.length}, legacy has ${legacyStore.segments.length}`,
      })
    }

    // Check for timing discrepancies in elements
    for (const edlEntry of edlState.entries) {
      const legacyElement = legacyStore.elements.find(e => e.id === edlEntry.id)
      if (!legacyElement) {
        issues.push({
          type: 'missing_element',
          category: 'elements',
          elementId: edlEntry.id,
          message: `Element ${edlEntry.id} exists in EDL but not in legacy store`,
        })
        continue
      }

      // Check timing match
      if (edlEntry.startMs !== legacyElement.start_ms || edlEntry.endMs !== legacyElement.end_ms) {
        issues.push({
          type: 'timing_mismatch',
          category: 'elements',
          elementId: edlEntry.id,
          edlValue: { start: edlEntry.startMs, end: edlEntry.endMs },
          legacyValue: { start: legacyElement.start_ms, end: legacyElement.end_ms },
          message: `Element ${edlEntry.id} timing mismatch: EDL [${edlEntry.startMs}-${edlEntry.endMs}], legacy [${legacyElement.start_ms}-${legacyElement.end_ms}]`,
        })
      }

      // Check deleted state match
      if (edlEntry.isDeleted !== legacyElement.isDeleted) {
        issues.push({
          type: 'state_mismatch',
          category: 'deleted_state',
          elementId: edlEntry.id,
          edlValue: edlEntry.isDeleted,
          legacyValue: legacyElement.isDeleted,
          message: `Element ${edlEntry.id} deleted state mismatch: EDL=${edlEntry.isDeleted}, legacy=${legacyElement.isDeleted}`,
        })
      }
    }

    // Check for segments with invalid boundaries
    for (const edlSegment of edlState.segments) {
      const legacySegment = legacyStore.segments.find(s => s.id === edlSegment.id)
      if (!legacySegment) {
        issues.push({
          type: 'missing_segment',
          category: 'segments',
          segmentId: edlSegment.id,
          message: `Segment ${edlSegment.id} exists in EDL but not in legacy store`,
        })
        continue
      }

      // Check segment timing match
      if (edlSegment.startMs !== legacySegment.start_ms || edlSegment.endMs !== legacySegment.end_ms) {
        issues.push({
          type: 'timing_mismatch',
          category: 'segments',
          segmentId: edlSegment.id,
          edlValue: { start: edlSegment.startMs, end: edlSegment.endMs },
          legacyValue: { start: legacySegment.start_ms, end: legacySegment.end_ms },
          message: `Segment ${edlSegment.id} timing mismatch: EDL [${edlSegment.startMs}-${edlSegment.endMs}], legacy [${legacySegment.start_ms}-${legacySegment.end_ms}]`,
        })
      }
    }

    const report: DriftReport = {
      timestamp: Date.now(),
      hasDrift: issues.length > 0,
      issueCount: issues.length,
      issues,
      edlVersion: edlState.version,
    }

    lastReportRef.current = report

    if (process.env.NODE_ENV === 'development' && issues.length > 0) {
      console.warn('[Sync Drift Detection]', report)
    }

    return report
  }, [])

  return {
    detectDrift,
    getLastReport: () => lastReportRef.current,
  }
}

export interface DriftIssue {
  type: 'count_mismatch' | 'missing_element' | 'missing_segment' | 'timing_mismatch' | 'state_mismatch'
  category: 'elements' | 'segments' | 'deleted_elements' | 'deleted_state'
  elementId?: string
  segmentId?: string
  edlValue?: unknown
  legacyValue?: unknown
  message: string
}

export interface DriftReport {
  timestamp: number
  hasDrift: boolean
  issueCount: number
  issues: DriftIssue[]
  edlVersion: number
}

/**
 * Hook that runs validation after every edit operation
 */
export function useAutoSyncValidation(enabled = process.env.NODE_ENV === 'development') {
  const { detectDrift } = useDriftDetection()
  const operationCountRef = useRef(0)

  useEffect(() => {
    if (!enabled) return

    const edlManager = getEDLManager()

    // Subscribe to EDL state changes and validate after each
    const unsubscribe = edlManager.subscribe(() => {
      operationCountRef.current++

      // Run validation after state change
      const validation = edlManager.validateSyncIntegrity()
      const driftReport = detectDrift()

      if (!validation.isValid || driftReport.hasDrift) {
        console.group(`[Sync Validation] Operation #${operationCountRef.current}`)
        if (!validation.isValid) {
          console.warn('EDL Validation Issues:', validation.issues)
        }
        if (driftReport.hasDrift) {
          console.warn('Drift Detected:', driftReport.issues)
        }
        console.groupEnd()
      }
    })

    return unsubscribe
  }, [enabled, detectDrift])
}

/**
 * Repair function for fixing common sync issues
 */
export function useSyncRepair() {
  const repair = useCallback(() => {
    const edlManager = getEDLManager()
    const legacyStore = useEditorStore.getState()

    let repairsApplied = 0

    // Sync deleted state from EDL to legacy store
    const edlState = edlManager.getState()
    for (const entry of edlState.entries) {
      const legacyElement = legacyStore.elements.find(e => e.id === entry.id)
      if (legacyElement && legacyElement.isDeleted !== entry.isDeleted) {
        if (entry.isDeleted) {
          legacyStore.markElementsDeleted([entry.id])
        } else {
          legacyStore.restoreElements([entry.id])
        }
        repairsApplied++
      }
    }

    // Sync segment boundaries from EDL to legacy store
    for (const segment of edlState.segments) {
      const legacySegment = legacyStore.segments.find(s => s.id === segment.id)
      if (legacySegment && (legacySegment.start_ms !== segment.startMs || legacySegment.end_ms !== segment.endMs)) {
        legacyStore.updateSegment(segment.id, {
          start_ms: segment.startMs,
          end_ms: segment.endMs,
        })
        repairsApplied++
      }
    }

    if (process.env.NODE_ENV === 'development') {
      console.log(`[Sync Repair] Applied ${repairsApplied} repairs`)
    }

    return repairsApplied
  }, [])

  return { repair }
}
