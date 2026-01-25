/**
 * Pixel Diff Validation Module
 *
 * Provides pixel-level comparison between reference and rendered caption frames
 * using industry-standard metrics: SSIM, MSE, PSNR, and Delta E.
 *
 * Based on Wang et al. (2004) SSIM algorithm.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharp = require('sharp')

import type {
  PixelComparisonResult,
  ComparisonOptions,
  RGB,
  LAB,
} from '../types'
import { DEFAULT_COMPARISON_OPTIONS } from '../types'

// ============================================================================
// Color Conversion Utilities
// ============================================================================

/**
 * Convert RGB to LAB color space for perceptual comparison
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
 * Calculate Delta E 2000 color difference between two LAB colors
 * More accurate perceptual color difference than simple Euclidean distance
 */
function deltaE2000(lab1: LAB, lab2: LAB): number {
  const { l: L1, a: a1, b: b1 } = lab1
  const { l: L2, a: a2, b: b2 } = lab2

  // Parametric weighting factors
  const kL = 1
  const kC = 1
  const kH = 1

  // Calculate C' and h'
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

  // Calculate differences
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

  // Calculate CIEDE2000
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

  const deltaE = Math.sqrt(
    Math.pow(deltaLPrime / (kL * SL), 2) +
      Math.pow(deltaCPrime / (kC * SC), 2) +
      Math.pow(deltaHPrime / (kH * SH), 2) +
      RT * (deltaCPrime / (kC * SC)) * (deltaHPrime / (kH * SH))
  )

  return deltaE
}

// ============================================================================
// Gaussian Window for SSIM
// ============================================================================

/**
 * Create a 2D Gaussian kernel for SSIM calculation
 */
function createGaussianKernel(size: number, sigma: number): number[][] {
  const kernel: number[][] = []
  const center = Math.floor(size / 2)
  let sum = 0

  for (let y = 0; y < size; y++) {
    kernel[y] = []
    for (let x = 0; x < size; x++) {
      const dx = x - center
      const dy = y - center
      const value = Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma))
      kernel[y][x] = value
      sum += value
    }
  }

  // Normalize
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      kernel[y][x] /= sum
    }
  }

  return kernel
}

// Pre-compute 11x11 Gaussian kernel with sigma=1.5 (standard SSIM parameters)
const GAUSSIAN_KERNEL = createGaussianKernel(11, 1.5)
const KERNEL_SIZE = 11
const KERNEL_RADIUS = Math.floor(KERNEL_SIZE / 2)

// ============================================================================
// SSIM Calculation
// ============================================================================

/**
 * Calculate weighted local statistics for SSIM
 */
function calculateLocalStats(
  pixels: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  channel: number,
  channels: number
): { mean: number; variance: number } {
  let mean = 0
  let meanSq = 0

  for (let ky = 0; ky < KERNEL_SIZE; ky++) {
    const py = Math.min(Math.max(y + ky - KERNEL_RADIUS, 0), height - 1)
    for (let kx = 0; kx < KERNEL_SIZE; kx++) {
      const px = Math.min(Math.max(x + kx - KERNEL_RADIUS, 0), width - 1)
      const idx = (py * width + px) * channels + channel
      const value = pixels[idx]
      const weight = GAUSSIAN_KERNEL[ky][kx]

      mean += value * weight
      meanSq += value * value * weight
    }
  }

  const variance = meanSq - mean * mean
  return { mean, variance: Math.max(0, variance) }
}

/**
 * Calculate covariance between two images at a local window
 */
function calculateLocalCovariance(
  pixels1: Uint8Array,
  pixels2: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  channel: number,
  channels: number,
  mean1: number,
  mean2: number
): number {
  let covariance = 0

  for (let ky = 0; ky < KERNEL_SIZE; ky++) {
    const py = Math.min(Math.max(y + ky - KERNEL_RADIUS, 0), height - 1)
    for (let kx = 0; kx < KERNEL_SIZE; kx++) {
      const px = Math.min(Math.max(x + kx - KERNEL_RADIUS, 0), width - 1)
      const idx = (py * width + px) * channels + channel
      const weight = GAUSSIAN_KERNEL[ky][kx]

      covariance += (pixels1[idx] - mean1) * (pixels2[idx] - mean2) * weight
    }
  }

  return covariance
}

/**
 * Calculate SSIM for a single channel
 * Based on Wang et al. (2004) algorithm
 */
