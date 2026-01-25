/**
 * Caption Style Extractor
 *
 * Uses Claude Vision API to analyze video frames and extract caption styling information.
 * This includes font characteristics, colors, positioning, and animation hints.
 *
 * Supports two types of text styles:
 * 1. Word-by-word captions - traditional subtitles synced to speech
 * 2. Title overlays - layered thematic text like "PART TIME CREATOR"
 */

import { createMessageWithRetry } from '@/server/integrations/anthropic'
import type {
  ExtendedCaptionStyle,
  CaptionAnimationType,
  TextShadow,
  TitleOverlayStyle,
  TitleTextLayer,
  CombinedTextStyle,
  TextStyleType,
} from '@/shared/types/style'
import { DEFAULT_EXTENDED_CAPTION_STYLE, DEFAULT_TITLE_OVERLAY } from '@/shared/types/style'
import { base64ToDataUrl, type ExtractedFrame } from './frameExtractor'
import { GOOGLE_FONTS_DATABASE, type GoogleFontInfo } from './typography/fontIdentifier'
import {
  measureTextPrecision,
  aggregatePrecisionMeasurements,
  type PrecisionTextMeasurement
} from './precisionTextMeasurement'
import {
  measureTextTruePrecision,
  aggregateTruePrecisionMeasurements,
  type TruePrecisionMeasurement,
} from './truePrecisionMeasurement'
import {
  extractAnimationKeyframes,
  type ExtractedAnimation,
} from './animationExtractor'
import { detectVideoResolution, type VideoResolution } from './videoResolutionDetector'

/**
 * Raw caption analysis result from Claude Vision
 * UPDATED: Now uses precise measurements instead of categories
 */
interface CaptionAnalysisRaw {
  hasCaption: boolean
  fontFamily?: string
  // PRECISE measurements
  fontSizePercent?: number      // Font size as % of video height (e.g., 5 = 5% of height)
  fontWeight?: number           // Actual CSS weight: 400, 500, 600, 700, 800, 900
  fontStyle?: 'normal' | 'italic' | 'oblique'  // Font style (italic detection)
  textColor?: string
  hasStroke?: boolean
  strokeColor?: string
  strokeWidth?: number          // Stroke width in pixels (1-5 typically)
  hasBackground?: boolean
  backgroundColor?: string
  backgroundOpacity?: number    // 0-1
  // PRECISE position as percentages
  positionX?: number            // X position as % from left (0-100, 50 = centered)
  positionY?: number            // Y position as % from top (0-100, 85 = near bottom)
  position?: 'top' | 'center' | 'bottom'  // Fallback category
  textAlign?: 'left' | 'center' | 'right'  // Text alignment
  animation?: string
  highlightColor?: string
  textTransform?: 'none' | 'uppercase' | 'lowercase'
  textDecoration?: 'none' | 'underline' | 'line-through' | 'underline line-through'  // NEW: Text decoration
  hasShadow?: boolean
  shadowOffsetX?: number        // Shadow offset X in pixels
  shadowOffsetY?: number        // Shadow offset Y in pixels
  shadowBlur?: number           // Shadow blur radius in pixels
  shadowColor?: string          // Shadow color
  letterSpacing?: 'normal' | 'wide' | 'tight' | number  // Can be descriptive or em value
  lineHeight?: number           // Line height multiplier (e.g., 1.2)
  behindSubject?: boolean
}

/**
 * Analyze a single frame for caption styling
 */
async function analyzeFrameForCaptions(
  frameBase64: string
): Promise<CaptionAnalysisRaw | null> {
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
                data: frameBase64,
              },
            },
            {
              type: 'text',
              text: `You are a professional typography and visual analysis expert. Analyze the caption/text styling in this video frame with EXTREME PRECISION. Extract EXACT measurements.

=== CRITICAL - FONT IDENTIFICATION ===
You MUST identify the EXACT Google Font being used. NEVER describe it, NAME IT!
Look at these distinctive characteristics:
- The shape of 'a' (single-story vs double-story)
- The shape of 'g' (open vs closed loop)
- Terminal styles (rounded, flat, angled)
- X-height and ascender proportions
- Character width (condensed, normal, extended)
- Stroke contrast (uniform vs variable thickness)

REFERENCE - Common fonts in social media videos:
SANS-SERIF:
- Montserrat: Geometric, round letters, even stroke weight, wide characters
- Inter: Clean, high x-height, slightly rounded, tech look
- Poppins: Geometric, rounded terminals, circular 'o'
- Roboto: Mechanical yet friendly, slightly condensed
- Oswald: Tall, condensed, flat terminals
- Bebas Neue: Very condensed, UPPERCASE ONLY, bold impact
- Anton: Extra bold, thick strokes, tight kerning, impact-style
- Raleway: Elegant, thin to bold range, distinctive 'W'
- Nunito: Rounded terminals, soft, friendly
- Work Sans: Geometric, even stroke, modern
- DM Sans: Geometric, low contrast, modern
- Space Grotesk: Monospace-inspired, tech, modern

DISPLAY:
- Bangers: Comic book style, irregular, fun
- Permanent Marker: Hand-drawn marker look
- Righteous: Retro, rounded 70s style
- Archivo Black: Ultra bold, wide

SERIF:
- Playfair Display: High contrast, elegant, thin serifs
- Merriweather: Readable, sturdy serifs
- Cinzel: Roman capitals, elegant

=== CRITICAL - PRECISE POSITION MEASUREMENT ===
Measure the EXACT position of the text center point:
- positionX: Horizontal position as percentage from LEFT edge (0-100). 50 = perfectly centered.
- positionY: Vertical position as percentage from TOP edge (0-100). 
  - 10-15 = top area
  - 45-55 = center area  
  - 80-90 = bottom area (most common for subtitles)
Estimate these values by looking at where the TEXT CENTER is relative to the frame dimensions.

=== CRITICAL - PRECISE FONT SIZE ===
Estimate fontSizePercent as the text height relative to video height:
- 2-3% = small text (about 20px on 720p)
- 4-5% = medium text (about 35px on 720p)
- 6-8% = large text (about 55px on 720p)
- 9%+ = extra large/title text (65px+ on 720p)

=== CRITICAL - PRECISE FONT WEIGHT ===
fontWeight must be a NUMBER:
- 400 = Regular/Normal
- 500 = Medium
- 600 = Semi-Bold
- 700 = Bold (most common for captions)
- 800 = Extra Bold
- 900 = Black/Heavy

=== CRITICAL - FONT STYLE (ITALIC) ===
Detect if text is italic or oblique:
- fontStyle: "normal" = upright text (most common)
- fontStyle: "italic" = slanted text designed to be italic (characters lean right, different letter shapes like 'a')
- fontStyle: "oblique" = mechanically slanted text (same letter shapes, just tilted)
Look at character slant - italic text leans to the right typically 10-15 degrees.

=== CRITICAL - TEXT ALIGNMENT ===
Detect how text is aligned within its container:
- textAlign: "center" = text is centered horizontally (most common for captions)
- textAlign: "left" = text is left-aligned (starts from left margin)
- textAlign: "right" = text is right-aligned (ends at right margin)
Look at multiple lines if visible, or margin distances from frame edges.

=== CRITICAL - LINE HEIGHT ===
If multiple lines of text are visible, estimate the line height:
- lineHeight: multiplier relative to font size (e.g., 1.2 = 120% of font size)
- 1.0-1.2 = tight line spacing
- 1.3-1.5 = normal line spacing
- 1.6-2.0 = loose line spacing
Default to 1.2 if single line or uncertain.

=== CRITICAL - BACKGROUND DETECTION ===
- hasBackground = true ONLY if you see an actual colored box/pill/rectangle BEHIND the text
- Text with shadow or stroke DOES NOT have a background - these are different effects
- Text floating directly on video content has NO background
- Default is hasBackground: false and backgroundColor: null

=== CRITICAL - STROKE/OUTLINE DETECTION ===
If text has a visible outline/stroke around letters:
- hasStroke: true
- strokeColor: the outline color (usually black or dark color)
- strokeWidth: estimate in pixels (1-2 = thin, 2-3 = medium, 3-5 = thick)

=== CRITICAL - SHADOW DETECTION ===
If text has a drop shadow:
- hasShadow: true
- shadowOffsetX: horizontal offset in pixels (positive = right)
- shadowOffsetY: vertical offset in pixels (positive = down)
- shadowBlur: blur radius in pixels (0 = sharp, 5-10 = soft)
- shadowColor: shadow color with opacity (e.g., "rgba(0,0,0,0.8)")

=== CRITICAL - TEXT DECORATION ===
Detect if text has decorative lines:
- textDecoration: "none" = no decoration (most common)
- textDecoration: "underline" = line under the text
- textDecoration: "line-through" = strikethrough line through middle of text
- textDecoration: "underline line-through" = both underline and strikethrough
Look for horizontal lines that are part of the text styling (not stroke/outline).

Return JSON only (no markdown):
{
  "hasCaption": boolean,
  "fontFamily": "EXACT Google Font name. NEVER describe it!",
  "fontSizePercent": number (2-15, text height as % of video height),
  "fontWeight": number (400|500|600|700|800|900),
  "fontStyle": "normal|italic|oblique" (NEW: detect slanted text),
  "textColor": "#hexcolor",
  "hasStroke": boolean,
  "strokeColor": "#hexcolor or null",
  "strokeWidth": number (1-5) or null,
  "hasBackground": boolean (DEFAULT FALSE),
  "backgroundColor": "rgba() or null",
  "backgroundOpacity": number (0-1) or null,
  "positionX": number (0-100, horizontal center position %),
  "positionY": number (0-100, vertical center position %),
  "position": "top|center|bottom" (fallback category),
  "textAlign": "left|center|right" (NEW: text alignment),
  "animation": "none|highlight|pop|fade",
  "highlightColor": "#hexcolor or null",
  "textTransform": "none|uppercase|lowercase",
  "textDecoration": "none|underline|line-through|underline line-through" (NEW: text decoration),
  "hasShadow": boolean,
  "shadowOffsetX": number or null,
  "shadowOffsetY": number or null,
  "shadowBlur": number or null,
  "shadowColor": "rgba() or null",
  "letterSpacing": number (in em units, e.g., 0.05 for tight, 0.1 for normal, 0.2 for wide),
  "lineHeight": number (line height multiplier, e.g., 1.2),
  "behindSubject": boolean
}

If no captions/text visible: { "hasCaption": false }

Return ONLY the JSON object.`,
            },
          ],
        },
      ],
    })

    // Parse response
    const content = response.content[0]
    if (content.type !== 'text') {
      return null
    }

    // Extract JSON from response (handle potential markdown wrapping)
    let jsonStr = content.text.trim()

    // Remove markdown code blocks if present
    if (jsonStr.startsWith('```')) {
      jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
    }

    // Try to extract JSON object if Claude added explanation text
    if (!jsonStr.startsWith('{')) {
      const jsonMatch = jsonStr.match(/\{[\s\S]*\}/)
      if (jsonMatch) {
        jsonStr = jsonMatch[0]
      }
    }

    try {
      const parsed = JSON.parse(jsonStr) as CaptionAnalysisRaw
      return parsed
    } catch (parseError) {
      console.warn('Failed to parse caption analysis JSON:', parseError)
      return null
    }
  } catch (error) {
    console.error('Caption analysis error:', error)
    return null
  }
}

