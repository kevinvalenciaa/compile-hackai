/**
 * K-Means Color Extraction Module
 *
 * Extracts color palettes from caption images using K-means clustering.
 * Provides more accurate color extraction than simple sampling.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharp = require('sharp')

import type {
  RGB,
  LAB,
  ColorCluster,
  ExtractedColorPalette,
  KMeansOptions,
} from '../types'
import { DEFAULT_KMEANS_OPTIONS } from '../types'

// ============================================================================
// Color Conversion Utilities
// ============================================================================

/**
 * Convert RGB to LAB color space
 */
function rgbToLab(r: number, g: number, b: number): LAB {
  // Normalize RGB to 0-1
  let rn = r / 255
  let gn = g / 255
  let bn = b / 255

  // Apply gamma correction (sRGB to linear)
  rn = rn > 0.04045 ? Math.pow((rn + 0.055) / 1.055, 2.4) : rn / 12.92
  gn = gn > 0.04045 ? Math.pow((gn + 0.055) / 1.055, 2.4) : gn / 12.92
  bn = bn > 0.04045 ? Math.pow((bn + 0.055) / 1.055, 2.4) : bn / 12.92

  // Convert to XYZ (D65 illuminant)
  const x = (rn * 0.4124564 + gn * 0.3575761 + bn * 0.1804375) / 0.95047
  const y = rn * 0.2126729 + gn * 0.7151522 + bn * 0.0721750
  const z = (rn * 0.0193339 + gn * 0.1191920 + bn * 0.9503041) / 1.08883

  // Convert to LAB
  const fx = x > 0.008856 ? Math.pow(x, 1 / 3) : 7.787 * x + 16 / 116
  const fy = y > 0.008856 ? Math.pow(y, 1 / 3) : 7.787 * y + 16 / 116
  const fz = z > 0.008856 ? Math.pow(z, 1 / 3) : 7.787 * z + 16 / 116

  return {
    l: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  }
}

/**
 * Convert RGB to hex string
 */
function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.round(n).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

/**
 * Calculate squared Euclidean distance between two RGB colors
 */
function colorDistanceSq(c1: RGB, c2: RGB): number {
  const dr = c1.r - c2.r
  const dg = c1.g - c2.g
  const db = c1.b - c2.b
  return dr * dr + dg * dg + db * db
}

// ============================================================================
// K-Means++ Initialization
// ============================================================================

/**
 * K-means++ initialization for better convergence
 * Selects initial centroids that are well-spread across the data
 */
function kMeansPlusPlusInit(pixels: RGB[], k: number): RGB[] {
  const centroids: RGB[] = []
  const n = pixels.length

  // Choose first centroid randomly
  const firstIdx = Math.floor(Math.random() * n)
  centroids.push({ ...pixels[firstIdx] })

  // Choose remaining centroids with probability proportional to squared distance
  for (let i = 1; i < k; i++) {
    const distances: number[] = new Array(n)
    let totalDist = 0

    // Calculate distance to nearest centroid for each pixel
    for (let j = 0; j < n; j++) {
      let minDist = Infinity
      for (const centroid of centroids) {
        const dist = colorDistanceSq(pixels[j], centroid)
        minDist = Math.min(minDist, dist)
      }
      distances[j] = minDist
      totalDist += minDist
    }

    // Select next centroid with probability proportional to distance
    const threshold = Math.random() * totalDist
    let cumSum = 0
    let selectedIdx = 0

    for (let j = 0; j < n; j++) {
      cumSum += distances[j]
      if (cumSum >= threshold) {
        selectedIdx = j
        break
      }
    }

    centroids.push({ ...pixels[selectedIdx] })
  }

  return centroids
}

/**
 * Random initialization (fallback)
 */
function randomInit(pixels: RGB[], k: number): RGB[] {
  const centroids: RGB[] = []
  const used = new Set<number>()

  while (centroids.length < k && centroids.length < pixels.length) {
    const idx = Math.floor(Math.random() * pixels.length)
    if (!used.has(idx)) {
      used.add(idx)
      centroids.push({ ...pixels[idx] })
    }
  }

  return centroids
}

// ============================================================================
// K-Means Algorithm
// ============================================================================

interface ClusterData {
  centroid: RGB
  pixels: RGB[]
  sumR: number
  sumG: number
  sumB: number
  count: number
}

