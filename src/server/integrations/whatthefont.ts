/**
 * Font Identification Service
 *
 * Uses Claude Vision for accurate font identification from video frames.
 * Includes comprehensive Google Fonts mapping for 100+ fonts.
 *
 * Note: WhatTheFont API support is included but requires enterprise access.
 * The Claude Vision method works great without any additional API keys.
 */

import { createMessageWithRetry } from '@/server/integrations/anthropic'

/**
 * Font match result from identification service
 */
export interface FontMatch {
  family: string
  style: string
  confidence: number
  source: 'whatthefont' | 'fontsquirrel' | 'claude-vision' | 'google-fonts-match'
  foundry?: string
  url?: string
  isGoogleFont: boolean
  googleFontFamily?: string // Mapped Google Font equivalent
}

/**
 * Font identification result
 */
export interface FontIdentificationResponse {
  success: boolean
  matches: FontMatch[]
  error?: string
  processingTimeMs: number
}

/**
 * Comprehensive Google Fonts database for mapping identified fonts
 * This maps both exact Google Font names AND common commercial font equivalents
 */
const GOOGLE_FONTS_EQUIVALENTS: Record<string, string> = {
  // === EXACT GOOGLE FONT MATCHES (case-insensitive) ===
  'inter': 'Inter',
  'roboto': 'Roboto',
  'open sans': 'Open Sans',
  'opensans': 'Open Sans',
  'montserrat': 'Montserrat',
  'poppins': 'Poppins',
  'lato': 'Lato',
  'oswald': 'Oswald',
  'raleway': 'Raleway',
  'playfair display': 'Playfair Display',
  'playfair': 'Playfair Display',
  'merriweather': 'Merriweather',
  'nunito': 'Nunito',
  'work sans': 'Work Sans',
  'worksans': 'Work Sans',
  'dm sans': 'DM Sans',
  'dmsans': 'DM Sans',
  'source sans pro': 'Source Sans Pro',
  'source sans': 'Source Sans Pro',
  'pt sans': 'PT Sans',
  'rubik': 'Rubik',
  'noto sans': 'Noto Sans',
  'fira sans': 'Fira Sans',
  'barlow': 'Barlow',
  'barlow condensed': 'Barlow Condensed',
  'bebas neue': 'Bebas Neue',
  'bebas': 'Bebas Neue',
  'bebasneue': 'Bebas Neue',
  'anton': 'Anton',
  'bangers': 'Bangers',
  'permanent marker': 'Permanent Marker',
  'permanentmarker': 'Permanent Marker',
  'dancing script': 'Dancing Script',
  'pacifico': 'Pacifico',
  'lobster': 'Lobster',
  'cinzel': 'Cinzel',
  'abril fatface': 'Abril Fatface',
  'righteous': 'Righteous',
  'archivo black': 'Archivo Black',
  'archivo': 'Archivo Black',
  'titan one': 'Titan One',
  'black ops one': 'Black Ops One',
  'bungee': 'Bungee',
  'staatliches': 'Staatliches',
  'passion one': 'Passion One',
  'alfa slab one': 'Alfa Slab One',
  'space grotesk': 'Space Grotesk',
  'spacegrotesk': 'Space Grotesk',
  'manrope': 'Manrope',
  'plus jakarta sans': 'Plus Jakarta Sans',
  'jakarta sans': 'Plus Jakarta Sans',
  'fjalla one': 'Fjalla One',
  'league gothic': 'League Gothic',
  'bodoni moda': 'Bodoni Moda',
  'cormorant garamond': 'Cormorant Garamond',
  'cormorant': 'Cormorant Garamond',
  'libre baskerville': 'Libre Baskerville',
  'lora': 'Lora',
  'pt serif': 'PT Serif',
  'source serif pro': 'Source Serif Pro',
  'source serif': 'Source Serif Pro',
  'dm serif display': 'DM Serif Display',
  'dm serif': 'DM Serif Display',
  'great vibes': 'Great Vibes',
  'satisfy': 'Satisfy',
  'caveat': 'Caveat',
  'fira code': 'Fira Code',
  'jetbrains mono': 'JetBrains Mono',
  'source code pro': 'Source Code Pro',
  'roboto mono': 'Roboto Mono',
  'roboto condensed': 'Roboto Condensed',
  'nunito sans': 'Nunito Sans',
  'quicksand': 'Quicksand',
  'josefin sans': 'Josefin Sans',
  'josefin': 'Josefin Sans',
  'ubuntu': 'Ubuntu',
  'exo': 'Exo',
  'exo 2': 'Exo 2',
  'comfortaa': 'Comfortaa',
  'varela round': 'Varela Round',
  'varela': 'Varela Round',
  'mulish': 'Mulish',
  'karla': 'Karla',
  'oxygen': 'Oxygen',
  'cabin': 'Cabin',
  'arimo': 'Arimo',
  'hind': 'Hind',
  'asap': 'Asap',
  'maven pro': 'Maven Pro',
  'maven': 'Maven Pro',
  'dosis': 'Dosis',
  'saira': 'Saira',
  'saira condensed': 'Saira Condensed',
  'archivo narrow': 'Archivo Narrow',
  'bowlby one sc': 'Bowlby One SC',

  // === COMMERCIAL FONTS TO GOOGLE FONT EQUIVALENTS ===
  'helvetica': 'Inter',
  'helvetica neue': 'Inter',
  'arial': 'Roboto',
  'futura': 'Poppins',
  'futura bold': 'Poppins',
  'futura pt': 'Poppins',
  'avenir': 'Nunito',
  'avenir next': 'Nunito Sans',
  'gotham': 'Montserrat',
  'gotham bold': 'Montserrat',
  'gotham black': 'Montserrat',
  'proxima nova': 'Montserrat',
  'proxima': 'Montserrat',
  'brandon grotesque': 'Raleway',
  'brandon': 'Raleway',
  'gill sans': 'Lato',
  'century gothic': 'Poppins',
  'din': 'Barlow',
  'din condensed': 'Barlow Condensed',
  'din next': 'Barlow',
  'franklin gothic': 'Libre Franklin',
  'trade gothic': 'Oswald',
  'trade gothic condensed': 'Oswald',
  'impact': 'Anton',
  'knockout': 'Oswald',
  'compacta': 'Oswald',
  'univers': 'Open Sans',
  'univers condensed': 'Barlow Condensed',
  'myriad': 'Source Sans Pro',
  'myriad pro': 'Source Sans Pro',
  'frutiger': 'Open Sans',
  'akzidenz grotesk': 'Inter',
  'akzidenz': 'Inter',
  'neuzeit': 'DM Sans',
  'neue haas grotesk': 'Inter',
  'sf pro': 'Inter',
  'sf pro display': 'Inter',
  'sf pro text': 'Inter',
  'san francisco': 'Inter',
  'segoe ui': 'Roboto',
  'tahoma': 'Roboto',
  'verdana': 'Open Sans',
  'trebuchet': 'Work Sans',
  'trebuchet ms': 'Work Sans',
  'georgia': 'Merriweather',
  'times new roman': 'PT Serif',
  'times': 'PT Serif',
  'bodoni': 'Bodoni Moda',
  'didot': 'Playfair Display',
  'baskerville': 'Libre Baskerville',
  'garamond': 'Cormorant Garamond',
  'eb garamond': 'EB Garamond',
  'palatino': 'Lora',
  'book antiqua': 'Lora',
  'rockwell': 'Alfa Slab One',
  'clarendon': 'Alfa Slab One',
  'courier': 'Source Code Pro',
  'courier new': 'Source Code Pro',
  'monaco': 'Fira Code',
  'consolas': 'JetBrains Mono',
  'brush script': 'Dancing Script',
  'comic sans': 'Caveat',
  'comic sans ms': 'Caveat',
  'papyrus': 'Cinzel',
  'copperplate': 'Cinzel',
  'lucida grande': 'Open Sans',
  'lucida sans': 'Open Sans',
  'optima': 'Raleway',
  'museo': 'Lora',
  'museo sans': 'Work Sans',
  'circular': 'Nunito',
  'graphik': 'DM Sans',
  'apercu': 'Work Sans',

  // === ADDITIONAL COMMERCIAL/INDIE FONTS TO GOOGLE EQUIVALENTS ===
  // Display fonts commonly found in social media videos
  'dog days': 'Chewy',
  'dog days caps': 'Chewy', // Playful, rounded display font
  'dog days regular': 'Chewy',
  'lemon milk': 'Comfortaa',
  'lemon milk bold': 'Comfortaa',
  'glacial indifference': 'Raleway',
  'glacial': 'Raleway',
  'azonix': 'Exo 2',
  'nexa': 'Montserrat',
  'nexa bold': 'Montserrat',
  'nexa light': 'Montserrat',
  'kollektif': 'Space Grotesk',
  'kollektif bold': 'Space Grotesk',
  'hero': 'Bebas Neue',
  'hero light': 'Oswald',
  'big noodle titling': 'Oswald',
  'big noodle': 'Oswald',
  'bignoodletitling': 'Oswald',
  'lovelo': 'Quicksand',
  'lovelo black': 'Quicksand',
  'code pro': 'Montserrat',
  'code bold': 'Montserrat',
  'ailerons': 'Exo 2',
  'north': 'Bebas Neue',
  'mohave': 'Barlow Condensed',
  'gidole': 'Open Sans',
  'cocogoose': 'Nunito',
  'cocogoose pro': 'Nunito',
  'hk grotesk': 'Work Sans',
  'aileron': 'Inter',
  'aileron bold': 'Inter',
  'butler': 'Playfair Display',
  'butler bold': 'Playfair Display',
  'league spartan': 'Montserrat',
  'leaguespartan': 'Montserrat',
  'made tommy': 'Nunito Sans',
  'tommy': 'Nunito Sans',
  'made outer sans': 'Space Grotesk',
  'coolvetica': 'Raleway',
  'coolvetica rg': 'Raleway',
  'gilroy': 'Poppins',
  'gilroy bold': 'Poppins',
  'gilroy black': 'Poppins',
  'gilroy light': 'Poppins',
  'product sans': 'Poppins',
  'product sans bold': 'Poppins',
  'google sans': 'Poppins',
  'google sans bold': 'Poppins',
  'neue plak': 'DM Sans',
  'neue plak bold': 'DM Sans',
  'stolzl': 'Space Grotesk',
  'stolzl bold': 'Space Grotesk',
  'tt commons': 'Inter',
  'tt commons bold': 'Inter',
  'eurostile': 'Exo 2',
  'eurostile bold': 'Exo 2',
  'euclid': 'DM Sans',
  'euclid circular': 'DM Sans',
  'sofia pro': 'Nunito',
  'sofia pro bold': 'Nunito',
  'cerebri sans': 'Plus Jakarta Sans',
  'cerebri': 'Plus Jakarta Sans',
  'tt norms': 'Inter',
  'tt norms pro': 'Inter',
  'acumin': 'Source Sans Pro',
  'acumin pro': 'Source Sans Pro',
  'neue montreal': 'Work Sans',
  'montreal': 'Work Sans',
  'axiforma': 'Nunito',
  'axiforma bold': 'Nunito',
  'walsheim': 'Rubik',
  'gt walsheim': 'Rubik',
  'suisse': 'Inter',
  'suisse intl': 'Inter',
  'halyard': 'Work Sans',
  'halyard display': 'Work Sans',
  'greycliff': 'Nunito Sans',
  'greycliff cf': 'Nunito Sans',
  'visby': 'Nunito',
  'visby cf': 'Nunito',
  'basis grotesque': 'Work Sans',
  'basis': 'Work Sans',
  'founder grotesk': 'DM Sans',
  'founders grotesk': 'DM Sans',
}

