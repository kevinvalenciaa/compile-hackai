/**
 * Style Extraction Validation Module
 *
 * PRODUCTION GRADE: Comprehensive validation and sanitization
 * for all extracted style values.
 *
 * THREE VALIDATION MODES:
 * - 'strict': Original restrictive clamping for backward compatibility
 * - 'precision': Less restrictive, allows wider ranges
 * - 'true_precision': NO CLAMPING AT ALL - preserves exact extracted values for 1:1 style cloning
 *
 * TRUE PRECISION MODE:
 * When enabled, NO validation or clamping is applied to precision fields.
 * All extracted values are preserved exactly as measured.
 * This is essential for true 1:1 style cloning.
 */

import type { ExtendedCaptionStyle, TextShadow } from '@/shared/types/style'

/**
 * Validation mode - affects how strictly values are clamped
 */
export type ValidationMode = 'strict' | 'precision' | 'true_precision'

/**
 * Global validation mode - defaults to true_precision for 1:1 cloning
 */
let globalValidationMode: ValidationMode = 'true_precision'

/**
 * Set the global validation mode
 */
export function setValidationMode(mode: ValidationMode): void {
  globalValidationMode = mode
}

/**
 * Get the current validation mode
 */
export function getValidationMode(): ValidationMode {
  return globalValidationMode
}

/**
 * Check if true precision mode is enabled (NO clamping)
 */
export function isTruePrecisionMode(): boolean {
  return globalValidationMode === 'true_precision'
}

/**
 * Valid CSS font weight values
 */
const VALID_FONT_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const

/**
 * Valid position categories
 */
const VALID_POSITIONS = ['top', 'center', 'bottom'] as const

/**
 * Valid text alignments
 */
const VALID_TEXT_ALIGNS = ['left', 'center', 'right'] as const

/**
 * Valid font styles
 */
const VALID_FONT_STYLES = ['normal', 'italic', 'oblique'] as const

/**
 * Valid animation types
 */
const VALID_ANIMATIONS = ['none', 'highlight', 'pop', 'fade', 'typewriter', 'bounce', 'slide'] as const

/**
 * Valid text transforms
 */
const VALID_TEXT_TRANSFORMS = ['none', 'uppercase', 'lowercase'] as const

/**
 * Validation result with details
 */
export interface ValidationResult {
  isValid: boolean
  errors: string[]
  warnings: string[]
  sanitizedValue?: unknown
  // Original value before sanitization (for precision mode)
  originalValue?: unknown
}

/**
 * Validate and clamp a numeric value to a range
 * In true_precision mode, NO CLAMPING is applied - exact values are preserved
 * In precision mode, values are only clamped if they would cause rendering issues
 */
export function clampNumber(
  value: number | undefined, 
  min: number, 
  max: number, 
  defaultValue: number,
  mode: ValidationMode = globalValidationMode
): number {
  if (value === undefined || value === null || isNaN(value)) {
    // In true_precision mode, only return default if value is truly invalid
    if (mode === 'true_precision' && value !== undefined && value !== null) {
      return defaultValue // Only for NaN case
    }
    return defaultValue
  }
  
  // TRUE PRECISION MODE: NO CLAMPING - return exact value
  if (mode === 'true_precision') {
    return value
  }
  
  // In precision mode, only clamp to prevent rendering issues
  if (mode === 'precision') {
    // Expand ranges significantly for precision mode
    const precisionMin = min * 0.1  // Allow 10% of min
    const precisionMax = max * 3    // Allow 3x max
    return Math.max(precisionMin, Math.min(precisionMax, value))
  }
  
  return Math.max(min, Math.min(max, value))
}

/**
 * Validate a percentage value (0-100)
 */
export function validatePercentage(value: number | undefined, name: string): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null) {
    return { isValid: true, errors, warnings, sanitizedValue: undefined }
  }

  if (isNaN(value)) {
    errors.push(`${name} is not a valid number`)
    return { isValid: false, errors, warnings, sanitizedValue: undefined }
  }

  if (value < 0 || value > 100) {
    warnings.push(`${name} (${value}) was clamped to 0-100 range`)
    return { isValid: true, errors, warnings, sanitizedValue: clampNumber(value, 0, 100, 50) }
  }

  return { isValid: true, errors, warnings, sanitizedValue: value }
}

