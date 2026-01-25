import { create } from 'zustand'
import type { Project, Clip, Segment, Transcript, EditorWord, EditorElement, EffectiveTimeRange, CaptionStyle, InlineAnnotation, EditAction, CaptionPreset } from '@/shared/types'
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

// Generate unique ID for elements
let elementIdCounter = 0
function generateElementId(): string {
  return `el_${Date.now()}_${++elementIdCounter}`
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
        id: generateElementId(),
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
      id: generateElementId(),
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
    // Add the word
    elements.push({
      id: generateElementId(),
      type: 'word',
      text: word.text,
      start_ms: word.start_ms + cumulativeOffset,
      end_ms: word.end_ms + cumulativeOffset,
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
        elements.push({
          id: generateElementId(),
          type: 'silence',
          text: formatSilenceDuration(gap),
          start_ms: word.end_ms + cumulativeOffset,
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
    elements.push({
      id: generateElementId(),
      type: 'silence',
      text: formatSilenceDuration(trailingGap),
      start_ms: lastWord.end_ms + cumulativeOffset,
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

  // UI state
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

  // Annotations (inline markers for B-roll, transitions, etc.)
  annotations: InlineAnnotation[]

  // Edit history for undo/redo
  editHistory: EditAction[]
  historyIndex: number  // Current position in history (-1 means at latest)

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
  setEditedTranscript: (text: string) => void

  // Clip actions
  addClip: (clip: Clip, transcript: Transcript | null, localUrl?: string) => void
  removeClip: (clipId: string) => void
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

  // Utility
  getClipAtTime: (ms: number) => EditorClipWithTranscript | null
  getWordAtTime: (ms: number) => EditorWord | null
  getElementAtTime: (ms: number) => EditorElement | null
  getElementsInRange: (startMs: number, endMs: number) => EditorElement[]
  getEffectiveTimeRanges: () => EffectiveTimeRange[]
  getTotalDuration: () => number
  getBrollSegmentAt: (ms: number) => Segment | null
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
  annotations: [],
  editHistory: [],
  historyIndex: -1,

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
    } | null

    set({
      project,
      clips: editorClips,
      segments,
      elements: allElements,
      originalWords: allWords,
      editedTranscript: transcriptText,
      playheadPosition: 0,
      isPlaying: false,
      // Load saved annotations and caption settings
      annotations: savedSettings?.annotations || [],
      globalCaptionStyle: savedSettings?.globalCaptionStyle || DEFAULT_EXTENDED_CAPTION_STYLE,
      customCaptionPresets: savedSettings?.customCaptionPresets || [],
    })
  },

  setActiveTab: (tab) => set({ activeTab: tab }),
  setSelectedClipId: (id) => set({ selectedClipId: id }),
  setSelectedSegmentId: (id) => set({ selectedSegmentId: id }),
  setPlayheadPosition: (ms) => set({ playheadPosition: ms }),
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setIsSaving: (saving) => set({ isSaving: saving }),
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
    const { clips, originalWords, elements } = get()
    const newClips = clips.filter(c => c.clip.id !== clipId)
    const newWords = originalWords.filter(w => w.clipId !== clipId)
    const newElements = elements.filter(el => el.clipId !== clipId)
    
    // Build transcript text including silence tokens
    const clipElements = newClips.map(c => c.elements)
    const transcriptText = buildTranscriptText(clipElements)

    set({
      clips: newClips,
      originalWords: newWords,
      elements: newElements,
      editedTranscript: transcriptText,
    })
  },

  reorderClips: (fromIndex, toIndex) => {
    const { clips } = get()
    const newClips = [...clips]
    const [removed] = newClips.splice(fromIndex, 1)
    newClips.splice(toIndex, 0, removed)

    // Update colors and recalculate timings
    const updatedClips = newClips.map((c, index) => ({
      ...c,
      color: CLIP_COLORS[index % CLIP_COLORS.length],
    }))

    set({ clips: updatedClips })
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

  // Element actions for transcript-driven editing
  markElementsDeleted: (elementIds) => {
    const { clips, elements } = get()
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
    
    set({
      clips: updatedClips,
      elements: updatedElements,
      originalWords: updatedClips.flatMap(c => c.words),
      editedTranscript: transcriptText,
    })
  },

  restoreElements: (elementIds) => {
    const { clips, elements } = get()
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
    
    set({
      clips: updatedClips,
      elements: updatedElements,
      originalWords: updatedClips.flatMap(c => c.words),
      editedTranscript: transcriptText,
    })
  },

  // Annotation actions
  addAnnotation: (annotation) => {
    const { annotations, editHistory, historyIndex } = get()
    
    // Add the annotation
    set({ annotations: [...annotations, annotation] })
    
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
    const { annotations, editHistory, historyIndex } = get()
    const annotation = annotations.find(a => a.id === annotationId)
    
    if (!annotation) return
    
    set({ annotations: annotations.filter(a => a.id !== annotationId) })
    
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
    const { editHistory, historyIndex, markElementsDeleted, restoreElements, annotations } = get()
    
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
    } else if (action.type === 'add_annotation' && action.annotation) {
      // Remove added annotation
      set({ annotations: annotations.filter(a => a.id !== action.annotation!.id) })
    } else if (action.type === 'remove_annotation' && action.annotation) {
      // Re-add removed annotation
      set({ annotations: [...annotations, action.annotation] })
    }
    
    set({ historyIndex: currentIndex - 1 })
  },

  redo: () => {
    const { editHistory, historyIndex, markElementsDeleted, restoreElements, annotations } = get()
    
    // Calculate next position
    const nextIndex = historyIndex + 1
    
    if (nextIndex >= editHistory.length) return // Nothing to redo
    
    const action = editHistory[nextIndex]
    
    // Re-apply the action
    if (action.type === 'delete' && action.elementIds) {
      markElementsDeleted(action.elementIds)
    } else if (action.type === 'restore' && action.elementIds) {
      restoreElements(action.elementIds)
    } else if (action.type === 'add_annotation' && action.annotation) {
      set({ annotations: [...annotations, action.annotation] })
    } else if (action.type === 'remove_annotation' && action.annotation) {
      set({ annotations: annotations.filter(a => a.id !== action.annotation!.id) })
    }
    
    set({ historyIndex: nextIndex === editHistory.length - 1 ? -1 : nextIndex })
  },

  clearHistory: () => {
    set({ editHistory: [], historyIndex: -1 })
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

  getBrollSegmentAt: (ms) => {
    const { segments } = get()
    return segments
      .filter(s => s.type === 'broll')
      .find(s => ms >= s.start_ms && ms < s.end_ms) || null
  },
}))
