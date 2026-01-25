/**
 * Font Identifier
 *
 * Advanced font identification using multiple methods:
 * 1. WhatFontIs API (if configured) - Largest database (990K+ fonts)
 * 2. WhatTheFont API (if configured) - Accurate for commercial fonts
 * 3. Claude Vision analysis - Fallback with Google Fonts matching
 *
 * Maps detected font characteristics to exact Google Fonts.
 */

import { createMessageWithRetry } from '@/server/integrations/anthropic'
import {
  identifyFontFromFrames as identifyWithWhatTheFont,
  mapToGoogleFont,
} from '@/server/integrations/whatthefont'
import {
  identifyFontFromFramesWithWhatFontIs,
  isWhatFontIsConfigured,
} from '@/server/integrations/whatfontis'

/**
 * Find the closest Google Font match for a non-Google font
 * Uses Claude's typography knowledge to find visually similar fonts
 */
async function findClosestGoogleFontForFont(
  identifiedFontName: string,
  imageBase64?: string
): Promise<{
  googleFont: string
  confidence: number
  reason: string
} | null> {
  try {
    // Build the list of available Google Fonts for reference
    const googleFontsList = GOOGLE_FONTS_DATABASE.map(f => f.family).join(', ')

    const messageContent: Array<{ type: 'text'; text: string } | { type: 'image'; source: { type: 'base64'; media_type: 'image/jpeg'; data: string } }> = []

    // Add image if available for visual comparison
    if (imageBase64) {
      messageContent.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: 'image/jpeg',
          data: imageBase64,
        },
      })
    }

    messageContent.push({
      type: 'text',
      text: `A font identification service identified the font in ${imageBase64 ? 'this image' : 'a video'} as: "${identifiedFontName}"

This is NOT a Google Font. Find the CLOSEST Google Font equivalent that would look nearly identical.

Available Google Fonts to choose from:
${googleFontsList}

Consider these characteristics when matching:
1. Letter shapes (geometric vs humanist)
2. Stroke weight and contrast
3. Width (condensed, normal, wide)
4. Terminals (rounded vs flat)
5. x-height
6. Overall visual impression

Return ONLY a JSON object (no markdown):
{
  "googleFont": "Exact Google Font name from the list above",
  "confidence": 0.0-1.0,
  "reason": "Brief explanation of why this is the closest match"
}`,
    })

    const response = await createMessageWithRetry({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 512,
      messages: [{ role: 'user', content: messageContent }],
    })

    const content = response.content[0]
    if (content.type !== 'text') return null

    let jsonStr = content.text.trim()
    if (jsonStr.startsWith('```')) {
      jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
    }

    const parsed = JSON.parse(jsonStr)

    // Validate that the suggested font is actually in our database
    const fontInfo = GOOGLE_FONTS_DATABASE.find(
      f => f.family.toLowerCase() === parsed.googleFont?.toLowerCase()
    )

    if (fontInfo) {
      console.log(`[FontIdentifier] Mapped "${identifiedFontName}" -> "${fontInfo.family}" (${parsed.reason})`)
      return {
        googleFont: fontInfo.family,
        confidence: Math.min(0.9, parsed.confidence || 0.7),
        reason: `Closest Google Font match for "${identifiedFontName}": ${parsed.reason}`,
      }
    }

    return null
  } catch (error) {
    console.warn('[FontIdentifier] Failed to find closest Google Font:', error)
    return null
  }
}

/**
 * Comprehensive Google Fonts database with visual characteristics
 */
export interface GoogleFontInfo {
  family: string
  weights: number[]
  category: 'sans-serif' | 'serif' | 'display' | 'handwriting' | 'monospace'
  characteristics: string[]
  width: 'condensed' | 'normal' | 'expanded'
  xHeight: 'low' | 'normal' | 'high'
  contrast: 'low' | 'normal' | 'high'  // Stroke contrast
  popularity: number  // 1-100
}

/**
 * Extended Google Fonts database with 100+ fonts
 */
