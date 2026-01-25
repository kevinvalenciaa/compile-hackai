import { create } from 'zustand'
import type { Project, Clip, Segment, Transcript, EditorWord, EditorElement, EffectiveTimeRange, CaptionStyle, InlineAnnotation, EditAction, CaptionPreset, ClipTransition, TransitionAnnotationData } from '@/shared/types'
import type { ExtendedCaptionStyle } from '@/shared/types/style'
import { DEFAULT_EXTENDED_CAPTION_STYLE } from '@/shared/types/style'
import { SYSTEM_CAPTION_PRESETS, generatePresetId } from '@/features/editor/captionPresets'

// Clip colors for visual distinction
const CLIP_COLORS = [
  '#ef4444', // red
  '#f97316', // orange
  '#eab308', // yellow
  '#22c55e', // green
  '#06b6d4', // cyan
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#ec4899', // pink
]

// Silence detection threshold in milliseconds
const SILENCE_THRESHOLD_MS = 300

// Generate deterministic ID for elements based on clip and timing
// This ensures IDs are stable across page loads for save/restore
function generateElementId(clipId: string, type: 'word' | 'silence', startMs: number): string {
  return `el_${clipId}_${type}_${startMs}`
}

// Format duration for silence display
function formatSilenceDuration(ms: number): string {
  const seconds = ms / 1000
  if (seconds < 1) {
    return `[${Math.round(ms)}ms]`
  }
  return `[${seconds.toFixed(1)}s]`
}

// Build elements array from transcript words, detecting silence gaps
function buildElementsFromWords(
  words: { text: string; start_ms: number; end_ms: number; confidence?: number }[],
  clipId: string,
  clipIndex: number,
  cumulativeOffset: number,
  clipDuration: number
): EditorElement[] {
  const elements: EditorElement[] = []
  
  if (words.length === 0) {
    // Entire clip is silence
    if (clipDuration > 0) {
      elements.push({
        id: generateElementId(clipId, 'silence', cumulativeOffset),
        type: 'silence',
        text: formatSilenceDuration(clipDuration),
        start_ms: cumulativeOffset,
        end_ms: cumulativeOffset + clipDuration,
        clipId,
        clipIndex,
        isDeleted: false,
      })
    }
    return elements
  }
  
  // Check for leading silence
  const firstWord = words[0]
  if (firstWord.start_ms > SILENCE_THRESHOLD_MS) {
    elements.push({
      id: generateElementId(clipId, 'silence', cumulativeOffset),
      type: 'silence',
      text: formatSilenceDuration(firstWord.start_ms),
      start_ms: cumulativeOffset,
      end_ms: cumulativeOffset + firstWord.start_ms,
      clipId,
      clipIndex,
      isDeleted: false,
    })
  }
  
  // Process words and detect inter-word gaps
  words.forEach((word, wordIndex) => {
    const wordStartMs = word.start_ms + cumulativeOffset
    const wordEndMs = word.end_ms + cumulativeOffset

    // Add the word
    elements.push({
      id: generateElementId(clipId, 'word', wordStartMs),
      type: 'word',
      text: word.text,
      start_ms: wordStartMs,
      end_ms: wordEndMs,
      clipId,
      clipIndex,
      isDeleted: false,
      originalIndex: wordIndex,
      confidence: word.confidence,
    })

    // Check for gap after this word (before next word)
    if (wordIndex < words.length - 1) {
      const nextWord = words[wordIndex + 1]
      const gap = nextWord.start_ms - word.end_ms
      if (gap > SILENCE_THRESHOLD_MS) {
        const silenceStartMs = wordEndMs
        elements.push({
          id: generateElementId(clipId, 'silence', silenceStartMs),
          type: 'silence',
          text: formatSilenceDuration(gap),
          start_ms: silenceStartMs,
          end_ms: nextWord.start_ms + cumulativeOffset,
          clipId,
          clipIndex,
          isDeleted: false,
        })
      }
    }
  })
  
  // Check for trailing silence
  const lastWord = words[words.length - 1]
  const trailingGap = clipDuration - lastWord.end_ms
  if (trailingGap > SILENCE_THRESHOLD_MS) {
    const trailingSilenceStartMs = lastWord.end_ms + cumulativeOffset
    elements.push({
      id: generateElementId(clipId, 'silence', trailingSilenceStartMs),
      type: 'silence',
      text: formatSilenceDuration(trailingGap),
      start_ms: trailingSilenceStartMs,
      end_ms: cumulativeOffset + clipDuration,
      clipId,
      clipIndex,
      isDeleted: false,
    })
  }
  
  return elements
}

// Build transcript text from elements (for display in editor)
function buildTranscriptText(clipElements: EditorElement[][]): string {
  return clipElements
    .map(elements => 
      elements
        .filter(el => !el.isDeleted)
        .map(el => el.text)
        .join(' ')
    )
    .join('\n')
}

// Convert EditorElement to EditorWord (for backward compatibility)
function elementToWord(el: EditorElement): EditorWord {
  return {
    text: el.text,
    start_ms: el.start_ms,
    end_ms: el.end_ms,
    clipId: el.clipId,
    clipIndex: el.clipIndex,
    originalIndex: el.originalIndex ?? 0,
    isDeleted: el.isDeleted,
  }
}

interface EditorClipWithTranscript {
  clip: Clip
  transcript: Transcript | null
  words: EditorWord[]
  elements: EditorElement[]
  color: string
  localUrl?: string // Object URL for instant playback (before Supabase URL is ready)
}

interface EditorState {
  // Project data
  project: Project | null
  clips: EditorClipWithTranscript[]
  segments: Segment[]
  deletedClipIds: string[]

  // UI state
  isInitialized: boolean
  isVideoReady: boolean
  activeTab: 'script' | 'timeline' | 'preview'
  selectedClipId: string | null
  selectedSegmentId: string | null
  playheadPosition: number
  isPlaying: boolean
  isSaving: boolean

  // Transcript state
  editedTranscript: string
  originalWords: EditorWord[]
  elements: EditorElement[]

  // Caption settings
  captionsEnabled: boolean
  captionStyle: CaptionStyle
  
  // Extended caption state (for Caption Customization System)
  globalCaptionStyle: ExtendedCaptionStyle
  customCaptionPresets: CaptionPreset[]
  showCaptionSettings: boolean
  showThumbnailModal: boolean

  // Annotations (inline markers for B-roll, transitions, etc.)
  annotations: InlineAnnotation[]

  // Edit history for undo/redo
  editHistory: EditAction[]
  historyIndex: number  // Current position in history (-1 means at latest)

  // Timeline-specific state
  selectedTimelineClipId: string | null
  selectedTimelineTrack: 'video' | 'broll' | 'transition' | 'caption' | 'music' | null
  clipTransitions: Map<string, ClipTransition>
  trimMode: 'in' | 'out' | null
  trimClipId: string | null
  isDraggingClip: boolean
  dragClipId: string | null
  dropTargetIndex: number | null

  // Current text selection (for AI chat integration)
  currentSelection: {
    elementIds: string[]
    text: string
    startMs: number
    endMs: number
  } | null

  // Pending B-roll gallery request (from AI agent)
  pendingBrollGallery: {
    query: string
    startMs: number
    endMs: number
  } | null