/**
 * Map font size from percentage of video height to pixel value
 * TRUE PRECISION MODE: NO clamping - exact values preserved
 * UPDATED: Now uses precise percentage value instead of categories
 */
function mapFontSize(fontSizePercent?: number, fallbackEstimate?: string, sourceHeight?: number): number {
  // If we have a precise percentage, use it
  if (typeof fontSizePercent === 'number' && fontSizePercent > 0) {
    // Convert percentage to pixels using actual source height (or 720p fallback)
    const referenceHeight = sourceHeight || 720
    const pixels = referenceHeight * fontSizePercent / 100
    // TRUE PRECISION: NO clamping - return exact calculated value
    return pixels
  }
  
  // Fallback to category-based mapping for backward compatibility
  switch (fallbackEstimate) {
    case 'small': return 18
    case 'medium': return 24
    case 'large': return 36
    case 'xlarge': return 48
    default: return 28 // Slightly larger default
  }
}

/**
 * Map font weight to CSS value
 * UPDATED: Now accepts numeric weight directly
 * TRUE PRECISION: Preserves exact weight values when truePrecision=true
 * 
 * @param weight - The font weight (number 1-1000 or string like 'bold')
 * @param truePrecision - If true, preserves exact numeric values without rounding
 */
function mapFontWeight(weight?: number | string, truePrecision: boolean = true): number {
  // If it's already a number
  if (typeof weight === 'number') {
    // TRUE PRECISION: Preserve exact weight value (CSS supports any value 1-1000)
    if (truePrecision) {
      // Ensure it's within valid CSS range but don't round to nearest 100
      return Math.max(1, Math.min(1000, weight))
    }
    
    // Legacy mode: Clamp to valid CSS font-weight values for backwards compatibility
    const validWeights = [100, 200, 300, 400, 500, 600, 700, 800, 900]
    const closest = validWeights.reduce((prev, curr) => 
      Math.abs(curr - weight) < Math.abs(prev - weight) ? curr : prev
    )
    return closest
  }
  
  // Fallback string mapping for backward compatibility
  switch (weight) {
    case 'thin': return 100
    case 'extralight': return 200
    case 'light': return 300
    case 'normal': return 400
    case 'medium': return 500
    case 'semibold': return 600
    case 'bold': return 700
    case 'extrabold': return 800
    case 'black': return 900
    case 'heavy': return 900
    default: return 700
  }
}

/**
 * Map letter spacing value to em units
 */
function mapLetterSpacing(spacing?: number | string): number {
  if (typeof spacing === 'number') {
    return spacing // Already in em units
  }
  switch (spacing) {
    case 'tight': return -0.02
    case 'normal': return 0
    case 'wide': return 0.1
    default: return 0
  }
}

/**
 * Map position percentage to position category for fallback
 */
function getPositionCategory(positionY?: number): 'top' | 'center' | 'bottom' {
  if (typeof positionY !== 'number') return 'bottom'
  if (positionY < 30) return 'top'
  if (positionY < 65) return 'center'
  return 'bottom'
}

/**
 * Google Fonts mapping - common fonts used in social media videos
 * Maps detected font characteristics to actual Google Fonts
 */
const GOOGLE_FONTS_MAP: Record<string, { family: string; weights: number[] }> = {
  // Sans-serif fonts
  'inter': { family: 'Inter', weights: [400, 500, 600, 700, 800, 900] },
  'montserrat': { family: 'Montserrat', weights: [400, 500, 600, 700, 800, 900] },
  'poppins': { family: 'Poppins', weights: [400, 500, 600, 700, 800, 900] },
  'roboto': { family: 'Roboto', weights: [400, 500, 700, 900] },
  'oswald': { family: 'Oswald', weights: [400, 500, 600, 700] },
  'bebas neue': { family: 'Bebas Neue', weights: [400] },
  'bebas': { family: 'Bebas Neue', weights: [400] },
  'anton': { family: 'Anton', weights: [400] },
  'impact': { family: 'Anton', weights: [400] }, // Anton is similar to Impact
  'raleway': { family: 'Raleway', weights: [400, 500, 600, 700, 800, 900] },
  'open sans': { family: 'Open Sans', weights: [400, 500, 600, 700, 800] },
  'lato': { family: 'Lato', weights: [400, 700, 900] },
  'nunito': { family: 'Nunito', weights: [400, 600, 700, 800, 900] },
  'work sans': { family: 'Work Sans', weights: [400, 500, 600, 700, 800, 900] },
  'dm sans': { family: 'DM Sans', weights: [400, 500, 700] },
  'space grotesk': { family: 'Space Grotesk', weights: [400, 500, 600, 700] },
  'barlow': { family: 'Barlow', weights: [400, 500, 600, 700, 800, 900] },
  'barlow condensed': { family: 'Barlow Condensed', weights: [400, 500, 600, 700, 800] },

  // Serif fonts
  'playfair display': { family: 'Playfair Display', weights: [400, 500, 600, 700, 800, 900] },
  'playfair': { family: 'Playfair Display', weights: [400, 500, 600, 700, 800, 900] },
  'merriweather': { family: 'Merriweather', weights: [400, 700, 900] },
  'lora': { family: 'Lora', weights: [400, 500, 600, 700] },
  'libre baskerville': { family: 'Libre Baskerville', weights: [400, 700] },
  'source serif': { family: 'Source Serif Pro', weights: [400, 600, 700, 900] },
  'cormorant': { family: 'Cormorant Garamond', weights: [400, 500, 600, 700] },
  'cinzel': { family: 'Cinzel', weights: [400, 500, 600, 700, 800, 900] },
  'bodoni': { family: 'Bodoni Moda', weights: [400, 500, 600, 700, 800, 900] },
  'abril fatface': { family: 'Abril Fatface', weights: [400] },

  // Display/decorative fonts
  'bangers': { family: 'Bangers', weights: [400] },
  'permanent marker': { family: 'Permanent Marker', weights: [400] },
  'black ops one': { family: 'Black Ops One', weights: [400] },
  'titan one': { family: 'Titan One', weights: [400] },
  'bungee': { family: 'Bungee', weights: [400] },
  'righteous': { family: 'Righteous', weights: [400] },
  'archivo black': { family: 'Archivo Black', weights: [400] },
  'rubik': { family: 'Rubik', weights: [400, 500, 600, 700, 800, 900] },

  // Condensed/narrow fonts (common in titles)
  'league gothic': { family: 'League Gothic', weights: [400] },
  'fjalla one': { family: 'Fjalla One', weights: [400] },
  'staatliches': { family: 'Staatliches', weights: [400] },
}

/**
 * Map font family estimate to exact Google Font
 * Uses the comprehensive GOOGLE_FONTS_DATABASE for accurate matching.
 * CRITICAL: Preserves the exact detected font name when possible - NEVER maps to a generic preset.
 */