/**
 * Check if WhatTheFont API is configured
 */
export function isWhatTheFontConfigured(): boolean {
  return !!process.env.WHATTHEFONT_API_KEY
}

/**
 * Map any font name to its Google Font equivalent
 * CRITICAL: Returns the exact Google Font name, preserving the identified font
 * IMPROVED: Uses word boundary matching to prevent false positives
 */
export function mapToGoogleFont(fontName: string): string | null {
  const normalized = fontName.toLowerCase().trim()
  
  // Remove common weight/style suffixes for matching
  const cleanedNormalized = normalized
    .replace(/\s*(bold|regular|medium|light|black|heavy|extra|semi|thin|italic|oblique)\s*/gi, ' ')
    .trim()
    .replace(/\s+/g, ' ')

  // PRIORITY 1: Direct exact match
  if (GOOGLE_FONTS_EQUIVALENTS[normalized]) {
    return GOOGLE_FONTS_EQUIVALENTS[normalized]
  }
  
  // PRIORITY 2: Match with cleaned name (no weight suffixes)
  if (GOOGLE_FONTS_EQUIVALENTS[cleanedNormalized]) {
    return GOOGLE_FONTS_EQUIVALENTS[cleanedNormalized]
  }

  // PRIORITY 3: Check if the input IS already a valid Google Font name
  const googleFonts = [...new Set(Object.values(GOOGLE_FONTS_EQUIVALENTS))]
  const exactGoogleMatch = googleFonts.find(
    (gf) => gf.toLowerCase() === normalized || gf.toLowerCase() === cleanedNormalized
  )
  if (exactGoogleMatch) {
    return exactGoogleMatch
  }

  // PRIORITY 4: Word boundary matching - prevent false positives
  // IMPROVED: Use word-based matching instead of simple substring matching
  const inputWords = cleanedNormalized.split(/\s+/).filter(w => w.length > 0)
  
  // Sort by key length (longest first) to prefer more specific matches
  const sortedEntries = Object.entries(GOOGLE_FONTS_EQUIVALENTS)
    .sort((a, b) => b[0].length - a[0].length)
  
  for (const [key, value] of sortedEntries) {
    const keyWords = key.split(/\s+/).filter(w => w.length > 0)
    
    // Check if ALL key words are present in input (word boundary match)
    const allKeyWordsPresent = keyWords.every(kw => 
      inputWords.some(iw => iw === kw || iw.startsWith(kw) || kw.startsWith(iw))
    )
    
    // Also check if key is a complete word match within input
    const isCompleteWordMatch = keyWords.length > 0 && allKeyWordsPresent
    
    if (isCompleteWordMatch) {
      return value
    }
  }

  // PRIORITY 5: Check if input looks like a proper font name and might be valid
  // If it has proper capitalization like "Some Font Name", check Google Fonts
  const hasProperFontName = /^[A-Z][a-zA-Z]+(\s+[A-Z]?[a-zA-Z]+)*$/.test(fontName.trim())
  if (hasProperFontName) {
    // Check if any Google Font is a complete match
    const possibleMatch = googleFonts.find((gf) => {
      const gfLower = gf.toLowerCase()
      const inputLower = fontName.trim().toLowerCase()
      // Exact match or input starts with font name
      return gfLower === inputLower || inputLower.startsWith(gfLower + ' ')
    })
    if (possibleMatch) {
      return possibleMatch
    }
  }

  return null
}

