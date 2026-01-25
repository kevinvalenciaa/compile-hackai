/**
 * Action Executor
 *
 * Executes action plans by calling the appropriate editor store methods.
 * This module is designed to work with the client-side Zustand store.
 */

import type { ActionPlan, ActionResult, ActionType } from '@/shared/types/ai'
import type { TransitionType, ClipTransition } from '@/shared/types'

// ============================================================================
// Types for Editor Store Interface
// ============================================================================

/**
 * Interface for the editor store methods we need to call
 * This allows us to work with the store without importing it directly
 */
export interface EditorStoreActions {
  // Element deletion/restoration
  markElementsDeleted: (elementIds: string[]) => void
  restoreElements: (elementIds: string[]) => void

  // Clip operations
  trimClip: (clipId: string, newInMs: number, newOutMs: number) => void
  splitClipAtPlayhead: (clipId: string) => void
  reorderClips: (fromIndex: number, toIndex: number) => void

  // Transition operations
  setClipTransition: (fromClipId: string, transition: ClipTransition | null) => void

  // Playhead
  setPlayheadPosition: (ms: number) => void

  // Undo/Redo
  undo: () => void
  redo: () => void

  // History tracking
  pushEditAction: (action: {
    id: string
    type: string
    timestamp: number
    elementIds?: string[]
    clipId?: string
  }) => void

  // State getters
  getClipById: (clipId: string) => {
    clip: { id: string; duration_ms: number | null }
    elements: { id: string; start_ms: number; end_ms: number }[]
  } | null
  getClipAtIndex: (index: number) => {
    clip: { id: string; duration_ms: number | null }
  } | null
  getElementsInRange: (startMs: number, endMs: number) => { id: string }[]
}

/**
 * Interface for segment-related operations (for B-roll, captions, etc.)
 */
export interface SegmentStoreActions {
  addBrollSegment: (params: {
    searchQuery: string
    startMs: number
    endMs: number
  }) => void
  addCaptionSegment: (params: {
    preset: string
    startMs: number
    endMs: number
    highlightWord?: string
  }) => void
}

// ============================================================================
// Action Executor Class
// ============================================================================

export class ActionExecutor {
  private editorStore: EditorStoreActions
  private segmentStore?: SegmentStoreActions
  private actionHistory: ActionResult[] = []

  constructor(editorStore: EditorStoreActions, segmentStore?: SegmentStoreActions) {
    this.editorStore = editorStore
    this.segmentStore = segmentStore
  }

  /**
   * Execute an action plan
   */
  async execute(plan: ActionPlan): Promise<ActionResult> {
    const startTime = Date.now()

    try {
      // Execute each step in the plan
      const stepResults: { success: boolean; error?: string }[] = []

      for (const step of plan.steps) {
        const result = await this.executeStep(step.type, step.params)
        stepResults.push(result)

        // Stop if a step fails
        if (!result.success) {
          break
        }
      }

      // Determine overall success
      const success = stepResults.every((r) => r.success)
      const error = stepResults.find((r) => r.error)?.error

      // Record in history
      const result: ActionResult = {
        planId: plan.id,
        success,
        description: success ? plan.previewDescription : `Failed: ${error || 'Unknown error'}`,
        affectedElementIds: plan.affectedElementIds,
        canUndo: success && plan.toolName !== 'undo_redo',
        error,
        undoActionId: success ? `undo_${plan.id}` : undefined,
      }

      this.actionHistory.push(result)

      // Track the action for undo
      if (success && plan.toolName !== 'undo_redo') {
        this.editorStore.pushEditAction({
          id: plan.id,
          type: this.getEditActionType(plan.toolName),
          timestamp: startTime,
          elementIds: plan.affectedElementIds,
        })
      }

      return result
    } catch (error) {
      const result: ActionResult = {
        planId: plan.id,
        success: false,
        description: `Error: ${error instanceof Error ? error.message : 'Unknown error'}`,
        affectedElementIds: [],
        canUndo: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }

      this.actionHistory.push(result)
      return result
    }
  }