function mapFontFamily(estimate?: string): string {
  if (!estimate) return 'Inter'

  const normalized = estimate.toLowerCase().trim()
  
  // Remove common suffixes like "Bold", "Regular", "Black" for matching
  const cleanedNormalized = normalized
    .replace(/\s*(bold|regular|medium|light|black|heavy|extra|semi|thin|italic)\s*/gi, ' ')
    .trim()
    .replace(/\s+/g, ' ')

  // PRIORITY 1: Exact match in comprehensive Google Fonts database
  for (const font of GOOGLE_FONTS_DATABASE) {
    const familyLower = font.family.toLowerCase()
    // Exact match (highest priority)
    if (normalized === familyLower || cleanedNormalized === familyLower) {
      return font.family
    }
  }

  // PRIORITY 2: Partial match - detected font contains the Google Font name
  for (const font of GOOGLE_FONTS_DATABASE) {
    const familyLower = font.family.toLowerCase()
    // The detected font name contains this Google Font (e.g., "Bebas Neue Bold" -> "Bebas Neue")
    if (normalized.includes(familyLower) || cleanedNormalized.includes(familyLower)) {
      return font.family
    }
  }

  // PRIORITY 3: Check legacy GOOGLE_FONTS_MAP for additional mappings
  for (const [key, font] of Object.entries(GOOGLE_FONTS_MAP)) {
    if (normalized.includes(key) || cleanedNormalized.includes(key)) {
      return font.family
    }
  }

  // PRIORITY 4: If the estimate looks like a valid font name (has capital letters, not a description),
  // return it as-is with proper casing. This preserves fonts we might not have in our database.
  const hasProperFontName = /^[A-Z][a-zA-Z]+(\s+[A-Z][a-zA-Z]+)*$/.test(estimate.trim())
  if (hasProperFontName) {
    // Return the original estimate with proper casing - it might be a valid font
    return estimate.trim()
  }

  // PRIORITY 5: Match by font characteristics ONLY as last resort
  // Condensed fonts
  if (normalized.includes('condensed') || normalized.includes('narrow') || normalized.includes('compressed')) {
    if (normalized.includes('bebas')) return 'Bebas Neue'
    if (normalized.includes('barlow')) return 'Barlow Condensed'
    if (normalized.includes('roboto')) return 'Roboto Condensed'
    return 'Oswald'
  }

  // Serif fonts
  if (normalized.includes('serif') && !normalized.includes('sans')) {
    if (normalized.includes('playfair')) return 'Playfair Display'
    if (normalized.includes('bodoni') || normalized.includes('didone')) return 'Bodoni Moda'
    if (normalized.includes('merriweather')) return 'Merriweather'
    if (normalized.includes('lora')) return 'Lora'
    return 'Playfair Display'
  }

  // Display/Impact fonts - be specific
  if (normalized.includes('impact')) return 'Anton'
  if (normalized.includes('marker')) return 'Permanent Marker'
  if (normalized.includes('comic') || normalized.includes('bangers')) return 'Bangers'

  // Default to Inter ONLY when we truly can't identify the font
  console.log(`[captionExtractor] Could not identify font: "${estimate}", falling back to Inter`)
  return 'Inter'
}

/**
 * Get Google Fonts URL for loading a specific font
 */
export function getGoogleFontUrl(fontFamily: string, weights: number[] = [400, 700, 900]): string {
  const encodedFamily = encodeURIComponent(fontFamily)
  const weightString = weights.join(';')
  return `https://fonts.googleapis.com/css2?family=${encodedFamily}:wght@${weightString}&display=swap`
}

/**
 * Get all required Google Font URLs for a style profile
 */
export function getRequiredFontUrls(fontFamilies: string[]): string[] {
  const uniqueFonts = [...new Set(fontFamilies)]
  return uniqueFonts.map(family => {
    const fontInfo = Object.values(GOOGLE_FONTS_MAP).find(f => f.family === family)
    const weights = fontInfo?.weights || [400, 700, 900]
    return getGoogleFontUrl(family, weights)
  })
}

/**
 * Map animation guess to our animation type
 */
function mapAnimation(guess?: string): CaptionAnimationType {
  if (!guess) return 'none'

  const normalized = guess.toLowerCase()

  if (normalized.includes('pop') || normalized.includes('bounce')) return 'pop'
  if (normalized.includes('highlight') || normalized.includes('emphasis')) return 'highlight'
  if (normalized.includes('fade')) return 'fade'
  if (normalized.includes('type') || normalized.includes('writer')) return 'typewriter'
  if (normalized.includes('slide')) return 'slide'

  return 'none'
}

// mapLetterSpacing is defined earlier in the file with support for both numeric and string values

/**
 * Convert raw analysis to ExtendedCaptionStyle
 *
 * IMPORTANT: Only sets backgroundColor if explicitly detected with a color value.
 * Default is always 'transparent' - no fake backgrounds added.
 * 
 * PRECISION MODE: When precision measurements are provided, use them directly
 * without clamping to achieve 1:1 accuracy.
 */
function rawToExtendedStyle(
  raw: CaptionAnalysisRaw, 
  precision?: PrecisionTextMeasurement,
  resolution?: VideoResolution
): ExtendedCaptionStyle {
  // Only use background color if explicitly detected AND has a valid color
  // Never default to a black background - that ruins transparent caption styles
  let backgroundColor = 'transparent'
  if (raw.hasBackground && raw.backgroundColor) {
    // Validate that it's actually a color value, not null/undefined
    const bg = raw.backgroundColor.trim()
    if (bg && bg !== 'null' && bg !== 'undefined' && bg !== 'none' && bg !== 'transparent') {
      backgroundColor = bg
    }
  }

  // Build shadow from precise values if available
  let shadow: TextShadow | null = null
  if (raw.hasShadow || precision?.shadow?.detected) {
    if (precision?.shadow?.detected) {
      // Use precision measurements directly - no clamping
      shadow = {
        offsetX: precision.shadow.offsetXPixels,
        offsetY: precision.shadow.offsetYPixels,
        blur: precision.shadow.blurRadiusPixels,
        color: precision.shadow.color,
      }
    } else {
      shadow = {
        offsetX: raw.shadowOffsetX ?? 2,
        offsetY: raw.shadowOffsetY ?? 2,
        blur: raw.shadowBlur ?? 4,
        color: raw.shadowColor || 'rgba(0,0,0,0.5)',
      }
    }
  }

  // Use precision position if available, otherwise use Claude's estimate
  let positionX: number | undefined
  let positionY: number | undefined
  
  if (precision?.positionPercent) {
    // Use precision measurements - already in percentage form
    positionX = precision.positionPercent.x
    positionY = precision.positionPercent.y
  } else {
    positionX = raw.positionX
    positionY = raw.positionY
  }

  // Determine position category from Y position (minimal clamping)
  const positionCategory = positionY !== undefined 
    ? getPositionCategory(positionY)
    : (raw.position || 'bottom')

  // Use precision color if available
  const textColor = precision?.colors?.primary || raw.textColor || '#ffffff'

  // Use precision stroke if available
  const hasStroke = precision?.stroke?.detected || raw.hasStroke
  const strokeWidth = precision?.stroke?.widthPixels ?? (raw.hasStroke ? (raw.strokeWidth ?? 2) : 0)
  const strokeColor = precision?.stroke?.color || (raw.hasStroke ? (raw.strokeColor || '#000000') : null)

  // Calculate font size from precision measurements
  let fontSize: number
  let fontSizePercent: number | undefined
  
  if (precision?.font?.heightPixels && precision.frameInfo?.height) {
    // Use actual measured values
    fontSizePercent = precision.font.sizePercent
    fontSize = precision.font.heightPixels
  } else {
    fontSizePercent = raw.fontSizePercent
    fontSize = mapFontSize(raw.fontSizePercent)
  }

  // Get actual video dimensions
  const sourceWidth = resolution?.width || precision?.frameInfo?.width || 1280
  const sourceHeight = resolution?.height || precision?.frameInfo?.height || 720

  // Build the style with precision data
  const style: ExtendedCaptionStyle = {
    fontFamily: mapFontFamily(raw.fontFamily),
    fontSize,
    fontWeight: mapFontWeight(raw.fontWeight, true),  // TRUE PRECISION: preserve exact weight
    fontStyle: raw.fontStyle || 'normal',
    color: textColor,
    strokeColor: hasStroke ? strokeColor : null,
    strokeWidth: hasStroke ? strokeWidth : 0,
    backgroundColor,
    position: positionCategory,
    textAlign: raw.textAlign || 'center',
    animation: mapAnimation(raw.animation),
    highlightColor: raw.highlightColor || null,
    letterSpacing: mapLetterSpacing(raw.letterSpacing),
    lineHeight: raw.lineHeight || 1.2,
    textTransform: raw.textTransform || 'none',
    textDecoration: raw.textDecoration || 'none',  // NEW: Text decoration (underline/strikethrough)
    shadow,
    behindSubject: raw.behindSubject || false,
    // Store position offsets (0-1 range) - NO clamping in precision mode
    customOffsetX: positionX !== undefined ? positionX / 100 : undefined,
    customOffsetY: positionY !== undefined ? positionY / 100 : undefined,
    // Store original font size percentage for scaling - NO clamping
    fontSizePercent,
    // Use actual detected resolution
    sourceVideoHeight: sourceHeight,
    sourceVideoWidth: sourceWidth,
    // PRECISION DATA: Store all exact measurements for 1:1 rendering
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    precision: precision ? ({
      boundingBox: precision.boundingBox ? {
        x: precision.boundingBox.x,
        y: precision.boundingBox.y,
        width: precision.boundingBox.width,
        height: precision.boundingBox.height,
        xSubPixel: precision.boundingBox.xSubPixel,
        ySubPixel: precision.boundingBox.ySubPixel,
      } : undefined,
      anchor: precision.positionPercent ? {
        x: precision.positionPercent.anchorX,
        y: precision.positionPercent.anchorY,
      } : undefined,
      font: precision.font ? {
        heightPixels: precision.font.heightPixels,
        widthPixels: precision.font.widthPixels,
        capHeight: precision.font.capHeight,
        xHeight: precision.font.xHeight,
        baseline: precision.font.baseline,
        estimatedPointSize: precision.font.estimatedPointSize,
      } : undefined,
      colors: precision.colors ? {
        primary: precision.colors.primary,
        primaryRGB: precision.colors.primaryRGB,
        samples: precision.colors.samples,
      } : undefined,
      stroke: precision.stroke?.detected ? {
        widthPixels: precision.stroke.widthPixels,
        color: precision.stroke.color,
        colorRGB: precision.stroke.colorRGB,
        type: precision.stroke.type,
      } : undefined,
      shadow: precision.shadow?.detected ? {
        offsetXPixels: precision.shadow.offsetXPixels,
        offsetYPixels: precision.shadow.offsetYPixels,
        blurRadiusPixels: precision.shadow.blurRadiusPixels,
        color: precision.shadow.color,
        colorRGBA: precision.shadow.colorRGBA,
      } : undefined,
      confidence: precision.confidence,
    } as any) : undefined,
  }

  return style
}