function calculateChannelSSIM(
  pixels1: Uint8Array,
  pixels2: Uint8Array,
  width: number,
  height: number,
  channel: number,
  channels: number
): number {
  // Constants for stability (from Wang et al.)
  const L = 255 // Dynamic range
  const k1 = 0.01
  const k2 = 0.03
  const c1 = (k1 * L) ** 2
  const c2 = (k2 * L) ** 2

  let ssimSum = 0
  let count = 0

  // Step size for efficiency (every 4 pixels)
  const step = 4

  for (let y = KERNEL_RADIUS; y < height - KERNEL_RADIUS; y += step) {
    for (let x = KERNEL_RADIUS; x < width - KERNEL_RADIUS; x += step) {
      const stats1 = calculateLocalStats(pixels1, width, height, x, y, channel, channels)
      const stats2 = calculateLocalStats(pixels2, width, height, x, y, channel, channels)

      const covariance = calculateLocalCovariance(
        pixels1,
        pixels2,
        width,
        height,
        x,
        y,
        channel,
        channels,
        stats1.mean,
        stats2.mean
      )

      // SSIM formula
      const numerator =
        (2 * stats1.mean * stats2.mean + c1) * (2 * covariance + c2)
      const denominator =
        (stats1.mean ** 2 + stats2.mean ** 2 + c1) *
        (stats1.variance + stats2.variance + c2)

      const ssim = numerator / denominator
      ssimSum += ssim
      count++
    }
  }

  return count > 0 ? ssimSum / count : 0
}

/**
 * Calculate luminance from RGB
 */
function rgbToLuminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b
}

// ============================================================================
// Main Comparison Functions
// ============================================================================

/**
 * Compare two images and return pixel comparison metrics
 *
 * @param referenceImageBase64 - Reference image as base64 string
 * @param renderedImageBase64 - Rendered image as base64 string
 * @param options - Comparison options
 * @returns PixelComparisonResult with SSIM, MSE, PSNR, and Delta E
 */
export async function compareFrames(
  referenceImageBase64: string,
  renderedImageBase64: string,
  options: ComparisonOptions = {}
): Promise<PixelComparisonResult> {
  const opts = { ...DEFAULT_COMPARISON_OPTIONS, ...options }

  // Decode images
  const refBuffer = Buffer.from(referenceImageBase64.replace(/^data:image\/\w+;base64,/, ''), 'base64')
  const renBuffer = Buffer.from(renderedImageBase64.replace(/^data:image\/\w+;base64,/, ''), 'base64')

  // Get image data using sharp
  let refImage = sharp(refBuffer)
  let renImage = sharp(renBuffer)

  // Apply region of interest if specified
  if (opts.regionOfInterest) {
    const roi = opts.regionOfInterest

    // Get image dimensions to validate ROI bounds
    const refMetadata = await sharp(refBuffer).metadata()
    const imgWidth = refMetadata.width || 1920
    const imgHeight = refMetadata.height || 1080

    // Clamp ROI to image bounds and ensure integers
    const left = Math.max(0, Math.floor(roi.x))
    const top = Math.max(0, Math.floor(roi.y))
    const width = Math.min(Math.floor(roi.width), imgWidth - left)
    const height = Math.min(Math.floor(roi.height), imgHeight - top)

    // Only apply extract if we have a valid region
    if (width > 0 && height > 0 && left < imgWidth && top < imgHeight) {
      const extractRegion = { left, top, width, height }
      refImage = refImage.extract(extractRegion)
      renImage = renImage.extract(extractRegion)
    }
  }

  // Get raw pixel data
  const refData = await refImage.raw().toBuffer({ resolveWithObject: true })
  const renData = await renImage.raw().toBuffer({ resolveWithObject: true })

  // Ensure same dimensions
  if (
    refData.info.width !== renData.info.width ||
    refData.info.height !== renData.info.height
  ) {
    // Resize rendered to match reference
    const resizedRen = await sharp(renBuffer)
      .resize(refData.info.width, refData.info.height)
      .raw()
      .toBuffer({ resolveWithObject: true })
    Object.assign(renData, resizedRen)
  }

  const { width, height, channels } = refData.info
  const refPixels = new Uint8Array(refData.data)
  const renPixels = new Uint8Array(renData.data)
  const totalPixels = width * height

  // Calculate MSE
  let mseSum = 0
  let deltaESum = 0
  let colorSamples = 0

  // Sample pixels for Delta E (every 10th pixel for performance)
  const colorSampleStep = 10

  for (let i = 0; i < totalPixels; i++) {
    const baseIdx = i * channels

    // MSE across all channels
    for (let c = 0; c < Math.min(channels, 3); c++) {
      const diff = refPixels[baseIdx + c] - renPixels[baseIdx + c]
      mseSum += diff * diff
    }

    // Delta E sampling
    if (i % colorSampleStep === 0 && channels >= 3) {
      const refLab = rgbToLab(
        refPixels[baseIdx],
        refPixels[baseIdx + 1],
        refPixels[baseIdx + 2]
      )
      const renLab = rgbToLab(
        renPixels[baseIdx],
        renPixels[baseIdx + 1],
        renPixels[baseIdx + 2]
      )
      deltaESum += deltaE2000(refLab, renLab)
      colorSamples++
    }
  }

  const mse = mseSum / (totalPixels * Math.min(channels, 3))
  const psnr = mse > 0 ? 10 * Math.log10((255 * 255) / mse) : 100 // 100 dB for identical images
  const colorDeltaE = colorSamples > 0 ? deltaESum / colorSamples : 0

  // Calculate SSIM for each channel
  const redSSIM = calculateChannelSSIM(refPixels, renPixels, width, height, 0, channels)
  const greenSSIM = channels > 1 ? calculateChannelSSIM(refPixels, renPixels, width, height, 1, channels) : redSSIM
  const blueSSIM = channels > 2 ? calculateChannelSSIM(refPixels, renPixels, width, height, 2, channels) : redSSIM

  // Convert to luminance for overall SSIM
  const refLuminance = new Uint8Array(totalPixels)
  const renLuminance = new Uint8Array(totalPixels)

  for (let i = 0; i < totalPixels; i++) {
    const baseIdx = i * channels
    refLuminance[i] = Math.round(rgbToLuminance(
      refPixels[baseIdx],
      channels > 1 ? refPixels[baseIdx + 1] : refPixels[baseIdx],
      channels > 2 ? refPixels[baseIdx + 2] : refPixels[baseIdx]
    ))
    renLuminance[i] = Math.round(rgbToLuminance(
      renPixels[baseIdx],
      channels > 1 ? renPixels[baseIdx + 1] : renPixels[baseIdx],
      channels > 2 ? renPixels[baseIdx + 2] : renPixels[baseIdx]
    ))
  }

  const luminanceSSIM = calculateChannelSSIM(refLuminance, renLuminance, width, height, 0, 1)

  // Overall SSIM is weighted average
  const ssim = 0.8 * luminanceSSIM + 0.1 * redSSIM + 0.05 * greenSSIM + 0.05 * blueSSIM

  // Calculate overall score
  const weights = opts.weights || { ssim: 0.5, colorDeltaE: 0.3, mse: 0.2 }

  // Normalize metrics to 0-1 scale
  const normalizedSSIM = ssim
  const normalizedDeltaE = Math.max(0, 1 - colorDeltaE / 100) // Delta E of 100 = 0 score
  const normalizedMSE = Math.max(0, 1 - mse / 10000) // MSE of 10000 = 0 score

  const overallScore =
    (weights.ssim || 0.5) * normalizedSSIM +
    (weights.colorDeltaE || 0.3) * normalizedDeltaE +
    (weights.mse || 0.2) * normalizedMSE

  const result: PixelComparisonResult = {
    ssim,
    mse,
    psnr,
    colorDeltaE,
    overallScore,
    passed: ssim >= (opts.ssimThreshold || 0.98),
    channelSSIM: {
      red: redSSIM,
      green: greenSSIM,
      blue: blueSSIM,
      luminance: luminanceSSIM,
    },
  }

  // Generate diff image if requested
  if (opts.generateDiffImage) {
    result.diffImageBase64 = await generateDiffImage(
      refPixels,
      renPixels,
      width,
      height,
      channels
    )
  }

  return result
}

