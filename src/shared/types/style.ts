// Style Cloning Pipeline - Type Definitions
// Used for analyzing creator video styles and applying them to new videos

// ============================================================================
// CAPTION STYLE TYPES
// ============================================================================

export type CaptionAnimationType =
  | 'none'
  | 'fade'
  | 'pop'
  | 'highlight'
  | 'typewriter'
  | 'bounce'
  | 'slide'

export interface TextShadow {
  offsetX: number
  offsetY: number
  blur: number
  color: string
}

/**
 * Extended caption style with more properties than the base CaptionStyle.
 * Includes stroke, shadow, letter spacing, and the key "behindSubject" feature.
 * 
 * PRECISION MODE: When precision fields are set, they take priority over legacy fields.
 * This enables pixel-perfect 1:1 style cloning.
 */
/**
 * Text decoration types for underline, strikethrough, etc.
 */
export type TextDecorationType = 'none' | 'underline' | 'line-through' | 'underline line-through'

export interface ExtendedCaptionStyle {
  fontFamily: string
  fontSize: number
  fontWeight: number | string
  fontStyle: 'normal' | 'italic' | 'oblique'  // Font style for italic text
  color: string
  strokeColor: string | null
  strokeWidth: number
  backgroundColor: string
  position: 'top' | 'center' | 'bottom'
  textAlign: 'left' | 'center' | 'right'  // Text alignment
  animation: CaptionAnimationType
  highlightColor: string | null
  letterSpacing: number
  lineHeight: number  // Actual line height multiplier (e.g., 1.2, 1.5)
  textTransform: 'none' | 'uppercase' | 'lowercase'
  textDecoration: TextDecorationType  // NEW: Text decoration (underline, strikethrough)
  shadow: TextShadow | null
  behindSubject: boolean  // KEY FEATURE: render text behind the subject
  // Custom position offset (0-1 relative to container, optional)
  customOffsetX?: number  // 0 = left, 0.5 = center, 1 = right
  customOffsetY?: number  // 0 = top, 0.5 = center, 1 = bottom
  // Custom padding (optional, for resize handles)
  paddingX?: number  // horizontal padding in px
  paddingY?: number  // vertical padding in px
  // Font size scaling (for accurate reproduction across video dimensions)
  fontSizePercent?: number  // Original font size as % of video height
  sourceVideoHeight?: number  // Height of the source video the style was extracted from
  sourceVideoWidth?: number   // Width of the source video the style was extracted from
  
