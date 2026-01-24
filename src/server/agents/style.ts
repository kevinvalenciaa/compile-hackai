/**
 * Style Agent
 *
 * Handles style cloning operations:
 * - Apply built-in presets (e.g., @style omgadrian)
 * - Analyze reference videos (@style analyze <url>)
 * - Apply saved profiles (@style apply <profileId>)
 */

import type { CaptionStyle, Segment } from '@/shared/types'
import type { AgentContext, AgentResult } from './orchestrator'
import { nanoid } from 'nanoid'
import { getPreset, isPresetName, getAllPresets } from '@/server/style/presets'
import type { StyleProfile, ExtendedCaptionStyle } from '@/shared/types/style'

/**
 * Extended AgentResult for style agent
 */
interface StyleAgentResult extends AgentResult {
  // Style-specific results
  styleProfile?: StyleProfile
  action?: 'open_panel' | 'apply_preset' | 'analyze_video' | 'open_gallery'

  // For apply actions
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

/**
 * Parse style agent parameters
 */
function parseStyleParams(params: Record<string, string>): {
  action: 'preset' | 'analyze' | 'apply' | 'list' | 'help'
  presetName?: string
  videoUrl?: string
  profileId?: string
} {
  const query = params.query?.toLowerCase().trim() || ''
  const words = query.split(/\s+/)

  // Check for explicit actions
  if (words[0] === 'analyze' && words[1]) {
    return {
      action: 'analyze',
      videoUrl: words.slice(1).join(' '),
    }
  }

  if (words[0] === 'apply' && words[1]) {
    return {
      action: 'apply',
      profileId: words.slice(1).join(' '),
    }
  }

  if (words[0] === 'list' || words[0] === 'presets') {
    return { action: 'list' }
  }

  if (words[0] === 'help' || query === '') {
    return { action: 'help' }
  }

  // Check if it's a preset name
  if (isPresetName(query)) {
    return {
      action: 'preset',
      presetName: query,
    }
  }

  // Check if it looks like a URL (for analyze)
  if (query.startsWith('http://') || query.startsWith('https://')) {
    return {
      action: 'analyze',
      videoUrl: query,
    }
  }

  // Default to treating as a preset name
  return {
    action: 'preset',
    presetName: query,
  }
}

/**
 * Convert ExtendedCaptionStyle to basic CaptionStyle
 */
function toBasicCaptionStyle(extended: ExtendedCaptionStyle): CaptionStyle {
  return {
    fontFamily: extended.fontFamily,
    fontSize: extended.fontSize,
    fontWeight: typeof extended.fontWeight === 'number'
      ? extended.fontWeight
      : parseInt(extended.fontWeight, 10) || 700,
    color: extended.color,
    backgroundColor: extended.backgroundColor,
    position: extended.position,
    animation: extended.animation === 'typewriter' || extended.animation === 'bounce' || extended.animation === 'slide'
      ? 'pop'  // Map unsupported animations to closest supported one
      : extended.animation,
    highlightColor: extended.highlightColor || undefined,
  }
}

/**
 * Generate caption segments from a style profile and transcript
 */
function generateCaptionSegments(
  profile: StyleProfile,
  context: AgentContext
): Segment[] {
  const segments: Segment[] = []
  const captionStyle = toBasicCaptionStyle(profile.caption_style)

  // If we have a selection, create a single caption segment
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
        styleProfileId: profile.id,
        behindSubjectMask: profile.caption_style.behindSubject,
      },
      created_at: new Date().toISOString(),
    })
  }

  return segments
}

/**
 * Style Agent main function
 */
export async function styleAgent(
  context: AgentContext,
  params: Record<string, string>
): Promise<StyleAgentResult> {
  try {
    const parsed = parseStyleParams(params)

    switch (parsed.action) {
      case 'preset': {
        // Apply a built-in preset
        const presetName = parsed.presetName || 'omgadrian'
        const preset = getPreset(presetName)

        if (!preset) {
          const availablePresets = getAllPresets().map(p => p.name).join(', ')
          return {
            success: false,
            error: `Unknown style preset: "${presetName}". Available presets: ${availablePresets}`,
          }
        }

        const captionStyle = toBasicCaptionStyle(preset.caption_style)
        const segments = generateCaptionSegments(preset, context)

        return {
          success: true,
          action: 'apply_preset',
          styleProfile: preset,
          captionStyle,
          segments: segments.length > 0 ? segments : undefined,
          appliedStyle: {
            captionStyle,
            colorGrading: {
              brightness: preset.color_grading.brightness,
              contrast: preset.color_grading.contrast,
              saturation: preset.color_grading.saturation,
              temperature: preset.color_grading.temperature,
            },
          },
        }
      }

      case 'analyze': {
        // Request to analyze a video URL
        // This should trigger the analysis flow in the UI
        return {
          success: true,
          action: 'analyze_video',
          // Return the URL to be analyzed
          // The actual analysis happens through the /api/style/analyze endpoint
        }
      }

      case 'apply': {
        // Apply a saved profile by ID
        // This would fetch from database and apply
        return {
          success: true,
          action: 'open_panel',
          // The panel will show saved profiles
        }
      }

      case 'list': {
        // List available presets
        const presets = getAllPresets()
        return {
          success: true,
          action: 'open_panel',
          // Could include preset list in result
        }
      }

      case 'help':
      default: {
        // Show help or open the panel
        return {
          success: true,
          action: 'open_panel',
        }
      }
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Style agent failed',
    }
  }
}

/**
 * Get available preset styles for UI display
 */
export function getAvailableStyles(): Array<{
  name: string
  description: string
  preview: {
    color: string
    fontWeight: number
    textTransform: string
  }
}> {
  return getAllPresets().map(preset => ({
    name: preset.name,
    description: preset.description || '',
    preview: {
      color: preset.caption_style.color,
      fontWeight: typeof preset.caption_style.fontWeight === 'number'
        ? preset.caption_style.fontWeight
        : 700,
      textTransform: preset.caption_style.textTransform,
    },
  }))
}