/**
 * Generate a visual diff image showing differences between two images
 */
async function generateDiffImage(
  refPixels: Uint8Array,
  renPixels: Uint8Array,
  width: number,
  height: number,
  channels: number
): Promise<string> {
  const totalPixels = width * height
  const diffPixels = new Uint8Array(totalPixels * 4) // RGBA output

  const threshold = 25 // Pixel difference threshold

  for (let i = 0; i < totalPixels; i++) {
    const refIdx = i * channels
    const diffIdx = i * 4

    // Calculate pixel difference
    let maxDiff = 0
    for (let c = 0; c < Math.min(channels, 3); c++) {
      const diff = Math.abs(refPixels[refIdx + c] - renPixels[refIdx + c])
      maxDiff = Math.max(maxDiff, diff)
    }

    if (maxDiff > threshold) {
      // Red for different pixels, intensity shows magnitude
      diffPixels[diffIdx] = Math.min(255, 128 + maxDiff / 2) // Red
      diffPixels[diffIdx + 1] = 0 // Green
      diffPixels[diffIdx + 2] = 0 // Blue
      diffPixels[diffIdx + 3] = 255 // Alpha
    } else {
      // Green for matching pixels (semi-transparent)
      diffPixels[diffIdx] = 0 // Red
      diffPixels[diffIdx + 1] = 128 // Green
      diffPixels[diffIdx + 2] = 0 // Blue
      diffPixels[diffIdx + 3] = 64 // Alpha (semi-transparent)
    }
  }

  const diffBuffer = await sharp(Buffer.from(diffPixels), {
    raw: { width, height, channels: 4 },
  })
    .png()
    .toBuffer()

  return `data:image/png;base64,${diffBuffer.toString('base64')}`
}

/**
 * Quick SSIM check - faster but less accurate
 * Useful for initial screening before full comparison
 */
export async function quickSSIMCheck(
  referenceImageBase64: string,
  renderedImageBase64: string
): Promise<number> {
  const result = await compareFrames(referenceImageBase64, renderedImageBase64, {
    generateDiffImage: false,
  })
  return result.ssim
}

/**
 * Calculate average Delta E between two images
 */
export async function calculateAverageDeltaE(
  referenceImageBase64: string,
  renderedImageBase64: string
): Promise<number> {
  const result = await compareFrames(referenceImageBase64, renderedImageBase64, {
    generateDiffImage: false,
  })
  return result.colorDeltaE
}

// Re-export default options
export { DEFAULT_COMPARISON_OPTIONS } from '../types'
