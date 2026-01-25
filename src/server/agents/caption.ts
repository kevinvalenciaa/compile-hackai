import type { CaptionStyle, Segment } from '@/shared/types'
import type { ExtendedCaptionStyle } from '@/shared/types/style'
import type { AgentContext, AgentResult } from './orchestrator'
import { nanoid } from 'nanoid'
import { SYSTEM_CAPTION_PRESETS, DEFAULT_CAPTION_STYLE, getPresetByName } from '@/features/editor/captionPresets'

// Legacy presets for backwards compatibility with simple CaptionStyle
const LEGACY_CAPTION_PRESETS: Record<string, Partial<CaptionStyle>> = {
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
    // This is an EXPLICIT highlight preset - users must opt-in
    animation: 'highlight',
    highlightColor: '#3b82f6',
  },
  tiktok: {
    fontFamily: 'Inter',
    fontSize: 26,
    fontWeight: 800,
    color: '#ffffff',
    backgroundColor: 'transparent',
    position: 'center',
    // TikTok style with highlight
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

// FIXED: Default legacy style with 'none' animation to prevent preset behavior
const DEFAULT_LEGACY_STYLE: CaptionStyle = {
  fontFamily: 'Inter',
  fontSize: 28,
  fontWeight: 700,
  color: '#ffffff',
  backgroundColor: 'transparent',
  position: 'bottom',
  animation: 'none',
  highlightColor: undefined,
}

// Convert ExtendedCaptionStyle to basic CaptionStyle for segment properties
function toBasicCaptionStyle(style: ExtendedCaptionStyle): CaptionStyle {
  return {
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    fontWeight: typeof style.fontWeight === 'number' ? style.fontWeight : 700,
    color: style.color,
    backgroundColor: style.backgroundColor,
    position: style.position,
    animation: style.animation === 'typewriter' || style.animation === 'bounce' || style.animation === 'slide' 
      ? 'fade' // Map unsupported animations to fade for basic CaptionStyle
      : style.animation,
    highlightColor: style.highlightColor || undefined,
  }
}

export async function captionAgent(
  context: AgentContext,
  params: Record<string, string>
): Promise<AgentResult> {
  try {
    // Determine style from params
    // FIXED: Default to undefined (use neutral style) instead of 'highlight' preset
    const styleKey = params.style?.toLowerCase() || params.query?.toLowerCase() || undefined
    
    // Try to find a system preset first (only if styleKey is provided)
    const systemPreset = styleKey ? getPresetByName(styleKey) : undefined
    
    // Get the extended caption style
    let extendedStyle: ExtendedCaptionStyle
    let presetName: string | undefined
    
    if (systemPreset) {
      // Use the preset style if explicitly requested
      extendedStyle = { ...systemPreset.style }
      presetName = systemPreset.name
    } else if (styleKey) {
      // Fall back to legacy presets if a specific style was requested
      const legacyPreset = LEGACY_CAPTION_PRESETS[styleKey]
      if (legacyPreset) {
        extendedStyle = {
          ...DEFAULT_CAPTION_STYLE,
          fontFamily: legacyPreset.fontFamily || DEFAULT_CAPTION_STYLE.fontFamily,
          fontSize: legacyPreset.fontSize || DEFAULT_CAPTION_STYLE.fontSize,
          fontWeight: legacyPreset.fontWeight || DEFAULT_CAPTION_STYLE.fontWeight,
          color: legacyPreset.color || DEFAULT_CAPTION_STYLE.color,
          backgroundColor: legacyPreset.backgroundColor || DEFAULT_CAPTION_STYLE.backgroundColor,
          position: legacyPreset.position || DEFAULT_CAPTION_STYLE.position,
          animation: legacyPreset.animation as ExtendedCaptionStyle['animation'] || 'none',
          highlightColor: legacyPreset.highlightColor || null,
        }
      } else {
        // Unknown style key - use neutral defaults
        extendedStyle = { ...DEFAULT_CAPTION_STYLE }
      }
    } else {
      // No style specified - use neutral defaults (no preset behavior)
      extendedStyle = { ...DEFAULT_CAPTION_STYLE }
    }

    // Parse additional parameters to override style
    if (params.color) {
      extendedStyle.color = params.color
    }
    if (params.size) {
      extendedStyle.fontSize = parseInt(params.size, 10) || extendedStyle.fontSize
    }
    if (params.position) {
      extendedStyle.position = params.position as 'top' | 'center' | 'bottom'
    }
    if (params.highlight) {
      extendedStyle.highlightColor = params.highlight
    }
    if (params.animation) {
      extendedStyle.animation = params.animation as ExtendedCaptionStyle['animation']
    }

    // Convert to basic CaptionStyle for segment properties
    const captionStyle = toBasicCaptionStyle(extendedStyle)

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
      extendedCaptionStyle: extendedStyle,
      presetName,
      segments: segments.length > 0 ? segments : undefined,
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Caption agent failed',
    }
  }
}