  // Actions
  initializeEditor: (
    project: Project,
    clips: (Clip & { transcript: Transcript | null })[],
    segments: Segment[]
  ) => void
  setActiveTab: (tab: 'script' | 'timeline' | 'preview') => void
  setSelectedClipId: (id: string | null) => void
  setSelectedSegmentId: (id: string | null) => void
  setPlayheadPosition: (ms: number) => void
  setIsPlaying: (playing: boolean) => void
  setIsSaving: (saving: boolean) => void
  setVideoReady: (ready: boolean) => void
  setEditedTranscript: (text: string) => void

  // Clip actions
  addClip: (clip: Clip, transcript: Transcript | null, localUrl?: string) => void
  removeClip: (clipId: string) => void
  restoreClip: (clip: Clip, transcript: Transcript | null, clipIndex: number) => void
  reorderClips: (fromIndex: number, toIndex: number) => void
  updateClipTranscript: (clipId: string, transcript: Transcript) => void

  // Segment actions
  addSegment: (segment: Segment) => void
  updateSegment: (segmentId: string, updates: Partial<Segment>) => void
  removeSegment: (segmentId: string) => void

  // Caption actions
  setCaptionsEnabled: (enabled: boolean) => void
  setCaptionStyle: (style: Partial<CaptionStyle>) => void
  
  // Extended caption actions (for Caption Customization System)
  setGlobalCaptionStyle: (style: ExtendedCaptionStyle) => void
  saveCustomPreset: (name: string, style: ExtendedCaptionStyle) => void
  deleteCustomPreset: (id: string) => void
  getStyleForAnnotation: (annotationId: string) => ExtendedCaptionStyle | null
  openCaptionSettings: () => void
  closeCaptionSettings: () => void
  openThumbnailModal: () => void
  closeThumbnailModal: () => void
  updateProjectThumbnail: (thumbnailUrl: string) => void

  // Element actions (for transcript-driven editing)
  markElementsDeleted: (elementIds: string[]) => void
  restoreElements: (elementIds: string[]) => void

  // Annotation actions
  addAnnotation: (annotation: InlineAnnotation) => void
  removeAnnotation: (annotationId: string) => void
  updateAnnotation: (annotationId: string, updates: Partial<InlineAnnotation>) => void

  // Edit history actions (undo/redo)
  pushEditAction: (action: EditAction) => void
  undo: () => void
  redo: () => void
  clearHistory: () => void

  // Segment actions (for style application)
  setSegments: (segments: Segment[]) => void
  refreshSegments: (projectId: string) => Promise<void>

  // Timeline selection actions
  setSelectedTimelineClip: (clipId: string | null, track?: 'video' | 'broll' | 'transition' | 'caption' | 'music' | null) => void
  clearTimelineSelection: () => void

  // Text selection actions (for AI chat integration)
  setCurrentSelection: (selection: {
    elementIds: string[]
    text: string
    startMs: number
    endMs: number
  } | null) => void

  // B-roll gallery actions (for AI agent)
  setPendingBrollGallery: (request: {
    query: string
    startMs: number
    endMs: number
  } | null) => void

  // Clip transition actions (synced with annotations)
  setClipTransition: (fromClipId: string, transition: ClipTransition | null) => void
  getClipTransition: (fromClipId: string) => ClipTransition | null
  syncTransitionToAnnotation: (fromClipId: string, transition: ClipTransition | null) => void
  syncAnnotationToTransition: (annotation: InlineAnnotation) => void

  // Trim actions
  setTrimMode: (mode: 'in' | 'out' | null, clipId: string | null) => void
  trimClip: (clipId: string, newInMs: number, newOutMs: number) => void

  // Split action
  splitClipAtPlayhead: (clipId: string) => void

  // Drag-drop actions
  setDragState: (isDragging: boolean, clipId: string | null) => void
  setDropTarget: (index: number | null) => void

  // Utility
  getClipAtTime: (ms: number) => EditorClipWithTranscript | null
  getWordAtTime: (ms: number) => EditorWord | null
  getElementAtTime: (ms: number) => EditorElement | null
  getElementsInRange: (startMs: number, endMs: number) => EditorElement[]
  getEffectiveTimeRanges: () => EffectiveTimeRange[]
  getTotalDuration: () => number
  getEditedDuration: () => number
  getEditedTimeFromRaw: (rawMs: number) => number
  getRawTimeFromEdited: (editedMs: number) => number
  getBrollSegmentAt: (ms: number) => Segment | null
  getClipOffset: (clipIndex: number) => number

  // Music segment helpers
  getMusicSegments: () => Segment[]
  getMusicSegmentAt: (ms: number) => Segment | null
}

// Default caption style for NEW projects only
// IMPORTANT: Cloned styles should use extracted values, NOT these defaults
// Using 'none' animation to prevent preset behavior from bleeding into cloned styles
const defaultCaptionStyle: CaptionStyle = {
  fontFamily: 'Inter',
  fontSize: 28,
  fontWeight: 700,
  color: '#ffffff',
  backgroundColor: 'transparent',
  position: 'bottom',
  // FIXED: Default to 'none' - 'highlight' was causing cloned styles to show blue word animation
  animation: 'none',
  // FIXED: No highlight color - prevents blue word highlighting in cloned styles
  highlightColor: undefined,
}

