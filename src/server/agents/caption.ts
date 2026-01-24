import type { CaptionStyle, Segment } from '@/shared/types'
import type { AgentContext, AgentResult } from './orchestrator'
import { nanoid } from 'nanoid'

const CAPTION_PRESETS: Record<string, Partial<CaptionStyle>> = {
  minimal: {
    fontFamily: 'Inter, sans-serif',
    fontSize: 20,
    fontWeight: 400,
    color: '#ffffff',
    backgroundColor: 'transparent',
    position: 'bottom',
    animation: 'none',
  },
  bold: {
    fontFamily: 'Inter, sans-serif',
    fontSize: 28,
    fontWeight: 800,
    color: '#ffffff',
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    position: 'bottom',
    animation: 'pop',
  },
  highlight: {
    fontFamily: 'Inter, sans-serif',
    fontSize: 24,
    fontWeight: 700,
    color: '#ffffff',
    backgroundColor: 'transparent',
    position: 'bottom',
    animation: 'highlight',
    highlightColor: '#3b82f6',
  },
  tiktok: {
    fontFamily: 'Inter, sans-serif',
    fontSize: 26,
    fontWeight: 800,
    color: '#ffffff',
    backgroundColor: 'transparent',
    position: 'center',
    animation: 'highlight',
    highlightColor: '#00f2ea',
  },
  youtube: {
    fontFamily: 'Roboto, sans-serif',
    fontSize: 22,
    fontWeight: 500,
    color: '#ffffff',
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    position: 'bottom',
    animation: 'fade',
  },
}

const DEFAULT_STYLE: CaptionStyle = {
  fontFamily: 'Inter, sans-serif',
  fontSize: 24,
  fontWeight: 700,
  color: '#ffffff',
  backgroundColor: 'transparent',
  position: 'bottom',
  animation: 'highlight',
  highlightColor: '#3b82f6',
}

export async function captionAgent(
  context: AgentContext,
  params: Record<string, string>
): Promise<AgentResult> {
  try {
    // Determine style from params
    const styleKey = params.style?.toLowerCase() || params.query?.toLowerCase() || 'highlight'
    const preset = CAPTION_PRESETS[styleKey]

    const captionStyle: CaptionStyle = {
      ...DEFAULT_STYLE,
      ...preset,
    }

    // Parse additional parameters
    if (params.color) {
      captionStyle.color = params.color
    }
    if (params.size) {
      captionStyle.fontSize = parseInt(params.size, 10) || captionStyle.fontSize
    }
    if (params.position) {
      captionStyle.position = params.position as 'top' | 'center' | 'bottom'
    }
    if (params.highlight) {
      captionStyle.highlightColor = params.highlight
    }

    // Generate caption segments if selection context provided
    const segments: Segment[] = []
    if (context.selection) {
      segments.push({
        id: nanoid(),
        project_id: context.projectId,
        clip_id: context.clipId || null,
        type: 'caption',
        start_ms: context.selection.startMs,
        end_ms: context.selection.endMs,
        order_index: 0,
        properties: {
          text: context.selection.text,
          style: captionStyle,
        },
        created_at: new Date().toISOString(),
      })
    }

    return {
      success: true,
      captionStyle,
      segments: segments.length > 0 ? segments : undefined,
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Caption agent failed',
    }
  }
}