/**
 * Convert raw analysis to ExtendedCaptionStyle with TRUE PRECISION data
 * 
 * TRUE PRECISION MODE: When true precision measurements are available,
 * they take absolute priority. NO clamping, NO defaults are applied.
 */
function rawToExtendedStyleWithTruePrecision(
  raw: CaptionAnalysisRaw,
  truePrecision: TruePrecisionMeasurement | null,
  legacyPrecision?: PrecisionTextMeasurement,
  resolution?: VideoResolution
): ExtendedCaptionStyle {
  // Get actual video dimensions
  const sourceWidth = truePrecision?.frameInfo?.width || resolution?.width || legacyPrecision?.frameInfo?.width || 1920
  const sourceHeight = truePrecision?.frameInfo?.height || resolution?.height || legacyPrecision?.frameInfo?.height || 1080

  // Only use background color if explicitly detected AND has a valid color
  let backgroundColor = 'transparent'
  if (raw.hasBackground && raw.backgroundColor) {
    const bg = raw.backgroundColor.trim()
    if (bg && bg !== 'null' && bg !== 'undefined' && bg !== 'none' && bg !== 'transparent') {
      backgroundColor = bg
    }
  }

  // Build shadow from TRUE precision values if available
  let shadow: TextShadow | null = null
  if (truePrecision?.shadow?.detected) {
    // Use TRUE precision measurements directly - NO approximation
    shadow = {
      offsetX: truePrecision.shadow.offsetXPixels,
      offsetY: truePrecision.shadow.offsetYPixels,
      blur: truePrecision.shadow.blurRadiusPixels,
      color: truePrecision.shadow.color,
    }
  } else if (legacyPrecision?.shadow?.detected) {
    shadow = {
      offsetX: legacyPrecision.shadow.offsetXPixels,
      offsetY: legacyPrecision.shadow.offsetYPixels,
      blur: legacyPrecision.shadow.blurRadiusPixels,
      color: legacyPrecision.shadow.color,
    }
  } else if (raw.hasShadow) {
    shadow = {
      offsetX: raw.shadowOffsetX ?? 2,
      offsetY: raw.shadowOffsetY ?? 2,
      blur: raw.shadowBlur ?? 4,
      color: raw.shadowColor || 'rgba(0,0,0,0.5)',
    }
  }

  // Use TRUE precision position if available
  let positionX: number | undefined
  let positionY: number | undefined

  if (truePrecision?.positionPercent) {
    positionX = truePrecision.positionPercent.x
    positionY = truePrecision.positionPercent.y
  } else if (legacyPrecision?.positionPercent) {
    positionX = legacyPrecision.positionPercent.x
    positionY = legacyPrecision.positionPercent.y
  } else {
    positionX = raw.positionX
    positionY = raw.positionY
  }

  // Determine position category from Y position
  const positionCategory = positionY !== undefined
    ? getPositionCategory(positionY)
    : (raw.position || 'bottom')

  // Use TRUE precision color if available - NO quantization
  const textColor = truePrecision?.colors?.primary ||
    legacyPrecision?.colors?.primary ||
    raw.textColor ||
    '#ffffff'

  // Use TRUE precision stroke if available - sub-pixel precision
  const hasStroke = truePrecision?.stroke?.detected || legacyPrecision?.stroke?.detected || raw.hasStroke
  const strokeWidth = truePrecision?.stroke?.widthPixels ??
    legacyPrecision?.stroke?.widthPixels ??
    (raw.hasStroke ? (raw.strokeWidth ?? 2) : 0)
  const strokeColor = truePrecision?.stroke?.color ||
    legacyPrecision?.stroke?.color ||
    (raw.hasStroke ? (raw.strokeColor || '#000000') : null)

  // Calculate font size from TRUE precision measurements - NO clamping
  let fontSize: number
  let fontSizePercent: number | undefined

  if (truePrecision?.font?.heightPixels && truePrecision.frameInfo?.height) {
    // Use actual measured values - EXACT, no rounding
    fontSizePercent = truePrecision.font.sizePercent
    fontSize = truePrecision.font.heightPixels
  } else if (legacyPrecision?.font?.heightPixels && legacyPrecision.frameInfo?.height) {
    fontSizePercent = legacyPrecision.font.sizePercent
    fontSize = legacyPrecision.font.heightPixels
  } else {
    fontSizePercent = raw.fontSizePercent
    fontSize = mapFontSize(raw.fontSizePercent, undefined, sourceHeight)
  }

  // Use TRUE precision letter spacing if available
  const letterSpacing = truePrecision?.letterSpacing?.detected
    ? truePrecision.letterSpacing.averageEm
    : mapLetterSpacing(raw.letterSpacing)

  // Use TRUE precision font style if available, else fall back to Claude Vision
  const fontStyle = truePrecision?.font?.style || raw.fontStyle || 'normal'
  
  // Use TRUE precision text alignment if available, else fall back to Claude Vision
  const textAlign = truePrecision?.textAlign?.detected || raw.textAlign || 'center'
  
  // Use TRUE precision line height if available, else fall back to Claude Vision
  const lineHeight = truePrecision?.font?.lineHeightMultiplier || raw.lineHeight || 1.2

  // Build the style with TRUE precision data
  const style: ExtendedCaptionStyle = {
    fontFamily: mapFontFamily(raw.fontFamily),
    fontSize,
    fontWeight: mapFontWeight(raw.fontWeight, true),  // TRUE PRECISION: preserve exact weight
    fontStyle,
    color: textColor,
    strokeColor: hasStroke ? strokeColor : null,
    strokeWidth: hasStroke ? strokeWidth : 0,
    backgroundColor,
    position: positionCategory,
    textAlign,
    animation: mapAnimation(raw.animation),
    highlightColor: raw.highlightColor || null,
    letterSpacing,
    lineHeight,
    textTransform: raw.textTransform || 'none',
    textDecoration: raw.textDecoration || 'none',  // NEW: Text decoration (underline/strikethrough)
    shadow,
    behindSubject: raw.behindSubject || false,
    // Store position offsets (0-1 range) - NO clamping
    customOffsetX: positionX !== undefined ? positionX / 100 : undefined,
    customOffsetY: positionY !== undefined ? positionY / 100 : undefined,
    // Store original font size percentage for scaling - NO clamping
    fontSizePercent,
    // Use actual detected resolution
    sourceVideoHeight: sourceHeight,
    sourceVideoWidth: sourceWidth,
    // TRUE PRECISION DATA: Store ALL exact measurements for 1:1 rendering
    precision: truePrecision ? {
      boundingBox: truePrecision.boundingBox ? {
        x: truePrecision.boundingBox.x,
        y: truePrecision.boundingBox.y,
        width: truePrecision.boundingBox.width,
        height: truePrecision.boundingBox.height,
        xSubPixel: truePrecision.boundingBox.xSubPixel,
        ySubPixel: truePrecision.boundingBox.ySubPixel,
        leftEdge: truePrecision.boundingBox.leftEdge,
        rightEdge: truePrecision.boundingBox.rightEdge,
        topEdge: truePrecision.boundingBox.topEdge,
        bottomEdge: truePrecision.boundingBox.bottomEdge,
      } : undefined,
      positionPercent: truePrecision.positionPercent ? {
        x: truePrecision.positionPercent.x,
        y: truePrecision.positionPercent.y,
        leftPercent: truePrecision.positionPercent.leftPercent,
        rightPercent: truePrecision.positionPercent.rightPercent,
        topPercent: truePrecision.positionPercent.topPercent,
        bottomPercent: truePrecision.positionPercent.bottomPercent,
      } : undefined,
      anchor: truePrecision.positionPercent ? {
        x: truePrecision.positionPercent.anchorX,
        y: truePrecision.positionPercent.anchorY,
      } : undefined,
      font: truePrecision.font ? {
        heightPixels: truePrecision.font.heightPixels,
        widthPixels: truePrecision.font.widthPixels,
        sizePercent: truePrecision.font.sizePercent,
        capHeight: truePrecision.font.capHeight,
        xHeight: truePrecision.font.xHeight,
        baseline: truePrecision.font.baseline,
        ascender: truePrecision.font.ascender,
        descender: truePrecision.font.descender,
        lineHeight: truePrecision.font.lineHeight,
        lineHeightMultiplier: truePrecision.font.lineHeightMultiplier,  // NEW: Actual measured line height
        estimatedPointSize: truePrecision.font.estimatedPointSize,
        style: truePrecision.font.style,  // NEW: Detected font style (italic/oblique)
      } : undefined,
      // NEW: Text alignment from TRUE precision measurement
      textAlign: truePrecision.textAlign ? {
        detected: truePrecision.textAlign.detected,
        confidence: truePrecision.textAlign.confidence,
        leftMarginPercent: truePrecision.textAlign.leftMarginPercent,
        rightMarginPercent: truePrecision.textAlign.rightMarginPercent,
      } : undefined,
      colors: truePrecision.colors ? {
        primary: truePrecision.colors.primary,
        primaryRGB: truePrecision.colors.primaryRGB,
        primaryLAB: truePrecision.colors.primaryLAB,
        samples: truePrecision.colors.samples,
        colorVariance: truePrecision.colors.colorVariance,
      } : undefined,
      stroke: truePrecision.stroke?.detected ? {
        widthPixels: truePrecision.stroke.widthPixels,
        widthSubPixel: truePrecision.stroke.widthSubPixel,
        color: truePrecision.stroke.color,
        colorRGB: truePrecision.stroke.colorRGB,
        type: truePrecision.stroke.type,
        consistency: truePrecision.stroke.consistency,
      } : undefined,
      shadow: truePrecision.shadow?.detected ? {
        offsetXPixels: truePrecision.shadow.offsetXPixels,
        offsetYPixels: truePrecision.shadow.offsetYPixels,
        blurRadiusPixels: truePrecision.shadow.blurRadiusPixels,
        spreadPixels: truePrecision.shadow.spreadPixels,
        color: truePrecision.shadow.color,
        colorRGBA: truePrecision.shadow.colorRGBA,
        angle: truePrecision.shadow.angle,
        distance: truePrecision.shadow.distance,
      } : undefined,
      letterSpacing: truePrecision.letterSpacing?.detected ? {
        detected: true,
        averagePixels: truePrecision.letterSpacing.averagePixels,
        averageEm: truePrecision.letterSpacing.averageEm,
        variance: truePrecision.letterSpacing.variance,
      } : undefined,
      sourceFrame: truePrecision.frameInfo ? {
        width: truePrecision.frameInfo.width,
        height: truePrecision.frameInfo.height,
        aspectRatio: truePrecision.frameInfo.aspectRatio,
        timestamp: truePrecision.frameInfo.timestamp,
      } : undefined,
      confidence: truePrecision.confidence,
    } : (legacyPrecision ? {
      // Fallback to legacy precision data if true precision not available
      boundingBox: legacyPrecision.boundingBox ? {
        x: legacyPrecision.boundingBox.x,
        y: legacyPrecision.boundingBox.y,
        width: legacyPrecision.boundingBox.width,
        height: legacyPrecision.boundingBox.height,
        xSubPixel: legacyPrecision.boundingBox.xSubPixel,
        ySubPixel: legacyPrecision.boundingBox.ySubPixel,
      } : undefined,
      anchor: legacyPrecision.positionPercent ? {
        x: legacyPrecision.positionPercent.anchorX,
        y: legacyPrecision.positionPercent.anchorY,
      } : undefined,
      font: legacyPrecision.font ? {
        heightPixels: legacyPrecision.font.heightPixels,
        widthPixels: legacyPrecision.font.widthPixels,
        capHeight: legacyPrecision.font.capHeight,
        xHeight: legacyPrecision.font.xHeight,
        baseline: legacyPrecision.font.baseline,
        estimatedPointSize: legacyPrecision.font.estimatedPointSize,
      } : undefined,
      colors: legacyPrecision.colors ? {
        primary: legacyPrecision.colors.primary,
        primaryRGB: legacyPrecision.colors.primaryRGB,
        samples: legacyPrecision.colors.samples?.map(s => ({
          hex: s,
          rgb: { r: 0, g: 0, b: 0 },
          count: 0,
          percentage: 0,
        })),
      } : undefined,
      stroke: legacyPrecision.stroke?.detected ? {
        widthPixels: legacyPrecision.stroke.widthPixels,
        color: legacyPrecision.stroke.color,
        colorRGB: legacyPrecision.stroke.colorRGB,
        type: legacyPrecision.stroke.type,
      } : undefined,
      shadow: legacyPrecision.shadow?.detected ? {
        offsetXPixels: legacyPrecision.shadow.offsetXPixels,
        offsetYPixels: legacyPrecision.shadow.offsetYPixels,
        blurRadiusPixels: legacyPrecision.shadow.blurRadiusPixels,
        color: legacyPrecision.shadow.color,
        colorRGBA: legacyPrecision.shadow.colorRGBA,
      } : undefined,
      confidence: legacyPrecision.confidence,
    } : undefined),
  }

  return style
}

