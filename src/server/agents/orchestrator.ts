import type { AgentType, Segment, CaptionStyle } from '@/shared/types'
import type { ExtendedCaptionStyle } from '@/shared/types/style'
import { captionAgent } from './caption'
import { brollAgent } from './broll'
import { thumbnailAgent } from './thumbnail'
import { transitionAgent } from './transition'
import { styleAgent } from './style'

export interface AgentContext {
  projectId: string
  clipId?: string
  transcript?: string
  clips?: Array<{ id: string; file_url: string; duration_ms: number }>
  selection?: {
    text: string
    startMs: number
    endMs: number
  }
}

export interface AgentResult {
  success: boolean
  segments?: Segment[]
  thumbnailUrl?: string
  thumbnailBase64?: string
  title?: string
  subtitle?: string
  metadata?: Record<string, unknown>
  captionStyle?: CaptionStyle
  extendedCaptionStyle?: ExtendedCaptionStyle
  presetName?: string
  error?: string
  // B-roll gallery action
  action?: 'open_gallery' | 'open_panel' | 'apply_preset' | 'analyze_video'
  searchQuery?: string
  insertPosition?: {
    startMs: number
    endMs: number
  }
  // Style agent results
  styleProfile?: unknown  // StyleProfile from style types
  appliedStyle?: {
    captionStyle: CaptionStyle
    colorGrading?: {
      brightness: number
      contrast: number
      saturation: number
      temperature: number
    }
  }
}

export async function executeAgent(
  type: AgentType,
  context: AgentContext,
  params: Record<string, string>
): Promise<AgentResult> {
  switch (type) {
    case 'caption':
      return captionAgent(context, params)
    case 'broll':
      return brollAgent(context, params)
    case 'thumbnail':
      return thumbnailAgent(context, params)
    case 'transition':
      return transitionAgent(context, params)
    case 'style':
      return styleAgent(context, params)
    default:
      return { success: false, error: `Unknown agent type: ${type}` }
  }
}