/**
 * Use Claude Vision for font analysis when other methods fail
 * This provides a detailed analysis and best-effort font matching
 */
async function analyzeWithClaudeVision(
  imageBase64: string
): Promise<FontMatch[]> {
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
                data: imageBase64,
              },
            },
            {
              type: 'text',
              text: `You are a professional typography expert. Analyze the font in this image and identify the EXACT Google Font being used.

CRITICAL: Return the EXACT Google Font name, not a description. You must identify the specific font.

IDENTIFICATION GUIDE - Look at these characteristics:
- Letter 'a': single-story (Montserrat, Poppins) vs double-story (Inter, Roboto)
- Letter 'g': open loop (Montserrat) vs closed loop (Inter)
- Letter 'e': horizontal bar height and curve
- Stroke weight: uniform (geometric) vs varied (humanist)
- Terminals: rounded (Nunito, Poppins) vs flat (Inter, Roboto)
- Width: condensed (Oswald, Bebas Neue) vs normal vs wide

COMMON FONTS IN SOCIAL MEDIA VIDEOS:
1. Montserrat - Geometric, round, wide, uniform stroke, distinctive single-story 'a'
2. Bebas Neue - UPPERCASE ONLY, very condensed, tall, bold
3. Anton - Extra bold, thick strokes, tight kerning, impact-style
4. Oswald - Condensed, tall, modern grotesque, flat terminals
5. Poppins - Geometric, circular, rounded terminals, friendly
6. Inter - High x-height, clean, slightly rounded, tech aesthetic
7. Roboto - Mechanical yet friendly, slightly condensed, Google's font
8. Playfair Display - High contrast serif, thin serifs, elegant
9. Bangers - Comic book style, irregular, playful
10. Permanent Marker - Hand-drawn marker texture
11. Nunito - Very rounded terminals, soft, friendly
12. Work Sans - Geometric, even stroke, modern
13. DM Sans - Geometric, low contrast, tech look
14. Raleway - Elegant, thin to bold, distinctive 'W'
15. Barlow Condensed - Industrial, condensed, modern

Return a JSON array of up to 3 matches:
[
  {
    "family": "Exact Google Font name (e.g., 'Montserrat', 'Bebas Neue', 'Anton')",
    "style": "Regular/Bold/Black/etc",
    "confidence": 0.0-1.0,
    "reasoning": "Brief explanation of identifying features"
  }
]

NEVER describe the font - NAME IT. If you see bold condensed text, determine if it's "Bebas Neue", "Oswald", "Anton", etc.

Return ONLY the JSON array.`,
            },
          ],
        },
      ],
    })

    const content = response.content[0]
    if (content.type !== 'text') {
      return []
    }

    let jsonStr = content.text.trim()
    if (jsonStr.startsWith('```')) {
      jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
    }

    const parsed = JSON.parse(jsonStr)
    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed.map((match: { family: string; style: string; confidence: number }) => {
      const googleFont = mapToGoogleFont(match.family)
      return {
        family: match.family,
        style: match.style || 'Regular',
        confidence: Math.min(0.95, match.confidence || 0.5), // Cap at 0.95 for vision-based
        source: 'claude-vision' as const,
        isGoogleFont: !!googleFont,
        googleFontFamily: googleFont || undefined,
      }
    })
  } catch (error) {
    console.error('Claude Vision font analysis failed:', error)
    return []
  }
}

