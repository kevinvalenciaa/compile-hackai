'use client'

/**
 * Sync Provider Component
 *
 * Wraps the editor to provide synchronized state management.
 * Initializes the EDL bridge and provides sync context to children.
 */

import { createContext, useContext, useEffect, useRef, ReactNode } from 'react'
import {
  useEDLBridge,
  useSyncValidation,
  useSyncDebugInfo,
  useSyncedOperations,
} from './useSyncedEditorState'
import { getEDLManager, resetEDLManager } from './EDLManager'

// ============================================================================
// Sync Context
// ============================================================================

interface SyncContextValue {
  isInitialized: boolean
  operations: ReturnType<typeof useSyncedOperations>
  debug: ReturnType<typeof useSyncDebugInfo>
}

const SyncContext = createContext<SyncContextValue | null>(null)

// ============================================================================
// Provider Component
// ============================================================================

interface SyncProviderProps {
  children: ReactNode
  enableDebugOverlay?: boolean
}

export function SyncProvider({ children, enableDebugOverlay = false }: SyncProviderProps) {
  const { isInitialized } = useEDLBridge()
  const operations = useSyncedOperations()
  const debug = useSyncDebugInfo()
  const validation = useSyncValidation()

  // Clean up on unmount
  useEffect(() => {
    return () => {
      resetEDLManager()
    }
  }, [])

  const contextValue: SyncContextValue = {
    isInitialized,
    operations,
    debug,
  }

  return (
    <SyncContext.Provider value={contextValue}>
      {children}

      {/* Debug Overlay (development only) */}
      {enableDebugOverlay && process.env.NODE_ENV === 'development' && (
        <SyncDebugOverlay debug={debug} validation={validation} />
      )}
    </SyncContext.Provider>
  )
}

// ============================================================================
// Hook to Access Sync Context
// ============================================================================

export function useSyncContext(): SyncContextValue {
  const context = useContext(SyncContext)
  if (!context) {
    throw new Error('useSyncContext must be used within a SyncProvider')
  }
  return context
}

// ============================================================================
// Debug Overlay Component
// ============================================================================

interface SyncDebugOverlayProps {
  debug: ReturnType<typeof useSyncDebugInfo>
  validation: ReturnType<typeof useSyncValidation>
}

function SyncDebugOverlay({ debug, validation }: SyncDebugOverlayProps) {
  if (!debug) return null

  const hasIssues = validation && !validation.isValid

  return (
    <div
      className={`fixed bottom-4 left-4 z-50 p-3 rounded-lg text-xs font-mono shadow-lg backdrop-blur-sm ${
        hasIssues ? 'bg-red-900/90 border border-red-500' : 'bg-black/80 border border-white/10'
      }`}
      style={{ minWidth: 200 }}
    >
      <div className="flex items-center gap-2 mb-2">
        <div
          className={`w-2 h-2 rounded-full ${
            hasIssues ? 'bg-red-500 animate-pulse' : 'bg-green-500'
          }`}
        />
        <span className="text-white/80 font-semibold">EDL Sync</span>
        <span className="text-white/40">v{debug.version}</span>
      </div>

      <div className="space-y-1 text-white/60">
        <div className="flex justify-between">
          <span>Entries:</span>
          <span className="text-white/80">{debug.entryCount}</span>
        </div>
        <div className="flex justify-between">
          <span>Deleted:</span>
          <span className={debug.deletedCount > 0 ? 'text-amber-400' : 'text-white/80'}>
            {debug.deletedCount}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Segments:</span>
          <span className="text-white/80">{debug.segmentCount}</span>
        </div>
        <div className="flex justify-between">
          <span>Clips:</span>
          <span className="text-white/80">{debug.clipCount}</span>
        </div>
        <div className="border-t border-white/10 my-1 pt-1">
          <div className="flex justify-between">
            <span>Total:</span>
            <span className="text-white/80">{formatDuration(debug.totalDurationMs)}</span>
          </div>
          <div className="flex justify-between">
            <span>Edited:</span>
            <span className="text-green-400">{formatDuration(debug.editedDurationMs)}</span>
          </div>
        </div>
      </div>

      {hasIssues && validation && (
        <div className="mt-2 pt-2 border-t border-red-500/50">
          <div className="text-red-400 font-semibold mb-1">Issues ({validation.issues.length})</div>
          {validation.issues.slice(0, 3).map((issue, i) => (
            <div key={i} className="text-red-300/80 text-[10px] truncate">
              {issue.type}: {issue.message.slice(0, 50)}...
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`
}