  // =========================================================================
  // TRUE PRECISION MODE FIELDS (for 1:1 style cloning)
  // When these are set, they take ABSOLUTE priority over ALL legacy fields
  // NO clamping, NO defaults, NO approximations are applied to these values
  // =========================================================================
  precision?: {
    // Exact pixel measurements from source frame - NO approximation
    boundingBox?: {
      x: number           // Left edge in exact pixels
      y: number           // Top edge in exact pixels
      width: number       // Width in exact pixels
      height: number      // Height in exact pixels
      xSubPixel: number   // Sub-pixel X offset (0-1)
      ySubPixel: number   // Sub-pixel Y offset (0-1)
      // Additional edge data for perfect alignment
      leftEdge?: number   // Exact left edge position
      rightEdge?: number  // Exact right edge position
      topEdge?: number    // Exact top edge position
      bottomEdge?: number // Exact bottom edge position
    }
    // Position percentages for scaling to any resolution
    positionPercent?: {
      x: number           // 0-100, exact center X
      y: number           // 0-100, exact center Y
      leftPercent?: number  // Left edge as %
      rightPercent?: number // Right edge as %
      topPercent?: number   // Top edge as %
      bottomPercent?: number // Bottom edge as %
    }
    // Anchor point detection (where the text is anchored)
    anchor?: {
      x: 'left' | 'center' | 'right'
      y: 'top' | 'middle' | 'bottom' | 'baseline'
    }
    // Exact font measurements - NO estimation
    font?: {
      heightPixels: number      // Actual measured text height
      widthPixels: number       // Actual measured text width
      sizePercent?: number      // Font height as % of frame (for scaling)
      capHeight?: number        // Cap height in pixels
      xHeight?: number          // x-height in pixels
      baseline?: number         // Baseline Y position
      ascender?: number         // Ascender height
      descender?: number        // Descender depth
      lineHeight?: number       // Line height in pixels (actual measured)
      lineHeightMultiplier?: number  // NEW: Line height as multiplier (e.g., 1.2)
      estimatedPointSize?: number
      style?: 'normal' | 'italic' | 'oblique'  // NEW: Detected font style
    }
    // NEW: Text alignment detection
    textAlign?: {
      detected: 'left' | 'center' | 'right'
      confidence: number        // 0-1 confidence in detection
      leftMarginPercent: number // Distance from left edge as %
      rightMarginPercent: number // Distance from right edge as %
    }
    // Exact colors from pixel sampling - NO quantization
    colors?: {
      primary: string           // Primary text color (exact hex)
      primaryRGB: { r: number; g: number; b: number }
      primaryLAB?: { l: number; a: number; b: number }  // Perceptual color
      samples?: Array<{
        hex: string
        rgb: { r: number; g: number; b: number }
        count: number
        percentage: number
      }>
      colorVariance?: number    // How much color varies (0 = solid)
    }
    // Exact stroke measurements with sub-pixel precision
    stroke?: {
      widthPixels: number       // Actual measured stroke width (can be fractional)
      widthSubPixel?: number    // Sub-pixel component
      color: string
      colorRGB: { r: number; g: number; b: number }
      type: 'outer' | 'inner' | 'center'
      consistency?: number      // How consistent the stroke is (0-1)
    }
    // Exact shadow measurements with blur analysis
    shadow?: {
      offsetXPixels: number     // Exact X offset (can be negative)
      offsetYPixels: number     // Exact Y offset (can be negative)
      blurRadiusPixels: number  // Actual blur radius from gradient analysis
      spreadPixels?: number     // Spread radius
      color: string
      colorRGBA: { r: number; g: number; b: number; a: number }
      angle?: number            // Shadow angle in degrees
      distance?: number         // Shadow distance in pixels
    }
    // Letter spacing measurement
    letterSpacing?: {
      detected: boolean
      averagePixels: number     // Average spacing between characters
      averageEm: number         // As em units relative to font size
      variance?: number         // Variance in spacing
    }
    // Animation keyframe data (for 1:1 animation cloning)
    animation?: {
      type: CaptionAnimationType
      durationMs: number        // Exact duration in ms
      delayMs?: number          // Delay before animation starts
      easing: string            // CSS easing function
      keyframes: Array<{
        time: number            // 0-1 progress
        opacity: number
        scale: { x: number; y: number }
        position: { x: number; y: number }
        rotation: number
      }>
      cssAnimation?: string     // Generated CSS @keyframes
    }
    // Source frame info for accurate scaling
    sourceFrame?: {
      width: number
      height: number
      aspectRatio: number
      timestamp: number
    }
    // Confidence scores
    confidence?: {
      overall: number           // 0-1
      boundingBox: number
      fontSize: number
      color: number
      stroke: number
      shadow: number
      letterSpacing?: number
      fontStyle?: number        // NEW: Font style detection confidence
      textAlign?: number        // NEW: Text alignment detection confidence
      lineHeight?: number       // NEW: Line height measurement confidence
    }
    // Validation metadata (from clone pipeline auto-tuning)
    validation?: {
      ssimScore: number         // SSIM score achieved during validation (0-1)
      iterationsTuned: number   // Number of auto-tuning iterations performed
      lastValidated: string     // ISO timestamp of last validation
      colorDeltaE?: number      // Average Delta E color difference
      passed: boolean           // Whether the style met the target accuracy
    }
  }
}

// ============================================================================
// TYPOGRAPHY ANALYSIS TYPES
// ============================================================================

/**
 * Animation keyframe for text animation extraction
 */
export interface AnimationKeyframe {
  time: number           // Relative time in animation (0-1)
  opacity: number        // 0-1
  scale: { x: number; y: number }
  position: { x: number; y: number }
  rotation: number       // Degrees
}

/**
 * Detected animation from video analysis
 */
export interface DetectedAnimation {
  type: CaptionAnimationType
  duration: number       // ms
  easing: string
  keyframes: AnimationKeyframe[]
  cssAnimation: string   // Generated CSS @keyframes
  confidence: number
  description: string
}

/**
 * Font identification result
 */
export interface FontIdentification {
  primaryMatch: {
    family: string
    confidence: number   // 0-1
    reason: string
  }
  alternatives: Array<{
    family: string
    confidence: number
    reason: string
  }>
  detectedCharacteristics: {
    category: string
    width: string
    weight: string
    hasSerif: boolean
    isCondensed: boolean
    isRounded: boolean
    contrast: string
  }
  googleFontsUrl: string
}

