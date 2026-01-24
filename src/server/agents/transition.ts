import type { Segment, TransitionType } from '@/shared/types'
import type { AgentContext, AgentResult } from './orchestrator'
import { nanoid } from 'nanoid'

const TRANSITION_TYPES: TransitionType[] = [
  'cut',
  'fade',
  'zoom',
  'swipe-left',
  'swipe-right',
  'swipe-up',
]

const DEFAULT_TRANSITION_DURATION = 500 // ms

export async function transitionAgent(
  context: AgentContext,
  params: Record<string, string>
): Promise<AgentResult> {
  try {
    // Determine transition type
    let transitionType: TransitionType = 'fade'
    const requestedType = params.type?.toLowerCase() || params.query?.toLowerCase()

    if (requestedType) {
      // Map common terms to transition types
      if (requestedType.includes('fade')) transitionType = 'fade'
      else if (requestedType.includes('zoom')) transitionType = 'zoom'
      else if (requestedType.includes('swipe') && requestedType.includes('left')) transitionType = 'swipe-left'
      else if (requestedType.includes('swipe') && requestedType.includes('right')) transitionType = 'swipe-right'
      else if (requestedType.includes('swipe') && requestedType.includes('up')) transitionType = 'swipe-up'
      else if (requestedType.includes('cut')) transitionType = 'cut'
      else if (TRANSITION_TYPES.includes(requestedType as TransitionType)) {
        transitionType = requestedType as TransitionType
      }
    }

    // Parse duration
    const duration = params.duration
      ? parseInt(params.duration, 10)
      : DEFAULT_TRANSITION_DURATION

    // Calculate timing
    const startMs = context.selection?.startMs || 0

    // Create transition segment
    const segment: Segment = {
      id: nanoid(),
      project_id: context.projectId,
      clip_id: null,
      type: 'transition',
      start_ms: startMs,
      end_ms: startMs + duration,
      order_index: 0,
      properties: {
        transitionType,
        duration,
      },
      created_at: new Date().toISOString(),
    }

    return {
      success: true,
      segments: [segment],
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Transition agent failed',
    }
  }
}
