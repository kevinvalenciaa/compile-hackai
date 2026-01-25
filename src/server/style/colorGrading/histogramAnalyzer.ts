/**
 * Histogram Analyzer
 *
 * Extracts RGB, HSL, and luminance histograms from video frames
 * using Sharp for proper image decoding.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharp = require('sharp')
import type {
  RGB,
  HSL,
  ChannelHistogram,
  FrameHistogram,
} from '@/shared/types/style'

/**
 * Raw pixel data from an image
 */
export interface PixelData {
  pixels: RGB[]
  width: number
  height: number
}

/**
 * Decode a base64 image to raw pixel data using Sharp
 */
export async function decodeImageToPixels(base64: string): Promise<PixelData> {
  try {
    // Remove data URL prefix if present
    const base64Data = base64.replace(/^data:image\/\w+;base64,/, '')
    const buffer = Buffer.from(base64Data, 'base64')

    // Use Sharp to decode and extract raw pixel data
    const image = sharp(buffer)
    const metadata = await image.metadata()

    // Resize for faster processing if image is large
    const maxDimension = 640
    let processedImage = image

    if (metadata.width && metadata.height) {
      if (metadata.width > maxDimension || metadata.height > maxDimension) {
        processedImage = image.resize(maxDimension, maxDimension, {
          fit: 'inside',
          withoutEnlargement: true,
        })
      }
    }

    // Extract raw RGB data
    const { data, info } = await processedImage
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    const pixels: RGB[] = []

    // Convert raw buffer to RGB array
    for (let i = 0; i < data.length; i += 3) {
      pixels.push({
        r: data[i],
        g: data[i + 1],
        b: data[i + 2],
      })
    }

    return {
      pixels,
      width: info.width,
      height: info.height,
    }
  } catch (error) {
    console.error('Failed to decode image:', error)
    return { pixels: [], width: 0, height: 0 }
  }
}

/**
 * Calculate luminance from RGB using ITU-R BT.709 formula
 */
export function calculateLuminance(rgb: RGB): number {
  return Math.round(0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b)
}

/**
 * Convert RGB to HSL
 */
export function rgbToHsl(rgb: RGB): HSL {
  const r = rgb.r / 255
  const g = rgb.g / 255
  const b = rgb.b / 255

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2

  let h = 0
  let s = 0

  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)

    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6
        break
      case g:
        h = ((b - r) / d + 2) / 6
        break
      case b:
        h = ((r - g) / d + 4) / 6
        break
    }
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  }
}

/**
 * Convert RGB to hex string
 */
