/**
 * Caption Style Extractor
 *
 * Uses Claude Vision API to analyze video frames and extract caption styling information.
 * This includes font characteristics, colors, positioning, and animation hints.
 */

import Anthropic from '@anthropic-ai/sdk'
import type {
  ExtendedCaptionStyle,
  CaptionAnimationType,
  TextShadow,
} from '@/shared/types/style'
import { DEFAULT_EXTENDED_CAPTION_STYLE } from '@/shared/types/style'
import { base64ToDataUrl, type ExtractedFrame } from './frameExtractor'

// Initialize Anthropic client
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
})

/**
 * Raw caption analysis result from Claude Vision
 */
interface CaptionAnalysisRaw {
  hasCaption: boolean
  fontFamily?: string
  estimatedFontSize?: 'small' | 'medium' | 'large' | 'xlarge'
  fontWeight?: 'normal' | 'bold' | 'black'
  textColor?: string
  hasStroke?: boolean
  strokeColor?: string
  hasBackground?: boolean
  backgroundColor?: string
  position?: 'top' | 'center' | 'bottom'
  animation?: string
  highlightColor?: string
  textTransform?: 'none' | 'uppercase' | 'lowercase'
  hasShadow?: boolean
  letterSpacing?: 'normal' | 'wide' | 'tight'
  behindSubject?: boolean
}

/**
 * Analyze a single frame for caption styling
 */