/**
 * Aggregate multiple caption analyses into a single style
 * Uses mode (most common value) for categorical properties
 * Uses median for numerical properties (more robust than average)
 * UPDATED: Now aggregates precise measurements
 */
function aggregateAnalyses(analyses: CaptionAnalysisRaw[]): ExtendedCaptionStyle {
  if (analyses.length === 0) {
    return { ...DEFAULT_EXTENDED_CAPTION_STYLE } as unknown as ExtendedCaptionStyle
  }

  if (analyses.length === 1) {
    return rawToExtendedStyle(analyses[0])
  }

  // Helper to get median of number array
  const median = (arr: number[]): number => {
    if (arr.length === 0) return 0
    const sorted = [...arr].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  }

  // Aggregate categorical values (use mode)
  const fontFamilies = analyses.map(a => a.fontFamily).filter(Boolean)
  const positions = analyses.map(a => a.position).filter(Boolean)
  const animations = analyses.map(a => a.animation).filter(Boolean)
  const textTransforms = analyses.map(a => a.textTransform).filter(Boolean)
  // Aggregate fontStyle, textAlign, lineHeight, textDecoration
  const fontStyles = analyses.map(a => a.fontStyle).filter(Boolean) as ('normal' | 'italic' | 'oblique')[]
  const textAligns = analyses.map(a => a.textAlign).filter(Boolean) as ('left' | 'center' | 'right')[]
  const textDecorations = analyses.map(a => a.textDecoration).filter(Boolean) as ('none' | 'underline' | 'line-through' | 'underline line-through')[]
  const lineHeights = analyses.map(a => a.lineHeight).filter((v): v is number => typeof v === 'number' && v > 0)

  // Aggregate PRECISE numerical values (use median for robustness)
  const fontSizePercents = analyses.map(a => a.fontSizePercent).filter((v): v is number => typeof v === 'number' && v > 0)
  const fontWeights = analyses.map(a => a.fontWeight).filter((v): v is number => typeof v === 'number' && v > 0)
  const positionXs = analyses.map(a => a.positionX).filter((v): v is number => typeof v === 'number')
  const positionYs = analyses.map(a => a.positionY).filter((v): v is number => typeof v === 'number')
  const strokeWidths = analyses.filter(a => a.hasStroke).map(a => a.strokeWidth).filter((v): v is number => typeof v === 'number')
  const shadowOffsetXs = analyses.filter(a => a.hasShadow).map(a => a.shadowOffsetX).filter((v): v is number => typeof v === 'number')
  const shadowOffsetYs = analyses.filter(a => a.hasShadow).map(a => a.shadowOffsetY).filter((v): v is number => typeof v === 'number')
  const shadowBlurs = analyses.filter(a => a.hasShadow).map(a => a.shadowBlur).filter((v): v is number => typeof v === 'number')
  const letterSpacings = analyses.map(a => a.letterSpacing).filter((v): v is number => typeof v === 'number')

  // Aggregate colors (use most common)
  const textColors = analyses.map(a => a.textColor).filter(Boolean)
  const strokeColors = analyses.filter(a => a.hasStroke).map(a => a.strokeColor).filter(Boolean)
  const highlightColors = analyses.map(a => a.highlightColor).filter(Boolean)
  const shadowColors = analyses.filter(a => a.hasShadow).map(a => a.shadowColor).filter(Boolean)

  // Aggregate booleans (use majority)
  const hasStrokeCount = analyses.filter(a => a.hasStroke).length
  const hasBackgroundCount = analyses.filter(a => a.hasBackground).length
  const hasShadowCount = analyses.filter(a => a.hasShadow).length
  const behindSubjectCount = analyses.filter(a => a.behindSubject).length

  const majorityThreshold = analyses.length / 2

  // Only use background if majority detected it AND we have an actual color value
  let backgroundColor = 'transparent'
  if (hasBackgroundCount > majorityThreshold) {
    const backgroundColors = analyses
      .filter(a => a.hasBackground && a.backgroundColor)
      .map(a => a.backgroundColor)
      .filter((bg): bg is string =>
        bg !== null &&
        bg !== undefined &&
        bg !== 'null' &&
        bg !== 'transparent' &&
        bg !== 'none'
      )

    const mostCommonBg = mode(backgroundColors)
    if (mostCommonBg) {
      backgroundColor = mostCommonBg
    }
  }

  // Calculate aggregated position with validation
  // VALIDATION: Remove outliers (values outside 2 standard deviations) before aggregation
  const removeOutliers = (arr: number[]): number[] => {
    if (arr.length < 3) return arr // Need at least 3 values for outlier detection
    const mean = arr.reduce((a, b) => a + b, 0) / arr.length
    const variance = arr.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / arr.length
    const stdDev = Math.sqrt(variance)
    return arr.filter(val => Math.abs(val - mean) <= 2 * stdDev)
  }
  
  const validPositionXs = positionXs.length > 0 ? removeOutliers(positionXs) : []
  const validPositionYs = positionYs.length > 0 ? removeOutliers(positionYs) : []
  
  const aggregatedPositionX = validPositionXs.length > 0 
    ? Math.max(0, Math.min(100, median(validPositionXs))) 
    : undefined
  const aggregatedPositionY = validPositionYs.length > 0 
    ? Math.max(0, Math.min(100, median(validPositionYs))) 
    : undefined

  // Calculate aggregated shadow
  let shadow: TextShadow | null = null
  if (hasShadowCount > majorityThreshold) {
    shadow = {
      offsetX: shadowOffsetXs.length > 0 ? Math.round(median(shadowOffsetXs)) : 2,
      offsetY: shadowOffsetYs.length > 0 ? Math.round(median(shadowOffsetYs)) : 2,
      blur: shadowBlurs.length > 0 ? Math.round(median(shadowBlurs)) : 4,
      color: mode(shadowColors) || 'rgba(0,0,0,0.5)',
    }
  }

  // Determine position category from aggregated Y position
  const positionCategory = aggregatedPositionY !== undefined 
    ? getPositionCategory(aggregatedPositionY)
    : ((mode(positions) as 'top' | 'center' | 'bottom') || 'bottom')

  return {
    fontFamily: mapFontFamily(mode(fontFamilies)),
    // Use precise median font size if available
    fontSize: fontSizePercents.length > 0 
      ? mapFontSize(median(fontSizePercents))
      : mapFontSize(undefined),
    // Use precise median font weight if available
    fontWeight: fontWeights.length > 0 
      ? mapFontWeight(Math.round(median(fontWeights)))
      : mapFontWeight(undefined),
    // NEW: Aggregate font style (use mode - most common)
    fontStyle: mode(fontStyles) || 'normal',
    color: mode(textColors) || '#ffffff',
    strokeColor: hasStrokeCount > majorityThreshold ? (mode(strokeColors) || '#000000') : null,
    // Use precise median stroke width if available
    strokeWidth: hasStrokeCount > majorityThreshold 
      ? (strokeWidths.length > 0 ? Math.round(median(strokeWidths)) : 2)
      : 0,
    backgroundColor,
    position: positionCategory,
    // NEW: Aggregate text alignment (use mode - most common)
    textAlign: mode(textAligns) || 'center',
    animation: mapAnimation(mode(animations)),
    highlightColor: mode(highlightColors) || null,
    letterSpacing: letterSpacings.length > 0 ? median(letterSpacings) : 0,
    // Aggregate line height (use median)
    lineHeight: lineHeights.length > 0 ? median(lineHeights) : 1.2,
    textTransform: (mode(textTransforms) as 'none' | 'uppercase' | 'lowercase') || 'none',
    // Aggregate text decoration (use mode - most common)
    textDecoration: mode(textDecorations) || 'none',
    shadow,
    behindSubject: behindSubjectCount > majorityThreshold,
    // Store precise position offsets (0-1 range) with validation
    customOffsetX: aggregatedPositionX !== undefined 
      ? Math.max(0, Math.min(100, aggregatedPositionX)) / 100 
      : undefined,
    customOffsetY: aggregatedPositionY !== undefined 
      ? Math.max(0, Math.min(100, aggregatedPositionY)) / 100 
      : undefined,
    // Store original font size percentage for scaling with validation
    // VALIDATION: Clamp to reasonable range (2-15%)
    fontSizePercent: fontSizePercents.length > 0 
      ? Math.max(2, Math.min(15, median(fontSizePercents))) 
      : undefined,
    // Source video height (720p reference used during extraction)
    sourceVideoHeight: 720,
  }
}