/**
 * Validate font size percentage (2-15% of video height in strict mode)
 * In true_precision mode, NO clamping - exact value preserved
 * In precision mode, allows wider range (0.5-50%) for accurate cloning
 */
export function validateFontSizePercent(value: number | undefined): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null) {
    return { isValid: true, errors, warnings, sanitizedValue: undefined }
  }

  if (isNaN(value)) {
    errors.push('fontSizePercent is not a valid number')
    return { isValid: false, errors, warnings, sanitizedValue: undefined }
  }

  // TRUE PRECISION MODE: NO CLAMPING - preserve exact value
  if (globalValidationMode === 'true_precision') {
    return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
  }

  // Precision mode: allow much wider range for accurate 1:1 cloning
  if (globalValidationMode === 'precision') {
    // Only reject truly invalid values
    if (value < 0.1 || value > 100) {
      warnings.push(`fontSizePercent (${value}) was clamped to 0.5-50 range`)
      return { isValid: true, errors, warnings, sanitizedValue: Math.max(0.5, Math.min(50, value)), originalValue: value }
    }
    return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
  }

  // Strict mode: Typical caption sizes are 2-15% of video height
  if (value < 1 || value > 20) {
    warnings.push(`fontSizePercent (${value}) was clamped to 2-15 range`)
    return { isValid: true, errors, warnings, sanitizedValue: clampNumber(value, 2, 15, 5), originalValue: value }
  }

  return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
}

/**
 * Validate font weight
 * In true_precision mode, preserves EXACT numeric value with NO rounding
 * In precision mode, preserves exact numeric values (CSS supports 1-1000)
 */
export function validateFontWeight(value: number | string | undefined): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null) {
    return { isValid: true, errors, warnings, sanitizedValue: 700 }
  }

  // Handle string values
  if (typeof value === 'string') {
    const stringWeightMap: Record<string, number> = {
      'thin': 100,
      'extralight': 200,
      'light': 300,
      'normal': 400,
      'regular': 400,
      'medium': 500,
      'semibold': 600,
      'bold': 700,
      'extrabold': 800,
      'black': 900,
      'heavy': 900,
    }
    const normalizedValue = value.toLowerCase().replace(/[- ]/g, '')
    if (stringWeightMap[normalizedValue]) {
      return { isValid: true, errors, warnings, sanitizedValue: stringWeightMap[normalizedValue] }
    }
  }

  // Handle numeric values
  if (typeof value === 'number') {
    if (isNaN(value)) {
      errors.push('fontWeight is not a valid number')
      return { isValid: false, errors, warnings, sanitizedValue: 700 }
    }

    // TRUE PRECISION MODE: NO clamping, NO rounding - preserve exact value
    if (globalValidationMode === 'true_precision') {
      return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
    }

    // Precision mode: preserve exact weight (CSS supports 1-1000)
    if (globalValidationMode === 'precision') {
      const clampedWeight = Math.max(1, Math.min(1000, value))
      if (clampedWeight !== value) {
        warnings.push(`fontWeight (${value}) was clamped to 1-1000 range`)
      }
      return { isValid: true, errors, warnings, sanitizedValue: clampedWeight, originalValue: value }
    }

    // Strict mode: Find closest valid weight (100 increments)
    const closestWeight = VALID_FONT_WEIGHTS.reduce((prev, curr) =>
      Math.abs(curr - value) < Math.abs(prev - value) ? curr : prev
    )

    if (closestWeight !== value) {
      warnings.push(`fontWeight (${value}) was rounded to nearest valid weight (${closestWeight})`)
    }

    return { isValid: true, errors, warnings, sanitizedValue: closestWeight, originalValue: value }
  }

  return { isValid: true, errors, warnings, sanitizedValue: 700 }
}

