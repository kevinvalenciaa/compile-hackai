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
 */
export interface ExtendedCaptionStyle {
  fontFamily: string
  fontSize: number
  fontWeight: number | string
  color: string
  strokeColor: string | null
  strokeWidth: number
  backgroundColor: string
  position: 'top' | 'center' | 'bottom'
  animation: CaptionAnimationType
  highlightColor: string | null
  letterSpacing: number
  textTransform: 'none' | 'uppercase' | 'lowercase'
  shadow: TextShadow | null
  behindSubject: boolean  // KEY FEATURE: render text behind the subject
  // Custom position offset (0-1 relative to container, optional)
  customOffsetX?: number  // 0 = left, 0.5 = center, 1 = right
  customOffsetY?: number  // 0 = top, 0.5 = center, 1 = bottom
  // Custom padding (optional, for resize handles)
  paddingX?: number  // horizontal padding in px
  paddingY?: number  // vertical padding in px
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

export const DEFAULT_EXTENDED_CAPTION_STYLE: ExtendedCaptionStyle = {
  fontFamily: 'Inter, sans-serif',
  fontSize: 24,
  fontWeight: 700,
  color: '#ffffff',
  strokeColor: null,
  strokeWidth: 0,
  backgroundColor: 'transparent',
  position: 'bottom',
  animation: 'highlight',
  highlightColor: '#3b82f6',
  letterSpacing: 0,
  textTransform: 'none',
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
