/**
 * Auto-Tuner Module
 *
 * Implements a feedback loop that iteratively adjusts caption style parameters
 * to achieve pixel-perfect matching with reference frames.
 *
 * Uses hill-climbing optimization with momentum for efficient convergence.
 */

import type { ExtendedCaptionStyle } from '@/shared/types/style'
import type {
  TuningConfig,
  TuningResult,
  TuningIteration,
  ParameterAdjustment,
  TunableParameter,
  PixelComparisonResult,
} from '../types'
import { DEFAULT_TUNING_CONFIG } from '../types'
import { compareFrames } from './pixelDiff'
import {
  renderPrecisionFrame,
  type PrecisionCaptionSegment,
  type PrecisionRendererConfig,
} from '../../video/precisionCaptionRenderer'

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Deep clone a style object
 */
function cloneStyle(style: ExtendedCaptionStyle): ExtendedCaptionStyle {
  return JSON.parse(JSON.stringify(style))
}

/**
 * Get a numeric parameter value from the style
 */
function getParameterValue(style: ExtendedCaptionStyle, param: TunableParameter): number {
  switch (param) {
    case 'fontSize':
      return style.precision?.font?.heightPixels ?? style.fontSize
    case 'positionX':
      return style.precision?.positionPercent?.x ?? (style.customOffsetX ?? 0.5) * 100
    case 'positionY':
      return style.precision?.positionPercent?.y ?? (style.customOffsetY ?? 0.85) * 100
    case 'strokeWidth':
      return style.precision?.stroke?.widthPixels ?? style.strokeWidth
    case 'shadowBlur':
      return style.precision?.shadow?.blurRadiusPixels ?? (style.shadow?.blur ?? 0)
    case 'shadowOffsetX':
      return style.precision?.shadow?.offsetXPixels ?? (style.shadow?.offsetX ?? 0)
    case 'shadowOffsetY':
      return style.precision?.shadow?.offsetYPixels ?? (style.shadow?.offsetY ?? 0)
    case 'letterSpacing':
      return style.precision?.letterSpacing?.averageEm ?? style.letterSpacing
    default:
      return 0
  }
}

/**
 * Set a numeric parameter value on the style
 */