/**
 * Run K-means clustering on pixel data
 */
function runKMeans(
  pixels: RGB[],
  k: number,
  maxIterations: number,
  convergenceThreshold: number,
  useKMeansPlusPlus: boolean
): ColorCluster[] {
  const n = pixels.length
  if (n === 0) return []
  if (n <= k) {
    // Not enough pixels for k clusters
    return pixels.map((p, i) => ({
      hex: rgbToHex(p.r, p.g, p.b),
      rgb: p,
      lab: rgbToLab(p.r, p.g, p.b),
      count: 1,
      percentage: 100 / pixels.length,
    }))
  }

  // Initialize centroids
  let centroids = useKMeansPlusPlus
    ? kMeansPlusPlusInit(pixels, k)
    : randomInit(pixels, k)

  let assignments = new Int32Array(n)
  let prevCentroids: RGB[] = []

  // Iterate until convergence or max iterations
  for (let iter = 0; iter < maxIterations; iter++) {
    // Assign each pixel to nearest centroid
    const clusters: ClusterData[] = centroids.map((c) => ({
      centroid: c,
      pixels: [],
      sumR: 0,
      sumG: 0,
      sumB: 0,
      count: 0,
    }))

    for (let i = 0; i < n; i++) {
      const pixel = pixels[i]
      let minDist = Infinity
      let minIdx = 0

      for (let j = 0; j < k; j++) {
        const dist = colorDistanceSq(pixel, centroids[j])
        if (dist < minDist) {
          minDist = dist
          minIdx = j
        }
      }

      assignments[i] = minIdx
      clusters[minIdx].pixels.push(pixel)
      clusters[minIdx].sumR += pixel.r
      clusters[minIdx].sumG += pixel.g
      clusters[minIdx].sumB += pixel.b
      clusters[minIdx].count++
    }

    // Update centroids
    prevCentroids = centroids.map((c) => ({ ...c }))
    for (let j = 0; j < k; j++) {
      if (clusters[j].count > 0) {
        centroids[j] = {
          r: clusters[j].sumR / clusters[j].count,
          g: clusters[j].sumG / clusters[j].count,
          b: clusters[j].sumB / clusters[j].count,
        }
      }
    }

    // Check convergence
    let maxShift = 0
    for (let j = 0; j < k; j++) {
      const shift = Math.sqrt(colorDistanceSq(centroids[j], prevCentroids[j]))
      maxShift = Math.max(maxShift, shift)
    }

    if (maxShift < convergenceThreshold) {
      break
    }
  }

  // Build final cluster results
  const finalClusters: ClusterData[] = centroids.map((c) => ({
    centroid: c,
    pixels: [],
    sumR: 0,
    sumG: 0,
    sumB: 0,
    count: 0,
  }))

  for (let i = 0; i < n; i++) {
    const clusterIdx = assignments[i]
    finalClusters[clusterIdx].count++
  }

  // Convert to ColorCluster format
  const results: ColorCluster[] = finalClusters
    .filter((c) => c.count > 0)
    .map((c) => {
      const rgb: RGB = {
        r: Math.round(c.centroid.r),
        g: Math.round(c.centroid.g),
        b: Math.round(c.centroid.b),
      }
      return {
        hex: rgbToHex(rgb.r, rgb.g, rgb.b),
        rgb,
        lab: rgbToLab(rgb.r, rgb.g, rgb.b),
        count: c.count,
        percentage: (c.count / n) * 100,
      }
    })
    .sort((a, b) => b.count - a.count) // Sort by prevalence

  return results
}

// ============================================================================
// Main Extraction Functions
// ============================================================================

/**
 * Extract color palette from an image using K-means clustering
 *
 * @param imageBase64 - Image as base64 string
 * @param options - K-means options
 * @returns ExtractedColorPalette with primary and secondary colors
 */
