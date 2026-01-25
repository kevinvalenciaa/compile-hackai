import { create } from 'zustand'
import type { Segment, MusicTrack } from '@/shared/types'

interface MusicState {
  // Panel state
  isPanelOpen: boolean
  activeTab: 'trending' | 'upload'
  searchQuery: string

  // Tracks
  trendingTracks: MusicTrack[]
  uploadedTracks: MusicTrack[]
  isLoading: boolean
  error: string | null

  // Pagination
  page: number
  hasMore: boolean

  // Selection
  selectedTrackId: string | null
  previewingTrackId: string | null

  // Preview playback
  previewAudio: HTMLAudioElement | null
  isPreviewPlaying: boolean

  // Settings for new music segments
  volume: number
  fadeInMs: number
  fadeOutMs: number
  duckingLevel: number
  loop: boolean

  // Actions
  openPanel: () => void
  closePanel: () => void
  setActiveTab: (tab: 'trending' | 'upload') => void
  setSearchQuery: (query: string) => void
  fetchTrendingSounds: (search?: string) => Promise<void>
  selectTrack: (id: string | null) => void
  previewTrack: (id: string) => void
  stopPreview: () => void
  setVolume: (volume: number) => void
  setFadeIn: (ms: number) => void
  setFadeOut: (ms: number) => void
  setDucking: (level: number) => void
  setLoop: (loop: boolean) => void
  getSelectedTrack: () => MusicTrack | null
  addUploadedTrack: (track: MusicTrack) => void
  reset: () => void
}