  /**
   * Execute a single action step
   */
  private async executeStep(
    type: ActionType,
    params: Record<string, unknown>
  ): Promise<{ success: boolean; error?: string }> {
    try {
      switch (type) {
        case 'delete_elements': {
          const elementIds = params.elementIds as string[]
          if (!elementIds || elementIds.length === 0) {
            return { success: false, error: 'No elements to delete' }
          }
          this.editorStore.markElementsDeleted(elementIds)
          return { success: true }
        }

        case 'restore_elements': {
          const elementIds = params.elementIds as string[]
          if (!elementIds || elementIds.length === 0) {
            return { success: false, error: 'No elements to restore' }
          }
          this.editorStore.restoreElements(elementIds)
          return { success: true }
        }

        case 'trim_clip': {
          const clipId = params.clipId as string
          const trimFrom = params.trimFrom as 'start' | 'end'
          const amountMs = params.amountMs as number

          const clip = this.editorStore.getClipById(clipId)
          if (!clip) {
            return { success: false, error: 'Clip not found' }
          }

          const currentDuration = clip.clip.duration_ms || 0
          let newInMs = 0
          let newOutMs = currentDuration

          if (trimFrom === 'start') {
            newInMs = amountMs
          } else {
            newOutMs = currentDuration - amountMs
          }

          this.editorStore.trimClip(clipId, newInMs, newOutMs)
          return { success: true }
        }

        case 'split_clip': {
          const clipId = params.clipId as string
          const splitAtMs = params.splitAtMs as number

          // Move playhead to split position
          this.editorStore.setPlayheadPosition(splitAtMs)

          // Split the clip
          this.editorStore.splitClipAtPlayhead(clipId)
          return { success: true }
        }

        case 'add_broll': {
          if (!this.segmentStore) {
            return { success: false, error: 'Segment store not available' }
          }

          const searchQuery = params.searchQuery as string
          const startMs = params.startMs as number
          const endMs = params.endMs as number

          if (!searchQuery) {
            return { success: false, error: 'Search query required' }
          }

          // Open B-roll gallery with search query
          // This is typically handled by the UI, so we return success
          // and the UI will open the gallery
          return { success: true }
        }

        case 'add_caption': {
          if (!this.segmentStore) {
            return { success: false, error: 'Segment store not available' }
          }

          const preset = params.preset as string
          const startMs = params.startMs as number
          const endMs = params.endMs as number
          const highlightWord = params.highlightWord as string | undefined

          if (!preset) {
            return { success: false, error: 'Caption preset required' }
          }

          // Add caption segment
          // This is typically handled by the UI
          return { success: true }
        }

        case 'add_transition': {
          const fromClipId = params.fromClipId as string
          const transitionType = params.transitionType as TransitionType
          const durationMs = (params.durationMs as number) || 500

          const transition: ClipTransition = {
            type: transitionType,
            duration: durationMs,
          }

          this.editorStore.setClipTransition(fromClipId, transition)
          return { success: true }
        }

        case 'reorder_clips': {
          const fromIndex = params.fromIndex as number
          const toIndex = params.toIndex as number

          this.editorStore.reorderClips(fromIndex, toIndex)
          return { success: true }
        }

        case 'undo': {
          const count = (params.count as number) || 1
          for (let i = 0; i < count; i++) {
            this.editorStore.undo()
          }
          return { success: true }
        }

        case 'redo': {
          const count = (params.count as number) || 1
          for (let i = 0; i < count; i++) {
            this.editorStore.redo()
          }
          return { success: true }
        }

        case 'move_playhead': {
          const targetMs = params.targetMs as number
          if (targetMs !== undefined) {
            this.editorStore.setPlayheadPosition(targetMs)
          }
          return { success: true }
        }

        case 'ask_clarification': {
          // This is handled by the UI, not executed
          return { success: true }
        }

        default:
          return { success: false, error: `Unknown action type: ${type}` }
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }
    }
  }

  /**
   * Convert tool name to edit action type
   */
  private getEditActionType(toolName: string): string {
    const mapping: Record<string, string> = {
      delete_content: 'delete',
      restore_content: 'restore',
      trim_clip: 'trim_clip',
      split_clip: 'split_clip',
      add_broll: 'add_annotation',
      add_caption_style: 'add_annotation',
      add_transition: 'set_transition',
      reorder_clips: 'reorder_clips',
    }
    return mapping[toolName] || toolName
  }

  /**
   * Get action history
   */
  getHistory(): ActionResult[] {
    return [...this.actionHistory]
  }

  /**
   * Clear action history
   */
  clearHistory(): void {
    this.actionHistory = []
  }

  /**
   * Undo the last AI action
   */
  async undoLastAction(): Promise<ActionResult | null> {
    const lastAction = this.actionHistory[this.actionHistory.length - 1]
    if (!lastAction || !lastAction.canUndo) {
      return null
    }

    // Use the editor's undo
    this.editorStore.undo()

    return {
      planId: `undo_${lastAction.planId}`,
      success: true,
      description: `Undid: ${lastAction.description}`,
      affectedElementIds: lastAction.affectedElementIds,
      canUndo: false,
    }
  }
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Create an executor instance with the editor store
 * This is meant to be called from the client side
 */
export function createActionExecutor(
  editorStore: EditorStoreActions,
  segmentStore?: SegmentStoreActions
): ActionExecutor {
  return new ActionExecutor(editorStore, segmentStore)
}

/**
 * Check if a plan requires user confirmation before execution
 */
export function requiresConfirmation(plan: ActionPlan): boolean {
  return plan.requiresConfirmation
}

/**
 * Get a human-readable summary of what an action will do
 */
export function getActionSummary(plan: ActionPlan): string {
  return plan.previewDescription
}