export async function extractColorPalette(
  imageBase64: string,
  options: KMeansOptions = {}
): Promise<ExtractedColorPalette> {
  const opts = { ...DEFAULT_KMEANS_OPTIONS, ...options }

  // Decode image
  const imageBuffer = Buffer.from(
    imageBase64.replace(/^data:image\/\w+;base64,/, ''),
    'base64'
  )

  // Get image data
  let image = sharp(imageBuffer)

  // Apply region mask if specified (with bounds checking)
  if (opts.regionMask) {
    // Get image dimensions to validate region bounds
    const metadata = await sharp(imageBuffer).metadata()
    const imgWidth = metadata.width || 1920
    const imgHeight = metadata.height || 1080

    // Clamp region to image bounds
    const left = Math.max(0, Math.floor(opts.regionMask.x))
    const top = Math.max(0, Math.floor(opts.regionMask.y))
    const width = Math.min(Math.floor(opts.regionMask.width), imgWidth - left)
    const height = Math.min(Math.floor(opts.regionMask.height), imgHeight - top)

    // Only apply extract if we have a valid region
    if (width > 0 && height > 0 && left < imgWidth && top < imgHeight) {
      image = image.extract({ left, top, width, height })
    }
  }

  const imageData = await image.raw().toBuffer({ resolveWithObject: true })
  const { data, info } = imageData
  const { width, height, channels } = info

  const pixels = new Uint8Array(data)
  const totalPixels = width * height

  // Sample pixels based on sample rate
  const sampleRate = opts.sampleRate || 1.0
  const sampleStep = Math.max(1, Math.round(1 / sampleRate))
  const sampledPixels: RGB[] = []

  for (let i = 0; i < totalPixels; i += sampleStep) {
    const idx = i * channels

    // Skip fully transparent pixels (if alpha channel exists)
    if (channels === 4 && pixels[idx + 3] < 128) {
      continue
    }

    // Skip very dark pixels (likely background)
    const r = pixels[idx]
    const g = pixels[idx + 1] || r
    const b = pixels[idx + 2] || r

    // Include pixel if it's not too dark (luminance > 10)
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b
    if (luminance > 10) {
      sampledPixels.push({ r, g, b })
    }
  }

  // Run K-means clustering
  const clusters = runKMeans(
    sampledPixels,
    opts.k || 5,
    opts.maxIterations || 20,
    opts.convergenceThreshold || 0.001,
    opts.kMeansPlusPlus !== false
  )

  if (clusters.length === 0) {
    // No colors found, return default
    return {
      primaryColor: {
        hex: '#ffffff',
        rgb: { r: 255, g: 255, b: 255 },
        lab: rgbToLab(255, 255, 255),
        count: 0,
        percentage: 100,
      },
      secondaryColors: [],
      totalPixelsAnalyzed: sampledPixels.length,
    }
  }

  // Primary color is the most prevalent cluster
  const primaryColor = clusters[0]

  // Secondary colors are the rest
  const secondaryColors = clusters.slice(1)

  // Detect stroke color (look for color at edges that differs from primary)
  const strokeColor = await detectStrokeColor(
    pixels,
    width,
    height,
    channels,
    primaryColor.rgb
  )

  // Detect shadow color (look for darker color with offset)
  const shadowColor = await detectShadowColor(
    pixels,
    width,
    height,
    channels,
    primaryColor.rgb
  )

  return {
    primaryColor,
    secondaryColors,
    strokeColor,
    shadowColor,
    totalPixelsAnalyzed: sampledPixels.length,
  }
}

/**
 * Detect stroke color by analyzing pixels at the edges of text
 */
async function detectStrokeColor(
  pixels: Uint8Array,
  width: number,
  height: number,
  channels: number,
  primaryColor: RGB
): Promise<{ hex: string; rgb: RGB; confidence: number } | undefined> {
  // Sample edge pixels (first/last few rows and columns)
  const edgePixels: RGB[] = []
  const edgeWidth = Math.min(5, Math.floor(width * 0.1))
  const edgeHeight = Math.min(5, Math.floor(height * 0.1))

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Only sample edge regions
      const isEdge =
        x < edgeWidth ||
        x >= width - edgeWidth ||
        y < edgeHeight ||
        y >= height - edgeHeight

      if (!isEdge) continue

      const idx = (y * width + x) * channels
      const r = pixels[idx]
      const g = pixels[idx + 1] || r
      const b = pixels[idx + 2] || r

      // Skip transparent pixels
      if (channels === 4 && pixels[idx + 3] < 128) continue

      edgePixels.push({ r, g, b })
    }
  }

  if (edgePixels.length < 10) return undefined

  // Cluster edge pixels
  const edgeClusters = runKMeans(edgePixels, 3, 10, 1, true)

  // Find cluster that's most different from primary color
  let maxDist = 0
  let strokeCluster: ColorCluster | null = null

  for (const cluster of edgeClusters) {
    const dist = Math.sqrt(colorDistanceSq(cluster.rgb, primaryColor))
    if (dist > maxDist && dist > 50) {
      // Must be significantly different
      maxDist = dist
      strokeCluster = cluster
    }
  }

  if (!strokeCluster) return undefined

  // Confidence based on prevalence and color difference
  const confidence = Math.min(1, (strokeCluster.percentage / 100) * (maxDist / 200))

  return {
    hex: strokeCluster.hex,
    rgb: strokeCluster.rgb,
    confidence,
  }
}

