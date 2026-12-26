import type { ExtendedCaptionStyle } from './style'

// Database types
export interface Profile {
  id: string
  email: string | null
  full_name: string | null
  avatar_url: string | null
  created_at: string
  updated_at: string
}

export interface Project {
  id: string
  user_id: string
  name: string
  description: string | null
  thumbnail_url: string | null
  status: ProjectStatus
  settings: ProjectSettings
  created_at: string
  updated_at: string
}

/** A project as listed on the dashboard */
export interface ProjectListItem extends Project {
  /** Clip whose preview frame represents the project */
  previewClipId?: string
}

export type ProjectStatus = 'draft' | 'processing' | 'ready' | 'exported'

export interface ProjectSettings {
  aspectRatio?: '9:16' | '16:9' | '1:1'
  captionStyle?: CaptionStyle
  defaultTransition?: TransitionType
}

export interface Clip {
  id: string
  project_id: string
  file_path: string
  file_name: string
  file_size: number | null
  duration_ms: number | null
  width: number | null
  height: number | null
  thumbnail_url: string | null
  order_index: number
  transcript_path: string | null
  transcription_status: TranscriptionStatus | null
  created_at: string
}

export type TranscriptionStatus = 'pending' | 'processing' | 'completed' | 'failed'

export interface Transcript {
  id: string
  clip_id: string
  content: TranscriptContent
  full_text: string | null
  language: string
  status: TranscriptStatus
  created_at: string
}

export type TranscriptStatus = 'pending' | 'processing' | 'completed' | 'failed'

export interface TranscriptContent {
  words: TranscriptWord[]
}

export interface TranscriptWord {
  text: string
  start_ms: number
  end_ms: number
  confidence: number
}

export interface Segment {
  id: string
  project_id: string
  clip_id: string | null
  type: SegmentType
  start_ms: number
  end_ms: number
  order_index: number
  properties: SegmentProperties
  created_at: string
}

export type SegmentType = 'video' | 'broll' | 'transition' | 'caption' | 'music'

export interface SegmentProperties {
  // For video segments
  sourceStartMs?: number
  sourceEndMs?: number

  // For caption segments
  text?: string
  style?: CaptionStyle
  captionStyle?: ExtendedCaptionStyle  // Extended caption style (saved like B-roll)
  presetName?: string                   // Optional preset name for reference

  // For broll segments
  brollUrl?: string
  brollSource?: 'pexels' | 'upload' | 'generated'
  thumbnailUrl?: string
  pexelsId?: number
  photographer?: string

  // For transition segments
  transitionType?: TransitionType
  duration?: number

  // For style-applied segments
  styleProfileId?: string
  behindSubjectMask?: boolean

  // For music segments
  musicUrl?: string                           // URL to audio file
  musicSource?: 'trending' | 'upload'         // Source of the track
  musicTitle?: string                         // Track title
  musicArtist?: string                        // Artist name
  musicThumbnailUrl?: string                  // Track artwork
  musicDuration?: number                      // Full track duration (ms)
  musicVolume?: number                        // 0-1, default 0.5
  musicFadeInMs?: number                      // Fade in duration, default 500
  musicFadeOutMs?: number                     // Fade out duration, default 1000
  musicLoop?: boolean                         // Loop if video is longer
  originalAudioDucking?: number               // 0-1, duck original audio (0.3 = 30% volume)
  trendingPlatform?: 'tiktok' | 'instagram'   // Platform for trending sounds
}

export interface CaptionStyle {
  fontFamily: string
  fontSize: number
  fontWeight: number
  color: string
  backgroundColor: string
  position: 'top' | 'center' | 'bottom'
  animation: 'none' | 'fade' | 'pop' | 'highlight'
  highlightColor?: string
}

// Music track interface for background music feature
export interface MusicTrack {
  id: string
  title: string
  artist: string
  duration: number                            // Duration in ms
  thumbnailUrl: string
  previewUrl: string                          // Low-quality for preview
  fullUrl: string                             // High-quality for export
  source: 'trending' | 'upload'
  platform?: 'tiktok' | 'instagram'
  trendingRank?: number                       // Position in trending list
  usageCount?: number                         // How many videos use this sound
}

export type TransitionType =
  | 'cut'
  | 'fade'
  | 'fadeBlack'
  | 'fadeWhite'
  | 'jCutIn'
  | 'jCutOut'
  | 'cameraShutter'
  | 'zoom'
  | 'swipeLeft'
  | 'swipeRight'
  | 'swipeUp'
  | 'swipe-left'
  | 'swipe-right'
  | 'swipe-up'

export interface ClipTransition {
  type: TransitionType
  duration: number
  audioOffset?: number
}

export interface TransitionInfo {
  type: TransitionType
  label: string
  description: string
  category: 'essential' | 'audio' | 'creative'
  defaultDuration: number
  supportsAudioOffset?: boolean
}