/**
 * Complete typography analysis result
 * Combines font identification, animation extraction, and word timing
 */
export interface TypographyAnalysis {
  font: FontIdentification
  animation: DetectedAnimation
  wordTiming: {
    style: 'simultaneous' | 'sequential' | 'word-by-word' | 'karaoke'
    averageDelay: number
    confidence: number
  }
  fontUrl: string
}

// ============================================================================
// COLOR GRADING TYPES
// ============================================================================

/**
 * Color grading profile extracted from a reference video.
 * Can be applied via FFmpeg filters or LUT.
 */
export interface ColorGradingProfile {
  // LUT data (Base64 encoded .cube file) - null if not generated
  lutData: string | null

  // Manual color adjustments (always available as fallback)
  brightness: number      // -100 to 100
  contrast: number        // -100 to 100
  saturation: number      // -100 to 100
  temperature: number     // -100 to 100 (cool to warm)

  // Extracted color palette
  dominantColors: string[]
}

// ============================================================================
// ENHANCED COLOR GRADING TYPES (for LUT generation)
// ============================================================================

/**
 * RGB color representation
 */
export interface RGB {
  r: number  // 0-255
  g: number  // 0-255
  b: number  // 0-255
}

/**
 * HSL color representation
 */
export interface HSL {
  h: number  // 0-360
  s: number  // 0-100
  l: number  // 0-100
}

/**
 * LAB color representation (perceptual color space)
 */
export interface LAB {
  l: number  // 0-100 (lightness)
  a: number  // -128 to 127 (green to red)
  b: number  // -128 to 127 (blue to yellow)
}

/**
 * Histogram data for a single channel (256 bins)
 */
export interface ChannelHistogram {
  bins: number[]        // 256 values representing pixel counts
  min: number           // Minimum value with pixels
  max: number           // Maximum value with pixels
  mean: number          // Weighted mean
  stdDev: number        // Standard deviation
  percentiles: {
    p1: number
    p5: number
    p25: number
    p50: number         // Median
    p75: number
    p95: number
    p99: number
  }
}

/**
 * Complete histogram data for a frame
 */
export interface FrameHistogram {
  red: ChannelHistogram
  green: ChannelHistogram
  blue: ChannelHistogram
  luminance: ChannelHistogram
}

/**
 * Tone curve for a single channel
 * Maps input values (0-255) to output values (0-255)
 */
export interface ToneCurve {
  red: number[]      // 256 points mapping input to output
  green: number[]
  blue: number[]
  master: number[]   // Luminance/master curve
}

/**
 * Color cast information for a luminance zone
 */
export interface ZoneColorCast {
  hue: number           // Dominant hue (0-360)
  strength: number      // How strong the cast is (0-1)
  description: string   // Human-readable: "warm orange", "cool blue", etc.
  avgColor: RGB         // Average color in this zone
}

/**
 * Analysis of shadow/midtone/highlight zones
 */
export interface ZoneAnalysis {
  shadows: {
    range: { min: number; max: number }  // Luminance range (0-64)
    pixelPercentage: number              // % of pixels in this zone
    colorCast: ZoneColorCast
  }
  midtones: {
    range: { min: number; max: number }  // Luminance range (64-192)
    pixelPercentage: number
    colorCast: ZoneColorCast
  }
  highlights: {
    range: { min: number; max: number }  // Luminance range (192-255)
    pixelPercentage: number
    colorCast: ZoneColorCast
  }
  blackPoint: number    // Lowest luminance value present (lifted blacks if > 0)
  whitePoint: number    // Highest luminance value present (clipped if < 255)
  dynamicRange: number  // whitePoint - blackPoint
}

/**
 * Skin tone range for preservation during color grading
 */
export interface SkinToneRange {
  hue: { min: number; max: number }         // Typically 0-50 (red-orange-yellow)
  saturation: { min: number; max: number }  // Typically 20-80
  luminance: { min: number; max: number }   // Varies by skin tone
}

/**
 * Enhanced color grading profile with full LUT generation data
 */
export interface EnhancedColorGradingProfile extends ColorGradingProfile {
  // Histogram analysis
  histogram: FrameHistogram

  // Tone curves extracted from analysis
  toneCurves: ToneCurve

