import { create } from 'zustand'
import type { Project, Clip, Segment, Transcript, EditorWord, CaptionStyle } from '@/shared/types'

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

interface EditorClipWithTranscript {
  clip: Clip
  transcript: Transcript | null
  words: EditorWord[]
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

  // Caption settings
  captionsEnabled: boolean
  captionStyle: CaptionStyle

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

  // Utility
  getClipAtTime: (ms: number) => EditorClipWithTranscript | null
  getWordAtTime: (ms: number) => EditorWord | null
  getTotalDuration: () => number
}

const defaultCaptionStyle: CaptionStyle = {
  fontFamily: 'Inter, sans-serif',
  fontSize: 24,
  fontWeight: 700,
  color: '#ffffff',
  backgroundColor: 'transparent',
  position: 'bottom',
  animation: 'highlight',
  highlightColor: '#3b82f6',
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
  captionsEnabled: true,
  captionStyle: defaultCaptionStyle,

  // Initialize editor with project data
  initializeEditor: (project, clips, segments) => {
    const editorClips: EditorClipWithTranscript[] = clips.map((clipData, index) => {
      const words: EditorWord[] = []
      let cumulativeOffset = 0

      // Calculate cumulative offset from previous clips
      for (let i = 0; i < index; i++) {
        cumulativeOffset += clips[i].duration_ms || 0
      }

      if (clipData.transcript?.content?.words) {
        clipData.transcript.content.words.forEach((word, wordIndex) => {
          words.push({
            text: word.text,
            start_ms: word.start_ms + cumulativeOffset,
            end_ms: word.end_ms + cumulativeOffset,
            clipId: clipData.id,
            clipIndex: index,
            originalIndex: wordIndex,
            isDeleted: false,
          })
        })
      }

      return {
        clip: clipData,
        transcript: clipData.transcript,
        words,
        color: CLIP_COLORS[index % CLIP_COLORS.length],
      }
    })

    // Build combined transcript text and all words
    const allWords = editorClips.flatMap(c => c.words)
    const transcriptText = editorClips
      .map(c => c.words.map(w => w.text).join(' '))
      .join('\n')

    set({
      project,
      clips: editorClips,
      segments,
      originalWords: allWords,
      editedTranscript: transcriptText,
      playheadPosition: 0,
      isPlaying: false,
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
    const { clips } = get()
    const index = clips.length
    const words: EditorWord[] = []

    let cumulativeOffset = 0
    clips.forEach(c => {
      cumulativeOffset += c.clip.duration_ms || 0
    })

    if (transcript?.content?.words) {
      transcript.content.words.forEach((word, wordIndex) => {
        words.push({
          text: word.text,
          start_ms: word.start_ms + cumulativeOffset,
          end_ms: word.end_ms + cumulativeOffset,
          clipId: clip.id,
          clipIndex: index,
          originalIndex: wordIndex,
          isDeleted: false,
        })
      })
    }

    const newClip: EditorClipWithTranscript = {
      clip,
      transcript,
      words,
      color: CLIP_COLORS[index % CLIP_COLORS.length],
      localUrl, // Store Object URL for instant playback
    }

    const allWords = [...get().originalWords, ...words]
    const updatedClips = [...clips, newClip]
    const transcriptText = updatedClips
      .map(c => c.words.filter(w => !w.isDeleted).map(w => w.text).join(' '))
      .join('\n')

    set({
      clips: updatedClips,
      originalWords: allWords,
      editedTranscript: transcriptText,
    })
  },

  removeClip: (clipId) => {
    const { clips, originalWords } = get()
    const newClips = clips.filter(c => c.clip.id !== clipId)
    const newWords = originalWords.filter(w => w.clipId !== clipId)
    const transcriptText = newClips
      .map(c => c.words.filter(w => !w.isDeleted).map(w => w.text).join(' '))
      .join('\n')

    set({
      clips: newClips,
      originalWords: newWords,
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
    const updatedClips = clips.map(c => {
      if (c.clip.id === clipId) {
        const words: EditorWord[] = []
        if (transcript.content?.words) {
          transcript.content.words.forEach((word, wordIndex) => {
            words.push({
              text: word.text,
              start_ms: word.start_ms,
              end_ms: word.end_ms,
              clipId,
              clipIndex: c.clip.order_index,
              originalIndex: wordIndex,
              isDeleted: false,
            })
          })
        }
        return { ...c, transcript, words }
      }
      return c
    })

    const allWords = updatedClips.flatMap(c => c.words)
    const transcriptText = updatedClips
      .map(c => c.words.filter(w => !w.isDeleted).map(w => w.text).join(' '))
      .join('\n')

    set({
      clips: updatedClips,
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

  setCaptionsEnabled: (enabled) => set({ captionsEnabled: enabled }),

  setCaptionStyle: (style) => {
    const { captionStyle } = get()
    set({ captionStyle: { ...captionStyle, ...style } })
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

  getTotalDuration: () => {
    const { clips } = get()
    return clips.reduce((total, c) => total + (c.clip.duration_ms || 0), 0)
  },
}))