export const TRANSITION_PRESETS: TransitionInfo[] = [
  { type: 'cut', label: 'Cut', description: 'Instant switch', category: 'essential', defaultDuration: 0 },
  { type: 'fade', label: 'Fade', description: 'Cross dissolve', category: 'essential', defaultDuration: 500 },
  { type: 'fadeBlack', label: 'Fade Black', description: 'Fade through black', category: 'essential', defaultDuration: 800 },
  { type: 'fadeWhite', label: 'Fade White', description: 'Fade through white', category: 'creative', defaultDuration: 800 },
  { type: 'jCutIn', label: 'J-Cut In', description: 'Audio leads video', category: 'audio', defaultDuration: 500, supportsAudioOffset: true },
  { type: 'jCutOut', label: 'J-Cut Out', description: 'Audio trails video', category: 'audio', defaultDuration: 500, supportsAudioOffset: true },
  { type: 'cameraShutter', label: 'Shutter', description: 'Flash transition', category: 'creative', defaultDuration: 300 },
  { type: 'zoom', label: 'Zoom', description: 'Zoom transition', category: 'creative', defaultDuration: 600 },
  { type: 'swipeLeft', label: 'Swipe L', description: 'Slide left', category: 'creative', defaultDuration: 400 },
  { type: 'swipeRight', label: 'Swipe R', description: 'Slide right', category: 'creative', defaultDuration: 400 },
  { type: 'swipeUp', label: 'Swipe Up', description: 'Slide up', category: 'creative', defaultDuration: 400 },
]

export interface AgentLog {
  id: string
  project_id: string
  agent_type: AgentType
  input: Record<string, unknown>
  output: Record<string, unknown> | null
  status: AgentStatus
  created_at: string
}

export type AgentType = 'caption' | 'broll' | 'thumbnail' | 'transition' | 'style'

export type AgentStatus = 'pending' | 'processing' | 'completed' | 'failed'

// Editor types
export interface EditorWord {
  text: string
  start_ms: number
  end_ms: number
  clipId: string
  clipIndex: number
  originalIndex: number
  isDeleted: boolean
}

// Unified element type for transcript-driven editing
export type EditorElementType = 'word' | 'silence'

export interface EditorElement {
  id: string
  type: EditorElementType
  text: string              // Word text or formatted duration like "[0.5s]" for silence
  start_ms: number
  end_ms: number
  clipId: string
  clipIndex: number
  isDeleted: boolean
  // For words only:
  originalIndex?: number
  confidence?: number
}

// Effective time range for export (accounts for deleted elements)
export interface EffectiveTimeRange {
  clipId: string
  startMs: number
  endMs: number
}

export interface EditorClip {
  clip: Clip
  transcript: Transcript | null
  words: EditorWord[]
  color: string
}

export interface TimeRange {
  start_ms: number
  end_ms: number
}

export interface AgentCommand {
  type: AgentType
  params: Record<string, string>
  selection?: TimeRange
  text?: string
}

// Export types
export interface ExportOptions {
  quality: 'draft' | 'standard' | 'high'
  resolution: '720p' | '1080p'
  format: 'mp4' | 'webm'
  includeCaptions: boolean
  captionStyle?: CaptionStyle
}

export interface ExportProgress {
  stage: 'preparing' | 'processing' | 'encoding' | 'finalizing'
  progress: number // 0-100
  message: string
}

// API response types
export interface ApiResponse<T> {
  data?: T
  error?: string
}

export interface UploadResponse {
  clip: Clip
  transcriptionJobId: string
}

export interface TranscriptionResponse {
  transcript: Transcript
}

// Inline Annotation types (for transcript-driven editing)
export type InlineAnnotationType = 'broll' | 'transition' | 'caption_style' | 'ai_suggestion'

export interface InlineAnnotation {
  id: string
  type: InlineAnnotationType
  position: {
    afterElementId: string  // Inserted after this element
    clipId: string
  }
  data: BrollAnnotationData | TransitionAnnotationData | CaptionStyleAnnotationData | AISuggestionData
  createdAt: number
}

export interface BrollAnnotationData {
  type: 'broll'
  videoUrl: string
  thumbnailUrl?: string
  duration: number
  source: 'pexels' | 'upload' | 'generated'
  query?: string
}

export interface TransitionAnnotationData {
  type: 'transition'
  transitionType: TransitionType
  duration: number
}

export interface CaptionStyleAnnotationData {
  type: 'caption_style'
  style: ExtendedCaptionStyle  // Full style object instead of preset string
  presetName?: string          // Optional: track which preset was used
  startElementId: string
  endElementId: string
}

// Caption preset for quick style application
export interface CaptionPreset {
  id: string
  name: string
  style: ExtendedCaptionStyle
  isSystem: boolean           // System vs user-created
  thumbnail?: string          // Preview thumbnail
}

export interface AISuggestionData {
  type: 'ai_suggestion'
  suggestionType: 'delete' | 'broll' | 'transition' | 'pacing'
  description: string
  affectedElementIds: string[]
  status: 'pending' | 'accepted' | 'rejected'
}

// Edit history for undo/redo
export type EditActionType =
  | 'delete'
  | 'restore'
  | 'add_annotation'
  | 'remove_annotation'
  | 'trim_clip'
  | 'split_clip'
  | 'set_transition'
  | 'remove_transition'
  | 'reorder_clips'
  | 'delete_clip'
  | 'restore_clip'

export interface EditAction {
  id: string
  type: EditActionType
  timestamp: number
  // For delete/restore actions
  elementIds?: string[]
  // For annotation actions
  annotation?: InlineAnnotation
  // For trim_clip actions
  clipId?: string
  previousInMs?: number
  previousOutMs?: number
  newInMs?: number
  newOutMs?: number
  // For split_clip actions
  originalClipId?: string
  newClipIds?: string[]
  splitTimeMs?: number
  // For transition actions
  fromClipId?: string
  previousTransition?: ClipTransition | null
  newTransition?: ClipTransition | null
  // For reorder_clips actions
  fromIndex?: number
  toIndex?: number
  // For delete_clip/restore_clip actions
  deletedClipData?: {
    clip: Clip
    transcript: Transcript | null
    clipIndex: number
  }
}

// Style types (for video style cloning feature)
export * from './style'