/**
 * Identify font from an image using multiple methods
 *
 * Priority:
 * 1. WhatTheFont API (if configured) - Most accurate
 * 2. Claude Vision analysis - Good fallback
 * 3. Return empty results
 */
export async function identifyFontFromImage(
  imageBase64: string
): Promise<FontIdentificationResponse> {
  const startTime = Date.now()

  try {
    // Method 1: Try WhatTheFont API if configured
    if (isWhatTheFontConfigured()) {
      try {
        const wtfResult = await callWhatTheFontAPI(imageBase64)
        if (wtfResult.matches.length > 0) {
          return {
            ...wtfResult,
            processingTimeMs: Date.now() - startTime,
          }
        }
      } catch (error) {
        console.warn('WhatTheFont API failed, falling back to Claude Vision:', error)
      }
    }

    // Method 2: Use Claude Vision
    const visionMatches = await analyzeWithClaudeVision(imageBase64)

    if (visionMatches.length > 0) {
      return {
        success: true,
        matches: visionMatches,
        processingTimeMs: Date.now() - startTime,
      }
    }

    // No matches found
    return {
      success: false,
      matches: [],
      error: 'Could not identify font from image',
      processingTimeMs: Date.now() - startTime,
    }
  } catch (error) {
    return {
      success: false,
      matches: [],
      error: error instanceof Error ? error.message : 'Unknown error',
      processingTimeMs: Date.now() - startTime,
    }
  }
}