/**
 * Validate font size in pixels (14-120px in strict mode)
 * In true_precision mode, NO clamping - exact value preserved
 * In precision mode, allows wider range (4-500px) for accurate cloning
 */
export function validateFontSize(value: number | undefined): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null) {
    return { isValid: true, errors, warnings, sanitizedValue: 28 }
  }

  if (isNaN(value)) {
    errors.push('fontSize is not a valid number')
    return { isValid: false, errors, warnings, sanitizedValue: 28 }
  }

  // TRUE PRECISION MODE: NO CLAMPING - preserve exact value
  if (globalValidationMode === 'true_precision') {
    return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
  }

  // Precision mode: allow much wider range
  if (globalValidationMode === 'precision') {
    // Only reject truly invalid values (negative or extremely large)
    if (value < 1 || value > 1000) {
      warnings.push(`fontSize (${value}) was clamped to 4-500 range`)
      return { isValid: true, errors, warnings, sanitizedValue: Math.max(4, Math.min(500, value)), originalValue: value }
    }
    return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
  }

  // Strict mode
  if (value < 12 || value > 150) {
    warnings.push(`fontSize (${value}) was clamped to 14-120 range`)
    return { isValid: true, errors, warnings, sanitizedValue: clampNumber(value, 14, 120, 28), originalValue: value }
  }

  return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
}

/**
 * Validate hex color string
 */
export function validateHexColor(value: string | undefined | null, name: string): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null || value === '' || value === 'null') {
    return { isValid: true, errors, warnings, sanitizedValue: null }
  }

  // Handle rgba() format
  if (value.startsWith('rgba(') || value.startsWith('rgb(')) {
    return { isValid: true, errors, warnings, sanitizedValue: value }
  }

  // Handle hex format
  const hexRegex = /^#?([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/
  if (!hexRegex.test(value)) {
    errors.push(`${name} is not a valid color: "${value}"`)
    return { isValid: false, errors, warnings, sanitizedValue: null }
  }

  // Normalize to 6-digit hex with #
  let normalized = value.startsWith('#') ? value : `#${value}`
  if (normalized.length === 4) {
    // Expand 3-digit hex to 6-digit
    normalized = `#${normalized[1]}${normalized[1]}${normalized[2]}${normalized[2]}${normalized[3]}${normalized[3]}`
  }

  return { isValid: true, errors, warnings, sanitizedValue: normalized }
}

/**
 * Validate position value (0-1 range)
 */
export function validatePositionOffset(value: number | undefined, name: string): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null) {
    return { isValid: true, errors, warnings, sanitizedValue: undefined }
  }

  if (isNaN(value)) {
    errors.push(`${name} is not a valid number`)
    return { isValid: false, errors, warnings, sanitizedValue: undefined }
  }

  if (value < 0 || value > 1) {
    warnings.push(`${name} (${value}) was clamped to 0-1 range`)
    return { isValid: true, errors, warnings, sanitizedValue: clampNumber(value, 0, 1, 0.5) }
  }

  return { isValid: true, errors, warnings, sanitizedValue: value }
}

/**
 * Validate stroke width (0-10px in strict mode)
 * In true_precision mode, NO clamping - exact value preserved (supports fractional pixels)
 * In precision mode, allows wider range (0-50px) for accurate cloning
 */
export function validateStrokeWidth(value: number | undefined): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null) {
    return { isValid: true, errors, warnings, sanitizedValue: 0 }
  }

  if (isNaN(value)) {
    errors.push('strokeWidth is not a valid number')
    return { isValid: false, errors, warnings, sanitizedValue: 0 }
  }

  // TRUE PRECISION MODE: NO CLAMPING - preserve exact value (including sub-pixel)
  if (globalValidationMode === 'true_precision') {
    return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
  }

  // Precision mode: allow much wider range
  if (globalValidationMode === 'precision') {
    if (value < 0 || value > 100) {
      warnings.push(`strokeWidth (${value}) was clamped to 0-50 range`)
      return { isValid: true, errors, warnings, sanitizedValue: Math.max(0, Math.min(50, value)), originalValue: value }
    }
    return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
  }

  // Strict mode
  if (value < 0 || value > 10) {
    warnings.push(`strokeWidth (${value}) was clamped to 0-10 range`)
    return { isValid: true, errors, warnings, sanitizedValue: clampNumber(value, 0, 10, 0), originalValue: value }
  }

  return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
}