export const useMusicStore = create<MusicState>((set, get) => ({
  // Initial state
  isPanelOpen: false,
  activeTab: 'trending',
  searchQuery: '',
  trendingTracks: [],
  uploadedTracks: [],
  isLoading: false,
  error: null,
  page: 1,
  hasMore: true,
  selectedTrackId: null,
  previewingTrackId: null,
  previewAudio: null,
  isPreviewPlaying: false,

  // Default settings
  volume: 0.5,
  fadeInMs: 500,
  fadeOutMs: 1000,
  duckingLevel: 0.3,
  loop: true,

  // Actions
  openPanel: () => {
    set({
      isPanelOpen: true,
      error: null,
    })
    // Auto-fetch trending sounds when panel opens
    get().fetchTrendingSounds()
  },

  closePanel: () => {
    get().stopPreview()
    set({
      isPanelOpen: false,
      selectedTrackId: null,
      error: null,
    })
  },

  setActiveTab: (tab) => {
    set({ activeTab: tab })
    if (tab === 'trending' && get().trendingTracks.length === 0) {
      get().fetchTrendingSounds()
    }
  },

  setSearchQuery: (query) => {
    set({ searchQuery: query })
  },

  fetchTrendingSounds: async (search?: string) => {
    set({ isLoading: true, error: null })

    try {
      const params = new URLSearchParams()
      if (search) {
        params.set('search', search)
      }
      params.set('page', get().page.toString())

      const response = await fetch(`/api/music/trending?${params}`)

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || 'Failed to fetch trending sounds')
      }

      const data = await response.json()

      set({
        trendingTracks: data.tracks,
        hasMore: data.hasMore,
        isLoading: false,
      })
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to fetch sounds',
        isLoading: false,
      })
    }
  },

  selectTrack: (id) => {
    set({ selectedTrackId: id })
  },

  previewTrack: (id) => {
    const { trendingTracks, uploadedTracks, previewAudio, previewingTrackId } = get()
    const allTracks = [...trendingTracks, ...uploadedTracks]
    const track = allTracks.find((t) => t.id === id)

    if (!track) return

    // Stop current preview if playing a different track
    if (previewAudio && previewingTrackId !== id) {
      previewAudio.pause()
      previewAudio.currentTime = 0
    }

    // If clicking the same track that's playing, toggle pause/play
    if (previewingTrackId === id && previewAudio) {
      if (previewAudio.paused) {
        previewAudio.play().catch(console.error)
        set({ isPreviewPlaying: true })
      } else {
        previewAudio.pause()
        set({ isPreviewPlaying: false })
      }
      return
    }

    // Create new audio element for preview
    const audio = new Audio(track.previewUrl)
    audio.volume = get().volume

    audio.onended = () => {
      set({ isPreviewPlaying: false, previewingTrackId: null })
    }

    audio.onerror = () => {
      console.error('Audio load error for:', track.previewUrl)
      set({
        error: 'Failed to load audio. The file may be unavailable.',
        isPreviewPlaying: false,
        previewingTrackId: null,
      })
    }

    audio.oncanplaythrough = () => {
      // Audio is ready to play - clear any previous errors
      set({ error: null })
    }

    audio.play().catch((error) => {
      console.error('Failed to play preview:', error)
      set({
        error: 'Failed to play audio. Please try again.',
        isPreviewPlaying: false,
        previewingTrackId: null,
      })
    })

    set({
      previewAudio: audio,
      previewingTrackId: id,
      isPreviewPlaying: true,
      selectedTrackId: id,
    })
  },

  stopPreview: () => {
    const { previewAudio } = get()
    if (previewAudio) {
      previewAudio.pause()
      previewAudio.currentTime = 0
    }
    set({
      previewAudio: null,
      previewingTrackId: null,
      isPreviewPlaying: false,
    })
  },

  setVolume: (volume) => {
    const { previewAudio } = get()
    if (previewAudio) {
      previewAudio.volume = volume
    }
    set({ volume })
  },

  setFadeIn: (ms) => {
    set({ fadeInMs: ms })
  },

  setFadeOut: (ms) => {
    set({ fadeOutMs: ms })
  },

  setDucking: (level) => {
    set({ duckingLevel: level })
  },

  setLoop: (loop) => {
    set({ loop })
  },

  getSelectedTrack: () => {
    const { trendingTracks, uploadedTracks, selectedTrackId } = get()
    const allTracks = [...trendingTracks, ...uploadedTracks]
    return allTracks.find((t) => t.id === selectedTrackId) || null
  },

  addUploadedTrack: (track) => {
    set((state) => ({
      uploadedTracks: [track, ...state.uploadedTracks],
    }))
  },

  reset: () => {
    get().stopPreview()
    set({
      isPanelOpen: false,
      activeTab: 'trending',
      searchQuery: '',
      trendingTracks: [],
      uploadedTracks: [],
      isLoading: false,
      error: null,
      page: 1,
      hasMore: true,
      selectedTrackId: null,
      previewingTrackId: null,
      previewAudio: null,
      isPreviewPlaying: false,
      volume: 0.5,
      fadeInMs: 500,
      fadeOutMs: 1000,
      duckingLevel: 0.3,
      loop: true,
    })
  },
}))

// Helper to create a music segment from a selected track
export function createMusicSegment(
  track: MusicTrack,
  projectId: string,
  startMs: number,
  endMs: number,
  settings: {
    volume: number
    fadeInMs: number
    fadeOutMs: number
    duckingLevel: number
    loop: boolean
  },
  orderIndex: number = 0
): Segment {
  return {
    id: crypto.randomUUID(),
    project_id: projectId,
    clip_id: null,
    type: 'music',
    start_ms: startMs,
    end_ms: endMs,
    order_index: orderIndex,
    properties: {
      musicUrl: track.fullUrl,
      musicSource: track.source,
      musicTitle: track.title,
      musicArtist: track.artist,
      musicThumbnailUrl: track.thumbnailUrl,
      musicDuration: track.duration,
      musicVolume: settings.volume,
      musicFadeInMs: settings.fadeInMs,
      musicFadeOutMs: settings.fadeOutMs,
      musicLoop: settings.loop,
      originalAudioDucking: settings.duckingLevel,
      trendingPlatform: track.platform,
    },
    created_at: new Date().toISOString(),
  }
}