/**
 * Call the WhatTheFont API
 * Note: This requires a WHATTHEFONT_API_KEY environment variable
 */
async function callWhatTheFontAPI(imageBase64: string): Promise<FontIdentificationResponse> {
  const apiKey = process.env.WHATTHEFONT_API_KEY

  if (!apiKey) {
    throw new Error('WHATTHEFONT_API_KEY not configured')
  }

  // Convert base64 to binary for upload
  const binaryData = Buffer.from(imageBase64, 'base64')

  // Create form data
  const formData = new FormData()
  formData.append('image', new Blob([binaryData], { type: 'image/jpeg' }), 'font-sample.jpg')

  try {
    // WhatTheFont API endpoint
    const response = await fetch('https://api.myfonts.com/wtf/detect', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
      },
      body: formData,
    })

    if (!response.ok) {
      throw new Error(`WhatTheFont API error: ${response.status}`)
    }

    const data = await response.json()

    // Parse WhatTheFont response
    const matches: FontMatch[] = (data.results || []).slice(0, 5).map((result: {
      font_name: string
      font_style: string
      confidence: number
      foundry: string
      url: string
    }, index: number) => {
      const fontName = result.font_name || ''
      const googleFont = mapToGoogleFont(fontName)

      return {
        family: fontName,
        style: result.font_style || 'Regular',
        confidence: Math.max(0.5, 1 - (index * 0.1)), // Decrease confidence for lower matches
        source: 'whatthefont' as const,
        foundry: result.foundry,
        url: result.url,
        isGoogleFont: !!googleFont,
        googleFontFamily: googleFont || undefined,
      }
    })

    return {
      success: matches.length > 0,
      matches,
      processingTimeMs: 0, // Will be set by caller
    }
  } catch (error) {
    throw error
  }
}