/**
 * Validate text shadow object
 * In true_precision mode, NO clamping - exact values preserved
 * In precision mode, allows wider ranges for accurate cloning
 */
export function validateTextShadow(shadow: TextShadow | null | undefined): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (shadow === undefined || shadow === null) {
    return { isValid: true, errors, warnings, sanitizedValue: null }
  }

  // TRUE PRECISION MODE: NO CLAMPING - preserve exact values
  if (globalValidationMode === 'true_precision') {
    const sanitizedShadow: TextShadow = {
      offsetX: shadow.offsetX,
      offsetY: shadow.offsetY,
      blur: shadow.blur,
      color: shadow.color || 'rgba(0,0,0,0.5)',
    }
    return { isValid: true, errors, warnings, sanitizedValue: sanitizedShadow, originalValue: shadow }
  }

  // Precision mode: preserve exact values with minimal clamping
  if (globalValidationMode === 'precision') {
    const sanitizedShadow: TextShadow = {
      offsetX: clampNumber(shadow.offsetX, -200, 200, shadow.offsetX || 2, 'precision'),
      offsetY: clampNumber(shadow.offsetY, -200, 200, shadow.offsetY || 2, 'precision'),
      blur: clampNumber(shadow.blur, 0, 200, shadow.blur || 4, 'precision'),
      color: shadow.color || 'rgba(0,0,0,0.5)',
    }
    return { isValid: true, errors, warnings, sanitizedValue: sanitizedShadow, originalValue: shadow }
  }

  // Strict mode
  const sanitizedShadow: TextShadow = {
    offsetX: clampNumber(shadow.offsetX, -50, 50, 2),
    offsetY: clampNumber(shadow.offsetY, -50, 50, 2),
    blur: clampNumber(shadow.blur, 0, 50, 4),
    color: shadow.color || 'rgba(0,0,0,0.5)',
  }

  // Validate shadow color
  const colorResult = validateHexColor(shadow.color, 'shadow.color')
  if (!colorResult.isValid) {
    warnings.push(`shadow.color defaulting to rgba(0,0,0,0.5)`)
  }

  return { isValid: true, errors, warnings, sanitizedValue: sanitizedShadow, originalValue: shadow }
}

/**
 * Validate animation type
 */
export function validateAnimation(value: string | undefined): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null || value === '') {
    return { isValid: true, errors, warnings, sanitizedValue: 'none' }
  }

  const normalized = value.toLowerCase() as typeof VALID_ANIMATIONS[number]
  
  if (!VALID_ANIMATIONS.includes(normalized)) {
    warnings.push(`animation "${value}" is not recognized, defaulting to "none"`)
    return { isValid: true, errors, warnings, sanitizedValue: 'none' }
  }

  return { isValid: true, errors, warnings, sanitizedValue: normalized }
}

/**
 * Validate position category
 */
export function validatePosition(value: string | undefined): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null || value === '') {
    return { isValid: true, errors, warnings, sanitizedValue: 'bottom' }
  }

  const normalized = value.toLowerCase() as typeof VALID_POSITIONS[number]
  
  if (!VALID_POSITIONS.includes(normalized)) {
    warnings.push(`position "${value}" is not recognized, defaulting to "bottom"`)
    return { isValid: true, errors, warnings, sanitizedValue: 'bottom' }
  }

  return { isValid: true, errors, warnings, sanitizedValue: normalized }
}

/**
 * Validate text alignment
 */
