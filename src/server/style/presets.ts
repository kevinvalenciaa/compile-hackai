/**
 * Style Presets
 *
 * Built-in style profiles inspired by popular content creators.
 * These are hand-crafted presets that can be applied instantly.
 */

import { nanoid } from 'nanoid'
import type { StyleProfile } from '@/shared/types/style'

/**
 * @omgadrian signature style
 *
 * Characteristics:
 * - Big, bold yellow/gold text
 * - Text layered BEHIND the subject (key feature)
 * - Uppercase, heavy font weight
 * - Fast pacing with quick cuts
 * - High contrast cinematic color grading
 * - Pop animation on text
 */
const OMGADRIAN_STYLE: StyleProfile = {
  id: 'preset-omgadrian',
  user_id: 'system',
  name: 'OMG Adrian',
  description: 'Cinematic yellow text layered behind subject with quick cuts. Signature style featuring bold uppercase captions and high-energy pacing.',
  thumbnail_url: null,
  source_video_url: null,

  caption_style: {
    fontFamily: 'Montserrat, sans-serif',
    fontSize: 52,
    fontWeight: 900,                    // Extra bold / Black
    fontStyle: 'normal',
    color: '#FFD700',                   // Gold/yellow - signature color
    strokeColor: '#000000',
    strokeWidth: 5,
    backgroundColor: 'transparent',
    position: 'center',                 // Centered in frame
    textAlign: 'center',
    animation: 'pop',                   // Pop-in animation
    highlightColor: '#FFFFFF',
    letterSpacing: 2,
    lineHeight: 1.2,
    textTransform: 'uppercase',         // All caps
    textDecoration: 'none',
    shadow: {
      offsetX: 3,
      offsetY: 3,
      blur: 8,
      color: 'rgba(0, 0, 0, 0.9)',
    },
    behindSubject: true,                // KEY FEATURE: text behind person
  },

  color_grading: {
    lutData: null,
    brightness: 5,                      // Slightly bright
    contrast: 20,                       // High contrast for cinematic feel
    saturation: 15,                     // Boosted colors
    temperature: 5,                     // Slightly warm
    dominantColors: ['#FFD700', '#1a1a1a', '#ffffff', '#2c2c2c', '#ffd900'],
  },

  pacing: {
    averageCutLengthMs: 1000,           // Fast 1-second average cuts
    cutsPerMinute: 55,                  // High energy
    rhythmPattern: [
      { durationMs: 800, frequency: 0.4 },    // 40% very fast cuts
      { durationMs: 1200, frequency: 0.35 },  // 35% fast cuts
      { durationMs: 2000, frequency: 0.25 },  // 25% medium cuts
    ],
  },

  text_positioning: {
    x: 0.5,                             // Centered horizontally
    y: 0.5,                             // Centered vertically (behind face)
    avoidSubject: false,                // We WANT it behind subject
    subjectMaskEnabled: true,           // Enable SAM2 masking
  },

  is_public: true,
  use_count: 0,
  created_at: '2024-01-01T00:00:00.000Z',
  updated_at: '2024-01-01T00:00:00.000Z',
}

/**
 * All available style presets
 */
export const STYLE_PRESETS: Record<string, StyleProfile> = {
  omgadrian: OMGADRIAN_STYLE,
}

/**
 * Get a preset by name
 */
export function getPreset(name: string): StyleProfile | null {
  const normalizedName = name.toLowerCase().replace(/[^a-z0-9]/g, '')

  // Check direct match
  if (STYLE_PRESETS[normalizedName]) {
    return { ...STYLE_PRESETS[normalizedName] }
  }

  // Check aliases
  const aliases: Record<string, string> = {
    'adrian': 'omgadrian',
    'omg': 'omgadrian',
    'omgadrian': 'omgadrian',
    'yellowtext': 'omgadrian',
    'behindsubject': 'omgadrian',
    'cinematic': 'omgadrian',
  }

  const aliasedName = aliases[normalizedName]
  if (aliasedName && STYLE_PRESETS[aliasedName]) {
    return { ...STYLE_PRESETS[aliasedName] }
  }

  return null
}

/**
 * Get all available preset names
 */
export function getPresetNames(): string[] {
  return Object.keys(STYLE_PRESETS)
}

/**
 * Get all presets as array
 */
export function getAllPresets(): StyleProfile[] {
  return Object.values(STYLE_PRESETS).map(preset => ({ ...preset }))
}

/**
 * Check if a name is a valid preset
 */
export function isPresetName(name: string): boolean {
  return getPreset(name) !== null
}

/**
 * Create a custom profile based on a preset with modifications
 */
export function createFromPreset(
  presetName: string,
  userId: string,
  customizations?: Partial<StyleProfile>
): StyleProfile | null {
  const preset = getPreset(presetName)

  if (!preset) return null

  return {
    ...preset,
    ...customizations,
    id: nanoid(),
    user_id: userId,
    name: customizations?.name || `${preset.name} (Custom)`,
    is_public: false,
    use_count: 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
}

/**
 * Get preset description for UI display
 */
export function getPresetDescription(name: string): string | null {
  const preset = getPreset(name)
  return preset?.description || null
}

/**
 * Get preset caption preview text
 * Returns a sample of how captions would look
 */
export function getPresetCaptionPreview(name: string): {
  text: string
  style: React.CSSProperties
} | null {
  const preset = getPreset(name)

  if (!preset) return null

  const { caption_style } = preset

  return {
    text: 'PREVIEW TEXT',
    style: {
      fontFamily: caption_style.fontFamily,
      fontSize: `${Math.min(caption_style.fontSize, 32)}px`,
      fontWeight: typeof caption_style.fontWeight === 'number'
        ? caption_style.fontWeight
        : 700,
      color: caption_style.color,
      textTransform: caption_style.textTransform,
      letterSpacing: `${caption_style.letterSpacing}px`,
      textShadow: caption_style.shadow
        ? `${caption_style.shadow.offsetX}px ${caption_style.shadow.offsetY}px ${caption_style.shadow.blur}px ${caption_style.shadow.color}`
        : undefined,
      WebkitTextStroke: caption_style.strokeWidth > 0
        ? `${caption_style.strokeWidth}px ${caption_style.strokeColor}`
        : undefined,
    },
  }
}
