import type { AgentType, AgentCommand, Segment, CaptionStyle } from '@/shared/types'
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

const AGENT_PATTERN = /@(caption|broll|thumbnail|transition|style)(?:\s+(.+?))?(?=\s*@|$)/gi

export function parseAgentCommands(text: string): AgentCommand[] {
  const commands: AgentCommand[] = []
  let match

  while ((match = AGENT_PATTERN.exec(text)) !== null) {
    const agentType = match[1].toLowerCase() as AgentType
    const params = match[2]?.trim() || ''

    commands.push({
      type: agentType,
      params: parseParams(params),
      text: params,
    })
  }

  return commands
}

function parseParams(paramString: string): Record<string, string> {
  const params: Record<string, string> = {}

  // Parse key=value pairs or just use the whole string as 'query'
  const keyValuePattern = /(\w+)=["']?([^"',]+)["']?/g
  let match

  while ((match = keyValuePattern.exec(paramString)) !== null) {
    params[match[1]] = match[2]
  }

  // If no key=value pairs found, use the whole string as a query
  if (Object.keys(params).length === 0 && paramString) {
    params.query = paramString
  }

  return params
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

export async function processAgentCommands(
  text: string,
  context: AgentContext
): Promise<{
  results: AgentResult[]
  cleanedText: string
}> {
  const commands = parseAgentCommands(text)
  const results: AgentResult[] = []

  for (const command of commands) {
    try {
      const result = await executeAgent(command.type, context, command.params)
      results.push(result)
    } catch (error) {
      results.push({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      })
    }
  }

  // Remove agent commands from text
  const cleanedText = text.replace(AGENT_PATTERN, '').replace(/\s+/g, ' ').trim()

  return { results, cleanedText }
}