  // Zone-based analysis (shadows/midtones/highlights)
  zoneAnalysis: ZoneAnalysis

  // Skin tone preservation
  skinToneRanges: SkinToneRange[]
  hasSkinTones: boolean

  // LUT generation data
  lutSize: 17 | 33 | 65          // 3D LUT cube size
  lutCubeData: string | null     // Base64 encoded .cube file content

  // Color consistency across frames
  colorConsistency: number       // 0-1, how consistent color is across video

  // Style classification
  colorStyle: {
    name: string                 // "Orange & Teal", "Warm Vintage", etc.
    description: string
    characteristics: string[]    // ["lifted blacks", "crushed highlights", etc.]
  }
}

// ============================================================================
// PACING TYPES
// ============================================================================

export interface RhythmPattern {
  durationMs: number
  frequency: number  // 0-1: how often this cut length appears
}

/**
 * Pacing profile extracted from a reference video.
 * Describes the rhythm and energy of cuts.
 */
export interface PacingProfile {
  averageCutLengthMs: number
  cutsPerMinute: number
  rhythmPattern: RhythmPattern[]
}

// ============================================================================
// TEXT POSITIONING TYPES
// ============================================================================

/**
 * Text positioning profile for caption placement.
 * Uses relative coordinates (0-1) for responsive positioning.
 */
export interface TextPositionProfile {
  x: number              // 0-1 relative horizontal position
  y: number              // 0-1 relative vertical position
  avoidSubject: boolean  // Whether to move text away from detected subject
  subjectMaskEnabled: boolean  // Whether to use SAM2 for text-behind-subject effect
}

// ============================================================================
// STYLE PROFILE (MAIN ENTITY)
// ============================================================================

/**
 * Complete style profile that stores all extracted style data.
 * This is the main entity saved to the database and applied to videos.
 */
export interface StyleProfile {
  id: string
  user_id: string
  name: string
  description: string | null
  thumbnail_url: string | null
  source_video_url: string | null

  // Style components
  caption_style: ExtendedCaptionStyle
  color_grading: ColorGradingProfile
  pacing: PacingProfile
  text_positioning: TextPositionProfile

  // NEW: Title overlay style (for layered thematic text)
  text_style_type?: TextStyleType        // 'word_by_word' or 'title_overlay'
  title_overlay?: TitleOverlayStyle      // Only set if text_style_type is 'title_overlay'

  // NEW: Enhanced typography analysis
  typography?: TypographyAnalysis        // Full font ID, animation keyframes, word timing

  // Metadata
  is_public: boolean
  use_count: number
  created_at: string
  updated_at: string
}

// ============================================================================
// ANALYSIS REQUEST/RESPONSE TYPES
// ============================================================================

export interface StyleAnalysisRequest {
  videoUrl?: string
  videoFile?: File
  projectId: string
  name: string
  description?: string
}

export type StyleAnalysisStage =
  | 'uploading'
  | 'extracting_frames'
  | 'analyzing_captions'
  | 'analyzing_colors'
  | 'detecting_cuts'
  | 'generating_masks'
  | 'complete'
  | 'error'

export interface StyleAnalysisProgress {
  stage: StyleAnalysisStage
  progress: number  // 0-100
  message: string
}

export interface StyleAnalysisResult {
  success: boolean
  profile?: StyleProfile
  error?: string
}

// ============================================================================
// APPLICATION REQUEST/RESPONSE TYPES
// ============================================================================

export interface StyleApplicationOptions {
  applyCaptions: boolean
  applyColorGrading: boolean
  applyPacing: boolean
  applyTextBehindSubject: boolean
  intensity: number  // 0-1 for color grading strength
}

export interface StyleApplicationRequest {
  profileId: string
  projectId: string
  clipIds?: string[]  // If not specified, apply to all clips
  options: StyleApplicationOptions
}

export interface StyleApplicationResult {
  success: boolean
  segmentsCreated?: number
  modificationsApplied?: string[]
  error?: string
}

// ============================================================================
// STYLE AGENT TYPES
// ============================================================================

export type StyleAgentAction =
  | 'analyze'           // Analyze a reference video
  | 'apply'             // Apply a saved profile
  | 'preset'            // Apply a built-in preset
  | 'open_panel'        // Open the style panel UI

