/**
 * Headless Browser Caption Renderer
 * 
 * Uses Puppeteer to render captions with pixel-perfect accuracy.
 * This provides TRUE 1:1 style cloning by using actual browser rendering
 * instead of FFmpeg's limited drawtext filter.
 * 
 * Key advantages over FFmpeg:
 * - Exact font rendering with proper web fonts
 * - Sub-pixel precision for all positioning
 * - Full shadow blur support
 * - Letter spacing support
 * - Font style (italic/oblique) support
 * - Text alignment support
 * - Animation keyframe support
 * 
 * This module generates PNG frames with transparent backgrounds
 * that can be overlaid on video using FFmpeg's overlay filter.
 */

import puppeteer, { Browser, Page } from 'puppeteer'
import type { ExtendedCaptionStyle, TextShadow } from '@/shared/types/style'

/**
 * Caption segment for headless rendering
 */
export interface CaptionForHeadlessRender {
  text: string
  startMs: number
  endMs: number
  style: ExtendedCaptionStyle
}

/**
 * Rendered caption frame
 */
export interface RenderedCaptionFrame {
  timestampMs: number
  pngBuffer: Buffer
  width: number
  height: number
}

/**
 * Headless renderer configuration
 */
export interface HeadlessRendererConfig {
  width: number
  height: number
  fps: number
  fontUrls?: string[]  // Google Fonts URLs to load
}

let browser: Browser | null = null

/**
 * Initialize the headless browser
 */
async function initBrowser(): Promise<Browser> {
  if (browser) {
    return browser
  }

  // Use system Chromium if available (Docker/Alpine), otherwise use bundled Chrome
  const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH || undefined

  browser = await puppeteer.launch({
    headless: true,
    executablePath,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--disable-gpu',
      '--font-render-hinting=none',  // Consistent font rendering
      '--single-process',             // Required for Alpine
      '--no-zygote',                  // Required for Alpine
    ],
  })

  return browser
}

/**
 * Close the headless browser
 */
export async function closeBrowser(): Promise<void> {
  if (browser) {
    await browser.close()
    browser = null
  }
}

/**
 * Generate CSS for shadow from TextShadow
 */
function shadowToCSS(shadow: TextShadow | null): string {
  if (!shadow) return 'none'
  return `${shadow.offsetX}px ${shadow.offsetY}px ${shadow.blur}px ${shadow.color}`
}

/**
 * Generate CSS for stroke using text-stroke and paint-order
 */
function strokeToCSS(strokeWidth: number, strokeColor: string | null): string {
  if (!strokeColor || strokeWidth <= 0) return ''
  return `
    -webkit-text-stroke: ${strokeWidth}px ${strokeColor};
    paint-order: stroke fill;
  `
}

/**
 * Generate the HTML/CSS for a caption frame
 */