/**
 * Get the mode (most common value) of an array
 */
function mode<T>(arr: T[]): T | undefined {
  if (arr.length === 0) return undefined

  const counts = new Map<T, number>()

  for (const item of arr) {
    counts.set(item, (counts.get(item) || 0) + 1)
  }

  let maxCount = 0
  let modeValue: T | undefined

  for (const [value, count] of counts) {
    if (count > maxCount) {
      maxCount = count
      modeValue = value
    }
  }

  return modeValue
}

/**
 * Extract caption style from multiple video frames with TRUE PRECISION MODE
 *
 * PRODUCTION GRADE: Uses both Claude Vision for font identification AND
 * TRUE pixel-level precision measurements for 1:1 accuracy.
 * 
 * TRUE PRECISION features:
 * - NO color quantization (exact RGB values)
 * - NO value clamping (preserves all extracted values)
 * - Sub-pixel precision for all measurements
 * - Actual blur measurement for shadows
 * - Letter spacing detection
 *
 * @param frames - Extracted frames from the video
 * @returns ExtendedCaptionStyle or null if no captions detected
 */
export async function extractCaptionStyle(
  frames: ExtractedFrame[]
): Promise<ExtendedCaptionStyle | null> {
  if (frames.length === 0) {
    return null
  }

  // Detect actual video resolution from frames
  const resolution = await detectVideoResolution(frames)
  console.log(`[extractCaptionStyle] Detected resolution: ${resolution.width}x${resolution.height} (${resolution.standardName})`)

  const analyses: CaptionAnalysisRaw[] = []
  const precisionMeasurements: PrecisionTextMeasurement[] = []
  const truePrecisionMeasurements: TruePrecisionMeasurement[] = []

  // Analyze each frame with BOTH Claude Vision AND precision measurements
  for (const frame of frames) {
    // Run all analyses in parallel for speed
    const [claudeAnalysis, precisionMeasurement, truePrecision] = await Promise.all([
      analyzeFrameForCaptions(frame.imageBase64),
      measureTextPrecision(frame).catch(err => {
        console.warn('Precision measurement failed:', err)
        return null
      }),
      measureTextTruePrecision(frame).catch(err => {
        console.warn('True precision measurement failed:', err)
        return null
      }),
    ])

    if (claudeAnalysis?.hasCaption) {
      analyses.push(claudeAnalysis)
    }

    if (precisionMeasurement) {
      precisionMeasurements.push(precisionMeasurement)
    }

    if (truePrecision) {
      truePrecisionMeasurements.push(truePrecision)
    }

    // Add small delay to avoid rate limiting
    await new Promise(resolve => setTimeout(resolve, 100))
  }

  // If no frames had captions, return null
  if (analyses.length === 0) {
    console.log('No captions detected in any frames')
    return null
  }

  console.log(`Detected captions in ${analyses.length}/${frames.length} frames`)
  console.log(`Got precision measurements for ${precisionMeasurements.length} frames`)
  console.log(`Got TRUE precision measurements for ${truePrecisionMeasurements.length} frames`)

  // Aggregate precision measurements - prefer TRUE precision if available
  const aggregatedTruePrecision = aggregateTruePrecisionMeasurements(truePrecisionMeasurements)
  const aggregatedPrecision = aggregatePrecisionMeasurements(precisionMeasurements)
  
  if (aggregatedTruePrecision) {
    console.log(`[extractCaptionStyle] TRUE Precision confidence: ${(aggregatedTruePrecision.confidence.overall * 100).toFixed(1)}%`)
  } else if (aggregatedPrecision) {
    console.log(`[extractCaptionStyle] Precision confidence: ${(aggregatedPrecision.confidence.overall * 100).toFixed(1)}%`)
  }

  // Aggregate Claude Vision results
  const aggregatedAnalysis = aggregateAnalysesRaw(analyses)
  
  // Extract animation keyframes from temporal analysis
  let extractedAnimation: ExtractedAnimation | null = null
  if (truePrecisionMeasurements.length >= 3) {
    try {
      extractedAnimation = await extractAnimationKeyframes(frames, truePrecisionMeasurements)
      if (extractedAnimation.detected) {
        console.log(`[extractCaptionStyle] Detected ${extractedAnimation.type} animation with ${(extractedAnimation.confidence * 100).toFixed(1)}% confidence`)
      }
    } catch (err) {
      console.warn('Animation extraction failed:', err)
    }
  }
  
  // Convert to ExtendedCaptionStyle with precision data
  // Prefer TRUE precision data if available
  const style = rawToExtendedStyleWithTruePrecision(
    aggregatedAnalysis, 
    aggregatedTruePrecision, 
    aggregatedPrecision || undefined, 
    resolution
  )
  
  // Add extracted animation data to precision
  if (extractedAnimation && extractedAnimation.detected && style.precision) {
    style.precision.animation = {
      type: extractedAnimation.type,
      durationMs: extractedAnimation.durationMs,
      delayMs: extractedAnimation.delayMs,
      easing: extractedAnimation.easing,
      keyframes: extractedAnimation.keyframes,
      cssAnimation: extractedAnimation.cssAnimation,
    }
    // Also update the legacy animation field
    style.animation = extractedAnimation.type
  }
  
  return style
}

/**
 * Aggregate raw analyses (helper to avoid code duplication)
 */