export interface StyleAgentParams {
  action?: StyleAgentAction
  url?: string          // Video URL for analysis
  profileId?: string    // Profile ID for apply action
  preset?: string       // Preset name (e.g., 'omgadrian')
  query?: string        // Raw query string
}

// ============================================================================
// SUBJECT MASKING TYPES (for text-behind-subject effect)
// ============================================================================

export interface SubjectMask {
  timestamp: number     // ms from start of video
  maskData: string      // Base64 encoded PNG mask (white = subject, black = background)
  confidence: number    // 0-1 confidence score from SAM2
  width: number
  height: number
}

export interface MaskingResult {
  success: boolean
  masks?: SubjectMask[]
  error?: string
}

// ============================================================================
// DEFAULT VALUES
// ============================================================================

// DEFAULT for NEW projects - NOT for cloned styles
// Cloned styles should use extracted values, not these defaults
export const DEFAULT_EXTENDED_CAPTION_STYLE: ExtendedCaptionStyle = {
  fontFamily: 'Inter',
  fontSize: 28,
  fontWeight: 700,
  fontStyle: 'normal',
  color: '#ffffff',
  strokeColor: null,
  strokeWidth: 0,
  backgroundColor: 'transparent',
  position: 'bottom',
  textAlign: 'center',
  // FIXED: Default to 'none' - 'highlight' was causing cloned styles to show blue word animation
  animation: 'none',
  // FIXED: No default highlight color - this was causing cloned styles to show blue word highlighting
  highlightColor: null,
  letterSpacing: 0,
  lineHeight: 1.2,
  textTransform: 'none',
  textDecoration: 'none',  // NEW: Default text decoration (underline/strikethrough)
  shadow: null,
  behindSubject: false,
}

export const DEFAULT_COLOR_GRADING: ColorGradingProfile = {
  lutData: null,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  dominantColors: [],
}

export const DEFAULT_PACING: PacingProfile = {
  averageCutLengthMs: 2000,
  cutsPerMinute: 30,
  rhythmPattern: [],
}

export const DEFAULT_TEXT_POSITIONING: TextPositionProfile = {
  x: 0.5,
  y: 0.85,
  avoidSubject: false,
  subjectMaskEnabled: false,
}

export const DEFAULT_APPLICATION_OPTIONS: StyleApplicationOptions = {
  applyCaptions: true,
  applyColorGrading: true,
  applyPacing: false,
  applyTextBehindSubject: true,
  intensity: 1.0,
}

// ============================================================================
// TITLE OVERLAY TYPES (for layered/thematic text like "PART TIME CREATOR")
// ============================================================================

/**
 * A single text layer in a title overlay
 * Title overlays can have multiple layers with different styles
 */
export interface TitleTextLayer {
  text: string                    // The actual text content (e.g., "how to become a")
  fontFamily: string
  fontSize: number
  fontWeight: number | string
  fontStyle: 'normal' | 'italic' | 'oblique'  // NEW: Font style
  color: string
  strokeColor: string | null
  strokeWidth: number
  letterSpacing: number
  textTransform: 'none' | 'uppercase' | 'lowercase'
  textAlign: 'left' | 'center' | 'right'  // NEW: Text alignment
  shadow: TextShadow | null
  relativeY: number              // Relative Y position within the title block (0-1)
  lineHeight: number             // Line height multiplier (e.g., 1.2)
}

/**
 * Complete title overlay style
 * Used for thematic text overlays like "PART TIME CREATOR" style
 */
export interface TitleOverlayStyle {
  type: 'title_overlay'
  layers: TitleTextLayer[]        // Multiple text layers with different styles
  position: 'top' | 'center' | 'bottom'
  backgroundColor: string         // Background behind entire title block
  paddingX: number
  paddingY: number
  animation: CaptionAnimationType
  behindSubject: boolean
  customOffsetX?: number
  customOffsetY?: number
}

/**
 * Combined text style that can be either captions or title overlay
 */
export type TextStyleType = 'word_by_word' | 'title_overlay'

export interface CombinedTextStyle {
  type: TextStyleType
  captionStyle?: ExtendedCaptionStyle    // For word-by-word captions
  titleOverlay?: TitleOverlayStyle       // For layered title text
}

export const DEFAULT_TITLE_OVERLAY: TitleOverlayStyle = {
  type: 'title_overlay',
  layers: [],
  position: 'top',
  backgroundColor: 'transparent',
  paddingX: 20,
  paddingY: 20,
  animation: 'none',
  behindSubject: false,
}