export function validateTextAlign(value: string | undefined): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null || value === '') {
    return { isValid: true, errors, warnings, sanitizedValue: 'center' }
  }

  const normalized = value.toLowerCase() as typeof VALID_TEXT_ALIGNS[number]
  
  if (!VALID_TEXT_ALIGNS.includes(normalized)) {
    warnings.push(`textAlign "${value}" is not recognized, defaulting to "center"`)
    return { isValid: true, errors, warnings, sanitizedValue: 'center' }
  }

  return { isValid: true, errors, warnings, sanitizedValue: normalized }
}

/**
 * Validate font style (normal, italic, oblique)
 */
export function validateFontStyle(value: string | undefined): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null || value === '') {
    return { isValid: true, errors, warnings, sanitizedValue: 'normal' }
  }

  const normalized = value.toLowerCase() as typeof VALID_FONT_STYLES[number]
  
  if (!VALID_FONT_STYLES.includes(normalized)) {
    warnings.push(`fontStyle "${value}" is not recognized, defaulting to "normal"`)
    return { isValid: true, errors, warnings, sanitizedValue: 'normal' }
  }

  return { isValid: true, errors, warnings, sanitizedValue: normalized }
}

/**
 * Validate line height (multiplier, typically 1.0-3.0)
 * In true_precision mode, NO clamping - exact value preserved
 */
export function validateLineHeight(value: number | undefined): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null) {
    return { isValid: true, errors, warnings, sanitizedValue: 1.2 }
  }

  if (isNaN(value)) {
    errors.push('lineHeight is not a valid number')
    return { isValid: false, errors, warnings, sanitizedValue: 1.2 }
  }

  // TRUE PRECISION MODE: NO CLAMPING - preserve exact value
  if (globalValidationMode === 'true_precision') {
    return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
  }

  // Precision mode: allow wider range
  if (globalValidationMode === 'precision') {
    if (value < 0.5 || value > 5.0) {
      warnings.push(`lineHeight (${value}) was clamped to 0.5-5.0 range`)
      return { isValid: true, errors, warnings, sanitizedValue: Math.max(0.5, Math.min(5.0, value)), originalValue: value }
    }
    return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
  }

  // Strict mode: typical line height range
  if (value < 1.0 || value > 3.0) {
    warnings.push(`lineHeight (${value}) was clamped to 1.0-3.0 range`)
    return { isValid: true, errors, warnings, sanitizedValue: clampNumber(value, 1.0, 3.0, 1.2), originalValue: value }
  }

  return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
}

/**
 * Validate text transform
 */
export function validateTextTransform(value: string | undefined): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null || value === '') {
    return { isValid: true, errors, warnings, sanitizedValue: 'none' }
  }

  const normalized = value.toLowerCase() as typeof VALID_TEXT_TRANSFORMS[number]
  
  if (!VALID_TEXT_TRANSFORMS.includes(normalized)) {
    warnings.push(`textTransform "${value}" is not recognized, defaulting to "none"`)
    return { isValid: true, errors, warnings, sanitizedValue: 'none' }
  }

  return { isValid: true, errors, warnings, sanitizedValue: normalized }
}

/**
 * Validate letter spacing (-0.5 to 5.0 em)
 * In true_precision mode, NO clamping - exact measured value preserved
 * Extended range to support wide letter spacing from reference videos
 */