/**
 * Detect shadow color by analyzing darker pixels offset from main content
 */
async function detectShadowColor(
  pixels: Uint8Array,
  width: number,
  height: number,
  channels: number,
  primaryColor: RGB
): Promise<{ hex: string; rgba: { r: number; g: number; b: number; a: number }; confidence: number } | undefined> {
  // Look for dark pixels (luminance < 50) that appear in offset positions
  const darkPixels: { rgb: RGB; count: number }[] = []

  const primaryLuminance =
    0.299 * primaryColor.r + 0.587 * primaryColor.g + 0.114 * primaryColor.b

  // Only look for shadows if primary color is bright enough
  if (primaryLuminance < 100) return undefined

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels
      const r = pixels[idx]
      const g = pixels[idx + 1] || r
      const b = pixels[idx + 2] || r

      const luminance = 0.299 * r + 0.587 * g + 0.114 * b

      // Look for dark pixels (potential shadow)
      if (luminance < primaryLuminance * 0.5 && luminance > 5) {
        // Check if this is likely a shadow (darker than primary, not too black)
        darkPixels.push({ rgb: { r, g, b }, count: 1 })
      }
    }
  }

  if (darkPixels.length < 10) return undefined

  // Cluster dark pixels
  const darkClusters = runKMeans(
    darkPixels.map((p) => p.rgb),
    2,
    10,
    1,
    true
  )

  if (darkClusters.length === 0) return undefined

  // Most prevalent dark cluster is likely the shadow
  const shadowCluster = darkClusters[0]

  // Estimate alpha based on how different shadow is from black
  const shadowLuminance =
    0.299 * shadowCluster.rgb.r + 0.587 * shadowCluster.rgb.g + 0.114 * shadowCluster.rgb.b
  const estimatedAlpha = Math.min(1, shadowLuminance / 100)

  // Confidence based on prevalence
  const confidence = Math.min(1, shadowCluster.percentage / 20)

  return {
    hex: shadowCluster.hex,
    rgba: {
      ...shadowCluster.rgb,
      a: Math.round(estimatedAlpha * 255),
    },
    confidence,
  }
}

/**
 * Extract a single dominant color from an image (quick version)
 */
export async function extractDominantColor(imageBase64: string): Promise<RGB> {
  const palette = await extractColorPalette(imageBase64, {
    k: 1,
    sampleRate: 0.1,
  })
  return palette.primaryColor.rgb
}

/**
 * Calculate color similarity between two palettes (0-1, higher is more similar)
 */
export function comparePalettes(
  palette1: ExtractedColorPalette,
  palette2: ExtractedColorPalette
): number {
  // Compare primary colors using Delta E in LAB space
  const primaryDeltaE = deltaE2000(palette1.primaryColor.lab, palette2.primaryColor.lab)

  // Normalized to 0-1 (Delta E of 100 = 0 similarity)
  const primarySimilarity = Math.max(0, 1 - primaryDeltaE / 100)

  // Compare secondary colors (average of best matches)
  let secondarySimilarity = 1
  if (palette1.secondaryColors.length > 0 && palette2.secondaryColors.length > 0) {
    let totalDeltaE = 0
    let count = 0

    for (const c1 of palette1.secondaryColors) {
      let minDeltaE = Infinity
      for (const c2 of palette2.secondaryColors) {
        minDeltaE = Math.min(minDeltaE, deltaE2000(c1.lab, c2.lab))
      }
      totalDeltaE += minDeltaE
      count++
    }

    secondarySimilarity = Math.max(0, 1 - totalDeltaE / (count * 100))
  }

  // Weight primary color more heavily
  return 0.7 * primarySimilarity + 0.3 * secondarySimilarity
}

