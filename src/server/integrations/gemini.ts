/**
 * Gemini API Integration - Nano Banana Pro
 *
 * Uses Google's Nano Banana Pro (Gemini 3 Pro Image) for AI-powered
 * thumbnail generation with text properly layered behind subjects.
 */

const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models'
const MODEL_NAME = 'gemini-3-pro-image-preview'

/**
 * Get the Gemini API key from environment
 */
function getApiKey(): string | null {
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || null
}

/**
 * Check if Gemini integration is available
 */
export function isGeminiConfigured(): boolean {
  return !!getApiKey()
}

interface ThumbnailGenerationResult {
  success: boolean
  imageBase64?: string
  error?: string
}

/**
 * Generate a thumbnail using Nano Banana Pro
 *
 * Takes a frame image and generates a complete thumbnail with
 * text layered behind the subject.
 */
export async function generateThumbnailWithNanoBanana(
  frameBase64: string,
  title: string,
  subtitle?: string,
  options: {
    width?: number
    height?: number
    titleColor?: string
    style?: string
  } = {}
): Promise<ThumbnailGenerationResult> {
  const apiKey = getApiKey()

  if (!apiKey) {
    return {
      success: false,
      error: 'GEMINI_API_KEY not configured'
    }
  }

  const {
    width = 1080,
    height = 1920,
    titleColor = 'yellow',
    style = 'bold, eye-catching YouTube thumbnail'
  } = options

  // Build the prompt for thumbnail generation
  const prompt = buildThumbnailPrompt(title, subtitle, titleColor, style, width, height)

  console.log('[Gemini] Generating thumbnail with Nano Banana Pro...')
  console.log(`[Gemini] Title: "${title}", Subtitle: "${subtitle || 'none'}"`)

  try {
    // Prepare the image data
    const imageData = frameBase64.replace(/^data:image\/\w+;base64,/, '')

    const requestBody = {
      contents: [
        {
          parts: [
            {
              text: prompt
            },
            {
              inlineData: {
                mimeType: 'image/jpeg',
                data: imageData
              }
            }
          ]
        }
      ],
      generationConfig: {
        responseModalities: ['IMAGE']
      }
    }

    const response = await fetch(
      `${GEMINI_API_URL}/${MODEL_NAME}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(requestBody)
      }
    )

    if (!response.ok) {
      const errorText = await response.text()
      console.error('[Gemini] API error:', response.status, errorText)
      return {
        success: false,
        error: `Gemini API error: ${response.status} - ${errorText}`
      }
    }

    const result = await response.json()

    // Extract image from response
    const imageBase64 = extractImageFromResponse(result)

    if (!imageBase64) {
      console.error('[Gemini] No image in response:', JSON.stringify(result, null, 2))
      return {
        success: false,
        error: 'No image generated in response'
      }
    }

    console.log('[Gemini] Thumbnail generated successfully')

    return {
      success: true,
      imageBase64: `data:image/png;base64,${imageBase64}`
    }
  } catch (error) {
    console.error('[Gemini] Error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }
  }
}

/**
 * Build the prompt for thumbnail generation
 */
function buildThumbnailPrompt(
  title: string,
  subtitle: string | undefined,
  titleColor: string,
  style: string,
  width: number,
  height: number
): string {
  const subtitleText = subtitle ? `\n- Small subtitle text above the title: "${subtitle}" (white/light color, italic, smaller font)` : ''
  const isPortrait = height > width
  const aspectRatio = isPortrait ? '9:16 portrait' : '16:9 landscape'

  return `Edit this image to create a ${style}.

IMAGE DIMENSIONS: ${width}x${height} pixels (${aspectRatio})

CRITICAL TEXT REQUIREMENTS:
- Add bold title text: "${title}"
- TEXT MUST FIT COMPLETELY within the image - do NOT let any text get cut off at edges
- Size the text so it fills about 60-70% of the image width maximum
- If the title is long, break it into multiple lines
- The title should be ${titleColor} with a thick black outline/stroke for readability
- Layer the text BEHIND the person/subject - the person should appear IN FRONT of the text (ENSURE THIS!)
- Position the text in the upper portion of the image, leaving padding from all edges${subtitleText}
- Keep the person/subject fully visible and unobstructed
- Use a bold condensed sans-serif font style (like Impact or Bebas Neue)

LAYOUT:
- Leave at least 5% padding from all edges
- Center the text horizontally
- Text should be in the top 40% of the image
- Make sure ALL characters are fully visible

BIGGEST REQUIREMENT: The final image should look like a professional YouTube thumbnail where the text appears to be behind the person, creating depth.`
}

/**
 * Extract base64 image data from Gemini response
 */
function extractImageFromResponse(response: unknown): string | null {
  try {
    const resp = response as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: {
              data?: string
              mimeType?: string
            }
            text?: string
          }>
        }
      }>
    }

    const candidates = resp.candidates
    if (!candidates || candidates.length === 0) {
      return null
    }

    const parts = candidates[0]?.content?.parts
    if (!parts) {
      return null
    }

    // Find the image part
    for (const part of parts) {
      if (part.inlineData?.data) {
        return part.inlineData.data
      }
    }

    return null
  } catch {
    return null
  }
}
