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
      fontStyle: 'normal',
      color: '#ffffff',
      strokeColor: null,
      strokeWidth: 0,
      backgroundColor: 'transparent',
      position: 'bottom',
      textAlign: 'center',
      animation: 'fade',
      highlightColor: null,
      letterSpacing: 0,
      lineHeight: 1.2,
      textTransform: 'none',
      textDecoration: 'none',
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
      fontStyle: 'normal',
      color: '#ffffff',
      strokeColor: '#000000',
      strokeWidth: 2,
      backgroundColor: 'transparent',
      position: 'center',
      textAlign: 'center',
      animation: 'pop',
      highlightColor: null,
      letterSpacing: 1,
      lineHeight: 1.2,
      textTransform: 'uppercase',
      textDecoration: 'none',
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
      fontStyle: 'normal',
      color: '#ffffff',
      strokeColor: null,
      strokeWidth: 0,
      backgroundColor: 'transparent',
      position: 'bottom',
      textAlign: 'center',
      animation: 'highlight',
      highlightColor: '#3b82f6',
      letterSpacing: 0,
      lineHeight: 1.2,
      textTransform: 'none',
      textDecoration: 'none',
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
      fontStyle: 'normal',
      color: '#ffffff',
      strokeColor: '#000000',
      strokeWidth: 3,
      backgroundColor: 'transparent',
      position: 'center',
      textAlign: 'center',
      animation: 'bounce',
      highlightColor: '#00f2ea',
      letterSpacing: 0,
      lineHeight: 1.2,
      textTransform: 'none',
      textDecoration: 'none',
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
      fontStyle: 'normal',
      color: '#ffffff',
      strokeColor: null,
      strokeWidth: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.75)',
      position: 'bottom',
      textAlign: 'center',
      animation: 'fade',
      highlightColor: null,
      letterSpacing: 0,
      lineHeight: 1.2,
      textTransform: 'none',
      textDecoration: 'none',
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
      fontStyle: 'normal',
      color: '#ffff00',
      strokeColor: '#000000',
      strokeWidth: 4,
      backgroundColor: 'transparent',
      position: 'center',
      textAlign: 'center',
      animation: 'pop',
      highlightColor: null,
      letterSpacing: 2,
      lineHeight: 1.2,
      textTransform: 'uppercase',
      textDecoration: 'none',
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
      fontStyle: 'normal',
      color: 'rgba(255, 255, 255, 0.9)',
      strokeColor: null,
      strokeWidth: 0,
      backgroundColor: 'transparent',
      position: 'bottom',
      textAlign: 'center',
      animation: 'fade',
      highlightColor: null,
      letterSpacing: 0.5,
      lineHeight: 1.2,
      textTransform: 'none',
      textDecoration: 'none',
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
// IMPORTANT: This is for NEW projects only - cloned styles should NOT use these defaults
// Using 'none' animation to avoid preset behavior bleeding into cloned styles
export const DEFAULT_CAPTION_STYLE: ExtendedCaptionStyle = {
  fontFamily: 'Inter',
  fontSize: 28,
  fontWeight: 700,
  fontStyle: 'normal',
  color: '#ffffff',
  strokeColor: null,
  strokeWidth: 0,
  backgroundColor: 'transparent',
  position: 'bottom',
  textAlign: 'center',
  // FIXED: Default to 'none' - 'highlight' was causing cloned styles to show blue word animation
  animation: 'none',
  // FIXED: No highlight color - this was causing cloned styles to show blue word highlighting
  highlightColor: null,
  letterSpacing: 0,
  lineHeight: 1.2,
  textTransform: 'none',
  textDecoration: 'none',
  shadow: null,
  behindSubject: false,
}