function setParameterValue(
  style: ExtendedCaptionStyle,
  param: TunableParameter,
  value: number
): void {
  // Ensure precision object exists
  if (!style.precision) {
    style.precision = {}
  }

  switch (param) {
    case 'fontSize':
      if (!style.precision.font) {
        style.precision.font = {
          heightPixels: value,
          widthPixels: 0,
        }
      } else {
        style.precision.font.heightPixels = value
      }
      // Also update legacy field
      style.fontSize = value
      break

    case 'positionX':
      if (!style.precision.positionPercent) {
        style.precision.positionPercent = { x: value, y: 50 }
      } else {
        style.precision.positionPercent.x = value
      }
      // Update legacy field
      style.customOffsetX = value / 100
      break

    case 'positionY':
      if (!style.precision.positionPercent) {
        style.precision.positionPercent = { x: 50, y: value }
      } else {
        style.precision.positionPercent.y = value
      }
      // Update legacy field
      style.customOffsetY = value / 100
      break

    case 'strokeWidth':
      if (!style.precision.stroke) {
        style.precision.stroke = {
          widthPixels: value,
          color: style.strokeColor || '#000000',
          colorRGB: { r: 0, g: 0, b: 0 },
          type: 'outer',
        }
      } else {
        style.precision.stroke.widthPixels = value
      }
      // Update legacy field
      style.strokeWidth = value
      break

    case 'shadowBlur':
      if (!style.precision.shadow) {
        style.precision.shadow = {
          offsetXPixels: style.shadow?.offsetX ?? 0,
          offsetYPixels: style.shadow?.offsetY ?? 0,
          blurRadiusPixels: value,
          color: style.shadow?.color ?? 'rgba(0,0,0,0.5)',
          colorRGBA: { r: 0, g: 0, b: 0, a: 128 },
        }
      } else {
        style.precision.shadow.blurRadiusPixels = value
      }
      // Update legacy field
      if (style.shadow) {
        style.shadow.blur = value
      } else if (value > 0) {
        style.shadow = { offsetX: 0, offsetY: 0, blur: value, color: 'rgba(0,0,0,0.5)' }
      }
      break

    case 'shadowOffsetX':
      if (!style.precision.shadow) {
        style.precision.shadow = {
          offsetXPixels: value,
          offsetYPixels: 0,
          blurRadiusPixels: style.shadow?.blur ?? 0,
          color: style.shadow?.color ?? 'rgba(0,0,0,0.5)',
          colorRGBA: { r: 0, g: 0, b: 0, a: 128 },
        }
      } else {
        style.precision.shadow.offsetXPixels = value
      }
      // Update legacy field
      if (style.shadow) {
        style.shadow.offsetX = value
      } else if (value !== 0) {
        style.shadow = { offsetX: value, offsetY: 0, blur: 0, color: 'rgba(0,0,0,0.5)' }
      }
      break

    case 'shadowOffsetY':
      if (!style.precision.shadow) {
        style.precision.shadow = {
          offsetXPixels: 0,
          offsetYPixels: value,
          blurRadiusPixels: style.shadow?.blur ?? 0,
          color: style.shadow?.color ?? 'rgba(0,0,0,0.5)',
          colorRGBA: { r: 0, g: 0, b: 0, a: 128 },
        }
      } else {
        style.precision.shadow.offsetYPixels = value
      }
      // Update legacy field
      if (style.shadow) {
        style.shadow.offsetY = value
      } else if (value !== 0) {
        style.shadow = { offsetX: 0, offsetY: value, blur: 0, color: 'rgba(0,0,0,0.5)' }
      }
      break

    case 'letterSpacing':
      if (!style.precision.letterSpacing) {
        style.precision.letterSpacing = {
          detected: true,
          averagePixels: value * (style.fontSize || 20),
          averageEm: value,
        }
      } else {
        style.precision.letterSpacing.averageEm = value
        style.precision.letterSpacing.averagePixels = value * (style.fontSize || 20)
      }
      // Update legacy field
      style.letterSpacing = value
      break
  }
}

/**
 * Get the step size for a parameter
 */
function getStepSize(config: TuningConfig, param: TunableParameter): number {
  // Map parameter to step size (color params don't have numeric steps)
  const paramKey = param as keyof typeof config.parameterSteps
  if (paramKey in config.parameterSteps) {
    return config.parameterSteps[paramKey] || 0.5
  }
  return 0.5 // Default for params not in parameterSteps
}

// ============================================================================
// Rendering Helper
// ============================================================================

/**
 * Render a test frame with the given style
 */
async function renderTestFrame(
  style: ExtendedCaptionStyle,
  text: string,
  width: number,
  height: number
): Promise<string> {
  const segment: PrecisionCaptionSegment = {
    text,
    startMs: 0,
    endMs: 1000,
    style,
  }

  const config: PrecisionRendererConfig = {
    width,
    height,
    fps: 30,
    qualityMode: 'quality',
  }

  const buffer = await renderPrecisionFrame(segment, config, 0)
  return `data:image/png;base64,${buffer.toString('base64')}`
}

// ============================================================================
// Main Auto-Tuning Function
// ============================================================================

/**
 * Reference frame data for tuning
 */
export interface ReferenceFrame {
  /** Base64 image of the reference caption */
  imageBase64: string
  /** Text content of the caption */
  text: string
  /** Bounding box of the caption in the frame */
  boundingBox?: {
    x: number
    y: number
    width: number
    height: number
  }
  /** Frame dimensions */
  width: number
  height: number
}

/**
 * Auto-tune a caption style to match reference frames
 *
 * @param referenceFrames - Array of reference frames to match against
 * @param initialStyle - Starting style (from initial extraction)
 * @param config - Tuning configuration
 * @returns TuningResult with final tuned style
 */