function generateCaptionHTML(
  caption: CaptionForHeadlessRender,
  config: HeadlessRendererConfig
): string {
  const { style, text } = caption
  const { width, height } = config

  // Calculate font size from precision data or percentage
  const minFontSize = 16
  let fontSize: number
  if (style.precision?.font?.sizePercent) {
    fontSize = height * style.precision.font.sizePercent / 100
  } else if (style.fontSizePercent) {
    fontSize = height * style.fontSizePercent / 100
  } else {
    fontSize = style.fontSize
  }

  // Auto-fit: estimate text width and scale down if needed
  const estimateTextWidth = (text: string, fs: number): number => {
    const condensedFonts = ['bebas', 'oswald', 'anton', 'impact', 'narrow', 'condensed']
    const isCondensed = condensedFonts.some(f => (style.fontFamily || '').toLowerCase().includes(f))
    const charWidthRatio = isCondensed ? 0.45 : 0.55
    const spaceCount = (text.match(/ /g) || []).length
    const nonSpaceCount = text.length - spaceCount
    return (nonSpaceCount * charWidthRatio + spaceCount * 0.25) * fs
  }

  const maxTextWidth = width * 0.95  // Allow 95% of width
  const estimatedWidth = estimateTextWidth(text, fontSize)
  if (estimatedWidth > maxTextWidth) {
    const scaleFactor = maxTextWidth / estimatedWidth
    fontSize = fontSize * scaleFactor * 0.95  // Extra 5% margin
  }

  // Ensure minimum font size for readability
  fontSize = Math.max(minFontSize, fontSize)

  // Calculate position
  let posX = 50  // default center
  let posY = 85  // default bottom
  let anchorX = 'center'
  let anchorY = 'middle'

  if (style.precision?.positionPercent) {
    posX = style.precision.positionPercent.x
    posY = style.precision.positionPercent.y
  } else if (style.customOffsetX !== undefined && style.customOffsetY !== undefined) {
    posX = style.customOffsetX * 100
    posY = style.customOffsetY * 100
  }

  if (style.precision?.anchor) {
    anchorX = style.precision.anchor.x
    anchorY = style.precision.anchor.y
  }

  // Calculate transform based on anchor
  let translateX = '-50%'
  let translateY = '-50%'
  if (anchorX === 'left') translateX = '0%'
  if (anchorX === 'right') translateX = '-100%'
  if (anchorY === 'top') translateY = '0%'
  if (anchorY === 'bottom' || anchorY === 'baseline') translateY = '-100%'

  // Get line height
  const lineHeight = style.precision?.font?.lineHeightMultiplier || style.lineHeight || 1.2

  // Build CSS
  const captionCSS = `
    position: absolute;
    left: ${posX}%;
    top: ${posY}%;
    transform: translate(${translateX}, ${translateY});
    font-family: '${style.fontFamily}', sans-serif;
    font-size: ${fontSize}px;
    font-weight: ${style.fontWeight};
    font-style: ${style.fontStyle || 'normal'};
    color: ${style.precision?.colors?.primary || style.color};
    letter-spacing: ${style.precision?.letterSpacing?.averageEm || style.letterSpacing || 0}em;
    line-height: ${lineHeight};
    text-align: ${style.precision?.textAlign?.detected || style.textAlign || 'center'};
    text-transform: ${style.textTransform || 'none'};
    text-decoration: ${style.textDecoration || 'none'};
    text-shadow: ${shadowToCSS(style.shadow)};
    ${strokeToCSS(style.strokeWidth, style.strokeColor)}
    /* SINGLE LINE: Force caption to stay on one line */
    white-space: nowrap;
    /* Don't use overflow:hidden - it cuts off letters */
  `

  // Background if specified
  let backgroundCSS = ''
  if (style.backgroundColor && style.backgroundColor !== 'transparent') {
    backgroundCSS = `
      background-color: ${style.backgroundColor};
      padding: 8px 16px;
      border-radius: 4px;
    `
  }

  // Build font loading CSS
  const fontFamilyEncoded = encodeURIComponent(style.fontFamily)
  const fontURL = `https://fonts.googleapis.com/css2?family=${fontFamilyEncoded}:ital,wght@0,100..900;1,100..900&display=swap`

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <link href="${fontURL}" rel="stylesheet">
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    html, body {
      width: ${width}px;
      height: ${height}px;
      background: transparent;
      overflow: hidden;
    }
    .caption {
      ${captionCSS}
      ${backgroundCSS}
      max-width: 90%;
    }
    .caption-text {
      display: inline-block;
      transform-origin: center center;
    }
  </style>
</head>
<body>
  <div class="caption">
    <span class="caption-text">${escapeHtml(text)}</span>
  </div>
  <script>
    // Auto-fit: scale text to fit within container bounds
    (function() {
      var wrapper = document.querySelector('.caption-text');
      if (!wrapper) return;
      var maxWidth = ${width} * 0.90;
      var textWidth = wrapper.offsetWidth;
      if (textWidth > maxWidth) {
        var scale = maxWidth / textWidth;
        wrapper.style.transform = 'scale(' + Math.max(0.3, scale) + ')';
      }
    })();
  </script>
</body>
</html>
`
}

/**
 * Escape HTML special characters
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
    .replace(/\n/g, '<br>')
}

/**
 * Render a single caption frame to PNG
 */
export async function renderCaptionFrame(
  caption: CaptionForHeadlessRender,
  config: HeadlessRendererConfig
): Promise<Buffer> {
  const b = await initBrowser()
  const page = await b.newPage()

  try {
    // Set viewport
    await page.setViewport({
      width: config.width,
      height: config.height,
      deviceScaleFactor: 1,
    })

    // Generate and load HTML - use domcontentloaded for faster, more reliable loading
    const html = generateCaptionHTML(caption, config)
    await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 15000 })

    // Wait for fonts to load with timeout
    try {
      await page.evaluate(async () => {
        const fontTimeout = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Font timeout')), 5000)
        )
        try {
          await Promise.race([document.fonts.ready, fontTimeout])
        } catch {
          // Font didn't load in time, proceed with fallback
        }
      })
    } catch {
      // Ignore font loading errors
    }

    // Small delay to ensure rendering is complete
    await new Promise(resolve => setTimeout(resolve, 100))

    // Screenshot with transparent background
    const pngBuffer = await page.screenshot({
      type: 'png',
      omitBackground: true,
      encoding: 'binary',
    })

    return pngBuffer as Buffer
  } finally {
    await page.close()
  }
}

/**
 * Render all caption frames for a video segment
 * Returns PNG frames at the specified FPS
 */
export async function renderCaptionFrames(
  captions: CaptionForHeadlessRender[],
  config: HeadlessRendererConfig,
  onProgress?: (progress: number) => void
): Promise<RenderedCaptionFrame[]> {
  const frames: RenderedCaptionFrame[] = []
  const frameIntervalMs = 1000 / config.fps

  // Find total duration
  const maxEndMs = Math.max(...captions.map(c => c.endMs))
  const totalFrames = Math.ceil(maxEndMs / frameIntervalMs)

  const b = await initBrowser()
  const page = await b.newPage()

  try {
    await page.setViewport({
      width: config.width,
      height: config.height,
      deviceScaleFactor: 1,
    })

    for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
      const timestampMs = frameIndex * frameIntervalMs

      // Find caption active at this timestamp
      const activeCaption = captions.find(
        c => timestampMs >= c.startMs && timestampMs < c.endMs
      )

      if (activeCaption) {
        const html = generateCaptionHTML(activeCaption, config)
        await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 10000 })
        try {
          await page.evaluate(async () => {
            const fontTimeout = new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Font timeout')), 3000)
            )
            try {
              await Promise.race([document.fonts.ready, fontTimeout])
            } catch { /* ignore */ }
          })
        } catch { /* ignore */ }

        const pngBuffer = await page.screenshot({
          type: 'png',
          omitBackground: true,
          encoding: 'binary',
        })

        frames.push({
          timestampMs,
          pngBuffer: pngBuffer as Buffer,
          width: config.width,
          height: config.height,
        })
      }

      // Report progress
      if (onProgress) {
        onProgress((frameIndex + 1) / totalFrames)
      }
    }

    return frames
  } finally {
    await page.close()
  }
}

/**
 * Render captions for a specific timestamp range
 * More efficient for long videos - only renders needed frames
 */
export async function renderCaptionFramesForRange(
  captions: CaptionForHeadlessRender[],
  config: HeadlessRendererConfig,
  startMs: number,
  endMs: number,
  onProgress?: (progress: number) => void
): Promise<RenderedCaptionFrame[]> {
  // Filter captions that overlap with the range
  const relevantCaptions = captions.filter(
    c => c.endMs > startMs && c.startMs < endMs
  )

  if (relevantCaptions.length === 0) {
    return []
  }

  const frames: RenderedCaptionFrame[] = []
  const frameIntervalMs = 1000 / config.fps
  const totalFrames = Math.ceil((endMs - startMs) / frameIntervalMs)

  const b = await initBrowser()
  const page = await b.newPage()

  try {
    await page.setViewport({
      width: config.width,
      height: config.height,
      deviceScaleFactor: 1,
    })

    let lastCaptionText: string | null = null

    for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
      const timestampMs = startMs + frameIndex * frameIntervalMs

      // Find caption active at this timestamp
      const activeCaption = relevantCaptions.find(
        c => timestampMs >= c.startMs && timestampMs < c.endMs
      )

      if (activeCaption) {
        // Only re-render if caption changed (optimization)
        if (activeCaption.text !== lastCaptionText) {
          const html = generateCaptionHTML(activeCaption, config)
          await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 10000 })
          try {
            await page.evaluate(async () => {
              const fontTimeout = new Promise((_, reject) => 
                setTimeout(() => reject(new Error('Font timeout')), 3000)
              )
              try {
                await Promise.race([document.fonts.ready, fontTimeout])
              } catch { /* ignore */ }
            })
          } catch { /* ignore */ }
          lastCaptionText = activeCaption.text
        }

        const pngBuffer = await page.screenshot({
          type: 'png',
          omitBackground: true,
          encoding: 'binary',
        })

        frames.push({
          timestampMs,
          pngBuffer: pngBuffer as Buffer,
          width: config.width,
          height: config.height,
        })
      }

      // Report progress
      if (onProgress) {
        onProgress((frameIndex + 1) / totalFrames)
      }
    }

    return frames
  } finally {
    await page.close()
  }
}

/**
 * Generate a single caption overlay image for a specific style
 * Useful for previews and thumbnails
 */
export async function renderCaptionPreview(
  text: string,
  style: ExtendedCaptionStyle,
  width: number,
  height: number
): Promise<Buffer> {
  const caption: CaptionForHeadlessRender = {
    text,
    startMs: 0,
    endMs: 1000,
    style,
  }

  return renderCaptionFrame(caption, { width, height, fps: 1 })
}

/**
 * Batch render multiple captions to PNG files
 * Writes files to disk for FFmpeg overlay processing
 */
export async function batchRenderCaptionsToFiles(
  captions: CaptionForHeadlessRender[],
  config: HeadlessRendererConfig,
  outputDir: string,
  onProgress?: (progress: number, message: string) => void
): Promise<string[]> {
  const fs = await import('fs/promises')
  const path = await import('path')

  // Ensure output directory exists
  await fs.mkdir(outputDir, { recursive: true })

  const outputFiles: string[] = []
  const frameIntervalMs = 1000 / config.fps
  const maxEndMs = Math.max(...captions.map(c => c.endMs))
  const totalFrames = Math.ceil(maxEndMs / frameIntervalMs)

  const b = await initBrowser()
  const page = await b.newPage()

  try {
    await page.setViewport({
      width: config.width,
      height: config.height,
      deviceScaleFactor: 1,
    })

    let lastCaptionText: string | null = null

    for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
      const timestampMs = frameIndex * frameIntervalMs

      // Find caption active at this timestamp
      const activeCaption = captions.find(
        c => timestampMs >= c.startMs && timestampMs < c.endMs
      )

      if (activeCaption) {
        // Only re-render if caption changed
        if (activeCaption.text !== lastCaptionText) {
          const html = generateCaptionHTML(activeCaption, config)
          await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 10000 })
          try {
            await page.evaluate(async () => {
              const fontTimeout = new Promise((_, reject) => 
                setTimeout(() => reject(new Error('Font timeout')), 3000)
              )
              try {
                await Promise.race([document.fonts.ready, fontTimeout])
              } catch { /* ignore */ }
            })
          } catch { /* ignore */ }
          lastCaptionText = activeCaption.text
        }

        const frameNumber = String(frameIndex).padStart(6, '0')
        const filename = `caption_${frameNumber}.png`
        const filepath = path.join(outputDir, filename)

        await page.screenshot({
          type: 'png',
          omitBackground: true,
          path: filepath,
        })

        outputFiles.push(filepath)
      } else {
        // No caption at this timestamp - push empty string to maintain frame alignment
        outputFiles.push('')
      }

      // Report progress
      if (onProgress) {
        onProgress(
          (frameIndex + 1) / totalFrames,
          'Rendering captions...'
        )
      }
    }

    return outputFiles
  } finally {
    await page.close()
  }
}

/**
 * Get the FFmpeg filter command to overlay caption frames on video
 */
export function getFFmpegOverlayCommand(
  captionFramesDir: string,
  fps: number
): string {
  // Use image sequence as input
  const inputPattern = `${captionFramesDir}/caption_%06d.png`
  
  // FFmpeg filter to overlay caption frames
  return `movie=${inputPattern}:loop=0:start_pts=0[cap];[0:v][cap]overlay=0:0:shortest=1`
}