// Font options for the caption style editor - comprehensive list matching detected fonts
// This list is used for the font dropdown in the caption style editor
export const FONT_OPTIONS = [
  // === SANS-SERIF (most common for captions) ===
  { value: 'Inter', label: 'Inter' },
  { value: 'Roboto', label: 'Roboto' },
  { value: 'Montserrat', label: 'Montserrat' },
  { value: 'Poppins', label: 'Poppins' },
  { value: 'Open Sans', label: 'Open Sans' },
  { value: 'Lato', label: 'Lato' },
  { value: 'Nunito', label: 'Nunito' },
  { value: 'Work Sans', label: 'Work Sans' },
  { value: 'DM Sans', label: 'DM Sans' },
  { value: 'Raleway', label: 'Raleway' },
  { value: 'Rubik', label: 'Rubik' },
  { value: 'Source Sans Pro', label: 'Source Sans Pro' },
  { value: 'Nunito Sans', label: 'Nunito Sans' },
  { value: 'Space Grotesk', label: 'Space Grotesk' },
  { value: 'Manrope', label: 'Manrope' },
  { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans' },
  { value: 'Quicksand', label: 'Quicksand' },
  { value: 'Josefin Sans', label: 'Josefin Sans' },
  { value: 'Comfortaa', label: 'Comfortaa' },
  { value: 'Varela Round', label: 'Varela Round' },
  { value: 'Mulish', label: 'Mulish' },
  { value: 'Karla', label: 'Karla' },
  
  // === CONDENSED (great for titles) ===
  { value: 'Oswald', label: 'Oswald' },
  { value: 'Barlow Condensed', label: 'Barlow Condensed' },
  { value: 'Roboto Condensed', label: 'Roboto Condensed' },
  { value: 'Fjalla One', label: 'Fjalla One' },
  { value: 'League Gothic', label: 'League Gothic' },
  { value: 'Saira Condensed', label: 'Saira Condensed' },
  { value: 'Archivo Narrow', label: 'Archivo Narrow' },
  
  // === DISPLAY/IMPACT (bold headlines) ===
  { value: 'Bebas Neue', label: 'Bebas Neue' },
  { value: 'Anton', label: 'Anton' },
  { value: 'Bangers', label: 'Bangers' },
  { value: 'Archivo Black', label: 'Archivo Black' },
  { value: 'Permanent Marker', label: 'Permanent Marker' },
  { value: 'Righteous', label: 'Righteous' },
  { value: 'Black Ops One', label: 'Black Ops One' },
  { value: 'Titan One', label: 'Titan One' },
  { value: 'Bungee', label: 'Bungee' },
  { value: 'Staatliches', label: 'Staatliches' },
  { value: 'Passion One', label: 'Passion One' },
  { value: 'Alfa Slab One', label: 'Alfa Slab One' },
  { value: 'Bowlby One SC', label: 'Bowlby One SC' },
  
  // === SERIF (elegant styles) ===
  { value: 'Playfair Display', label: 'Playfair Display' },
  { value: 'Merriweather', label: 'Merriweather' },
  { value: 'Lora', label: 'Lora' },
  { value: 'Cinzel', label: 'Cinzel' },
  { value: 'Bodoni Moda', label: 'Bodoni Moda' },
  { value: 'Abril Fatface', label: 'Abril Fatface' },
  { value: 'DM Serif Display', label: 'DM Serif Display' },
  { value: 'Libre Baskerville', label: 'Libre Baskerville' },
  { value: 'Cormorant Garamond', label: 'Cormorant Garamond' },
  { value: 'PT Serif', label: 'PT Serif' },
  { value: 'Source Serif Pro', label: 'Source Serif Pro' },
  
  // === SCRIPT/HANDWRITING ===
  { value: 'Dancing Script', label: 'Dancing Script' },
  { value: 'Pacifico', label: 'Pacifico' },
  { value: 'Caveat', label: 'Caveat' },
  { value: 'Great Vibes', label: 'Great Vibes' },
  { value: 'Satisfy', label: 'Satisfy' },
  { value: 'Lobster', label: 'Lobster' },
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
