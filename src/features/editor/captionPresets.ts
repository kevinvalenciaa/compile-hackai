/**
 * Caption Presets System
 * Provides system-level caption style presets inspired by popular creator styles
 */

import type { CaptionPreset } from '@/shared/types'
import type { ExtendedCaptionStyle } from '@/shared/types/style'

// System presets - these cannot be deleted by users
export const SYSTEM_CAPTION_PRESETS: CaptionPreset[] = [
  {
    id: 'preset_clean',
    name: 'Clean',
    isSystem: true,
    style: {
      fontFamily: 'Inter, sans-serif',
      fontSize: 24,
      fontWeight: 600,
      color: '#ffffff',
      strokeColor: null,
      strokeWidth: 0,
      backgroundColor: 'transparent',
      position: 'bottom',
      animation: 'fade',
      highlightColor: null,
      letterSpacing: 0,
      textTransform: 'none',
      shadow: {
        offsetX: 0,
        offsetY: 2,
        blur: 8,
        color: 'rgba(0, 0, 0, 0.8)',
      },
      behindSubject: false,
    },
  },
  {
    id: 'preset_bold',
    name: 'Bold',
    isSystem: true,
    style: {
      fontFamily: 'Inter, sans-serif',
      fontSize: 32,
      fontWeight: 900,
      color: '#ffffff',
      strokeColor: '#000000',
      strokeWidth: 2,
      backgroundColor: 'transparent',
      position: 'center',
      animation: 'pop',
      highlightColor: null,
      letterSpacing: 1,
      textTransform: 'uppercase',
      shadow: null,
      behindSubject: false,
    },
  },
  {
    id: 'preset_highlight',
    name: 'Highlight',
    isSystem: true,
    style: {
      fontFamily: 'Inter, sans-serif',
      fontSize: 24,
      fontWeight: 700,
      color: '#ffffff',
      strokeColor: null,
      strokeWidth: 0,
      backgroundColor: 'transparent',
      position: 'bottom',
      animation: 'highlight',
      highlightColor: '#3b82f6',
      letterSpacing: 0,
      textTransform: 'none',
      shadow: {
        offsetX: 0,
        offsetY: 2,
        blur: 4,
        color: 'rgba(0, 0, 0, 0.6)',
      },
      behindSubject: false,
    },
  },
  {
    id: 'preset_tiktok',
    name: 'TikTok',
    isSystem: true,
    style: {
      fontFamily: 'Inter, sans-serif',
      fontSize: 28,
      fontWeight: 800,
      color: '#ffffff',
      strokeColor: '#000000',
      strokeWidth: 3,
      backgroundColor: 'transparent',
      position: 'center',
      animation: 'bounce',
      highlightColor: '#00f2ea',
      letterSpacing: 0,
      textTransform: 'none',
      shadow: null,
      behindSubject: false,
    },
  },
  {
    id: 'preset_youtube',
    name: 'YouTube',
    isSystem: true,
    style: {
      fontFamily: 'Roboto, sans-serif',
      fontSize: 22,
      fontWeight: 500,
      color: '#ffffff',
      strokeColor: null,
      strokeWidth: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.75)',
      position: 'bottom',
      animation: 'fade',
      highlightColor: null,
      letterSpacing: 0,
      textTransform: 'none',
      shadow: null,
      behindSubject: false,
    },
  },
  {
    id: 'preset_mrbeast',
    name: 'MrBeast',
    isSystem: true,
    style: {
      fontFamily: 'Impact, sans-serif',
      fontSize: 36,
      fontWeight: 900,
      color: '#ffff00',
      strokeColor: '#000000',
      strokeWidth: 4,
      backgroundColor: 'transparent',
      position: 'center',
      animation: 'pop',
      highlightColor: null,
      letterSpacing: 2,
      textTransform: 'uppercase',
      shadow: {
        offsetX: 4,
        offsetY: 4,
        blur: 0,
        color: 'rgba(0, 0, 0, 0.9)',
      },
      behindSubject: true,
    },
  },
  {
    id: 'preset_minimal',
    name: 'Minimal',
    isSystem: true,
    style: {
      fontFamily: 'Inter, sans-serif',
      fontSize: 18,
      fontWeight: 400,
      color: 'rgba(255, 255, 255, 0.9)',
      strokeColor: null,
      strokeWidth: 0,
      backgroundColor: 'transparent',
      position: 'bottom',
      animation: 'fade',
      highlightColor: null,
      letterSpacing: 0.5,
      textTransform: 'none',
      shadow: {
        offsetX: 0,
        offsetY: 1,
        blur: 3,
        color: 'rgba(0, 0, 0, 0.5)',
      },
      behindSubject: false,
    },
  },
]

// Default caption style used when no preset is selected
export const DEFAULT_CAPTION_STYLE: ExtendedCaptionStyle = {
  fontFamily: 'Inter, sans-serif',
  fontSize: 24,
  fontWeight: 700,
  color: '#ffffff',
  strokeColor: null,
  strokeWidth: 0,
  backgroundColor: 'transparent',
  position: 'bottom',
  animation: 'highlight',
  highlightColor: '#3b82f6',
  letterSpacing: 0,
  textTransform: 'none',
  shadow: {
    offsetX: 0,
    offsetY: 2,
    blur: 4,
    color: 'rgba(0, 0, 0, 0.6)',
  },
  behindSubject: false,
}

// Font options for the caption style editor
export const FONT_OPTIONS = [
  { value: 'Inter, sans-serif', label: 'Inter' },
  { value: 'Roboto, sans-serif', label: 'Roboto' },
  { value: 'Montserrat, sans-serif', label: 'Montserrat' },
  { value: 'Open Sans, sans-serif', label: 'Open Sans' },
  { value: 'Poppins, sans-serif', label: 'Poppins' },
  { value: 'Impact, sans-serif', label: 'Impact' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: 'Courier New, monospace', label: 'Courier New' },
]

// Animation options
export const ANIMATION_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'fade', label: 'Fade' },
  { value: 'pop', label: 'Pop' },
  { value: 'bounce', label: 'Bounce' },
  { value: 'slide', label: 'Slide' },
  { value: 'highlight', label: 'Highlight' },
  { value: 'typewriter', label: 'Typewriter' },
]

// Position options
export const POSITION_OPTIONS = [
  { value: 'top', label: 'Top' },
  { value: 'center', label: 'Center' },
  { value: 'bottom', label: 'Bottom' },
]

// Text transform options
export const TEXT_TRANSFORM_OPTIONS = [
  { value: 'none', label: 'Normal' },
  { value: 'uppercase', label: 'UPPERCASE' },
  { value: 'lowercase', label: 'lowercase' },
]

// Helper to get preset by ID
export function getPresetById(id: string, customPresets: CaptionPreset[] = []): CaptionPreset | undefined {
  return SYSTEM_CAPTION_PRESETS.find(p => p.id === id) || customPresets.find(p => p.id === id)
}

// Helper to get preset by name
export function getPresetByName(name: string, customPresets: CaptionPreset[] = []): CaptionPreset | undefined {
  const lowerName = name.toLowerCase()
  return SYSTEM_CAPTION_PRESETS.find(p => p.name.toLowerCase() === lowerName) 
    || customPresets.find(p => p.name.toLowerCase() === lowerName)
}

// Generate a unique ID for custom presets
export function generatePresetId(): string {
  return `preset_custom_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
}
