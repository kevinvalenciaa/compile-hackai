/**
 * WhatFontIs API Integration
 *
 * Uses the WhatFontIs.com API for font identification.
 * WhatFontIs has a database of 990K+ fonts (largest independent font finder).
 *
 * API Documentation: https://www.whatfontis.com/API-identify-fonts-from-image.html
 *
 * IMPORTANT: This API works best with cropped text regions, not full video frames.
 * The integration now supports automatic caption region cropping for better results.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharp = require('sharp')
import { mapToGoogleFont } from './whatthefont'

/**
 * Bounding box for caption/text region
 */
export interface CaptionBoundingBox {
  x: number       // Left edge in pixels
  y: number       // Top edge in pixels
  width: number   // Width in pixels
  height: number  // Height in pixels
}

/**
 * WhatFontIs API response structure
 */
export interface WhatFontIsResult {
  title: string // Font name
  url: string // Link to font on WhatFontIs
  image: string // Preview image URL
}

/**
 * Normalized font match from WhatFontIs
 */
export interface WhatFontIsMatch {
  family: string
  confidence: number
  source: 'whatfontis'
  url?: string
  previewImage?: string
  isGoogleFont: boolean
  googleFontFamily?: string
}

/**
 * WhatFontIs identification response
 */
export interface WhatFontIsResponse {
  success: boolean
  matches: WhatFontIsMatch[]
  error?: string
  processingTimeMs: number
}

/**
 * Check if WhatFontIs API is configured
 */
export function isWhatFontIsConfigured(): boolean {
  const configured = !!process.env.WHATFONTIS_API_KEY
  if (!configured) {
    console.log('[WhatFontIs] API key not configured in environment')
  }
  return configured
}

/**
 * Extract font family from WhatFontIs title
 * WhatFontIs returns names like "Montserrat Bold" or "Helvetica-Bold-Oblique"
 */
function extractFontFamily(title: string): string {
  // Remove common weight/style suffixes
  let family = title
    .replace(/[-_]/g, ' ')
    .replace(/\s+(Bold|Regular|Medium|Light|Black|Heavy|Extra|Semi|Thin|Italic|Oblique|Condensed|Narrow|Wide|Extended)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  // If the result is empty or too short, use original with basic cleanup
  if (family.length < 2) {
    family = title.replace(/[-_]/g, ' ').trim()
  }

  return family
}

/**
 * Crop a caption region from an image
 *
 * @param imageBase64 - Base64 encoded image data
 * @param boundingBox - Bounding box of the caption region
 * @param padding - Extra padding around the bounding box (pixels)
 * @returns Cropped image as base64
 */
async function cropCaptionRegion(
  imageBase64: string,
  boundingBox: CaptionBoundingBox,
  padding: number = 20
): Promise<string> {
  // Strip data URI prefix if present
  const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '')
  const imageBuffer = Buffer.from(cleanBase64, 'base64')

  // Get image dimensions
  const metadata = await sharp(imageBuffer).metadata()
  const imgWidth = metadata.width || 1920
  const imgHeight = metadata.height || 1080

  // Calculate crop region with padding, ensuring it stays within bounds
  const left = Math.max(0, Math.floor(boundingBox.x - padding))
  const top = Math.max(0, Math.floor(boundingBox.y - padding))
  const cropWidth = Math.min(
    imgWidth - left,
    Math.ceil(boundingBox.width + padding * 2)
  )
  const cropHeight = Math.min(
    imgHeight - top,
    Math.ceil(boundingBox.height + padding * 2)
  )

  // Validate crop dimensions
  if (cropWidth < 10 || cropHeight < 10) {
    console.warn('[WhatFontIs] Crop region too small, using original image')
    return cleanBase64
  }

  // Crop the region and enhance for better text detection
  // WhatFontIs OCR works better with high-contrast images
  const croppedBuffer = await sharp(imageBuffer)
    .extract({ left, top, width: cropWidth, height: cropHeight })
    // Enhance contrast for better OCR
    .modulate({ brightness: 1.1 })
    .sharpen({ sigma: 1.5 })
    // Normalize to improve contrast
    .normalize()
    .png() // Use PNG for better text quality
    .toBuffer()

  console.log(`[WhatFontIs] Cropped caption region: ${cropWidth}x${cropHeight} from ${imgWidth}x${imgHeight} (enhanced)`)

  return croppedBuffer.toString('base64')
}

/**
 * Detect text region in an image using contrast analysis
 * This is a fallback when no bounding box is provided
 *
 * @param imageBase64 - Base64 encoded image data
 * @returns Estimated bounding box of text region, or null if not found
 */