/**
 * Get the best Google Font match from identification results
 */
export function getBestGoogleFontMatch(result: FontIdentificationResponse): string | null {
  if (!result.success || result.matches.length === 0) {
    return null
  }

  // First, look for matches that are already Google Fonts
  const googleFontMatch = result.matches.find((m) => m.isGoogleFont && m.googleFontFamily)
  if (googleFontMatch?.googleFontFamily) {
    return googleFontMatch.googleFontFamily
  }

  // Otherwise, try to map the top match
  const topMatch = result.matches[0]
  return mapToGoogleFont(topMatch.family)
}

/**
 * Identify font with enhanced accuracy using multiple frames
 */
export async function identifyFontFromFrames(
  frames: Array<{ imageBase64: string }>
): Promise<FontIdentificationResponse> {
  const startTime = Date.now()

  if (frames.length === 0) {
    return {
      success: false,
      matches: [],
      error: 'No frames provided',
      processingTimeMs: 0,
    }
  }

  // Analyze up to 3 frames for consistency
  const framesToAnalyze = frames.slice(0, 3)
  const allMatches: FontMatch[] = []

  // Process all frames in parallel for faster analysis
  const frameResults = await Promise.all(
    framesToAnalyze.map(async (frame) => {
      const result = await identifyFontFromImage(frame.imageBase64)
      return result.success ? result.matches : []
    })
  )

  // Flatten all matches from parallel results
  for (const matches of frameResults) {
    allMatches.push(...matches)
  }

  if (allMatches.length === 0) {
    return {
      success: false,
      matches: [],
      error: 'Could not identify font from any frame',
      processingTimeMs: Date.now() - startTime,
    }
  }

  // Aggregate matches by font family
  const matchCounts = new Map<string, { match: FontMatch; count: number; totalConfidence: number }>()

  for (const match of allMatches) {
    const key = match.googleFontFamily || match.family
    const existing = matchCounts.get(key)

    if (existing) {
      existing.count++
      existing.totalConfidence += match.confidence
      // Keep the match with highest confidence
      if (match.confidence > existing.match.confidence) {
        existing.match = match
      }
    } else {
      matchCounts.set(key, {
        match,
        count: 1,
        totalConfidence: match.confidence,
      })
    }
  }

  // Sort by count (consistency) then by average confidence
  const sortedMatches = Array.from(matchCounts.values())
    .map((entry) => ({
      ...entry.match,
      confidence: entry.totalConfidence / entry.count,
    }))
    .sort((a, b) => {
      // Prioritize matches found in multiple frames
      const aEntry = matchCounts.get(a.googleFontFamily || a.family)!
      const bEntry = matchCounts.get(b.googleFontFamily || b.family)!

      if (aEntry.count !== bEntry.count) {
        return bEntry.count - aEntry.count
      }
      return b.confidence - a.confidence
    })
    .slice(0, 5)

  return {
    success: true,
    matches: sortedMatches,
    processingTimeMs: Date.now() - startTime,
  }
}
