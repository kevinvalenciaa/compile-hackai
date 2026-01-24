import type { AgentContext, AgentResult } from './orchestrator'

/**
 * B-roll Agent
 *
 * Instead of directly inserting B-roll, this agent returns an action
 * that tells the client to open the B-roll gallery panel with a search query.
 * This allows users to preview and select from multiple options.
 */
export async function brollAgent(
  context: AgentContext,
  params: Record<string, string>
): Promise<AgentResult> {
  try {
    const query = params.query || params.description || context.selection?.text || ''

    if (!query) {
      return {
        success: false,
        error: 'No search query provided for B-roll. Please select text or provide a description.',
      }
    }

    // Calculate timing from selection or default
    const startMs = context.selection?.startMs || 0
    const endMs = context.selection?.endMs || startMs + 3000 // Default 3 second duration

    // Return action to open gallery instead of directly inserting
    return {
      success: true,
      action: 'open_gallery',
      searchQuery: query.trim(),
      insertPosition: {
        startMs,
        endMs,
      },
    }
  } catch (error) {
    console.error('B-roll agent error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'B-roll agent failed',
    }
  }
}
