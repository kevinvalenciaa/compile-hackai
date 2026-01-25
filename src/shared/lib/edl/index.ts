/**
 * EDL (Edit Decision List) Module
 *
 * Production-grade synchronization system for video editing.
 * Ensures perfect parity between Script Editor and Timeline views.
 */

// Core EDL Manager
export {
  EDLManager,
  getEDLManager,
  resetEDLManager,
  type EDLEntry,
  type EDLSegmentEntry,
  type EDLState,
  type EDLClipMeta,
  type EDLOperation,
  type EDLOperationResult,
  type SyncIssue,
  type SyncValidationResult,
} from './EDLManager'

// React Hooks for Synchronized State
export {
  // Core state hooks
  useEDLState,
  useEDLManager,
  useEDLBridge,

  // Derived state hooks
  useTimelineEntries,
  useScriptEditorEntries,
  useSyncedSegments,
  useSegmentOverlappingEntries,

  // Time conversion hooks
  useTimeConversion,
  useDurations,

  // Operation hooks
  useSyncedOperations,

  // Validation and debug hooks
  useSyncValidation,
  useSyncDebugInfo,

  // Compatibility hooks
  useEntriesAsElements,
  useSegmentsAsLegacy,
} from './useSyncedEditorState'

// Provider Component
export { SyncProvider, useSyncContext } from './SyncProvider'

// Validation and Repair
export {
  useDriftDetection,
  useAutoSyncValidation,
  useSyncRepair,
  type DriftIssue,
  type DriftReport,
  type SyncHealth,
} from './useSyncValidation'