export function validateLetterSpacing(value: number | string | undefined): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (value === undefined || value === null) {
    return { isValid: true, errors, warnings, sanitizedValue: 0 }
  }

  // Handle string values
  if (typeof value === 'string') {
    const stringMap: Record<string, number> = {
      'tight': -0.02,
      'normal': 0,
      'wide': 0.1,
      'loose': 0.2,
      'extra-wide': 0.5,
    }
    if (stringMap[value.toLowerCase()] !== undefined) {
      return { isValid: true, errors, warnings, sanitizedValue: stringMap[value.toLowerCase()] }
    }
    // Try parsing as number
    const parsed = parseFloat(value)
    if (!isNaN(parsed)) {
      // In true_precision mode, return exact parsed value
      if (globalValidationMode === 'true_precision') {
        return { isValid: true, errors, warnings, sanitizedValue: parsed, originalValue: value }
      }
      return { isValid: true, errors, warnings, sanitizedValue: clampNumber(parsed, -0.5, 5.0, 0) }
    }
    return { isValid: true, errors, warnings, sanitizedValue: 0 }
  }

  if (isNaN(value)) {
    return { isValid: true, errors, warnings, sanitizedValue: 0 }
  }

  // TRUE PRECISION MODE: NO CLAMPING - preserve exact measured value
  if (globalValidationMode === 'true_precision') {
    return { isValid: true, errors, warnings, sanitizedValue: value, originalValue: value }
  }

  // Extended range: -0.5 to 5.0 for wide letter spacing in titles
  if (value < -0.5 || value > 5.0) {
    warnings.push(`letterSpacing (${value}) was clamped to -0.5 to 5.0 range`)
    return { isValid: true, errors, warnings, sanitizedValue: clampNumber(value, -0.5, 5.0, 0) }
  }

  return { isValid: true, errors, warnings, sanitizedValue: value }
}

/**
 * Validate an entire ExtendedCaptionStyle object
 * PRODUCTION GRADE: Complete validation with sanitization
 * 
 * TRUE PRECISION MODE: When precision data exists, it is preserved exactly
 * without any modification or fallback to default values.
 */