async function detectTextRegion(imageBase64: string): Promise<CaptionBoundingBox | null> {
  try {
    // Strip data URI prefix if present
    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '')
    const imageBuffer = Buffer.from(cleanBase64, 'base64')

    // Get image dimensions
    const metadata = await sharp(imageBuffer).metadata()
    const imgWidth = metadata.width || 1920
    const imgHeight = metadata.height || 1080

    // Convert to grayscale and extract raw pixels
    const { data, info } = await sharp(imageBuffer)
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true })

    const pixels = new Uint8Array(data)
    const width = info.width
    const height = info.height

    // Scan for high-contrast regions (text typically has high contrast)
    // Focus on bottom 60% of frame where captions usually appear
    const startY = Math.floor(height * 0.4)
    const endY = height

    // Find rows with high contrast
    const rowContrasts: { y: number; contrast: number }[] = []

    for (let y = startY; y < endY; y++) {
      let rowMin = 255
      let rowMax = 0
      let rowSum = 0

      for (let x = 0; x < width; x++) {
        const pixel = pixels[y * width + x]
        rowMin = Math.min(rowMin, pixel)
        rowMax = Math.max(rowMax, pixel)
        rowSum += pixel
      }

      const contrast = rowMax - rowMin
      const avgBrightness = rowSum / width

      // Look for rows with both high contrast AND bright pixels (white text)
      if (contrast > 100 && avgBrightness > 50) {
        rowContrasts.push({ y, contrast })
      }
    }

    if (rowContrasts.length < 5) {
      console.log('[WhatFontIs] No clear text region detected')
      return null
    }

    // Group consecutive rows into clusters (captions are usually continuous)
    // This helps avoid merging separate text areas (title + captions)
    const clusters: { minY: number; maxY: number; rows: number }[] = []
    let currentCluster: { minY: number; maxY: number; rows: number } | null = null

    // Sort rows by Y position
    const sortedRows = rowContrasts.sort((a, b) => a.y - b.y)

    for (const row of sortedRows) {
      if (!currentCluster) {
        currentCluster = { minY: row.y, maxY: row.y, rows: 1 }
      } else if (row.y - currentCluster.maxY <= 15) {
        // Continue cluster if row is within 15px of previous
        currentCluster.maxY = row.y
        currentCluster.rows++
      } else {
        // Start new cluster
        clusters.push(currentCluster)
        currentCluster = { minY: row.y, maxY: row.y, rows: 1 }
      }
    }
    if (currentCluster) {
      clusters.push(currentCluster)
    }

    // Find the best cluster (prefer larger clusters in the bottom half)
    // Sort by: position in bottom half, then by row count
    const bestCluster = clusters.sort((a, b) => {
      const aInBottom = a.minY > height * 0.5 ? 1 : 0
      const bInBottom = b.minY > height * 0.5 ? 1 : 0
      if (aInBottom !== bInBottom) return bInBottom - aInBottom
      return b.rows - a.rows
    })[0]

    if (!bestCluster || bestCluster.rows < 3) {
      console.log('[WhatFontIs] No significant text cluster found')
      return null
    }

    const minY = bestCluster.minY
    const maxY = bestCluster.maxY

    console.log(`[WhatFontIs] Found ${clusters.length} text clusters, using cluster with ${bestCluster.rows} rows at Y=${minY}-${maxY}`)

    // For horizontal bounds, analyze columns in the detected rows
    let minX = width
    let maxX = 0

    for (let y = minY; y <= maxY; y++) {
      for (let x = 0; x < width; x++) {
        const pixel = pixels[y * width + x]
        // Look for bright pixels (likely text)
        if (pixel > 150) {
          minX = Math.min(minX, x)
          maxX = Math.max(maxX, x)
        }
      }
    }

    // Add some margin
    const margin = 30
    const boundingBox: CaptionBoundingBox = {
      x: Math.max(0, minX - margin),
      y: Math.max(0, minY - margin),
      width: Math.min(imgWidth, maxX - minX + margin * 2),
      height: Math.min(imgHeight, maxY - minY + margin * 2),
    }

    // Validate the bounding box - reject if it's too small or too tall
    if (boundingBox.width < 50 || boundingBox.height < 20) {
      console.log('[WhatFontIs] Detected region too small')
      return null
    }

    // Captions can span most of the frame width, but height should be reasonable
    // Reject only if height is > 40% of frame (likely detecting whole video, not just text)
    // Also reject if both width AND height are very large (likely full frame detection)
    if (boundingBox.height > imgHeight * 0.4) {
      console.log('[WhatFontIs] Detected region too tall (height > 40% of frame)')
      return null
    }

    // If width is nearly full frame AND height is > 25%, probably not just captions
    if (boundingBox.width > imgWidth * 0.95 && boundingBox.height > imgHeight * 0.25) {
      console.log('[WhatFontIs] Detected region covers too much of frame')
      return null
    }

    console.log(`[WhatFontIs] Detected text region: ${boundingBox.width}x${boundingBox.height} at (${boundingBox.x}, ${boundingBox.y})`)
    return boundingBox
  } catch (error) {
    console.warn('[WhatFontIs] Text region detection failed:', error)
    return null
  }
}