export function rgbToHex(rgb: RGB): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0')

  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`
}

/**
 * Calculate histogram statistics from bins
 */
function calculateHistogramStats(bins: number[]): ChannelHistogram {
  const total = bins.reduce((sum, count) => sum + count, 0)

  if (total === 0) {
    return {
      bins,
      min: 0,
      max: 255,
      mean: 128,
      stdDev: 0,
      percentiles: { p1: 0, p5: 0, p25: 64, p50: 128, p75: 192, p95: 255, p99: 255 },
    }
  }

  // Find min and max
  let min = 0
  let max = 255

  for (let i = 0; i < 256; i++) {
    if (bins[i] > 0) {
      min = i
      break
    }
  }

  for (let i = 255; i >= 0; i--) {
    if (bins[i] > 0) {
      max = i
      break
    }
  }

  // Calculate mean
  let sum = 0
  for (let i = 0; i < 256; i++) {
    sum += i * bins[i]
  }
  const mean = sum / total

  // Calculate standard deviation
  let varianceSum = 0
  for (let i = 0; i < 256; i++) {
    varianceSum += bins[i] * Math.pow(i - mean, 2)
  }
  const stdDev = Math.sqrt(varianceSum / total)

  // Calculate percentiles
  const percentiles = calculatePercentiles(bins, total)

  return {
    bins,
    min,
    max,
    mean,
    stdDev,
    percentiles,
  }
}

/**
 * Calculate percentile values from histogram
 */
function calculatePercentiles(
  bins: number[],
  total: number
): ChannelHistogram['percentiles'] {
  const targets = [0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99]
  const results: number[] = []

  let cumulative = 0

  for (const target of targets) {
    const targetCount = target * total
    let found = false

    for (let i = 0; i < 256 && !found; i++) {
      cumulative += bins[i]
      if (cumulative >= targetCount) {
        results.push(i)
        found = true
      }
    }

    if (!found) {
      results.push(255)
    }

    // Reset for next percentile
    cumulative = 0
  }

  return {
    p1: results[0],
    p5: results[1],
    p25: results[2],
    p50: results[3],
    p75: results[4],
    p95: results[5],
    p99: results[6],
  }
}

/**
 * Analyze histogram for a single frame
 */
export async function analyzeFrameHistogram(
  imageBase64: string
): Promise<FrameHistogram | null> {
  const { pixels } = await decodeImageToPixels(imageBase64)

  if (pixels.length === 0) {
    return null
  }

  // Initialize histogram bins
  const redBins = new Array(256).fill(0)
  const greenBins = new Array(256).fill(0)
  const blueBins = new Array(256).fill(0)
  const luminanceBins = new Array(256).fill(0)

  // Count pixels in each bin
  for (const pixel of pixels) {
    redBins[pixel.r]++
    greenBins[pixel.g]++
    blueBins[pixel.b]++

    const luminance = calculateLuminance(pixel)
    luminanceBins[luminance]++
  }

  return {
    red: calculateHistogramStats(redBins),
    green: calculateHistogramStats(greenBins),
    blue: calculateHistogramStats(blueBins),
    luminance: calculateHistogramStats(luminanceBins),
  }
}

/**
 * Aggregate histograms from multiple frames
 */
export function aggregateHistograms(
  histograms: FrameHistogram[]
): FrameHistogram {
  if (histograms.length === 0) {
    // Return empty histogram
    const emptyChannel: ChannelHistogram = {
      bins: new Array(256).fill(0),
      min: 0,
      max: 255,
      mean: 128,
      stdDev: 0,
      percentiles: { p1: 0, p5: 0, p25: 64, p50: 128, p75: 192, p95: 255, p99: 255 },
    }
    return {
      red: emptyChannel,
      green: emptyChannel,
      blue: emptyChannel,
      luminance: emptyChannel,
    }
  }

  if (histograms.length === 1) {
    return histograms[0]
  }

  // Sum all bins
  const redBins = new Array(256).fill(0)
  const greenBins = new Array(256).fill(0)
  const blueBins = new Array(256).fill(0)
  const luminanceBins = new Array(256).fill(0)

  for (const histogram of histograms) {
    for (let i = 0; i < 256; i++) {
      redBins[i] += histogram.red.bins[i]
      greenBins[i] += histogram.green.bins[i]
      blueBins[i] += histogram.blue.bins[i]
      luminanceBins[i] += histogram.luminance.bins[i]
    }
  }

  return {
    red: calculateHistogramStats(redBins),
    green: calculateHistogramStats(greenBins),
    blue: calculateHistogramStats(blueBins),
    luminance: calculateHistogramStats(luminanceBins),
  }
}

/**
 * Extract dominant colors from pixel data using color quantization
 */
export function extractDominantColors(pixels: RGB[], count: number = 5): string[] {
  if (pixels.length === 0) return []

  // Quantize colors to reduce palette (32 levels per channel = 5-bit color)
  const quantizedColors = new Map<string, number>()

  for (const pixel of pixels) {
    const qr = Math.round(pixel.r / 8) * 8
    const qg = Math.round(pixel.g / 8) * 8
    const qb = Math.round(pixel.b / 8) * 8

    const key = `${qr},${qg},${qb}`
    quantizedColors.set(key, (quantizedColors.get(key) || 0) + 1)
  }

  // Sort by frequency and get top colors
  const sortedColors = Array.from(quantizedColors.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)

  // Convert to hex
  return sortedColors.map(([key]) => {
    const [r, g, b] = key.split(',').map(Number)
    return rgbToHex({ r, g, b })
  })
}