export function validateExtendedCaptionStyle(style: Partial<ExtendedCaptionStyle>): {
  isValid: boolean
  errors: string[]
  warnings: string[]
  sanitizedStyle: ExtendedCaptionStyle
} {
  const allErrors: string[] = []
  const allWarnings: string[] = []

  // Check if we have precision data - if so, use it as the source of truth
  const hasPrecision = style.precision !== undefined

  // Validate each field
  const fontSizeResult = validateFontSize(style.fontSize)
  const fontWeightResult = validateFontWeight(style.fontWeight)
  const fontStyleResult = validateFontStyle(style.fontStyle)  // NEW
  const fontSizePercentResult = validateFontSizePercent(style.fontSizePercent)
  const colorResult = validateHexColor(style.color, 'color')
  const strokeColorResult = validateHexColor(style.strokeColor as string, 'strokeColor')
  const strokeWidthResult = validateStrokeWidth(style.strokeWidth)
  const highlightColorResult = validateHexColor(style.highlightColor as string, 'highlightColor')
  const positionResult = validatePosition(style.position)
  const textAlignResult = validateTextAlign(style.textAlign)  // NEW
  const animationResult = validateAnimation(style.animation)
  const textTransformResult = validateTextTransform(style.textTransform)
  const letterSpacingResult = validateLetterSpacing(style.letterSpacing)
  const lineHeightResult = validateLineHeight(style.lineHeight)  // NEW
  const shadowResult = validateTextShadow(style.shadow)
  const customOffsetXResult = validatePositionOffset(style.customOffsetX, 'customOffsetX')
  const customOffsetYResult = validatePositionOffset(style.customOffsetY, 'customOffsetY')

  // Collect errors and warnings
  const results = [
    fontSizeResult, fontWeightResult, fontStyleResult, fontSizePercentResult, colorResult,
    strokeColorResult, strokeWidthResult, highlightColorResult, positionResult, textAlignResult,
    animationResult, textTransformResult, letterSpacingResult, lineHeightResult, shadowResult,
    customOffsetXResult, customOffsetYResult,
  ]

  for (const result of results) {
    allErrors.push(...result.errors)
    allWarnings.push(...result.warnings)
  }

  // Build sanitized style
  // In TRUE PRECISION MODE with precision data, prefer precision values over legacy
  const sanitizedStyle: ExtendedCaptionStyle = {
    fontFamily: style.fontFamily || 'Inter',
    fontSize: fontSizeResult.sanitizedValue as number,
    fontWeight: fontWeightResult.sanitizedValue as number,
    fontStyle: fontStyleResult.sanitizedValue as 'normal' | 'italic' | 'oblique',  // NEW
    color: (colorResult.sanitizedValue as string) || '#ffffff',
    strokeColor: strokeColorResult.sanitizedValue as string | null,
    strokeWidth: strokeWidthResult.sanitizedValue as number,
    backgroundColor: style.backgroundColor || 'transparent',
    position: positionResult.sanitizedValue as 'top' | 'center' | 'bottom',
    textAlign: textAlignResult.sanitizedValue as 'left' | 'center' | 'right',  // NEW
    animation: animationResult.sanitizedValue as ExtendedCaptionStyle['animation'],
    highlightColor: highlightColorResult.sanitizedValue as string | null,
    letterSpacing: letterSpacingResult.sanitizedValue as number,
    lineHeight: lineHeightResult.sanitizedValue as number,
    textTransform: textTransformResult.sanitizedValue as 'none' | 'uppercase' | 'lowercase',
    textDecoration: style.textDecoration || 'none',  // NEW: Text decoration (underline/strikethrough)
    shadow: shadowResult.sanitizedValue as TextShadow | null,
    behindSubject: style.behindSubject || false,
    customOffsetX: customOffsetXResult.sanitizedValue as number | undefined,
    customOffsetY: customOffsetYResult.sanitizedValue as number | undefined,
    fontSizePercent: fontSizePercentResult.sanitizedValue as number | undefined,
    sourceVideoHeight: style.sourceVideoHeight,
    sourceVideoWidth: style.sourceVideoWidth,
    // CRITICAL: Preserve precision data EXACTLY as provided - NO modification
    precision: hasPrecision ? style.precision : undefined,
  }

  // In TRUE PRECISION MODE: Override legacy values from precision data
  if (hasPrecision && globalValidationMode === 'true_precision' && style.precision) {
    // Use precision font size if available
    if (style.precision.font?.heightPixels) {
      sanitizedStyle.fontSize = style.precision.font.heightPixels
    }
    if (style.precision.font?.sizePercent) {
      sanitizedStyle.fontSizePercent = style.precision.font.sizePercent
    }
    // Use precision color if available
    if (style.precision.colors?.primary) {
      sanitizedStyle.color = style.precision.colors.primary
    }
    // Use precision stroke if available
    if (style.precision.stroke) {
      sanitizedStyle.strokeWidth = style.precision.stroke.widthPixels
      sanitizedStyle.strokeColor = style.precision.stroke.color
    }
    // Use precision position if available
    if (style.precision.positionPercent) {
      sanitizedStyle.customOffsetX = style.precision.positionPercent.x / 100
      sanitizedStyle.customOffsetY = style.precision.positionPercent.y / 100
    }
    // Use precision letter spacing if available
    if (style.precision.letterSpacing?.detected) {
      sanitizedStyle.letterSpacing = style.precision.letterSpacing.averageEm
    }
    // NEW: Use precision font style if available
    if (style.precision.font?.style) {
      sanitizedStyle.fontStyle = style.precision.font.style
    }
    // NEW: Use precision text alignment if available
    if (style.precision.textAlign?.detected) {
      sanitizedStyle.textAlign = style.precision.textAlign.detected
    }
    // NEW: Use precision line height if available
    if (style.precision.font?.lineHeightMultiplier) {
      sanitizedStyle.lineHeight = style.precision.font.lineHeightMultiplier
    }
    // Build precision shadow
    if (style.precision.shadow) {
      sanitizedStyle.shadow = {
        offsetX: style.precision.shadow.offsetXPixels,
        offsetY: style.precision.shadow.offsetYPixels,
        blur: style.precision.shadow.blurRadiusPixels,
        color: style.precision.shadow.color,
      }
    }
  }

  return {
    isValid: allErrors.length === 0,
    errors: allErrors,
    warnings: allWarnings,
    sanitizedStyle,
  }
}

/**
 * Log validation results for debugging
 */
export function logValidationResults(
  results: { errors: string[]; warnings: string[] },
  context: string
): void {
  if (results.errors.length > 0) {
    console.error(`[Validation Error] ${context}:`, results.errors)
  }
  if (results.warnings.length > 0) {
    console.warn(`[Validation Warning] ${context}:`, results.warnings)
  }
}