export async function autoTuneStyle(
  referenceFrames: ReferenceFrame[],
  initialStyle: ExtendedCaptionStyle,
  config: Partial<TuningConfig> = {}
): Promise<TuningResult> {
  const startTime = Date.now()

  // Merge with defaults
  const tuningConfig: TuningConfig = {
    ...DEFAULT_TUNING_CONFIG,
    ...config,
    parameterSteps: {
      ...DEFAULT_TUNING_CONFIG.parameterSteps,
      ...config.parameterSteps,
    },
  }

  let currentStyle = cloneStyle(initialStyle)
  const iterationHistory: TuningIteration[] = []

  // Use first reference frame for tuning
  const primaryRef = referenceFrames[0]
  if (!primaryRef) {
    throw new Error('At least one reference frame is required for tuning')
  }

  // Initial score
  let renderedFrame = await renderTestFrame(
    currentStyle,
    primaryRef.text,
    primaryRef.width,
    primaryRef.height
  )

  let currentScore = await compareFrames(primaryRef.imageBase64, renderedFrame, {
    ssimThreshold: tuningConfig.targetSSIM,
    regionOfInterest: primaryRef.boundingBox,
  })

  console.log(`[AutoTuner] Initial SSIM: ${currentScore.ssim.toFixed(4)}`)

  // Track momentum for each parameter (for adaptive step sizes)
  const momentum: Record<TunableParameter, number> = {
    fontSize: 0,
    positionX: 0,
    positionY: 0,
    strokeWidth: 0,
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    letterSpacing: 0,
    color: 0,
    strokeColor: 0,
  }

  // Iterate until convergence or max iterations
  for (let iter = 0; iter < tuningConfig.maxIterations; iter++) {
    // Check if we've reached target
    if (currentScore.ssim >= tuningConfig.targetSSIM) {
      console.log(`[AutoTuner] Target SSIM reached at iteration ${iter + 1}`)
      break
    }

    const iterationAdjustments: ParameterAdjustment[] = []
    const ssimBefore = currentScore.ssim
    let bestIterationStyle = cloneStyle(currentStyle)
    let bestIterationScore = currentScore.ssim

    // Try adjusting each parameter
    for (const param of tuningConfig.tunableParameters) {
      // Skip color parameters for now (handled separately)
      if (param === 'color' || param === 'strokeColor') continue

      const step = getStepSize(tuningConfig, param)
      const currentValue = getParameterValue(currentStyle, param)

      // Try positive and negative adjustments
      for (const direction of [1, -1]) {
        // Apply momentum
        const adjustedStep = step * (1 + Math.abs(momentum[param]) * 0.5)
        const newValue = currentValue + direction * adjustedStep

        // Skip invalid values
        if (newValue < 0 && param !== 'shadowOffsetX' && param !== 'shadowOffsetY') continue
        if (param === 'positionX' && (newValue < 0 || newValue > 100)) continue
        if (param === 'positionY' && (newValue < 0 || newValue > 100)) continue

        // Apply adjustment
        const testStyle = cloneStyle(currentStyle)
        setParameterValue(testStyle, param, newValue)

        // Render and compare
        const testRendered = await renderTestFrame(
          testStyle,
          primaryRef.text,
          primaryRef.width,
          primaryRef.height
        )

        const testScore = await compareFrames(primaryRef.imageBase64, testRendered, {
          ssimThreshold: tuningConfig.targetSSIM,
          regionOfInterest: primaryRef.boundingBox,
        })

        // Check if this is an improvement
        if (testScore.ssim > bestIterationScore) {
          bestIterationScore = testScore.ssim
          bestIterationStyle = testStyle

          iterationAdjustments.push({
            parameter: param,
            previousValue: currentValue,
            newValue,
            ssimDelta: testScore.ssim - currentScore.ssim,
            direction,
          })

          // Update momentum
          momentum[param] = direction * 0.5
        }
      }
    }

    // Apply best adjustment found in this iteration
    if (bestIterationScore > currentScore.ssim) {
      currentStyle = bestIterationStyle

      // Re-render to get updated score
      renderedFrame = await renderTestFrame(
        currentStyle,
        primaryRef.text,
        primaryRef.width,
        primaryRef.height
      )

      currentScore = await compareFrames(primaryRef.imageBase64, renderedFrame, {
        ssimThreshold: tuningConfig.targetSSIM,
        regionOfInterest: primaryRef.boundingBox,
      })

      console.log(`[AutoTuner] Iteration ${iter + 1}: SSIM improved to ${currentScore.ssim.toFixed(4)}`)
    } else {
      console.log(`[AutoTuner] Iteration ${iter + 1}: No improvement found`)

      // Decay momentum when no improvement
      for (const param of tuningConfig.tunableParameters) {
        momentum[param] *= 0.5
      }
    }

    // Record iteration
    iterationHistory.push({
      iteration: iter + 1,
      ssimBefore,
      ssimAfter: currentScore.ssim,
      adjustments: iterationAdjustments,
      style: cloneStyle(currentStyle),
    })

    // Check for convergence
    const improvement = currentScore.ssim - ssimBefore
    if (improvement < tuningConfig.convergenceThreshold && improvement >= 0) {
      console.log(`[AutoTuner] Converged at iteration ${iter + 1} (improvement: ${improvement.toFixed(6)})`)
      break
    }
  }

  // Validate against all reference frames
  console.log(`[AutoTuner] Validating against ${referenceFrames.length} reference frames...`)

  const finalScores: PixelComparisonResult[] = []
  for (const ref of referenceFrames) {
    const rendered = await renderTestFrame(
      currentStyle,
      ref.text,
      ref.width,
      ref.height
    )

    const score = await compareFrames(ref.imageBase64, rendered, {
      ssimThreshold: tuningConfig.targetSSIM,
      regionOfInterest: ref.boundingBox,
    })

    finalScores.push(score)
  }

  const avgSSIM = finalScores.reduce((sum, s) => sum + s.ssim, 0) / finalScores.length

  console.log(`[AutoTuner] Final average SSIM: ${avgSSIM.toFixed(4)}`)

  // Add validation metadata to style
  if (!currentStyle.precision) {
    currentStyle.precision = {}
  }
  currentStyle.precision.validation = {
    ssimScore: avgSSIM,
    iterationsTuned: iterationHistory.length,
    lastValidated: new Date().toISOString(),
    passed: avgSSIM >= tuningConfig.targetSSIM,
  }

  return {
    finalStyle: currentStyle,
    iterations: iterationHistory.length,
    converged: avgSSIM >= tuningConfig.targetSSIM,
    finalScore: {
      ssim: avgSSIM,
      mse: finalScores.reduce((sum, s) => sum + s.mse, 0) / finalScores.length,
      psnr: finalScores.reduce((sum, s) => sum + s.psnr, 0) / finalScores.length,
      colorDeltaE: finalScores.reduce((sum, s) => sum + s.colorDeltaE, 0) / finalScores.length,
      overallScore: finalScores.reduce((sum, s) => sum + s.overallScore, 0) / finalScores.length,
      passed: avgSSIM >= tuningConfig.targetSSIM,
    },
    iterationHistory,
    durationMs: Date.now() - startTime,
  }
}

/**
 * Quick tune - only adjusts the most impactful parameters
 * Faster but may not achieve optimal results
 */
export async function quickTuneStyle(
  referenceFrame: ReferenceFrame,
  initialStyle: ExtendedCaptionStyle,
  targetSSIM: number = 0.95
): Promise<TuningResult> {
  return autoTuneStyle([referenceFrame], initialStyle, {
    targetSSIM,
    maxIterations: 5,
    tunableParameters: ['fontSize', 'positionX', 'positionY'],
  })
}

// Re-export types
export { DEFAULT_TUNING_CONFIG } from '../types'