async function analyzeFrameForCaptions(
  frameBase64: string
): Promise<CaptionAnalysisRaw | null> {
  try {
    const response = await anthropic.messages.create({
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
              text: `Analyze the caption/text styling in this video frame. If visible captions or text overlays exist, extract the following properties and return as JSON only (no markdown, no explanation):

{
  "hasCaption": boolean,
  "fontFamily": "estimated font family (e.g., 'sans-serif bold', 'Inter', 'Montserrat', 'Roboto')",
  "estimatedFontSize": "small|medium|large|xlarge",
  "fontWeight": "normal|bold|black",
  "textColor": "#hexcolor",
  "hasStroke": boolean,
  "strokeColor": "#hexcolor or null",
  "hasBackground": boolean,
  "backgroundColor": "#hexcolor with alpha or null",
  "position": "top|center|bottom",
  "animation": "none|highlight|pop|fade (best guess based on styling cues)",
  "highlightColor": "#hexcolor or null (if certain words appear emphasized)",
  "textTransform": "none|uppercase|lowercase",
  "hasShadow": boolean,
  "letterSpacing": "normal|wide|tight",
  "behindSubject": boolean (true if text appears layered behind a person/subject)
}

If no captions are visible, return: { "hasCaption": false }

Return ONLY the JSON object, nothing else.`,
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
 * Map font size estimate to actual pixel value
 */
function mapFontSize(estimate?: 'small' | 'medium' | 'large' | 'xlarge'): number {
  switch (estimate) {
    case 'small': return 18
    case 'medium': return 24
    case 'large': return 36
    case 'xlarge': return 48
    default: return 24
  }
}

/**
 * Map font weight estimate to CSS value
 */
function mapFontWeight(estimate?: 'normal' | 'bold' | 'black'): number {
  switch (estimate) {
    case 'normal': return 400
    case 'bold': return 700
    case 'black': return 900
    default: return 700
  }
}

/**
 * Map font family estimate to CSS value
 */
function mapFontFamily(estimate?: string): string {
  if (!estimate) return 'Inter, sans-serif'

  // Normalize common font names
  const normalized = estimate.toLowerCase()

  if (normalized.includes('montserrat')) return 'Montserrat, sans-serif'
  if (normalized.includes('inter')) return 'Inter, sans-serif'
  if (normalized.includes('roboto')) return 'Roboto, sans-serif'
  if (normalized.includes('arial')) return 'Arial, sans-serif'
  if (normalized.includes('helvetica')) return 'Helvetica, sans-serif'
  if (normalized.includes('poppins')) return 'Poppins, sans-serif'

  // If it mentions bold/black, assume a bold sans-serif
  if (normalized.includes('bold') || normalized.includes('black')) {
    return 'Inter, sans-serif'
  }

  // Default to Inter
  return 'Inter, sans-serif'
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

/**
 * Map letter spacing estimate
 */
function mapLetterSpacing(estimate?: 'normal' | 'wide' | 'tight'): number {
  switch (estimate) {
    case 'wide': return 2
    case 'tight': return -1
    default: return 0
  }
}

/**
 * Convert raw analysis to ExtendedCaptionStyle
 */
function rawToExtendedStyle(raw: CaptionAnalysisRaw): ExtendedCaptionStyle {
  return {
    fontFamily: mapFontFamily(raw.fontFamily),
    fontSize: mapFontSize(raw.estimatedFontSize),
    fontWeight: mapFontWeight(raw.fontWeight),
    color: raw.textColor || '#ffffff',
    strokeColor: raw.hasStroke ? (raw.strokeColor || '#000000') : null,
    strokeWidth: raw.hasStroke ? 3 : 0,
    backgroundColor: raw.hasBackground ? (raw.backgroundColor || 'rgba(0,0,0,0.7)') : 'transparent',
    position: raw.position || 'bottom',
    animation: mapAnimation(raw.animation),
    highlightColor: raw.highlightColor || null,
    letterSpacing: mapLetterSpacing(raw.letterSpacing),
    textTransform: raw.textTransform || 'none',
    shadow: raw.hasShadow ? {
      offsetX: 2,
      offsetY: 2,
      blur: 4,
      color: 'rgba(0,0,0,0.5)',
    } : null,
    behindSubject: raw.behindSubject || false,
  }
}

/**
 * Aggregate multiple caption analyses into a single style
 * Uses mode (most common value) for categorical properties
 * Uses average for numerical properties
 */
function aggregateAnalyses(analyses: CaptionAnalysisRaw[]): ExtendedCaptionStyle {
  if (analyses.length === 0) {
    return { ...DEFAULT_EXTENDED_CAPTION_STYLE } as unknown as ExtendedCaptionStyle
  }

  if (analyses.length === 1) {
    return rawToExtendedStyle(analyses[0])
  }

  // Aggregate categorical values (use mode)
  const fontFamilies = analyses.map(a => a.fontFamily).filter(Boolean)
  const fontSizes = analyses.map(a => a.estimatedFontSize).filter(Boolean)
  const fontWeights = analyses.map(a => a.fontWeight).filter(Boolean)
  const positions = analyses.map(a => a.position).filter(Boolean)
  const animations = analyses.map(a => a.animation).filter(Boolean)
  const textTransforms = analyses.map(a => a.textTransform).filter(Boolean)

  // Aggregate colors (use most common)
  const textColors = analyses.map(a => a.textColor).filter(Boolean)
  const strokeColors = analyses.filter(a => a.hasStroke).map(a => a.strokeColor).filter(Boolean)
  const highlightColors = analyses.map(a => a.highlightColor).filter(Boolean)

  // Aggregate booleans (use majority)
  const hasStrokeCount = analyses.filter(a => a.hasStroke).length
  const hasBackgroundCount = analyses.filter(a => a.hasBackground).length
  const hasShadowCount = analyses.filter(a => a.hasShadow).length
  const behindSubjectCount = analyses.filter(a => a.behindSubject).length

  const majorityThreshold = analyses.length / 2

  return {
    fontFamily: mapFontFamily(mode(fontFamilies)),
    fontSize: mapFontSize(mode(fontSizes) as 'small' | 'medium' | 'large' | 'xlarge'),
    fontWeight: mapFontWeight(mode(fontWeights) as 'normal' | 'bold' | 'black'),
    color: mode(textColors) || '#ffffff',
    strokeColor: hasStrokeCount > majorityThreshold ? (mode(strokeColors) || '#000000') : null,
    strokeWidth: hasStrokeCount > majorityThreshold ? 3 : 0,
    backgroundColor: hasBackgroundCount > majorityThreshold ? 'rgba(0,0,0,0.7)' : 'transparent',
    position: (mode(positions) as 'top' | 'center' | 'bottom') || 'bottom',
    animation: mapAnimation(mode(animations)),
    highlightColor: mode(highlightColors) || null,
    letterSpacing: 0,
    textTransform: (mode(textTransforms) as 'none' | 'uppercase' | 'lowercase') || 'none',
    shadow: hasShadowCount > majorityThreshold ? {
      offsetX: 2,
      offsetY: 2,
      blur: 4,
      color: 'rgba(0,0,0,0.5)',
    } : null,
    behindSubject: behindSubjectCount > majorityThreshold,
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
 * Extract caption style from multiple video frames
 *
 * Analyzes each frame and aggregates results for accuracy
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

  const analyses: CaptionAnalysisRaw[] = []

  // Analyze each frame
  for (const frame of frames) {
    const analysis = await analyzeFrameForCaptions(frame.imageBase64)

    if (analysis?.hasCaption) {
      analyses.push(analysis)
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

  // Aggregate results
  return aggregateAnalyses(analyses)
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