/**
 * Delta E 2000 calculation (from pixelDiff.ts)
 */
function deltaE2000(lab1: LAB, lab2: LAB): number {
  const { l: L1, a: a1, b: b1 } = lab1
  const { l: L2, a: a2, b: b2 } = lab2

  const kL = 1
  const kC = 1
  const kH = 1

  const C1 = Math.sqrt(a1 * a1 + b1 * b1)
  const C2 = Math.sqrt(a2 * a2 + b2 * b2)
  const Cbar = (C1 + C2) / 2

  const G = 0.5 * (1 - Math.sqrt(Math.pow(Cbar, 7) / (Math.pow(Cbar, 7) + Math.pow(25, 7))))

  const a1Prime = a1 * (1 + G)
  const a2Prime = a2 * (1 + G)

  const C1Prime = Math.sqrt(a1Prime * a1Prime + b1 * b1)
  const C2Prime = Math.sqrt(a2Prime * a2Prime + b2 * b2)

  const h1Prime = Math.atan2(b1, a1Prime) * (180 / Math.PI)
  const h1PrimeAdj = h1Prime < 0 ? h1Prime + 360 : h1Prime
  const h2Prime = Math.atan2(b2, a2Prime) * (180 / Math.PI)
  const h2PrimeAdj = h2Prime < 0 ? h2Prime + 360 : h2Prime

  const deltaLPrime = L2 - L1
  const deltaCPrime = C2Prime - C1Prime

  let deltahPrime: number
  if (C1Prime * C2Prime === 0) {
    deltahPrime = 0
  } else if (Math.abs(h2PrimeAdj - h1PrimeAdj) <= 180) {
    deltahPrime = h2PrimeAdj - h1PrimeAdj
  } else if (h2PrimeAdj - h1PrimeAdj > 180) {
    deltahPrime = h2PrimeAdj - h1PrimeAdj - 360
  } else {
    deltahPrime = h2PrimeAdj - h1PrimeAdj + 360
  }

  const deltaHPrime = 2 * Math.sqrt(C1Prime * C2Prime) * Math.sin((deltahPrime * Math.PI) / 360)

  const LbarPrime = (L1 + L2) / 2
  const CbarPrime = (C1Prime + C2Prime) / 2

  let HbarPrime: number
  if (C1Prime * C2Prime === 0) {
    HbarPrime = h1PrimeAdj + h2PrimeAdj
  } else if (Math.abs(h1PrimeAdj - h2PrimeAdj) <= 180) {
    HbarPrime = (h1PrimeAdj + h2PrimeAdj) / 2
  } else if (h1PrimeAdj + h2PrimeAdj < 360) {
    HbarPrime = (h1PrimeAdj + h2PrimeAdj + 360) / 2
  } else {
    HbarPrime = (h1PrimeAdj + h2PrimeAdj - 360) / 2
  }

  const T =
    1 -
    0.17 * Math.cos(((HbarPrime - 30) * Math.PI) / 180) +
    0.24 * Math.cos((2 * HbarPrime * Math.PI) / 180) +
    0.32 * Math.cos(((3 * HbarPrime + 6) * Math.PI) / 180) -
    0.2 * Math.cos(((4 * HbarPrime - 63) * Math.PI) / 180)

  const SL = 1 + (0.015 * Math.pow(LbarPrime - 50, 2)) / Math.sqrt(20 + Math.pow(LbarPrime - 50, 2))
  const SC = 1 + 0.045 * CbarPrime
  const SH = 1 + 0.015 * CbarPrime * T

  const deltaTheta = 30 * Math.exp(-Math.pow((HbarPrime - 275) / 25, 2))
  const RC = 2 * Math.sqrt(Math.pow(CbarPrime, 7) / (Math.pow(CbarPrime, 7) + Math.pow(25, 7)))
  const RT = -RC * Math.sin((2 * deltaTheta * Math.PI) / 180)

  return Math.sqrt(
    Math.pow(deltaLPrime / (kL * SL), 2) +
      Math.pow(deltaCPrime / (kC * SC), 2) +
      Math.pow(deltaHPrime / (kH * SH), 2) +
      RT * (deltaCPrime / (kC * SC)) * (deltaHPrime / (kH * SH))
  )
}

// Re-export default options
export { DEFAULT_KMEANS_OPTIONS } from '../types'