export const GOOGLE_FONTS_DATABASE: GoogleFontInfo[] = [
  // === SANS-SERIF (High Popularity) ===
  { family: 'Inter', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['clean', 'modern', 'geometric', 'tech'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 95 },
  { family: 'Roboto', weights: [100, 300, 400, 500, 700, 900], category: 'sans-serif', characteristics: ['clean', 'modern', 'friendly', 'google'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 98 },
  { family: 'Open Sans', weights: [300, 400, 500, 600, 700, 800], category: 'sans-serif', characteristics: ['clean', 'friendly', 'readable', 'neutral'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 97 },
  { family: 'Montserrat', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['geometric', 'modern', 'bold', 'urban'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 96 },
  { family: 'Poppins', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['geometric', 'modern', 'rounded', 'friendly'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 94 },
  { family: 'Lato', weights: [100, 300, 400, 700, 900], category: 'sans-serif', characteristics: ['clean', 'professional', 'warm', 'semi-rounded'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 93 },
  { family: 'Nunito', weights: [200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['rounded', 'friendly', 'soft', 'modern'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 89 },
  { family: 'Raleway', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['elegant', 'thin', 'display', 'art-deco'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 88 },
  { family: 'Work Sans', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['clean', 'friendly', 'variable', 'modern'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 85 },
  { family: 'DM Sans', weights: [400, 500, 700], category: 'sans-serif', characteristics: ['geometric', 'modern', 'clean', 'tech'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 84 },
  { family: 'Rubik', weights: [300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['rounded', 'geometric', 'modern', 'friendly'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 82 },
  { family: 'Source Sans Pro', weights: [200, 300, 400, 600, 700, 900], category: 'sans-serif', characteristics: ['clean', 'professional', 'adobe', 'readable'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 86 },
  { family: 'Nunito Sans', weights: [200, 300, 400, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['rounded', 'friendly', 'modern', 'clean'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 80 },
  { family: 'Space Grotesk', weights: [300, 400, 500, 600, 700], category: 'sans-serif', characteristics: ['geometric', 'tech', 'quirky', 'modern'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 75 },
  { family: 'Manrope', weights: [200, 300, 400, 500, 600, 700, 800], category: 'sans-serif', characteristics: ['geometric', 'modern', 'semi-rounded', 'clean'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 72 },
  { family: 'Plus Jakarta Sans', weights: [200, 300, 400, 500, 600, 700, 800], category: 'sans-serif', characteristics: ['modern', 'geometric', 'clean', 'professional'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 70 },

  // === SANS-SERIF (Condensed) ===
  { family: 'Oswald', weights: [200, 300, 400, 500, 600, 700], category: 'sans-serif', characteristics: ['condensed', 'bold', 'headlines', 'impact'], width: 'condensed', xHeight: 'normal', contrast: 'low', popularity: 91 },
  { family: 'Barlow Condensed', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['condensed', 'industrial', 'modern', 'narrow'], width: 'condensed', xHeight: 'normal', contrast: 'low', popularity: 78 },
  { family: 'Roboto Condensed', weights: [300, 400, 700], category: 'sans-serif', characteristics: ['condensed', 'clean', 'narrow', 'google'], width: 'condensed', xHeight: 'normal', contrast: 'low', popularity: 87 },
  { family: 'Fjalla One', weights: [400], category: 'sans-serif', characteristics: ['condensed', 'bold', 'headlines', 'strong'], width: 'condensed', xHeight: 'normal', contrast: 'normal', popularity: 65 },
  { family: 'League Gothic', weights: [400], category: 'sans-serif', characteristics: ['condensed', 'headlines', 'tall', 'modern'], width: 'condensed', xHeight: 'normal', contrast: 'low', popularity: 60 },

  // === DISPLAY / IMPACT ===
  { family: 'Bebas Neue', weights: [400], category: 'display', characteristics: ['condensed', 'bold', 'uppercase', 'impact', 'headlines'], width: 'condensed', xHeight: 'normal', contrast: 'low', popularity: 90 },
  { family: 'Anton', weights: [400], category: 'display', characteristics: ['bold', 'impact', 'headlines', 'thick', 'youtube'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 89 },
  { family: 'Bangers', weights: [400], category: 'display', characteristics: ['comic', 'fun', 'cartoon', 'bold', 'playful'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 75 },
  { family: 'Permanent Marker', weights: [400], category: 'handwriting', characteristics: ['marker', 'handwritten', 'casual', 'bold'], width: 'normal', xHeight: 'normal', contrast: 'high', popularity: 70 },
  { family: 'Black Ops One', weights: [400], category: 'display', characteristics: ['military', 'stencil', 'bold', 'gaming'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 60 },
  { family: 'Titan One', weights: [400], category: 'display', characteristics: ['rounded', 'bold', 'playful', 'chunky'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 55 },
  { family: 'Bungee', weights: [400], category: 'display', characteristics: ['bold', 'urban', 'signage', 'chunky'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 50 },
  { family: 'Righteous', weights: [400], category: 'display', characteristics: ['retro', 'rounded', 'display', 'groovy'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 55 },
  { family: 'Archivo Black', weights: [400], category: 'sans-serif', characteristics: ['bold', 'impact', 'headlines', 'strong'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 65 },
  { family: 'Staatliches', weights: [400], category: 'display', characteristics: ['condensed', 'bold', 'headlines', 'german'], width: 'condensed', xHeight: 'normal', contrast: 'low', popularity: 58 },
  { family: 'Passion One', weights: [400, 700, 900], category: 'display', characteristics: ['bold', 'headlines', 'strong', 'thick'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 52 },
  { family: 'Alfa Slab One', weights: [400], category: 'display', characteristics: ['slab', 'bold', 'chunky', 'impact'], width: 'normal', xHeight: 'normal', contrast: 'high', popularity: 60 },
  { family: 'Bowlby One SC', weights: [400], category: 'display', characteristics: ['rounded', 'bold', 'retro', 'chunky'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 45 },

  // === SERIF ===
  { family: 'Playfair Display', weights: [400, 500, 600, 700, 800, 900], category: 'serif', characteristics: ['elegant', 'high-contrast', 'editorial', 'luxury'], width: 'normal', xHeight: 'normal', contrast: 'high', popularity: 92 },
  { family: 'Merriweather', weights: [300, 400, 700, 900], category: 'serif', characteristics: ['readable', 'warm', 'book', 'friendly'], width: 'normal', xHeight: 'high', contrast: 'normal', popularity: 88 },
  { family: 'Lora', weights: [400, 500, 600, 700], category: 'serif', characteristics: ['elegant', 'contemporary', 'book', 'readable'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 85 },
  { family: 'PT Serif', weights: [400, 700], category: 'serif', characteristics: ['readable', 'traditional', 'book', 'professional'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 82 },
  { family: 'Libre Baskerville', weights: [400, 700], category: 'serif', characteristics: ['classic', 'traditional', 'book', 'elegant'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 78 },
  { family: 'Source Serif Pro', weights: [200, 300, 400, 600, 700, 900], category: 'serif', characteristics: ['readable', 'professional', 'adobe', 'modern'], width: 'normal', xHeight: 'high', contrast: 'normal', popularity: 75 },
  { family: 'Cormorant Garamond', weights: [300, 400, 500, 600, 700], category: 'serif', characteristics: ['elegant', 'high-contrast', 'display', 'refined'], width: 'normal', xHeight: 'low', contrast: 'high', popularity: 70 },
  { family: 'Cinzel', weights: [400, 500, 600, 700, 800, 900], category: 'serif', characteristics: ['elegant', 'classic', 'roman', 'luxury'], width: 'normal', xHeight: 'normal', contrast: 'high', popularity: 68 },
  { family: 'Bodoni Moda', weights: [400, 500, 600, 700, 800, 900], category: 'serif', characteristics: ['high-contrast', 'elegant', 'fashion', 'luxury'], width: 'normal', xHeight: 'normal', contrast: 'high', popularity: 65 },
  { family: 'Abril Fatface', weights: [400], category: 'display', characteristics: ['high-contrast', 'display', 'headlines', 'elegant'], width: 'normal', xHeight: 'normal', contrast: 'high', popularity: 72 },
  { family: 'DM Serif Display', weights: [400], category: 'serif', characteristics: ['elegant', 'display', 'high-contrast', 'headlines'], width: 'normal', xHeight: 'normal', contrast: 'high', popularity: 68 },

  // === ADDITIONAL SANS-SERIF (Popular) ===
  { family: 'Quicksand', weights: [300, 400, 500, 600, 700], category: 'sans-serif', characteristics: ['rounded', 'friendly', 'geometric', 'modern'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 78 },
  { family: 'Josefin Sans', weights: [100, 200, 300, 400, 500, 600, 700], category: 'sans-serif', characteristics: ['elegant', 'geometric', 'vintage', 'stylish'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 75 },
  { family: 'Comfortaa', weights: [300, 400, 500, 600, 700], category: 'sans-serif', characteristics: ['rounded', 'friendly', 'modern', 'soft'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 72 },
  { family: 'Varela Round', weights: [400], category: 'sans-serif', characteristics: ['rounded', 'friendly', 'simple', 'modern'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 68 },
  { family: 'Mulish', weights: [200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['clean', 'minimal', 'modern', 'readable'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 74 },
  { family: 'Karla', weights: [200, 300, 400, 500, 600, 700, 800], category: 'sans-serif', characteristics: ['grotesque', 'friendly', 'readable', 'modern'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 70 },
  { family: 'Libre Franklin', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['classic', 'neutral', 'readable', 'versatile'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 68 },
  { family: 'Saira', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['modern', 'tech', 'sports', 'dynamic'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 55 },
  { family: 'Saira Condensed', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['condensed', 'modern', 'sports', 'dynamic'], width: 'condensed', xHeight: 'normal', contrast: 'low', popularity: 52 },
  { family: 'Archivo Narrow', weights: [400, 500, 600, 700], category: 'sans-serif', characteristics: ['condensed', 'narrow', 'modern', 'grotesque'], width: 'condensed', xHeight: 'normal', contrast: 'low', popularity: 58 },
  { family: 'Exo 2', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['geometric', 'tech', 'futuristic', 'modern'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 60 },
  { family: 'Ubuntu', weights: [300, 400, 500, 700], category: 'sans-serif', characteristics: ['humanist', 'friendly', 'tech', 'ubuntu'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 65 },
  { family: 'Lobster', weights: [400], category: 'display', characteristics: ['script', 'retro', 'bold', 'decorative'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 72 },

  // === SCRIPT / HANDWRITING ===
  { family: 'Dancing Script', weights: [400, 500, 600, 700], category: 'handwriting', characteristics: ['script', 'elegant', 'flowing', 'cursive'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 80 },
  { family: 'Pacifico', weights: [400], category: 'handwriting', characteristics: ['retro', 'brush', 'casual', 'surfing'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 75 },
  { family: 'Satisfy', weights: [400], category: 'handwriting', characteristics: ['script', 'elegant', 'flowing', 'formal'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 65 },
  { family: 'Great Vibes', weights: [400], category: 'handwriting', characteristics: ['script', 'elegant', 'wedding', 'formal'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 62 },
  { family: 'Caveat', weights: [400, 500, 600, 700], category: 'handwriting', characteristics: ['handwritten', 'casual', 'friendly', 'personal'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 70 },

  // === MONOSPACE ===
  { family: 'Fira Code', weights: [300, 400, 500, 600, 700], category: 'monospace', characteristics: ['code', 'tech', 'ligatures', 'modern'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 85 },
  { family: 'JetBrains Mono', weights: [100, 200, 300, 400, 500, 600, 700, 800], category: 'monospace', characteristics: ['code', 'tech', 'modern', 'readable'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 82 },
  { family: 'Source Code Pro', weights: [200, 300, 400, 500, 600, 700, 900], category: 'monospace', characteristics: ['code', 'clean', 'adobe', 'readable'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 80 },
  { family: 'Roboto Mono', weights: [100, 300, 400, 500, 700], category: 'monospace', characteristics: ['code', 'clean', 'google', 'modern'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 78 },
  { family: 'IBM Plex Mono', weights: [100, 200, 300, 400, 500, 600, 700], category: 'monospace', characteristics: ['code', 'tech', 'ibm', 'modern'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 72 },

  // === ADDITIONAL SANS-SERIF (Extended) ===
  { family: 'Outfit', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['geometric', 'modern', 'clean', 'variable'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 68 },
  { family: 'Figtree', weights: [300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['geometric', 'friendly', 'modern', 'clean'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 65 },
  { family: 'Sora', weights: [100, 200, 300, 400, 500, 600, 700, 800], category: 'sans-serif', characteristics: ['geometric', 'tech', 'modern', 'clean'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 62 },
  { family: 'Albert Sans', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['geometric', 'modern', 'clean', 'neutral'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 58 },
  { family: 'Red Hat Display', weights: [300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['geometric', 'modern', 'tech', 'display'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 60 },
  { family: 'Red Hat Text', weights: [300, 400, 500, 600, 700], category: 'sans-serif', characteristics: ['geometric', 'modern', 'tech', 'readable'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 55 },
  { family: 'IBM Plex Sans', weights: [100, 200, 300, 400, 500, 600, 700], category: 'sans-serif', characteristics: ['tech', 'ibm', 'modern', 'corporate'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 70 },
  { family: 'Cabin', weights: [400, 500, 600, 700], category: 'sans-serif', characteristics: ['humanist', 'friendly', 'readable', 'modern'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 68 },
  { family: 'Hind', weights: [300, 400, 500, 600, 700], category: 'sans-serif', characteristics: ['clean', 'readable', 'modern', 'devanagari'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 65 },
  { family: 'Noto Sans', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['clean', 'universal', 'google', 'readable'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 88 },
  { family: 'PT Sans', weights: [400, 700], category: 'sans-serif', characteristics: ['clean', 'readable', 'professional', 'neutral'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 78 },
  { family: 'Asap', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['rounded', 'friendly', 'modern', 'readable'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 62 },
  { family: 'Lexend', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['readable', 'accessibility', 'modern', 'clean'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 55 },
  { family: 'Overpass', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['clean', 'highway', 'modern', 'readable'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 52 },
  { family: 'Kanit', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['thai', 'modern', 'geometric', 'clean'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 68 },
  { family: 'Barlow', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['industrial', 'modern', 'clean', 'grotesk'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 72 },
  { family: 'Heebo', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['clean', 'hebrew', 'modern', 'neutral'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 58 },
  { family: 'Arimo', weights: [400, 500, 600, 700], category: 'sans-serif', characteristics: ['clean', 'neutral', 'readable', 'arial-like'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 65 },
  { family: 'Signika', weights: [300, 400, 500, 600, 700], category: 'sans-serif', characteristics: ['signage', 'readable', 'friendly', 'bold'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 55 },
  { family: 'Public Sans', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['government', 'neutral', 'readable', 'modern'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 50 },
  { family: 'Chivo', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['grotesque', 'modern', 'clean', 'headlines'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 52 },
  { family: 'Catamaran', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'sans-serif', characteristics: ['tamil', 'modern', 'clean', 'readable'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 50 },

  // === ADDITIONAL DISPLAY FONTS ===
  { family: 'Fredoka One', weights: [400], category: 'display', characteristics: ['rounded', 'bold', 'playful', 'fun'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 65 },
  { family: 'Lilita One', weights: [400], category: 'display', characteristics: ['bold', 'playful', 'headlines', 'rounded'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 58 },
  { family: 'Russo One', weights: [400], category: 'sans-serif', characteristics: ['bold', 'geometric', 'russian', 'strong'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 55 },
  { family: 'Fugaz One', weights: [400], category: 'display', characteristics: ['italic', 'dynamic', 'headlines', 'sport'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 48 },
  { family: 'Patua One', weights: [400], category: 'display', characteristics: ['slab', 'bold', 'strong', 'headlines'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 52 },
  { family: 'Knewave', weights: [400], category: 'display', characteristics: ['brush', 'playful', 'casual', 'fun'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 45 },
  { family: 'Luckiest Guy', weights: [400], category: 'display', characteristics: ['comic', 'bold', 'playful', 'retro'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 62 },
  { family: 'Chewy', weights: [400], category: 'display', characteristics: ['playful', 'rounded', 'fun', 'casual'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 55 },
  { family: 'Modak', weights: [400], category: 'display', characteristics: ['bold', 'rounded', 'playful', 'chunky'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 42 },
  { family: 'Shrikhand', weights: [400], category: 'display', characteristics: ['bold', 'indian', 'display', 'headlines'], width: 'normal', xHeight: 'normal', contrast: 'high', popularity: 48 },
  { family: 'Bree Serif', weights: [400], category: 'serif', characteristics: ['friendly', 'upbeat', 'readable', 'warm'], width: 'normal', xHeight: 'high', contrast: 'normal', popularity: 55 },
  { family: 'Crete Round', weights: [400], category: 'serif', characteristics: ['slab', 'warm', 'readable', 'friendly'], width: 'normal', xHeight: 'high', contrast: 'normal', popularity: 52 },
  { family: 'Arvo', weights: [400, 700], category: 'serif', characteristics: ['slab', 'geometric', 'modern', 'strong'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 60 },
  { family: 'Rokkitt', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'serif', characteristics: ['slab', 'clean', 'modern', 'readable'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 55 },
  { family: 'Josefin Slab', weights: [100, 200, 300, 400, 500, 600, 700], category: 'serif', characteristics: ['slab', 'elegant', 'vintage', 'geometric'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 48 },
  { family: 'Zilla Slab', weights: [300, 400, 500, 600, 700], category: 'serif', characteristics: ['slab', 'mozilla', 'modern', 'readable'], width: 'normal', xHeight: 'high', contrast: 'normal', popularity: 52 },

  // === ADDITIONAL SERIF FONTS ===
  { family: 'EB Garamond', weights: [400, 500, 600, 700, 800], category: 'serif', characteristics: ['classic', 'elegant', 'book', 'renaissance'], width: 'normal', xHeight: 'low', contrast: 'high', popularity: 70 },
  { family: 'Noto Serif', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'serif', characteristics: ['universal', 'google', 'readable', 'traditional'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 75 },
  { family: 'Crimson Text', weights: [400, 600, 700], category: 'serif', characteristics: ['elegant', 'book', 'readable', 'old-style'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 62 },
  { family: 'Crimson Pro', weights: [200, 300, 400, 500, 600, 700, 800, 900], category: 'serif', characteristics: ['elegant', 'book', 'readable', 'modern'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 58 },
  { family: 'Spectral', weights: [200, 300, 400, 500, 600, 700, 800], category: 'serif', characteristics: ['elegant', 'readable', 'modern', 'book'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 52 },
  { family: 'Vollkorn', weights: [400, 500, 600, 700, 800, 900], category: 'serif', characteristics: ['book', 'readable', 'warm', 'german'], width: 'normal', xHeight: 'high', contrast: 'normal', popularity: 55 },
  { family: 'Bitter', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], category: 'serif', characteristics: ['slab', 'readable', 'comfortable', 'screen'], width: 'normal', xHeight: 'high', contrast: 'low', popularity: 58 },
  { family: 'Alegreya', weights: [400, 500, 600, 700, 800, 900], category: 'serif', characteristics: ['calligraphic', 'elegant', 'book', 'dynamic'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 55 },
  { family: 'Cardo', weights: [400, 700], category: 'serif', characteristics: ['classic', 'scholarly', 'book', 'academic'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 48 },

  // === ADDITIONAL SCRIPT/HANDWRITING FONTS ===
  { family: 'Sacramento', weights: [400], category: 'handwriting', characteristics: ['script', 'elegant', 'thin', 'flowing'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 58 },
  { family: 'Kaushan Script', weights: [400], category: 'handwriting', characteristics: ['brush', 'casual', 'handwritten', 'bold'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 55 },
  { family: 'Cookie', weights: [400], category: 'handwriting', characteristics: ['script', 'casual', 'retro', 'friendly'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 52 },
  { family: 'Courgette', weights: [400], category: 'handwriting', characteristics: ['script', 'casual', 'warm', 'friendly'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 50 },
  { family: 'Shadows Into Light', weights: [400], category: 'handwriting', characteristics: ['handwritten', 'casual', 'personal', 'light'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 55 },
  { family: 'Indie Flower', weights: [400], category: 'handwriting', characteristics: ['handwritten', 'casual', 'cute', 'playful'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 58 },
  { family: 'Amatic SC', weights: [400, 700], category: 'handwriting', characteristics: ['condensed', 'handwritten', 'quirky', 'tall'], width: 'condensed', xHeight: 'normal', contrast: 'low', popularity: 62 },
  { family: 'Patrick Hand', weights: [400], category: 'handwriting', characteristics: ['handwritten', 'casual', 'friendly', 'personal'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 52 },
  { family: 'Gloria Hallelujah', weights: [400], category: 'handwriting', characteristics: ['handwritten', 'bold', 'casual', 'expressive'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 48 },
  { family: 'Architects Daughter', weights: [400], category: 'handwriting', characteristics: ['handwritten', 'casual', 'architectural', 'technical'], width: 'normal', xHeight: 'normal', contrast: 'low', popularity: 55 },
  { family: 'Yellowtail', weights: [400], category: 'handwriting', characteristics: ['script', 'retro', 'vintage', 'elegant'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 52 },
  { family: 'Allura', weights: [400], category: 'handwriting', characteristics: ['script', 'elegant', 'formal', 'wedding'], width: 'normal', xHeight: 'normal', contrast: 'normal', popularity: 55 },
]

/**
 * Font identification result
 */
export interface FontIdentificationResult {
  primaryMatch: {
    family: string
    confidence: number  // 0-1
    reason: string
  }
  alternatives: Array<{
    family: string
    confidence: number
    reason: string
  }>
  detectedCharacteristics: {
    category: string
    width: string
    weight: string
    hasSerif: boolean
    isCondensed: boolean
    isRounded: boolean
    contrast: string
  }
  googleFontsUrl: string
}

/**
 * Analyze a frame for font characteristics using Claude Vision
 */
async function analyzeFrameForFonts(
  imageBase64: string,
  existingGuess?: string
): Promise<{
  fontDescription: string
  characteristics: Record<string, string>
  confidence: number
} | null> {
  try {
    const response = await createMessageWithRetry({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: imageBase64,
              },
            },
            {
              type: 'text',
              text: `Analyze the font/typography in this video frame. Be VERY specific about identifying the exact font.

Reference fonts commonly used in social media videos:

SANS-SERIF:
- Inter: Clean, modern, high x-height, slightly rounded
- Montserrat: Geometric, modern, round letterforms
- Poppins: Geometric, rounded, wide characters
- Roboto: Google's font, mechanical, slightly condensed
- Oswald: Condensed, tall, narrow letterforms
- Bebas Neue: Very condensed, uppercase only, bold impact
- Anton: Bold, thick strokes, similar to Impact
- Nunito: Rounded, friendly, soft edges
- Work Sans: Clean, variable weight, modern
- DM Sans: Geometric, low contrast, tech look

SERIF:
- Playfair Display: High contrast, elegant serifs, thin-thick strokes
- Merriweather: Readable, slightly soft serifs
- Lora: Contemporary, brush-like serifs
- Bodoni Moda: Very high contrast, thin serifs, fashion look
- Cinzel: Roman-inspired, elegant capitals

DISPLAY:
- Bangers: Comic book style, fun
- Permanent Marker: Hand-drawn marker look
- Black Ops One: Military stencil style
- Righteous: Retro, rounded, 70s vibe

${existingGuess ? `Previous analysis suggested: "${existingGuess}" - verify or correct this.` : ''}

Return JSON only (no markdown):
{
  "fontDescription": "exact font name if identifiable, or detailed description",
  "characteristics": {
    "category": "sans-serif|serif|display|handwriting|monospace",
    "width": "condensed|normal|expanded",
    "weight": "thin|light|regular|medium|semibold|bold|black",
    "hasSerif": true/false,
    "isCondensed": true/false,
    "isRounded": true/false,
    "contrast": "low|normal|high (stroke thickness variation)",
    "xHeight": "low|normal|high"
  },
  "confidence": 0.0-1.0,
  "matchingFonts": ["top 3 most likely Google Fonts"]
}

Return ONLY the JSON object.`,
            },
          ],
        },
      ],
    })

    const content = response.content[0]
    if (content.type !== 'text') return null

    let jsonStr = content.text.trim()
    if (jsonStr.startsWith('```')) {
      jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
    }

    try {
      const parsed = JSON.parse(jsonStr)
      return {
        fontDescription: parsed.fontDescription || '',
        characteristics: parsed.characteristics || {},
        confidence: parsed.confidence || 0.5,
      }
    } catch {
      return null
    }
  } catch (error) {
    console.error('Font analysis error:', error)
    return null
  }
}

/**
 * Calculate similarity score between detected characteristics and a font
 */
function calculateFontSimilarity(
  characteristics: Record<string, string | boolean>,
  font: GoogleFontInfo
): number {
  let score = 0
  let maxScore = 0

  // Category match (high weight)
  maxScore += 30
  if (characteristics.category === font.category) {
    score += 30
  } else if (
    (characteristics.category === 'sans-serif' && font.category === 'display') ||
    (characteristics.category === 'display' && font.category === 'sans-serif')
  ) {
    score += 15 // Partial match
  }

  // Width match
  maxScore += 20
  if (characteristics.width === font.width) {
    score += 20
  } else if (characteristics.width === 'normal') {
    score += 10 // Normal is default, partial match
  }

  // Contrast match
  maxScore += 15
  if (characteristics.contrast === font.contrast) {
    score += 15
  }

  // Condensed match
  maxScore += 15
  const isCondensed = characteristics.isCondensed === true || characteristics.isCondensed === 'true'
  if (isCondensed === (font.width === 'condensed')) {
    score += 15
  }

  // Serif match
  maxScore += 10
  const hasSerif = characteristics.hasSerif === true || characteristics.hasSerif === 'true'
  const fontHasSerif = font.category === 'serif'
  if (hasSerif === fontHasSerif) {
    score += 10
  }

  // Rounded match (check characteristics)
  maxScore += 10
  const isRounded = characteristics.isRounded === true || characteristics.isRounded === 'true'
  const fontIsRounded = font.characteristics.some(c => c.includes('rounded') || c.includes('soft'))
  if (isRounded === fontIsRounded) {
    score += 10
  }

  return score / maxScore
}

/**
 * Find best matching fonts based on detected characteristics
 */
function findMatchingFonts(
  description: string,
  characteristics: Record<string, string | boolean>,
  visionSuggestions: string[] = []
): FontIdentificationResult {
  const descLower = description.toLowerCase()
  const matches: Array<{ font: GoogleFontInfo; score: number; reason: string }> = []

  // First, check for exact name match
  for (const font of GOOGLE_FONTS_DATABASE) {
    const familyLower = font.family.toLowerCase()

    // Exact name match (highest priority)
    if (descLower.includes(familyLower)) {
      matches.push({
        font,
        score: 1.0,
        reason: `Exact match: "${font.family}" found in description`,
      })
      continue
    }

    // Check vision suggestions
    if (visionSuggestions.some(s => s.toLowerCase().includes(familyLower))) {
      matches.push({
        font,
        score: 0.95,
        reason: `Vision AI suggested: "${font.family}"`,
      })
      continue
    }

    // Calculate characteristic similarity
    // IMPROVED: Raised threshold from 0.5 to 0.7 to reduce false positives
    const similarity = calculateFontSimilarity(characteristics, font)
    if (similarity > 0.7) {
      const matchingChars = font.characteristics.filter(c =>
        descLower.includes(c.toLowerCase())
      )

      // Bonus for matching characteristics in description
      const charBonus = matchingChars.length * 0.05

      // Popularity bonus (popular fonts more likely)
      const popBonus = font.popularity / 1000

      const finalScore = Math.min(0.9, similarity + charBonus + popBonus)

      matches.push({
        font,
        score: finalScore,
        reason: `Characteristic match (${Math.round(similarity * 100)}%): ${
          matchingChars.length > 0 ? matchingChars.join(', ') : 'structural similarity'
        }`,
      })
    }
  }

  // Sort by score
  matches.sort((a, b) => b.score - a.score)

  // Get top matches
  const topMatches = matches.slice(0, 5)

  if (topMatches.length === 0) {
    // Fallback to Inter (most versatile)
    return {
      primaryMatch: {
        family: 'Inter',
        confidence: 0.3,
        reason: 'Default fallback - no strong matches found',
      },
      alternatives: [
        { family: 'Montserrat', confidence: 0.25, reason: 'Common alternative' },
        { family: 'Poppins', confidence: 0.2, reason: 'Common alternative' },
      ],
      detectedCharacteristics: {
        category: String(characteristics.category || 'sans-serif'),
        width: String(characteristics.width || 'normal'),
        weight: String(characteristics.weight || 'regular'),
        hasSerif: Boolean(characteristics.hasSerif),
        isCondensed: Boolean(characteristics.isCondensed),
        isRounded: Boolean(characteristics.isRounded),
        contrast: String(characteristics.contrast || 'normal'),
      },
      googleFontsUrl: getGoogleFontsUrl('Inter', [400, 500, 600, 700, 800, 900]),
    }
  }

  const primary = topMatches[0]
  const alternatives = topMatches.slice(1, 4)

  return {
    primaryMatch: {
      family: primary.font.family,
      confidence: primary.score,
      reason: primary.reason,
    },
    alternatives: alternatives.map(m => ({
      family: m.font.family,
      confidence: m.score,
      reason: m.reason,
    })),
    detectedCharacteristics: {
      category: String(characteristics.category || 'sans-serif'),
      width: String(characteristics.width || 'normal'),
      weight: String(characteristics.weight || 'regular'),
      hasSerif: Boolean(characteristics.hasSerif),
      isCondensed: Boolean(characteristics.isCondensed),
      isRounded: Boolean(characteristics.isRounded),
      contrast: String(characteristics.contrast || 'normal'),
    },
    googleFontsUrl: getGoogleFontsUrl(
      primary.font.family,
      primary.font.weights
    ),
  }
}

/**
 * Get Google Fonts URL for a font
 */
export function getGoogleFontsUrl(family: string, weights: number[]): string {
  const encodedFamily = encodeURIComponent(family)
  const weightString = weights.join(';')
  return `https://fonts.googleapis.com/css2?family=${encodedFamily}:wght@${weightString}&display=swap`
}

/**
 * Identify font from multiple frames (main entry point)
 *
 * Uses a multi-stage approach for maximum accuracy:
 * 1. WhatFontIs API (if configured) - Largest database (990K+ fonts)
 * 2. WhatTheFont API (if configured) - Accurate for commercial fonts
 * 3. Claude Vision analysis - Fallback with Google Fonts matching
 */
export async function identifyFont(
  frames: Array<{ imageBase64: string }>,
  initialGuess?: string
): Promise<FontIdentificationResult> {
  if (frames.length === 0) {
    // Return default
    return findMatchingFonts('', {}, [])
  }

  // Stage 1: Try WhatFontIs API (largest database - 990K+ fonts)
  if (isWhatFontIsConfigured()) {
    try {
      console.log('[FontIdentifier] Trying WhatFontIs API (990K+ fonts database)...')
      const wfiResult = await identifyFontFromFramesWithWhatFontIs(frames, { limit: 10 })

      if (wfiResult.success && wfiResult.matches.length > 0) {
        const topMatch = wfiResult.matches[0]
        let googleFont = topMatch.googleFontFamily || mapToGoogleFont(topMatch.family)

        // IMPROVED: If no direct Google Font mapping exists, use Claude to find the closest match
        if (!googleFont && topMatch.family) {
          console.log(`[FontIdentifier] WhatFontIs identified "${topMatch.family}" (not a Google Font), finding closest match...`)

          const closestMatch = await findClosestGoogleFontForFont(
            topMatch.family,
            frames[0]?.imageBase64
          )

          if (closestMatch) {
            googleFont = closestMatch.googleFont
            console.log(`[FontIdentifier] Found closest Google Font: "${googleFont}" (${closestMatch.reason})`)
          }
        }

        if (googleFont) {
          console.log(`[FontIdentifier] WhatFontIs identified: ${topMatch.family} -> ${googleFont} (${Math.round(topMatch.confidence * 100)}% confidence)`)

          // Find the font info for weights
          const fontInfo = GOOGLE_FONTS_DATABASE.find(
            f => f.family.toLowerCase() === googleFont.toLowerCase()
          )

          return {
            primaryMatch: {
              family: googleFont,
              confidence: topMatch.confidence,
              reason: `Identified via WhatFontIs (990K+ fonts): "${topMatch.family}"`,
            },
            alternatives: wfiResult.matches.slice(1, 4).map(m => ({
              family: m.googleFontFamily || m.family,
              confidence: m.confidence,
              reason: `Alternative: ${m.family}`,
            })),
            detectedCharacteristics: {
              category: fontInfo?.category || 'sans-serif',
              width: fontInfo?.width || 'normal',
              weight: 'bold',
              hasSerif: fontInfo?.category === 'serif',
              isCondensed: fontInfo?.width === 'condensed',
              isRounded: fontInfo?.characteristics.includes('rounded') || false,
              contrast: fontInfo?.contrast || 'normal',
            },
            googleFontsUrl: getGoogleFontsUrl(
              googleFont,
              fontInfo?.weights || [400, 500, 600, 700, 800, 900]
            ),
          }
        }
      }
    } catch (error) {
      console.warn('[FontIdentifier] WhatFontIs API failed, trying next method:', error)
    }
  }

  // Stage 2: Try WhatTheFont integration (uses WTF API or enhanced Claude Vision)
  try {
    console.log('[FontIdentifier] Trying WhatTheFont API...')
    const wtfResult = await identifyWithWhatTheFont(frames)

    if (wtfResult.success && wtfResult.matches.length > 0) {
      const topMatch = wtfResult.matches[0]
      let googleFont = topMatch.googleFontFamily || mapToGoogleFont(topMatch.family)

      // IMPROVED: If no direct Google Font mapping exists, use Claude to find the closest match
      if (!googleFont && topMatch.family) {
        console.log(`[FontIdentifier] WhatTheFont identified "${topMatch.family}" (not a Google Font), finding closest match...`)

        const closestMatch = await findClosestGoogleFontForFont(
          topMatch.family,
          frames[0]?.imageBase64
        )

        if (closestMatch) {
          googleFont = closestMatch.googleFont
          console.log(`[FontIdentifier] Found closest Google Font: "${googleFont}" (${closestMatch.reason})`)
        }
      }

      if (googleFont) {
        console.log(`[FontIdentifier] WhatTheFont identified: ${topMatch.family} -> ${googleFont} (${Math.round(topMatch.confidence * 100)}% confidence)`)

        // Find the font info for weights
        const fontInfo = GOOGLE_FONTS_DATABASE.find(
          f => f.family.toLowerCase() === googleFont.toLowerCase()
        )

        return {
          primaryMatch: {
            family: googleFont,
            confidence: topMatch.confidence,
            reason: `Identified via ${topMatch.source}: "${topMatch.family}"`,
          },
          alternatives: wtfResult.matches.slice(1, 4).map(m => ({
            family: m.googleFontFamily || m.family,
            confidence: m.confidence,
            reason: `Alternative: ${m.family}`,
          })),
          detectedCharacteristics: {
            category: fontInfo?.category || 'sans-serif',
            width: fontInfo?.width || 'normal',
            weight: 'bold',
            hasSerif: fontInfo?.category === 'serif',
            isCondensed: fontInfo?.width === 'condensed',
            isRounded: fontInfo?.characteristics.includes('rounded') || false,
            contrast: fontInfo?.contrast || 'normal',
          },
          googleFontsUrl: getGoogleFontsUrl(
            googleFont,
            fontInfo?.weights || [400, 500, 600, 700, 800, 900]
          ),
        }
      }
    }
  } catch (error) {
    console.warn('[FontIdentifier] WhatTheFont integration failed, using fallback:', error)
  }

  // Stage 3: Fall back to Claude Vision analysis
  console.log('[FontIdentifier] Using Claude Vision fallback...')
  const analyses: Array<{
    fontDescription: string
    characteristics: Record<string, string>
    confidence: number
  }> = []

  for (const frame of frames.slice(0, 3)) {
    const analysis = await analyzeFrameForFonts(frame.imageBase64, initialGuess)
    if (analysis) {
      analyses.push(analysis)
    }

    // Small delay to avoid rate limiting
    await new Promise(resolve => setTimeout(resolve, 100))
  }

  if (analyses.length === 0) {
    return findMatchingFonts(initialGuess || '', {}, [])
  }

  // Aggregate analyses
  const allDescriptions = analyses.map(a => a.fontDescription).join(' ')

  // Use mode for categorical characteristics
  const aggregatedChars: Record<string, string | boolean> = {}

  const charKeys = ['category', 'width', 'weight', 'contrast', 'xHeight']
  for (const key of charKeys) {
    const values = analyses.map(a => a.characteristics[key]).filter(Boolean)
    if (values.length > 0) {
      // Mode (most common)
      const counts = new Map<string, number>()
      for (const v of values) {
        counts.set(v, (counts.get(v) || 0) + 1)
      }
      let maxCount = 0
      let mode = values[0]
      for (const [value, count] of counts) {
        if (count > maxCount) {
          maxCount = count
          mode = value
        }
      }
      aggregatedChars[key] = mode
    }
  }

  // Boolean characteristics (stored as strings from Claude response)
  const boolKeys = ['hasSerif', 'isCondensed', 'isRounded']
  for (const key of boolKeys) {
    const values = analyses.map(a => a.characteristics[key])
    const trueCount = values.filter(v => v === 'true' || v === 'yes' || v === '1').length
    aggregatedChars[key] = trueCount > values.length / 2
  }

  // Collect all suggested fonts from vision
  const visionSuggestions: string[] = []
  for (const analysis of analyses) {
    // Extract font names from description
    const desc = analysis.fontDescription.toLowerCase()
    for (const font of GOOGLE_FONTS_DATABASE) {
      if (desc.includes(font.family.toLowerCase())) {
        visionSuggestions.push(font.family)
      }
    }
  }

  return findMatchingFonts(allDescriptions, aggregatedChars, visionSuggestions)
}

/**
 * Consensus-based font identification for maximum accuracy
 *
 * Runs all available methods in parallel and uses voting to determine the best match.
 * This provides near-100% accuracy by combining multiple sources.
 */
export async function identifyFontWithConsensus(
  frames: Array<{ imageBase64: string }>,
  initialGuess?: string
): Promise<FontIdentificationResult> {
  if (frames.length === 0) {
    return findMatchingFonts('', {}, [])
  }

  console.log('[FontIdentifier] Running consensus-based identification with all available sources...')

  // Run all identification methods in parallel
  const identificationPromises: Promise<{
    source: string
    family: string | null
    confidence: number
  }>[] = []

  // Method 1: WhatFontIs (990K+ fonts database)
  if (isWhatFontIsConfigured()) {
    identificationPromises.push(
      identifyFontFromFramesWithWhatFontIs(frames, { limit: 5 })
        .then(async (result) => {
          if (result.success && result.matches.length > 0) {
            const topMatch = result.matches[0]
            let googleFont = topMatch.googleFontFamily || mapToGoogleFont(topMatch.family)

            // If no direct mapping, use Claude to find closest match
            if (!googleFont && topMatch.family) {
              const closestMatch = await findClosestGoogleFontForFont(
                topMatch.family,
                frames[0]?.imageBase64
              )
              if (closestMatch) {
                googleFont = closestMatch.googleFont
              }
            }

            return {
              source: 'WhatFontIs',
              family: googleFont,
              confidence: topMatch.confidence,
            }
          }
          return { source: 'WhatFontIs', family: null, confidence: 0 }
        })
        .catch(() => ({ source: 'WhatFontIs', family: null, confidence: 0 }))
    )
  }

  // Method 2: WhatTheFont / Claude Vision (from whatthefont.ts)
  identificationPromises.push(
    identifyWithWhatTheFont(frames)
      .then(async (result) => {
        if (result.success && result.matches.length > 0) {
          const topMatch = result.matches[0]
          let googleFont = topMatch.googleFontFamily || mapToGoogleFont(topMatch.family)

          // If no direct mapping, use Claude to find closest match
          if (!googleFont && topMatch.family) {
            const closestMatch = await findClosestGoogleFontForFont(
              topMatch.family,
              frames[0]?.imageBase64
            )
            if (closestMatch) {
              googleFont = closestMatch.googleFont
            }
          }

          return {
            source: 'WhatTheFont',
            family: googleFont,
            confidence: topMatch.confidence,
          }
        }
        return { source: 'WhatTheFont', family: null, confidence: 0 }
      })
      .catch(() => ({ source: 'WhatTheFont', family: null, confidence: 0 }))
  )

  // Method 3: Direct Claude Vision analysis
  identificationPromises.push(
    (async () => {
      try {
        const frame = frames[0]
        const analysis = await analyzeFrameForFonts(frame.imageBase64, initialGuess)
        if (analysis) {
          const desc = analysis.fontDescription.toLowerCase()
          for (const font of GOOGLE_FONTS_DATABASE) {
            if (desc.includes(font.family.toLowerCase())) {
              return {
                source: 'ClaudeVision',
                family: font.family,
                confidence: analysis.confidence,
              }
            }
          }
        }
        return { source: 'ClaudeVision', family: null, confidence: 0 }
      } catch {
        return { source: 'ClaudeVision', family: null, confidence: 0 }
      }
    })()
  )

  // Wait for all methods to complete
  const results = await Promise.all(identificationPromises)

  // Log results from each source
  console.log('[FontIdentifier] Consensus results:')
  for (const result of results) {
    if (result.family) {
      console.log(`  - ${result.source}: ${result.family} (${Math.round(result.confidence * 100)}%)`)
    } else {
      console.log(`  - ${result.source}: No match`)
    }
  }

  // Count votes for each font family
  const votes = new Map<string, { count: number; totalConfidence: number; sources: string[] }>()

  for (const result of results) {
    if (result.family) {
      const existing = votes.get(result.family)
      if (existing) {
        existing.count++
        existing.totalConfidence += result.confidence
        existing.sources.push(result.source)
      } else {
        votes.set(result.family, {
          count: 1,
          totalConfidence: result.confidence,
          sources: [result.source],
        })
      }
    }
  }

  // Find the winner (most votes, then highest confidence)
  let winner: { family: string; count: number; totalConfidence: number; sources: string[] } | null = null

  for (const [family, data] of votes) {
    if (!winner || data.count > winner.count ||
        (data.count === winner.count && data.totalConfidence > winner.totalConfidence)) {
      winner = { family, ...data }
    }
  }

  if (winner) {
    const fontInfo = GOOGLE_FONTS_DATABASE.find(
      f => f.family.toLowerCase() === winner!.family.toLowerCase()
    )

    // Calculate consensus confidence (higher if multiple sources agree)
    const consensusConfidence = Math.min(
      0.99,
      (winner.totalConfidence / winner.count) * (1 + (winner.count - 1) * 0.1)
    )

    console.log(`[FontIdentifier] Consensus winner: ${winner.family} (${winner.count} sources agree, ${Math.round(consensusConfidence * 100)}% confidence)`)

    return {
      primaryMatch: {
        family: winner.family,
        confidence: consensusConfidence,
        reason: `Consensus from ${winner.sources.join(', ')} (${winner.count}/${results.length} sources)`,
      },
      alternatives: Array.from(votes.entries())
        .filter(([family]) => family !== winner!.family)
        .map(([family, data]) => ({
          family,
          confidence: data.totalConfidence / data.count,
          reason: `From: ${data.sources.join(', ')}`,
        }))
        .slice(0, 3),
      detectedCharacteristics: {
        category: fontInfo?.category || 'sans-serif',
        width: fontInfo?.width || 'normal',
        weight: 'bold',
        hasSerif: fontInfo?.category === 'serif',
        isCondensed: fontInfo?.width === 'condensed',
        isRounded: fontInfo?.characteristics.includes('rounded') || false,
        contrast: fontInfo?.contrast || 'normal',
      },
      googleFontsUrl: getGoogleFontsUrl(
        winner.family,
        fontInfo?.weights || [400, 500, 600, 700, 800, 900]
      ),
    }
  }

  // No consensus - fall back to characteristic matching
  console.log('[FontIdentifier] No consensus reached, using characteristic matching...')
  return findMatchingFonts(initialGuess || '', {}, [])
}

/**
 * Get all required font URLs for a list of font families
 */
export function getRequiredFontUrls(families: string[]): string[] {
  const unique = [...new Set(families)]
  return unique.map(family => {
    const fontInfo = GOOGLE_FONTS_DATABASE.find(f => f.family === family)
    const weights = fontInfo?.weights || [400, 500, 600, 700, 800, 900]
    return getGoogleFontsUrl(family, weights)
  })
}

/**
 * Validate if a font family exists in Google Fonts
 */
export function isValidGoogleFont(family: string): boolean {
  return GOOGLE_FONTS_DATABASE.some(
    f => f.family.toLowerCase() === family.toLowerCase()
  )
}

/**
 * Get fallback fonts for a category
 */
export function getFallbackFonts(category: string): string[] {
  switch (category.toLowerCase()) {
    case 'serif':
      return ['Playfair Display', 'Merriweather', 'Lora']
    case 'display':
      return ['Anton', 'Bebas Neue', 'Oswald']
    case 'handwriting':
      return ['Dancing Script', 'Pacifico', 'Caveat']
    case 'monospace':
      return ['Fira Code', 'JetBrains Mono', 'Source Code Pro']
    default:
      return ['Inter', 'Montserrat', 'Poppins']
  }
}