function aggregateAnalysesRaw(analyses: CaptionAnalysisRaw[]): CaptionAnalysisRaw {
  if (analyses.length === 0) {
    return { hasCaption: false }
  }
  if (analyses.length === 1) {
    return analyses[0]
  }

  // Helper to get median of number array
  const median = (arr: number[]): number => {
    if (arr.length === 0) return 0
    const sorted = [...arr].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  }

  // Aggregate values (use mode for strings, median for numbers)
  const fontFamilies = analyses.map(a => a.fontFamily).filter(Boolean)
  const textColors = analyses.map(a => a.textColor).filter(Boolean)
  const fontWeights = analyses.map(a => a.fontWeight).filter((v): v is number => typeof v === 'number')
  const fontSizePercents = analyses.map(a => a.fontSizePercent).filter((v): v is number => typeof v === 'number')
  const positionXs = analyses.map(a => a.positionX).filter((v): v is number => typeof v === 'number')
  const positionYs = analyses.map(a => a.positionY).filter((v): v is number => typeof v === 'number')
  const strokeWidths = analyses.filter(a => a.hasStroke).map(a => a.strokeWidth).filter((v): v is number => typeof v === 'number')
  const lineHeights = analyses.map(a => a.lineHeight).filter((v): v is number => typeof v === 'number' && v > 0)

  return {
    hasCaption: true,
    fontFamily: mode(fontFamilies) || 'Inter',
    fontSizePercent: fontSizePercents.length > 0 ? median(fontSizePercents) : undefined,
    fontWeight: fontWeights.length > 0 ? median(fontWeights) : 700,  // TRUE PRECISION: Don't round
    fontStyle: mode(analyses.map(a => a.fontStyle).filter(Boolean)) as 'normal' | 'italic' | 'oblique' | undefined,
    textColor: mode(textColors) || '#ffffff',
    hasStroke: analyses.filter(a => a.hasStroke).length > analyses.length / 2,
    strokeColor: mode(analyses.filter(a => a.hasStroke).map(a => a.strokeColor).filter(Boolean)),
    strokeWidth: strokeWidths.length > 0 ? median(strokeWidths) : undefined,
    positionX: positionXs.length > 0 ? median(positionXs) : undefined,
    positionY: positionYs.length > 0 ? median(positionYs) : undefined,
    position: mode(analyses.map(a => a.position).filter(Boolean)) as 'top' | 'center' | 'bottom' | undefined,
    textAlign: mode(analyses.map(a => a.textAlign).filter(Boolean)) as 'left' | 'center' | 'right' | undefined,
    animation: mode(analyses.map(a => a.animation).filter(Boolean)),
    hasShadow: analyses.filter(a => a.hasShadow).length > analyses.length / 2,
    shadowOffsetX: median(analyses.filter(a => a.hasShadow).map(a => a.shadowOffsetX).filter((v): v is number => typeof v === 'number')),
    shadowOffsetY: median(analyses.filter(a => a.hasShadow).map(a => a.shadowOffsetY).filter((v): v is number => typeof v === 'number')),
    shadowBlur: median(analyses.filter(a => a.hasShadow).map(a => a.shadowBlur).filter((v): v is number => typeof v === 'number')),
    shadowColor: mode(analyses.filter(a => a.hasShadow).map(a => a.shadowColor).filter(Boolean)),
    textTransform: mode(analyses.map(a => a.textTransform).filter(Boolean)) as 'none' | 'uppercase' | 'lowercase' | undefined,
    textDecoration: mode(analyses.map(a => a.textDecoration).filter(Boolean)) as 'none' | 'underline' | 'line-through' | 'underline line-through' | undefined,
    letterSpacing: median(analyses.map(a => a.letterSpacing).filter((v): v is number => typeof v === 'number')),
    lineHeight: lineHeights.length > 0 ? median(lineHeights) : undefined,
    behindSubject: analyses.filter(a => a.behindSubject).length > analyses.length / 2,
  }
}

/**
 * Quick caption detection - just check if any frame has captions
 * Faster than full extraction, useful for validation
 */
export async function hasVisibleCaptions(
  frames: ExtractedFrame[],
  sampleSize: number = 3
): Promise<boolean> {
  // Sample a subset of frames
  const sampleFrames = frames.slice(0, Math.min(sampleSize, frames.length))

  for (const frame of sampleFrames) {
    const analysis = await analyzeFrameForCaptions(frame.imageBase64)

    if (analysis?.hasCaption) {
      return true
    }
  }

  return false
}

/**
 * Quick text presence check - IMPROVED: Faster than full analysis
 * Uses a simple yes/no prompt to quickly determine if a frame contains text
 * @returns true if text is detected, false otherwise
 */
async function quickTextCheck(frameBase64: string): Promise<boolean> {
  try {
    const response = await createMessageWithRetry({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 10,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: frameBase64,
              },
            },
            {
              type: 'text',
              text: 'Is there any visible text, captions, or subtitles in this image? Reply only YES or NO.',
            },
          ],
        },
      ],
    })

    const content = response.content[0]
    if (content.type === 'text') {
      return content.text.trim().toUpperCase().includes('YES')
    }
    return false
  } catch (error) {
    console.warn('Quick text check failed:', error)
    return true // Assume text might be present if check fails
  }
}

/**
 * Pre-filter frames to only include those with visible text
 * IMPROVED: Reduces wasted API calls on frames without captions
 * @param frames All extracted frames
 * @param maxFrames Maximum number of frames to return
 * @returns Frames that contain visible text
 */
export async function filterFramesWithText(
  frames: ExtractedFrame[],
  maxFrames: number = 15
): Promise<ExtractedFrame[]> {
  if (frames.length === 0) return []
  
  // For small sets, just return all frames
  if (frames.length <= maxFrames) {
    return frames
  }

  console.log(`Pre-filtering ${frames.length} frames for text presence...`)
  
  // Check frames in parallel batches
  const batchSize = 5
  const framesWithText: ExtractedFrame[] = []
  
  for (let i = 0; i < frames.length && framesWithText.length < maxFrames; i += batchSize) {
    const batch = frames.slice(i, i + batchSize)
    const results = await Promise.all(
      batch.map(async (frame) => {
        const hasText = await quickTextCheck(frame.imageBase64)
        return { frame, hasText }
      })
    )
    
    for (const { frame, hasText } of results) {
      if (hasText && framesWithText.length < maxFrames) {
        framesWithText.push(frame)
      }
    }
    
    // Small delay between batches
    if (i + batchSize < frames.length) {
      await new Promise(resolve => setTimeout(resolve, 50))
    }
  }
  
  console.log(`Found ${framesWithText.length} frames with text out of ${frames.length}`)
  
  // If we found some frames with text, return them
  if (framesWithText.length > 0) {
    return framesWithText
  }
  
  // Fallback: return evenly distributed frames if no text was detected
  console.log('No text detected in pre-filter, returning sample frames')
  return frames.filter((_, i) => i % Math.ceil(frames.length / maxFrames) === 0).slice(0, maxFrames)
}

// ============================================================================
// TITLE OVERLAY DETECTION (for layered/thematic text)
// ============================================================================

/**
 * Raw title overlay analysis from Claude Vision
 */
interface TitleOverlayAnalysisRaw {
  isTitle: boolean                  // Is this a title/thematic overlay vs word-by-word captions?
  layers: {
    text: string
    fontFamily: string
    // PRECISE measurements
    fontSizePercent?: number        // Font size as % of video height
    estimatedFontSize?: 'small' | 'medium' | 'large' | 'xlarge' | 'huge'  // Fallback
    fontWeight?: number | 'normal' | 'bold' | 'black'  // Prefer numeric
    textColor: string
    hasStroke: boolean
    strokeColor: string | null
    strokeWidth?: number            // Precise stroke width in pixels
    textTransform: 'none' | 'uppercase' | 'lowercase'
    relativePosition: 'top' | 'middle' | 'bottom'  // Within the text block
    layerPositionY?: number         // Y position of this layer as % from top (0-100)
  }[]
  // PRECISE overall position
  positionX?: number                // Center X position as % from left (0-100)
  positionY?: number                // Center Y position as % from top (0-100)
  overallPosition: 'top' | 'center' | 'bottom'  // Fallback category
  hasBackground: boolean
  backgroundColor: string | null
  behindSubject: boolean
}

/**
 * Analyze a frame specifically for title overlay styles
 */
async function analyzeFrameForTitleOverlay(
  frameBase64: string
): Promise<TitleOverlayAnalysisRaw | null> {
  try {
    const response = await createMessageWithRetry({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: frameBase64,
              },
            },
            {
              type: 'text',
              text: `Analyze the text overlay in this video frame with EXTREME PRECISION. Determine if this is:
1. A TITLE OVERLAY - thematic text with multiple layers/sizes like "PART TIME CREATOR" or "how to become a / BIG TEXT"
2. Word-by-word captions - traditional subtitles that follow speech

If it's a TITLE OVERLAY with layered/styled text, extract EACH text layer with PRECISE styling.
Identify the EXACT Google Font names being used for each layer.

=== CRITICAL - FONT IDENTIFICATION ===
Return the EXACT Google Font name, NEVER a description. Examples:
- "Montserrat" NOT "geometric sans-serif"
- "Bebas Neue" NOT "condensed bold"
- "Playfair Display" NOT "elegant serif"

REFERENCE - Common fonts:
SANS-SERIF: Inter, Montserrat, Poppins, Roboto, Oswald, Bebas Neue, Anton, Raleway, Open Sans, Lato, Nunito, Work Sans, DM Sans, Barlow Condensed, Space Grotesk
SERIF: Playfair Display, Merriweather, Lora, Cinzel, Bodoni Moda, Abril Fatface, DM Serif Display
DISPLAY: Bangers, Permanent Marker, Black Ops One, Titan One, Righteous, Archivo Black, Bungee, Staatliches

=== CRITICAL - PRECISE MEASUREMENTS ===
For each layer, measure PRECISELY:
- fontSizePercent: Text height as % of video height (2-15%)
- fontWeight: Numeric CSS weight (400, 500, 600, 700, 800, 900)
- positionY: Layer's Y position as % from top (0-100)
- strokeWidth: Outline thickness in pixels (1-5 if present)

=== CRITICAL - POSITION MEASUREMENT ===
For overallPosition:
- positionX: Center X position as % from left (0-100). 50 = centered.
- positionY: Center Y position as % from top (0-100).

=== CRITICAL - BACKGROUND DETECTION ===
- hasBackground = true ONLY if there's an actual colored box/rectangle BEHIND all the text
- Text with shadow/stroke does NOT have a background
- Text floating on video = NO background (hasBackground: false, backgroundColor: null)

Return JSON only (no markdown):
{
  "isTitle": true/false (true if layered title text, false if simple word-by-word captions),
  "layers": [
    {
      "text": "the actual text on this line",
      "fontFamily": "EXACT Google Font name",
      "fontSizePercent": number (2-15, text height as % of video height),
      "fontWeight": number (400|500|600|700|800|900),
      "textColor": "#hexcolor",
      "hasStroke": true/false,
      "strokeColor": "#hexcolor or null",
      "strokeWidth": number (1-5) or null,
      "textTransform": "none|uppercase|lowercase",
      "relativePosition": "top|middle|bottom (position within text block)",
      "layerPositionY": number (0-100, Y position of this layer as % from top)
    }
  ],
  "positionX": number (0-100, center X position % - usually 50 for centered),
  "positionY": number (0-100, center Y position %),
  "overallPosition": "top|center|bottom (fallback category)",
  "hasBackground": false (true ONLY if visible colored box - DEFAULT FALSE),
  "backgroundColor": null (only set if hasBackground is true),
  "behindSubject": true/false
}

If no text visible: { "isTitle": false, "layers": [] }

Return ONLY the JSON object.`,
            },
          ],
        },
      ],
    })

    const content = response.content[0]
    if (content.type !== 'text') {
      return null
    }

    let jsonStr = content.text.trim()
    if (jsonStr.startsWith('```')) {
      jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
    }

    try {
      return JSON.parse(jsonStr) as TitleOverlayAnalysisRaw
    } catch (parseError) {
      console.warn('Failed to parse title overlay analysis JSON:', parseError)
      return null
    }
  } catch (error) {
    console.error('Title overlay analysis error:', error)
    return null
  }
}

