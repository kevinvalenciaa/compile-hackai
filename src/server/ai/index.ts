/**
 * AI Orchestrator Module
 *
 * This module provides all the components needed for the AI-powered video editing assistant.
 * It enables natural language commands like "Remove that 7.8 second silence at the beginning"
 * to be understood and executed as precise video editing operations.
 */

// ============================================================================
// Video Context Builder
// ============================================================================
// Builds rich, structured context about the video state for Claude to understand
export { buildVideoContext, formatContextForClaude, formatTime } from './videoContextBuilder'

// ============================================================================
// Claude Tool Definitions
// ============================================================================
// Tool definitions for Claude's function calling capability
export { VIDEO_EDITING_TOOLS, ORCHESTRATOR_SYSTEM_PROMPT } from './tools'

// ============================================================================
// Intent Resolver
// ============================================================================
// Resolves semantic references to concrete element IDs and timestamps
export {
  resolveToolCall,
  resolveClipReference,
  resolveSilences,
  resolveFillerWords,
  resolvePhraseTimestamp,
} from './intentResolver'

// ============================================================================
// Action Executor
// ============================================================================
// Executes action plans by calling editor store methods
export {
  ActionExecutor,
  createActionExecutor,
  requiresConfirmation,
  getActionSummary,
} from './actionExecutor'

// Re-export types from the executor
export type { EditorStoreActions, SegmentStoreActions } from './actionExecutor'