/**
 * Call the WhatFontIs API
 *
 * @param imageBase64 - Base64 encoded image data (without data:image prefix)
 * @param options - Optional configuration
 * @returns Font identification results
 */
export async function identifyFontWithWhatFontIs(
  imageBase64: string,
  options?: {
    limit?: number // Number of results (1-20, default 10)
    freeOnly?: boolean // Only return free fonts
    detectTextBoxes?: boolean // Auto-detect text boxes (default true)
  }
): Promise<WhatFontIsResponse> {
  const startTime = Date.now()
  const apiKey = process.env.WHATFONTIS_API_KEY

  if (!apiKey) {
    return {
      success: false,
      matches: [],
      error: 'WHATFONTIS_API_KEY not configured',
      processingTimeMs: Date.now() - startTime,
    }
  }

  try {
    // Strip data URI prefix if present (API expects raw base64)
    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '')

    // Prepare request payload as form data (API expects application/x-www-form-urlencoded)
    const formData = new URLSearchParams()
    formData.append('API_KEY', apiKey)
    formData.append('IMAGEBASE64', '1') // 1 = using base64 image
    formData.append('urlimagebase64', cleanBase64)
    formData.append('urlimage', '') // Empty for base64 mode
    formData.append('NOTTEXTBOXSDETECTION', options?.detectTextBoxes === false ? '1' : '0')
    formData.append('FREEFONTS', options?.freeOnly ? '1' : '0')
    formData.append('limit', String(Math.min(20, Math.max(1, options?.limit || 10))))

    console.log(`[WhatFontIs] Sending request to API... (key: ${apiKey?.slice(0, 4)}***)`)

    const response = await fetch('https://www.whatfontis.com/api2/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formData.toString(),
    })

    // Handle error codes
    if (!response.ok) {
      const errorCode = response.status
      let errorMessage = `WhatFontIs API error: ${errorCode}`

      // Try to get error body for more details
      let errorBody = ''
      try {
        errorBody = await response.text()
      } catch {
        // Ignore
      }

      switch (errorCode) {
        case 429:
          errorMessage = 'WhatFontIs API rate limit exceeded (200 requests/day)'
          break
        case 409:
          errorMessage = 'WhatFontIs API key not provided or invalid'
          break
        case 420:
          errorMessage = 'WhatFontIs API is currently down'
          break
        case 422:
          // 422 often means "no text found" - this is expected for full video frames
          // The API works better with cropped text regions
          if (errorBody.includes('No chars found') || errorBody.includes('No textbox')) {
            errorMessage = 'WhatFontIs: No text detected in image (try cropped caption region)'
          } else {
            errorMessage = 'WhatFontIs could not process the image'
          }
          break
      }

      // Only log as error for actual failures, not for "no text found" which is expected
      const logLevel = errorCode === 422 ? 'warn' : 'error'
      console[logLevel](`[WhatFontIs] ${errorMessage}`, errorBody ? `(${errorBody.slice(0, 100)})` : '')
      return {
        success: false,
        matches: [],
        error: errorMessage,
        processingTimeMs: Date.now() - startTime,
      }
    }

    const data = await response.json()

    // WhatFontIs returns an array of results
    if (!Array.isArray(data) || data.length === 0) {
      console.log('[WhatFontIs] No fonts identified')
      return {
        success: false,
        matches: [],
        error: 'No fonts identified',
        processingTimeMs: Date.now() - startTime,
      }
    }

    // Parse and normalize results
    const matches: WhatFontIsMatch[] = data.map(
      (result: WhatFontIsResult, index: number) => {
        const rawFamily = result.title || ''
        const cleanFamily = extractFontFamily(rawFamily)
        const googleFont = mapToGoogleFont(cleanFamily) || mapToGoogleFont(rawFamily)

        // WhatFontIs doesn't return confidence scores, so we calculate based on rank
        // Top result gets 0.95, decreasing by 0.05 for each subsequent result
        const confidence = Math.max(0.5, 0.95 - index * 0.05)

        return {
          family: cleanFamily,
          confidence,
          source: 'whatfontis' as const,
          url: result.url,
          previewImage: result.image,
          isGoogleFont: !!googleFont,
          googleFontFamily: googleFont || undefined,
        }
      }
    )

    console.log(
      `[WhatFontIs] Identified ${matches.length} fonts. Top match: ${matches[0]?.family} -> ${matches[0]?.googleFontFamily || 'no Google Font match'}`
    )

    return {
      success: true,
      matches,
      processingTimeMs: Date.now() - startTime,
    }
  } catch (error) {
    console.error('[WhatFontIs] Error:', error)
    return {
      success: false,
      matches: [],
      error: error instanceof Error ? error.message : 'Unknown error',
      processingTimeMs: Date.now() - startTime,
    }
  }
}