/**
 * Map title font size to pixels
 * UPDATED: Now supports precise percentage values
 * TRUE PRECISION: NO CLAMPING - preserves exact extracted values for 1:1 cloning
 */
function mapTitleFontSize(fontSizePercent?: number, fallbackEstimate?: string, sourceHeight?: number): number {
  // If we have a precise percentage, use it
  if (typeof fontSizePercent === 'number' && fontSizePercent > 0) {
    // Use actual source height if available, otherwise default to 720p
    const referenceHeight = sourceHeight || 720
    // TRUE PRECISION: NO rounding, NO clamping - exact pixel value
    const pixels = referenceHeight * fontSizePercent / 100
    return pixels
  }
  
  // Fallback to category-based mapping (only when no precision data)
  switch (fallbackEstimate) {
    case 'small': return 16
    case 'medium': return 24
    case 'large': return 36
    case 'xlarge': return 48
    case 'huge': return 64
    default: return 32 // Slightly larger default for titles
  }
}

/**
 * Convert raw title analysis to TitleOverlayStyle
 *
 * IMPORTANT: Only sets backgroundColor if explicitly detected with a color value.
 * Default is always 'transparent' - no fake backgrounds added.
 * UPDATED: Now uses precise measurements for font size, weight, and position.
 * TRUE PRECISION: Accepts sourceHeight for accurate font size calculation.
 */
function rawToTitleOverlay(raw: TitleOverlayAnalysisRaw, sourceHeight?: number): TitleOverlayStyle {
  const layers: TitleTextLayer[] = raw.layers.map((layer) => {
    // Calculate relativeY from precise layerPositionY if available
    let relativeY = 0.5 // Default to middle
    if (typeof layer.layerPositionY === 'number') {
      relativeY = layer.layerPositionY / 100 // Convert 0-100 to 0-1
    } else {
      relativeY = layer.relativePosition === 'top' ? 0.2 : layer.relativePosition === 'bottom' ? 0.8 : 0.5
    }
    
    return {
      text: layer.text,
      fontFamily: mapFontFamily(layer.fontFamily),
      // Use precise font size if available - pass sourceHeight for accurate calculation
      fontSize: mapTitleFontSize(layer.fontSizePercent, layer.estimatedFontSize, sourceHeight),
      // Use precise font weight if available (TRUE PRECISION: exact weight preserved)
      fontWeight: mapFontWeight(layer.fontWeight, true),
      fontStyle: 'normal' as const,
      color: layer.textColor || '#ffffff',
      strokeColor: layer.hasStroke ? (layer.strokeColor || '#000000') : null,
      // TRUE PRECISION: Use exact stroke width, no rounding
      strokeWidth: layer.hasStroke ? (layer.strokeWidth ?? 2) : 0,
      letterSpacing: layer.textTransform === 'uppercase' ? 2 : 0,
      textTransform: layer.textTransform || 'none',
      textAlign: 'center' as const,
      shadow: {
        offsetX: 2,
        offsetY: 2,
        blur: 4,
        color: 'rgba(0,0,0,0.5)',
      },
      relativeY,
      lineHeight: 1.1,
    }
  })

  // Only use background color if explicitly detected AND has a valid color
  // Never default to a black/gray background - that ruins transparent styles
  let backgroundColor = 'transparent'
  if (raw.hasBackground && raw.backgroundColor) {
    const bg = raw.backgroundColor.trim()
    if (bg && bg !== 'null' && bg !== 'undefined' && bg !== 'none' && bg !== 'transparent') {
      backgroundColor = bg
    }
  }

  // Calculate position category from precise positionY if available
  const positionCategory = raw.positionY !== undefined 
    ? getPositionCategory(raw.positionY)
    : (raw.overallPosition || 'center')

  return {
    type: 'title_overlay',
    layers,
    position: positionCategory,
    backgroundColor,
    paddingX: 20,
    paddingY: 20,
    animation: 'none',
    behindSubject: raw.behindSubject || false,
    // NEW: Store precise position offsets (0-1 range, converted from 0-100)
    customOffsetX: raw.positionX !== undefined ? raw.positionX / 100 : undefined,
    customOffsetY: raw.positionY !== undefined ? raw.positionY / 100 : undefined,
  }
}

/**
 * Aggregate multiple title overlay analyses into a single result
 * IMPROVED: Analyzes multiple frames for title overlays to improve accuracy
 */
function aggregateTitleAnalyses(analyses: TitleOverlayAnalysisRaw[]): TitleOverlayAnalysisRaw | null {
  const validAnalyses = analyses.filter(a => a && a.layers.length > 0)
  if (validAnalyses.length === 0) return null
  if (validAnalyses.length === 1) return validAnalyses[0]

  // Use the analysis with the most layers as the base
  const baseAnalysis = validAnalyses.reduce((best, current) => 
    current.layers.length >= best.layers.length ? current : best
  )

  // Aggregate position values using median
  const positionXs = validAnalyses.map(a => a.positionX).filter((v): v is number => typeof v === 'number')
  const positionYs = validAnalyses.map(a => a.positionY).filter((v): v is number => typeof v === 'number')

  const median = (arr: number[]): number => {
    if (arr.length === 0) return 0
    const sorted = [...arr].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  }

  return {
    ...baseAnalysis,
    positionX: positionXs.length > 0 ? median(positionXs) : baseAnalysis.positionX,
    positionY: positionYs.length > 0 ? median(positionYs) : baseAnalysis.positionY,
    // Use majority vote for booleans
    hasBackground: validAnalyses.filter(a => a.hasBackground).length > validAnalyses.length / 2,
    behindSubject: validAnalyses.filter(a => a.behindSubject).length > validAnalyses.length / 2,
  }
}

/**
 * Extract combined text style (either captions or title overlay)
 * This is the main function to use - it detects the type automatically
 * IMPROVED: Analyzes multiple frames for title overlay to improve accuracy
 */
export async function extractCombinedTextStyle(
  frames: ExtractedFrame[]
): Promise<CombinedTextStyle | null> {
  if (frames.length === 0) {
    return null
  }

  // IMPROVED: Analyze multiple frames for title overlay detection
  // Use first, middle, and last third of frames for better coverage
  const frameIndices = [
    0,
    Math.floor(frames.length / 3),
    Math.floor(frames.length * 2 / 3),
    Math.min(frames.length - 1, Math.floor(frames.length / 2))
  ]
  const uniqueIndices = [...new Set(frameIndices)].slice(0, 4)
  const framesToAnalyze = uniqueIndices.map(i => frames[Math.min(i, frames.length - 1)])

  // Analyze frames in parallel for efficiency
  console.log(`Analyzing ${framesToAnalyze.length} frames for title overlay detection...`)
  const titleAnalyses = await Promise.all(
    framesToAnalyze.map(async (frame, idx) => {
      try {
        const analysis = await analyzeFrameForTitleOverlay(frame.imageBase64)
        return analysis
      } catch (error) {
        console.warn(`Title analysis failed for frame ${idx}:`, error)
        return null
      }
    })
  )

  // Filter out null results and aggregate
  const validAnalyses = titleAnalyses.filter((a): a is TitleOverlayAnalysisRaw => a !== null)
  
  if (validAnalyses.length === 0) {
    // No text detected in any frame, try caption extraction
    console.log('No title overlay detected, trying caption extraction...')
    const captionStyle = await extractCaptionStyle(frames)
    if (captionStyle) {
      return {
        type: 'word_by_word',
        captionStyle,
      }
    }
    return null
  }

  // Check if majority of frames detected title overlay
  const titleOverlayCount = validAnalyses.filter(a => a.isTitle && a.layers.length > 0).length
  const captionCount = validAnalyses.filter(a => !a.isTitle || a.layers.length === 0).length

  if (titleOverlayCount > captionCount && titleOverlayCount > 0) {
    // This is a title overlay style - aggregate all title analyses
    console.log(`Detected TITLE OVERLAY style (${titleOverlayCount}/${validAnalyses.length} frames)`)
    
    const titleOnlyAnalyses = validAnalyses.filter(a => a.isTitle && a.layers.length > 0)
    const aggregatedAnalysis = aggregateTitleAnalyses(titleOnlyAnalyses)
    
    if (aggregatedAnalysis) {
      // TRUE PRECISION: Pass sourceHeight from the first frame for accurate font size calculation
      const sourceHeight = frames[0]?.height || 720
      const titleOverlay = rawToTitleOverlay(aggregatedAnalysis, sourceHeight)
      return {
        type: 'title_overlay',
        titleOverlay,
      }
    }
  }

  // This is word-by-word captions, use the existing extraction
  console.log('Detected word-by-word caption style')
  const captionStyle = await extractCaptionStyle(frames)

  return {
    type: 'word_by_word',
    captionStyle: captionStyle || DEFAULT_EXTENDED_CAPTION_STYLE,
  }
}