export const useEditorStore = create<EditorState>((set, get) => ({
  // Initial state
  project: null,
  clips: [],
  segments: [],
  deletedClipIds: [],
  isInitialized: false,
  isVideoReady: false,
  activeTab: 'script',
  selectedClipId: null,
  selectedSegmentId: null,
  playheadPosition: 0,
  isPlaying: false,
  isSaving: false,
  editedTranscript: '',
  originalWords: [],
  elements: [],
  captionsEnabled: false,
  captionStyle: defaultCaptionStyle,
  globalCaptionStyle: DEFAULT_EXTENDED_CAPTION_STYLE,
  customCaptionPresets: [],
  showCaptionSettings: false,
  showThumbnailModal: false,
  annotations: [],
  editHistory: [],
  historyIndex: -1,

  // Timeline-specific state initial values
  selectedTimelineClipId: null,
  selectedTimelineTrack: null,
  clipTransitions: new Map(),
  trimMode: null,
  trimClipId: null,
  isDraggingClip: false,
  dragClipId: null,
  dropTargetIndex: null,
  currentSelection: null,
  pendingBrollGallery: null,

  // Initialize editor with project data
  initializeEditor: (project, clips, segments) => {
    const editorClips: EditorClipWithTranscript[] = clips.map((clipData, index) => {
      let cumulativeOffset = 0

      // Calculate cumulative offset from previous clips
      for (let i = 0; i < index; i++) {
        cumulativeOffset += clips[i].duration_ms || 0
      }

      // Build elements with silence detection
      const transcriptWords = clipData.transcript?.content?.words || []
      const clipDuration = clipData.duration_ms || 0
      const elements = buildElementsFromWords(
        transcriptWords,
        clipData.id,
        index,
        cumulativeOffset,
        clipDuration
      )

      // Also build legacy words array for backward compatibility
      const words = elements
        .filter(el => el.type === 'word')
        .map(elementToWord)

      return {
        clip: clipData,
        transcript: clipData.transcript,
        words,
        elements,
        color: CLIP_COLORS[index % CLIP_COLORS.length],
      }
    })

    // Build combined elements and words
    const allElements = editorClips.flatMap(c => c.elements)
    const allWords = editorClips.flatMap(c => c.words)
    
    // Build transcript text including silence tokens
    const clipElements = editorClips.map(c => c.elements)
    const transcriptText = buildTranscriptText(clipElements)

    // Extract saved editor settings from project.settings
    const savedSettings = project.settings as {
      annotations?: InlineAnnotation[]
      globalCaptionStyle?: ExtendedCaptionStyle
      customCaptionPresets?: CaptionPreset[]
      deletedElementIds?: string[]
      deletedClipIds?: string[]
    } | null

    // Filter out deleted clips from saved settings
    const savedDeletedClipIds = savedSettings?.deletedClipIds || []
    const deletedClipIdSet = new Set(savedDeletedClipIds)
    const filteredEditorClips = editorClips.filter(c => !deletedClipIdSet.has(c.clip.id))

    // Rebuild elements and words after filtering clips
    const filteredAllElements = filteredEditorClips.flatMap(c => c.elements)
    const filteredAllWords = filteredEditorClips.flatMap(c => c.words)

    // Restore deleted element state from saved settings
    const deletedIdSet = new Set(savedSettings?.deletedElementIds || [])
    const elementsWithDeletedState = filteredAllElements.map(el =>
      deletedIdSet.has(el.id) ? { ...el, isDeleted: true } : el
    )

    // Also update elements in clip data
    const clipsWithDeletedState = filteredEditorClips.map(clipData => ({
      ...clipData,
      elements: clipData.elements.map(el =>
        deletedIdSet.has(el.id) ? { ...el, isDeleted: true } : el
      ),
    }))

    // Rebuild transcript text after filtering
    const filteredClipElements = clipsWithDeletedState.map(c => c.elements)
    const filteredTranscriptText = buildTranscriptText(filteredClipElements)

    // Reconstruct clipTransitions Map from saved transition annotations
    const loadedAnnotations = savedSettings?.annotations || []
    const restoredTransitions = new Map<string, ClipTransition>()
    for (const annotation of loadedAnnotations) {
      if (annotation.type === 'transition' && annotation.data.type === 'transition') {
        const data = annotation.data as TransitionAnnotationData
        restoredTransitions.set(annotation.position.clipId, {
          type: data.transitionType,
          duration: data.duration,
        })
      }
    }

    set({
      project,
      clips: clipsWithDeletedState,
      segments,
      deletedClipIds: savedDeletedClipIds,
      elements: elementsWithDeletedState,
      originalWords: filteredAllWords,
      editedTranscript: filteredTranscriptText,
      playheadPosition: 0,
      isPlaying: false,
      isInitialized: true,
      isVideoReady: false,
      // Load saved annotations and caption settings
      annotations: loadedAnnotations,
      globalCaptionStyle: savedSettings?.globalCaptionStyle || DEFAULT_EXTENDED_CAPTION_STYLE,
      customCaptionPresets: savedSettings?.customCaptionPresets || [],
      // Restore clipTransitions from saved transition annotations
      clipTransitions: restoredTransitions,
    })
  },

  setActiveTab: (tab) => set({ activeTab: tab }),
  setSelectedClipId: (id) => set({ selectedClipId: id }),
  setSelectedSegmentId: (id) => set({ selectedSegmentId: id }),
  setPlayheadPosition: (ms) => set({ playheadPosition: ms }),
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setIsSaving: (saving) => set({ isSaving: saving }),
  setVideoReady: (ready) => set({ isVideoReady: ready }),
  setEditedTranscript: (text) => set({ editedTranscript: text }),

  addClip: (clip, transcript, localUrl) => {
    const { clips, elements: existingElements } = get()
    const index = clips.length

    let cumulativeOffset = 0
    clips.forEach(c => {
      cumulativeOffset += c.clip.duration_ms || 0
    })

    // Build elements with silence detection
    const transcriptWords = transcript?.content?.words || []
    const clipDuration = clip.duration_ms || 0
    const elements = buildElementsFromWords(
      transcriptWords,
      clip.id,
      index,
      cumulativeOffset,
      clipDuration
    )

    // Also build legacy words array for backward compatibility
    const words = elements
      .filter(el => el.type === 'word')
      .map(elementToWord)

    const newClip: EditorClipWithTranscript = {
      clip,
      transcript,
      words,
      elements,
      color: CLIP_COLORS[index % CLIP_COLORS.length],
      localUrl, // Store Object URL for instant playback
    }

    const allElements = [...existingElements, ...elements]
    const allWords = [...get().originalWords, ...words]
    const updatedClips = [...clips, newClip]
    
    // Build transcript text including silence tokens
    const clipElements = updatedClips.map(c => c.elements)
    const transcriptText = buildTranscriptText(clipElements)

    set({
      clips: updatedClips,
      elements: allElements,
      originalWords: allWords,
      editedTranscript: transcriptText,
    })
  },

  removeClip: (clipId) => {
    const { clips, originalWords, elements, deletedClipIds } = get()
    const newClips = clips.filter(c => c.clip.id !== clipId)
    const newWords = originalWords.filter(w => w.clipId !== clipId)
    const newElements = elements.filter(el => el.clipId !== clipId)

    // Build transcript text including silence tokens
    const clipElements = newClips.map(c => c.elements)
    const transcriptText = buildTranscriptText(clipElements)

    // Track deleted clip ID for persistence
    const newDeletedClipIds = deletedClipIds.includes(clipId)
      ? deletedClipIds
      : [...deletedClipIds, clipId]

    set({
      clips: newClips,
      originalWords: newWords,
      elements: newElements,
      editedTranscript: transcriptText,
      deletedClipIds: newDeletedClipIds,
    })
  },

  restoreClip: (clip, transcript, clipIndex) => {
    const { clips, deletedClipIds } = get()

    // Calculate cumulative offset for the restored clip position
    let cumulativeOffset = 0
    for (let i = 0; i < clipIndex && i < clips.length; i++) {
      cumulativeOffset += clips[i].clip.duration_ms || 0
    }

    // Build elements with silence detection
    const transcriptWords = transcript?.content?.words || []
    const clipDuration = clip.duration_ms || 0
    const elements = buildElementsFromWords(
      transcriptWords,
      clip.id,
      clipIndex,
      cumulativeOffset,
      clipDuration
    )

    // Build legacy words array for backward compatibility
    const words = elements
      .filter(el => el.type === 'word')
      .map(elementToWord)

    const restoredClip: EditorClipWithTranscript = {
      clip,
      transcript,
      words,
      elements,
      color: CLIP_COLORS[clipIndex % CLIP_COLORS.length],
    }

    // Insert the clip at the specified index
    const newClips = [...clips]
    newClips.splice(clipIndex, 0, restoredClip)

    // Recalculate colors for all clips
    const updatedClips = newClips.map((c, index) => ({
      ...c,
      color: CLIP_COLORS[index % CLIP_COLORS.length],
    }))

    // Rebuild all elements
    const allElements = updatedClips.flatMap(c => c.elements)
    const allWords = updatedClips.flatMap(c => c.words)

    // Build transcript text
    const clipElements = updatedClips.map(c => c.elements)
    const transcriptText = buildTranscriptText(clipElements)

    // Remove clip ID from deletedClipIds
    const newDeletedClipIds = deletedClipIds.filter(id => id !== clip.id)

    set({
      clips: updatedClips,
      elements: allElements,
      originalWords: allWords,
      editedTranscript: transcriptText,
      deletedClipIds: newDeletedClipIds,
    })
  },

  reorderClips: (fromIndex, toIndex) => {
    const { clips, segments } = get()
    const newClips = [...clips]
    const [removed] = newClips.splice(fromIndex, 1)
    newClips.splice(toIndex, 0, removed)

    // Build mapping from old element times to new element times
    // This is needed to update segment boundaries after reorder
    const oldElementTimeMap = new Map<string, { start_ms: number; end_ms: number }>()
    for (const clip of clips) {
      for (const el of clip.elements) {
        oldElementTimeMap.set(el.id, { start_ms: el.start_ms, end_ms: el.end_ms })
      }
    }

    // Recalculate element timings for each clip based on new order
    let cumulativeOffset = 0
    const updatedClips = newClips.map((c, index) => {
      const clipDuration = c.clip.duration_ms || 0
      const clipOffset = cumulativeOffset

      // Update elements with new timing offsets
      const updatedElements = c.elements.map(el => {
        // Calculate local time within clip (relative to clip start)
        const oldClipOffset = clips.findIndex(oc => oc.clip.id === c.clip.id)
        let oldCumulativeOffset = 0
        for (let i = 0; i < oldClipOffset; i++) {
          oldCumulativeOffset += clips[i].clip.duration_ms || 0
        }
        const localStart = el.start_ms - oldCumulativeOffset
        const localEnd = el.end_ms - oldCumulativeOffset

        return {
          ...el,
          clipIndex: index,
          start_ms: clipOffset + localStart,
          end_ms: clipOffset + localEnd,
        }
      })

      // Update words with new timing offsets
      const updatedWords = c.words.map(w => {
        const oldClipOffset = clips.findIndex(oc => oc.clip.id === c.clip.id)
        let oldCumulativeOffset = 0
        for (let i = 0; i < oldClipOffset; i++) {
          oldCumulativeOffset += clips[i].clip.duration_ms || 0
        }
        const localStart = w.start_ms - oldCumulativeOffset
        const localEnd = w.end_ms - oldCumulativeOffset

        return {
          ...w,
          clipIndex: index,
          start_ms: clipOffset + localStart,
          end_ms: clipOffset + localEnd,
        }
      })

      cumulativeOffset += clipDuration

      return {
        ...c,
        color: CLIP_COLORS[index % CLIP_COLORS.length],
        elements: updatedElements,
        words: updatedWords,
      }
    })

    // Build new element time map
    const newElementTimeMap = new Map<string, { start_ms: number; end_ms: number }>()
    for (const clip of updatedClips) {
      for (const el of clip.elements) {
        newElementTimeMap.set(el.id, { start_ms: el.start_ms, end_ms: el.end_ms })
      }
    }

    // Update all elements array
    const allElements = updatedClips.flatMap(c => c.elements)

    // SYNC: Update segment boundaries based on new element timings
    const updatedSegments = segments.map(segment => {
      // Find all elements that were in this segment's time range
      const segmentElements = allElements.filter(el => {
        const oldTime = oldElementTimeMap.get(el.id)
        if (!oldTime) return false
        return oldTime.start_ms < segment.end_ms && oldTime.end_ms > segment.start_ms
      })

      if (segmentElements.length === 0) {
        return segment // No elements found, keep segment as-is
      }

      // Recalculate segment boundaries based on new element positions
      const activeElements = segmentElements.filter(el => !el.isDeleted)
      if (activeElements.length === 0) {
        return segment
      }

      const newStartMs = Math.min(...activeElements.map(el => el.start_ms))
      const newEndMs = Math.max(...activeElements.map(el => el.end_ms))

      return { ...segment, start_ms: newStartMs, end_ms: newEndMs }
    })

    set({
      clips: updatedClips,
      elements: allElements,
      segments: updatedSegments,
      originalWords: updatedClips.flatMap(c => c.words),
    })
  },

  updateClipTranscript: (clipId, transcript) => {
    const { clips } = get()
    
    // Find the clip index and calculate cumulative offset
    const clipIndex = clips.findIndex(c => c.clip.id === clipId)
    let cumulativeOffset = 0
    for (let i = 0; i < clipIndex; i++) {
      cumulativeOffset += clips[i].clip.duration_ms || 0
    }
    
    const updatedClips = clips.map((c, idx) => {
      if (c.clip.id === clipId) {
        const transcriptWords = transcript.content?.words || []
        const clipDuration = c.clip.duration_ms || 0
        
        // Build elements with silence detection
        const elements = buildElementsFromWords(
          transcriptWords,
          clipId,
          idx,
          cumulativeOffset,
          clipDuration
        )

        // Also build legacy words array for backward compatibility
        const words = elements
          .filter(el => el.type === 'word')
          .map(elementToWord)

        return { ...c, transcript, words, elements }
      }
      return c
    })

    const allElements = updatedClips.flatMap(c => c.elements)
    const allWords = updatedClips.flatMap(c => c.words)
    
    // Build transcript text including silence tokens
    const clipElements = updatedClips.map(c => c.elements)
    const transcriptText = buildTranscriptText(clipElements)

    set({
      clips: updatedClips,
      elements: allElements,
      originalWords: allWords,
      editedTranscript: transcriptText,
    })
  },

  addSegment: (segment) => {
    const { segments } = get()
    set({ segments: [...segments, segment].sort((a, b) => a.order_index - b.order_index) })
  },

  updateSegment: (segmentId, updates) => {
    const { segments } = get()
    set({
      segments: segments.map(s =>
        s.id === segmentId ? { ...s, ...updates } : s
      ),
    })
  },

  removeSegment: (segmentId) => {
    const { segments } = get()
    set({ segments: segments.filter(s => s.id !== segmentId) })
  },

  setSegments: (segments) => {
    set({ segments: segments.sort((a, b) => a.order_index - b.order_index) })
  },

  refreshSegments: async (projectId) => {
    try {
      const response = await fetch(`/api/projects/${projectId}/segments`)
      if (!response.ok) {
        console.error('Failed to fetch segments:', response.statusText)
        return
      }
      const data = await response.json()
      if (data.segments) {
        set({ segments: data.segments.sort((a: Segment, b: Segment) => a.order_index - b.order_index) })
      }
    } catch (error) {
      console.error('Error refreshing segments:', error)
    }
  },

  setCaptionsEnabled: (enabled) => set({ captionsEnabled: enabled }),

  setCaptionStyle: (style) => {
    const { captionStyle } = get()
    set({ captionStyle: { ...captionStyle, ...style } })
  },
  
  // Extended caption actions
  setGlobalCaptionStyle: (style) => set({ globalCaptionStyle: style }),
  
  saveCustomPreset: (name, style) => {
    const { customCaptionPresets } = get()
    const newPreset: CaptionPreset = {
      id: generatePresetId(),
      name,
      style,
      isSystem: false,
    }
    set({ customCaptionPresets: [...customCaptionPresets, newPreset] })
  },
  
  deleteCustomPreset: (id) => {
    const { customCaptionPresets } = get()
    set({ customCaptionPresets: customCaptionPresets.filter(p => p.id !== id) })
  },
  
  getStyleForAnnotation: (annotationId) => {
    const { annotations } = get()
    const annotation = annotations.find(a => a.id === annotationId)
    if (annotation && annotation.type === 'caption_style' && annotation.data.type === 'caption_style') {
      return annotation.data.style as ExtendedCaptionStyle
    }
    return null
  },

  openCaptionSettings: () => set({ showCaptionSettings: true }),
  closeCaptionSettings: () => set({ showCaptionSettings: false }),
  openThumbnailModal: () => set({ showThumbnailModal: true }),
  closeThumbnailModal: () => set({ showThumbnailModal: false }),
  updateProjectThumbnail: (thumbnailUrl) => {
    const { project } = get()
    if (project) {
      set({ project: { ...project, thumbnail_url: thumbnailUrl } })
    }
  },

  // Element actions for transcript-driven editing
  markElementsDeleted: (elementIds) => {
    const { clips, elements, segments } = get()
    const idSet = new Set(elementIds)

    // Update elements in the flat array
    const updatedElements = elements.map(el =>
      idSet.has(el.id) ? { ...el, isDeleted: true } : el
    )

    // Update elements in each clip
    const updatedClips = clips.map(c => ({
      ...c,
      elements: c.elements.map(el =>
        idSet.has(el.id) ? { ...el, isDeleted: true } : el
      ),
      words: c.words.map(w => {
        // Find the corresponding element
        const matchingElement = c.elements.find(
          el => el.type === 'word' && el.originalIndex === w.originalIndex
        )
        if (matchingElement && idSet.has(matchingElement.id)) {
          return { ...w, isDeleted: true }
        }
        return w
      }),
    }))

    // Rebuild transcript text
    const clipElements = updatedClips.map(c => c.elements)
    const transcriptText = buildTranscriptText(clipElements)

    // SYNC: Adjust segment boundaries based on remaining active elements
    // This ensures timeline segments stay in sync with script edits
    const updatedSegments = segments.map(segment => {
      // Find all non-deleted elements that overlap with this segment
      const overlappingElements = updatedElements.filter(
        el => !el.isDeleted &&
              el.start_ms < segment.end_ms &&
              el.end_ms > segment.start_ms
      )

      if (overlappingElements.length === 0) {
        // No active elements in segment - mark for removal by setting invalid range
        return { ...segment, start_ms: 0, end_ms: 0, _shouldRemove: true }
      }

      // Recalculate segment boundaries based on remaining elements
      const newStartMs = Math.min(...overlappingElements.map(el => el.start_ms))
      const newEndMs = Math.max(...overlappingElements.map(el => el.end_ms))

      // Only update if boundaries changed
      if (newStartMs !== segment.start_ms || newEndMs !== segment.end_ms) {
        return { ...segment, start_ms: newStartMs, end_ms: newEndMs }
      }

      return segment
    }).filter(segment => !(segment as Segment & { _shouldRemove?: boolean })._shouldRemove)

    set({
      clips: updatedClips,
      elements: updatedElements,
      segments: updatedSegments,
      originalWords: updatedClips.flatMap(c => c.words),
      editedTranscript: transcriptText,
    })
  },

  restoreElements: (elementIds) => {
    const { clips, elements, segments } = get()
    const idSet = new Set(elementIds)

    // Update elements in the flat array
    const updatedElements = elements.map(el =>
      idSet.has(el.id) ? { ...el, isDeleted: false } : el
    )

    // Update elements in each clip
    const updatedClips = clips.map(c => ({
      ...c,
      elements: c.elements.map(el =>
        idSet.has(el.id) ? { ...el, isDeleted: false } : el
      ),
      words: c.words.map(w => {
        // Find the corresponding element
        const matchingElement = c.elements.find(
          el => el.type === 'word' && el.originalIndex === w.originalIndex
        )
        if (matchingElement && idSet.has(matchingElement.id)) {
          return { ...w, isDeleted: false }
        }
        return w
      }),
    }))

    // Rebuild transcript text
    const clipElements = updatedClips.map(c => c.elements)
    const transcriptText = buildTranscriptText(clipElements)

    // SYNC: Recalculate segment boundaries to include restored elements
    // This ensures timeline segments expand when script content is restored
    const updatedSegments = segments.map(segment => {
      // Find all non-deleted elements that overlap with this segment
      const overlappingElements = updatedElements.filter(
        el => !el.isDeleted &&
              el.start_ms < segment.end_ms &&
              el.end_ms > segment.start_ms
      )

      if (overlappingElements.length === 0) {
        return segment // No change needed
      }

      // Recalculate segment boundaries based on all active elements
      const newStartMs = Math.min(...overlappingElements.map(el => el.start_ms))
      const newEndMs = Math.max(...overlappingElements.map(el => el.end_ms))

      // Only update if boundaries changed
      if (newStartMs !== segment.start_ms || newEndMs !== segment.end_ms) {
        return { ...segment, start_ms: newStartMs, end_ms: newEndMs }
      }

      return segment
    })

    set({
      clips: updatedClips,
      elements: updatedElements,
      segments: updatedSegments,
      originalWords: updatedClips.flatMap(c => c.words),
      editedTranscript: transcriptText,
    })
  },

  // Annotation actions
  addAnnotation: (annotation) => {
    const { annotations, editHistory, historyIndex, syncAnnotationToTransition } = get()

    // Add the annotation
    set({ annotations: [...annotations, annotation] })

    // If this is a transition annotation, sync to clipTransitions for timeline display
    if (annotation.type === 'transition') {
      syncAnnotationToTransition(annotation)
    }

    // Record in history (truncate any redo history)
    const newHistory = historyIndex === -1
      ? editHistory
      : editHistory.slice(0, historyIndex + 1)

    set({
      editHistory: [...newHistory, {
        id: `hist_${Date.now()}`,
        type: 'add_annotation',
        timestamp: Date.now(),
        annotation,
      }],
      historyIndex: -1,
    })
  },

  removeAnnotation: (annotationId) => {
    const { annotations, editHistory, historyIndex, clipTransitions } = get()
    const annotation = annotations.find(a => a.id === annotationId)

    if (!annotation) return

    set({ annotations: annotations.filter(a => a.id !== annotationId) })

    // If this was a transition annotation, also remove from clipTransitions
    if (annotation.type === 'transition') {
      const fromClipId = annotation.position.clipId
      const newTransitions = new Map(clipTransitions)
      newTransitions.delete(fromClipId)
      set({ clipTransitions: newTransitions })
    }

    // Record in history
    const newHistory = historyIndex === -1
      ? editHistory
      : editHistory.slice(0, historyIndex + 1)

    set({
      editHistory: [...newHistory, {
        id: `hist_${Date.now()}`,
        type: 'remove_annotation',
        timestamp: Date.now(),
        annotation,
      }],
      historyIndex: -1,
    })
  },

  updateAnnotation: (annotationId, updates) => {
    const { annotations } = get()
    set({
      annotations: annotations.map(a =>
        a.id === annotationId ? { ...a, ...updates } : a
      ),
    })
  },

  // Edit history actions
  pushEditAction: (action) => {
    const { editHistory, historyIndex } = get()
    
    // Truncate any redo history
    const newHistory = historyIndex === -1 
      ? editHistory 
      : editHistory.slice(0, historyIndex + 1)
    
    // Limit history size to prevent memory issues
    const MAX_HISTORY = 100
    const trimmedHistory = newHistory.length >= MAX_HISTORY
      ? newHistory.slice(-MAX_HISTORY + 1)
      : newHistory
    
    set({
      editHistory: [...trimmedHistory, action],
      historyIndex: -1,
    })
  },

  undo: () => {
    const { editHistory, historyIndex, markElementsDeleted, restoreElements, annotations, clipTransitions, syncAnnotationToTransition, restoreClip, removeClip } = get()

    // Calculate current position
    const currentIndex = historyIndex === -1 ? editHistory.length - 1 : historyIndex

    if (currentIndex < 0) return // Nothing to undo

    const action = editHistory[currentIndex]

    // Reverse the action
    if (action.type === 'delete' && action.elementIds) {
      // Restore deleted elements
      restoreElements(action.elementIds)
    } else if (action.type === 'restore' && action.elementIds) {
      // Re-delete restored elements
      markElementsDeleted(action.elementIds)
    } else if (action.type === 'delete_clip' && action.deletedClipData) {
      // Restore deleted clip
      restoreClip(
        action.deletedClipData.clip,
        action.deletedClipData.transcript,
        action.deletedClipData.clipIndex
      )
    } else if (action.type === 'restore_clip' && action.clipId) {
      // Re-delete restored clip
      removeClip(action.clipId)
    } else if (action.type === 'add_annotation' && action.annotation) {
      // Remove added annotation
      set({ annotations: annotations.filter(a => a.id !== action.annotation!.id) })
      // Also remove from clipTransitions if it was a transition
      if (action.annotation.type === 'transition') {
        const newTransitions = new Map(clipTransitions)
        newTransitions.delete(action.annotation.position.clipId)
        set({ clipTransitions: newTransitions })
      }
    } else if (action.type === 'remove_annotation' && action.annotation) {
      // Re-add removed annotation
      set({ annotations: [...annotations, action.annotation] })
      // Also restore to clipTransitions if it was a transition
      if (action.annotation.type === 'transition') {
        syncAnnotationToTransition(action.annotation)
      }
    } else if ((action.type === 'set_transition' || action.type === 'remove_transition') && action.fromClipId) {
      // Restore previous transition state
      const newTransitions = new Map(clipTransitions)
      if (action.previousTransition) {
        newTransitions.set(action.fromClipId, action.previousTransition)
      } else {
        newTransitions.delete(action.fromClipId)
      }
      set({ clipTransitions: newTransitions })
      // Also sync to annotations
      const { syncTransitionToAnnotation } = get()
      syncTransitionToAnnotation(action.fromClipId, action.previousTransition || null)
    }

    set({ historyIndex: currentIndex - 1 })
  },

  redo: () => {
    const { editHistory, historyIndex, markElementsDeleted, restoreElements, annotations, clipTransitions, syncAnnotationToTransition, removeClip, restoreClip } = get()

    // Calculate next position
    const nextIndex = historyIndex + 1

    if (nextIndex >= editHistory.length) return // Nothing to redo

    const action = editHistory[nextIndex]

    // Re-apply the action
    if (action.type === 'delete' && action.elementIds) {
      markElementsDeleted(action.elementIds)
    } else if (action.type === 'restore' && action.elementIds) {
      restoreElements(action.elementIds)
    } else if (action.type === 'delete_clip' && action.clipId) {
      // Re-delete the clip
      removeClip(action.clipId)
    } else if (action.type === 'restore_clip' && action.deletedClipData) {
      // Re-restore the clip
      restoreClip(
        action.deletedClipData.clip,
        action.deletedClipData.transcript,
        action.deletedClipData.clipIndex
      )
    } else if (action.type === 'add_annotation' && action.annotation) {
      set({ annotations: [...annotations, action.annotation] })
      // Also add to clipTransitions if it was a transition
      if (action.annotation.type === 'transition') {
        syncAnnotationToTransition(action.annotation)
      }
    } else if (action.type === 'remove_annotation' && action.annotation) {
      set({ annotations: annotations.filter(a => a.id !== action.annotation!.id) })
      // Also remove from clipTransitions if it was a transition
      if (action.annotation.type === 'transition') {
        const newTransitions = new Map(clipTransitions)
        newTransitions.delete(action.annotation.position.clipId)
        set({ clipTransitions: newTransitions })
      }
    } else if ((action.type === 'set_transition' || action.type === 'remove_transition') && action.fromClipId) {
      // Re-apply the transition change
      const newTransitions = new Map(clipTransitions)
      if (action.newTransition) {
        newTransitions.set(action.fromClipId, action.newTransition)
      } else {
        newTransitions.delete(action.fromClipId)
      }
      set({ clipTransitions: newTransitions })
      // Also sync to annotations
      const { syncTransitionToAnnotation } = get()
      syncTransitionToAnnotation(action.fromClipId, action.newTransition || null)
    }

    set({ historyIndex: nextIndex === editHistory.length - 1 ? -1 : nextIndex })
  },

  clearHistory: () => {
    set({ editHistory: [], historyIndex: -1 })
  },

  // Timeline selection actions
  setSelectedTimelineClip: (clipId, track = 'video') => {
    set({ selectedTimelineClipId: clipId, selectedTimelineTrack: track })
  },

  clearTimelineSelection: () => {
    set({ selectedTimelineClipId: null, selectedTimelineTrack: null })
  },

  // Text selection action (for AI chat integration)
  setCurrentSelection: (selection) => {
    set({ currentSelection: selection })
  },

  setPendingBrollGallery: (request) => {
    set({ pendingBrollGallery: request })
  },

  // Clip transition actions (synced with annotations)
  setClipTransition: (fromClipId, transition) => {
    const { clipTransitions, pushEditAction, syncTransitionToAnnotation } = get()
    const previousTransition = clipTransitions.get(fromClipId) || null

    // Record in history
    pushEditAction({
      id: `edit_${Date.now()}`,
      type: transition ? 'set_transition' : 'remove_transition',
      timestamp: Date.now(),
      fromClipId,
      previousTransition,
      newTransition: transition,
    })

    const newTransitions = new Map(clipTransitions)
    if (transition) {
      // Validate transition before saving
      if (transition.type === 'cut' || !transition.duration || transition.duration <= 0) {
        newTransitions.delete(fromClipId)
      } else {
        newTransitions.set(fromClipId, transition)
        console.log('[EditorStore] Transition applied:', transition.type, transition.duration + 'ms', 'to clip:', fromClipId)
      }
    } else {
      newTransitions.delete(fromClipId)
    }
    
    set({ clipTransitions: newTransitions })

    // Sync to annotations for script view
    syncTransitionToAnnotation(fromClipId, transition)
  },

  getClipTransition: (fromClipId) => {
    return get().clipTransitions.get(fromClipId) || null
  },

  // Sync a clip transition to an inline annotation (for script view display)
  syncTransitionToAnnotation: (fromClipId, transition) => {
    const { clips, annotations } = get()

    // Find the clip and the last element of that clip
    const clipIndex = clips.findIndex(c => c.clip.id === fromClipId)
    if (clipIndex === -1) return

    const clipData = clips[clipIndex]
    const clipElements = clipData.elements.filter(el => !el.isDeleted)
    const lastElement = clipElements[clipElements.length - 1]

    if (!lastElement) return

    // Find existing transition annotation for this clip
    const existingAnnotationIndex = annotations.findIndex(
      a => a.type === 'transition' &&
           a.data.type === 'transition' &&
           a.position.clipId === fromClipId
    )

    if (transition) {
      // Create or update annotation
      const annotationData = {
        type: 'transition' as const,
        transitionType: transition.type,
        duration: transition.duration,
      }

      if (existingAnnotationIndex >= 0) {
        // Update existing
        const updatedAnnotations = [...annotations]
        updatedAnnotations[existingAnnotationIndex] = {
          ...updatedAnnotations[existingAnnotationIndex],
          data: annotationData,
        }
        set({ annotations: updatedAnnotations })
      } else {
        // Create new
        const newAnnotation: InlineAnnotation = {
          id: `annot_trans_${fromClipId}_${Date.now()}`,
          type: 'transition',
          position: {
            afterElementId: lastElement.id,
            clipId: fromClipId,
          },
          data: annotationData,
          createdAt: Date.now(),
        }
        set({ annotations: [...annotations, newAnnotation] })
      }
    } else {
      // Remove annotation if exists
      if (existingAnnotationIndex >= 0) {
        set({ annotations: annotations.filter((_, i) => i !== existingAnnotationIndex) })
      }
    }
  },

  // Sync an annotation to clip transitions (when added from script view)
  syncAnnotationToTransition: (annotation) => {
    if (annotation.type !== 'transition' || annotation.data.type !== 'transition') return

    const { clipTransitions } = get()
    const data = annotation.data
    const fromClipId = annotation.position.clipId

    const newTransitions = new Map(clipTransitions)
    newTransitions.set(fromClipId, {
      type: data.transitionType,
      duration: data.duration,
    })
    set({ clipTransitions: newTransitions })
  },

  // Trim actions
  setTrimMode: (mode, clipId) => {
    set({ trimMode: mode, trimClipId: clipId })
  },

  trimClip: (clipId, newInMs, newOutMs) => {
    const { clips, elements, pushEditAction } = get()
    const clipIndex = clips.findIndex(c => c.clip.id === clipId)
    if (clipIndex === -1) return

    const clipData = clips[clipIndex]
    const originalDuration = clipData.clip.duration_ms || 0

    // Record in history
    pushEditAction({
      id: `edit_${Date.now()}`,
      type: 'trim_clip',
      timestamp: Date.now(),
      clipId,
      previousInMs: 0,
      previousOutMs: originalDuration,
      newInMs,
      newOutMs,
    })

    // Calculate clip offset
    let clipOffset = 0
    for (let i = 0; i < clipIndex; i++) {
      clipOffset += clips[i].clip.duration_ms || 0
    }

    // Mark elements outside new boundaries as deleted
    const updatedElements = elements.map(el => {
      if (el.clipId !== clipId) return el
      const localStart = el.start_ms - clipOffset
      const localEnd = el.end_ms - clipOffset
      if (localStart < newInMs || localEnd > newOutMs) {
        return { ...el, isDeleted: true }
      }
      return el
    })

    // Update clip duration
    const updatedClips = clips.map((c, i) => {
      if (i !== clipIndex) return c
      return {
        ...c,
        clip: {
          ...c.clip,
          duration_ms: newOutMs - newInMs,
        },
        elements: c.elements.map(el => {
          const localStart = el.start_ms - clipOffset
          const localEnd = el.end_ms - clipOffset
          if (localStart < newInMs || localEnd > newOutMs) {
            return { ...el, isDeleted: true }
          }
          return el
        }),
      }
    })

    set({ clips: updatedClips, elements: updatedElements })
  },

  // Split action
  splitClipAtPlayhead: (clipId) => {
    const { clips, playheadPosition, pushEditAction } = get()
    const clipIndex = clips.findIndex(c => c.clip.id === clipId)
    if (clipIndex === -1) return

    // Calculate clip offset
    let clipOffset = 0
    for (let i = 0; i < clipIndex; i++) {
      clipOffset += clips[i].clip.duration_ms || 0
    }

    const clipData = clips[clipIndex]
    const clipDuration = clipData.clip.duration_ms || 0
    const localSplitTime = playheadPosition - clipOffset

    // Validate split point
    if (localSplitTime <= 0 || localSplitTime >= clipDuration) return

    const firstClipId = `${clipId}_a_${Date.now()}`
    const secondClipId = `${clipId}_b_${Date.now()}`

    // Record in history
    pushEditAction({
      id: `edit_${Date.now()}`,
      type: 'split_clip',
      timestamp: Date.now(),
      originalClipId: clipId,
      newClipIds: [firstClipId, secondClipId],
      splitTimeMs: localSplitTime,
    })

    // Create first clip (start to split point)
    const firstClip: EditorClipWithTranscript = {
      ...clipData,
      clip: {
        ...clipData.clip,
        id: firstClipId,
        duration_ms: localSplitTime,
      },
      elements: clipData.elements.filter(el => {
        const localEnd = el.end_ms - clipOffset
        return localEnd <= localSplitTime
      }),
      words: clipData.words.filter(w => {
        const localEnd = w.end_ms - clipOffset
        return localEnd <= localSplitTime
      }),
    }

    // Create second clip (split point to end)
    const secondClip: EditorClipWithTranscript = {
      ...clipData,
      clip: {
        ...clipData.clip,
        id: secondClipId,
        duration_ms: clipDuration - localSplitTime,
        order_index: clipData.clip.order_index + 1,
      },
      elements: clipData.elements
        .filter(el => {
          const localStart = el.start_ms - clipOffset
          return localStart >= localSplitTime
        })
        .map(el => ({
          ...el,
          clipId: secondClipId,
          start_ms: el.start_ms - localSplitTime,
          end_ms: el.end_ms - localSplitTime,
        })),
      words: clipData.words
        .filter(w => {
          const localStart = w.start_ms - clipOffset
          return localStart >= localSplitTime
        })
        .map(w => ({
          ...w,
          clipId: secondClipId,
          start_ms: w.start_ms - localSplitTime,
          end_ms: w.end_ms - localSplitTime,
        })),
      color: CLIP_COLORS[(clipIndex + 1) % CLIP_COLORS.length],
    }

    // Replace original with two new clips
    const newClips = [
      ...clips.slice(0, clipIndex),
      firstClip,
      secondClip,
      ...clips.slice(clipIndex + 1).map((c, i) => ({
        ...c,
        clip: { ...c.clip, order_index: clipIndex + 2 + i },
        color: CLIP_COLORS[(clipIndex + 2 + i) % CLIP_COLORS.length],
      })),
    ]

    // Rebuild elements array
    const allElements = newClips.flatMap(c => c.elements)

    set({ clips: newClips, elements: allElements })
  },

  // Drag-drop actions
  setDragState: (isDragging, clipId) => {
    set({ isDraggingClip: isDragging, dragClipId: clipId })
  },

  setDropTarget: (index) => {
    set({ dropTargetIndex: index })
  },

  getClipAtTime: (ms) => {
    const { clips } = get()
    let cumulativeTime = 0

    for (const clip of clips) {
      const duration = clip.clip.duration_ms || 0
      if (ms >= cumulativeTime && ms < cumulativeTime + duration) {
        return clip
      }
      cumulativeTime += duration
    }

    return null
  },

  getWordAtTime: (ms) => {
    const { originalWords } = get()
    return originalWords.find(w => ms >= w.start_ms && ms < w.end_ms) || null
  },

  getElementAtTime: (ms) => {
    const { elements } = get()
    return elements.find(el => !el.isDeleted && ms >= el.start_ms && ms < el.end_ms) || null
  },

  getElementsInRange: (startMs, endMs) => {
    const { elements } = get()
    return elements.filter(el => 
      !el.isDeleted && 
      ((el.start_ms >= startMs && el.start_ms < endMs) ||
       (el.end_ms > startMs && el.end_ms <= endMs) ||
       (el.start_ms <= startMs && el.end_ms >= endMs))
    )
  },

  getEffectiveTimeRanges: () => {
    const { clips, elements } = get()
    const ranges: EffectiveTimeRange[] = []

    let clipOffset = 0
    for (const clipData of clips) {
      const clipDuration = clipData.clip.duration_ms || 0
      const clipStart = clipOffset
      const clipEnd = clipOffset + clipDuration

      if (clipDuration <= 0) {
        clipOffset += clipDuration
        continue
      }

      const deletedRanges = elements
        .filter(el => el.clipId === clipData.clip.id && el.isDeleted)
        .map(el => ({
          startMs: Math.max(el.start_ms, clipStart),
          endMs: Math.min(el.end_ms, clipEnd),
        }))
        .filter(range => range.endMs > range.startMs)
        .sort((a, b) => a.startMs - b.startMs)

      const mergedDeleted: Array<{ startMs: number; endMs: number }> = []
      const MERGE_GAP_MS = 10

      for (const range of deletedRanges) {
        const last = mergedDeleted[mergedDeleted.length - 1]
        if (!last) {
          mergedDeleted.push({ ...range })
          continue
        }
        if (range.startMs <= last.endMs + MERGE_GAP_MS) {
          last.endMs = Math.max(last.endMs, range.endMs)
        } else {
          mergedDeleted.push({ ...range })
        }
      }

      let cursor = clipStart
      for (const range of mergedDeleted) {
        if (range.startMs > cursor) {
          ranges.push({
            clipId: clipData.clip.id,
            startMs: cursor - clipStart,
            endMs: range.startMs - clipStart,
          })
        }
        cursor = Math.max(cursor, range.endMs)
      }

      if (cursor < clipEnd) {
        ranges.push({
          clipId: clipData.clip.id,
          startMs: cursor - clipStart,
          endMs: clipEnd - clipStart,
        })
      }

      clipOffset += clipDuration
    }

    return ranges
  },

  getTotalDuration: () => {
    const { clips } = get()
    return clips.reduce((total, c) => total + (c.clip.duration_ms || 0), 0)
  },

  getEditedDuration: () => {
    const ranges = get().getEffectiveTimeRanges()
    return ranges.reduce((total, range) => total + (range.endMs - range.startMs), 0)
  },

  // Convert raw source time to edited timeline time (accounts for deleted sections)
  getEditedTimeFromRaw: (rawMs) => {
    const { clips, elements } = get()
    if (clips.length === 0) return 0

    let editedTime = 0
    let clipOffset = 0

    for (const clipData of clips) {
      const clipDuration = clipData.clip.duration_ms || 0
      const clipStart = clipOffset
      const clipEnd = clipOffset + clipDuration

      if (rawMs < clipStart) {
        // Raw time is before this clip, return accumulated edited time
        return editedTime
      }

      // Get deleted ranges for this clip
      const deletedRanges = elements
        .filter(el => el.clipId === clipData.clip.id && el.isDeleted)
        .map(el => ({
          startMs: Math.max(el.start_ms, clipStart),
          endMs: Math.min(el.end_ms, clipEnd),
        }))
        .filter(range => range.endMs > range.startMs)
        .sort((a, b) => a.startMs - b.startMs)

      // Merge overlapping deleted ranges
      const mergedDeleted: Array<{ startMs: number; endMs: number }> = []
      for (const range of deletedRanges) {
        const last = mergedDeleted[mergedDeleted.length - 1]
        if (!last) {
          mergedDeleted.push({ ...range })
        } else if (range.startMs <= last.endMs + 10) {
          last.endMs = Math.max(last.endMs, range.endMs)
        } else {
          mergedDeleted.push({ ...range })
        }
      }

      // Calculate edited time up to rawMs within this clip
      let cursor = clipStart
      for (const deleted of mergedDeleted) {
        if (rawMs <= cursor) break

        if (rawMs < deleted.startMs) {
          // Raw time is in an active section before this deleted range
          editedTime += rawMs - cursor
          return editedTime
        }

        if (rawMs < deleted.endMs) {
          // Raw time is in a deleted section - return time at start of deleted section
          editedTime += deleted.startMs - cursor
          return editedTime
        }

        // Add the active section before this deleted range
        editedTime += deleted.startMs - cursor
        cursor = deleted.endMs
      }

      // Handle remaining active section after all deleted ranges
      if (rawMs <= clipEnd) {
        editedTime += rawMs - cursor
        return editedTime
      }

      // Add remaining active duration in this clip
      editedTime += clipEnd - cursor
      clipOffset = clipEnd
    }

    return editedTime
  },

  // Convert edited timeline time back to raw source time
  getRawTimeFromEdited: (editedMs) => {
    const { clips, elements } = get()
    if (clips.length === 0 || editedMs <= 0) return 0

    let remainingEdited = editedMs
    let clipOffset = 0

    for (const clipData of clips) {
      const clipDuration = clipData.clip.duration_ms || 0
      const clipStart = clipOffset
      const clipEnd = clipOffset + clipDuration

      // Get deleted ranges for this clip
      const deletedRanges = elements
        .filter(el => el.clipId === clipData.clip.id && el.isDeleted)
        .map(el => ({
          startMs: Math.max(el.start_ms, clipStart),
          endMs: Math.min(el.end_ms, clipEnd),
        }))
        .filter(range => range.endMs > range.startMs)
        .sort((a, b) => a.startMs - b.startMs)

      // Merge overlapping deleted ranges
      const mergedDeleted: Array<{ startMs: number; endMs: number }> = []
      for (const range of deletedRanges) {
        const last = mergedDeleted[mergedDeleted.length - 1]
        if (!last) {
          mergedDeleted.push({ ...range })
        } else if (range.startMs <= last.endMs + 10) {
          last.endMs = Math.max(last.endMs, range.endMs)
        } else {
          mergedDeleted.push({ ...range })
        }
      }

      // Walk through active sections to find where editedMs falls
      let cursor = clipStart
      for (const deleted of mergedDeleted) {
        const activeLength = deleted.startMs - cursor
        if (remainingEdited <= activeLength) {
          return cursor + remainingEdited
        }
        remainingEdited -= activeLength
        cursor = deleted.endMs
      }

      // Handle remaining active section after all deleted ranges
      const finalActiveLength = clipEnd - cursor
      if (remainingEdited <= finalActiveLength) {
        return cursor + remainingEdited
      }
      remainingEdited -= finalActiveLength

      clipOffset = clipEnd
    }

    // If we've exhausted all clips, return the end of the last clip
    return get().getTotalDuration()
  },

  getBrollSegmentAt: (ms) => {
    const { segments } = get()
    return segments
      .filter(s => s.type === 'broll')
      .find(s => ms >= s.start_ms && ms < s.end_ms) || null
  },

  getClipOffset: (clipIndex) => {
    const { clips } = get()
    let offset = 0
    for (let i = 0; i < clipIndex && i < clips.length; i++) {
      offset += clips[i].clip.duration_ms || 0
    }
    return offset
  },

  // Music segment helpers
  getMusicSegments: () => {
    const { segments } = get()
    return segments.filter(s => s.type === 'music').sort((a, b) => a.order_index - b.order_index)
  },

  getMusicSegmentAt: (ms) => {
    const { segments } = get()
    return segments
      .filter(s => s.type === 'music')
      .find(s => ms >= s.start_ms && ms < s.end_ms) || null
  },
}))