/**
 * Frame data with optional bounding box for caption cropping
 */
export interface WhatFontIsFrame {
  imageBase64: string
  boundingBox?: CaptionBoundingBox  // Optional: if provided, will crop to this region
}

/**
 * Identify font from multiple frames using WhatFontIs
 * Aggregates results across frames for better accuracy
 *
 * IMPROVED: Now supports automatic caption region cropping for better API results.
 * The WhatFontIs API works much better with cropped text images than full video frames.
 *
 * @param frames - Array of frames, each can optionally include a bounding box
 * @param options - API options
 * @returns Font identification results
 */
export async function identifyFontFromFramesWithWhatFontIs(
  frames: Array<{ imageBase64: string; boundingBox?: CaptionBoundingBox }>,
  options?: {
    limit?: number
    freeOnly?: boolean
    autoCrop?: boolean  // If true (default), auto-detect and crop caption region
  }
): Promise<WhatFontIsResponse> {
  const startTime = Date.now()
  const autoCrop = options?.autoCrop !== false  // Default to true

  if (frames.length === 0) {
    return {
      success: false,
      matches: [],
      error: 'No frames provided',
      processingTimeMs: 0,
    }
  }

  // Analyze up to 3 frames
  const framesToAnalyze = frames.slice(0, 3)
  const allMatches: WhatFontIsMatch[] = []

  // Process all frames in parallel for faster analysis
  const frameResults = await Promise.all(
    framesToAnalyze.map(async (frame) => {
      try {
        let imageToAnalyze = frame.imageBase64

        // Try to crop to caption region for better API results
        if (frame.boundingBox) {
          // Use provided bounding box
          console.log('[WhatFontIs] Using provided bounding box for cropping')
          try {
            imageToAnalyze = await cropCaptionRegion(frame.imageBase64, frame.boundingBox)
          } catch (cropError) {
            console.warn('[WhatFontIs] Cropping with provided bbox failed, using original:', cropError)
          }
        } else if (autoCrop) {
          // Try to auto-detect text region
          console.log('[WhatFontIs] Attempting auto-detection of text region...')
          const detectedBbox = await detectTextRegion(frame.imageBase64)
          if (detectedBbox) {
            try {
              imageToAnalyze = await cropCaptionRegion(frame.imageBase64, detectedBbox)
            } catch (cropError) {
              console.warn('[WhatFontIs] Cropping with detected bbox failed, using original:', cropError)
            }
          }
        }

        const result = await identifyFontWithWhatFontIs(imageToAnalyze, options)
        if (result.success && result.matches.length > 0) {
          return result.matches
        }
        return []
      } catch (error) {
        console.warn('[WhatFontIs] Frame analysis failed:', error)
        return []
      }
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

  // Aggregate matches by font family (prefer Google Font family if available)
  const matchCounts = new Map<
    string,
    { match: WhatFontIsMatch; count: number; totalConfidence: number }
  >()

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

  // Sort by count (consistency across frames) then by average confidence
  const sortedMatches = Array.from(matchCounts.values())
    .map((entry) => ({
      ...entry.match,
      // Boost confidence for fonts found in multiple frames
      confidence: Math.min(
        0.98,
        (entry.totalConfidence / entry.count) * (1 + entry.count * 0.05)
      ),
    }))
    .sort((a, b) => {
      const aEntry = matchCounts.get(a.googleFontFamily || a.family)!
      const bEntry = matchCounts.get(b.googleFontFamily || b.family)!

      // Prioritize matches found in multiple frames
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
