import { create } from 'zustand'
import type { Segment } from '@/shared/types'
import type { ExtendedCaptionStyle } from '@/shared/types/style'

// Generate a UUID that works in all environments
function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  // Fallback for environments without crypto.randomUUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export interface BrollVideo {
  id: number
  thumbnailUrl: string
  previewUrl: string
  hdUrl: string
  duration: number
  width: number
  height: number
  photographer: string
  pexelsUrl: string
}

export interface InsertPosition {
  startMs: number
  endMs: number
}

interface BrollState {
  // Panel state
  isPanelOpen: boolean
  searchQuery: string

  // Videos
  videos: BrollVideo[]
  isLoading: boolean
  error: string | null

  // Pagination
  page: number
  hasMore: boolean

  // Selection
  selectedVideoId: number | null
  hoveredVideoId: number | null

  // Insert context
  insertPosition: InsertPosition | null

  // Actions
  openPanel: (query: string, insertPosition: InsertPosition) => void
  closePanel: () => void
  setSearchQuery: (query: string) => void
  fetchVideos: (query?: string, reset?: boolean) => Promise<void>
  loadMore: () => Promise<void>
  selectVideo: (id: number | null) => void
  hoverVideo: (id: number | null) => void
  getSelectedVideo: () => BrollVideo | null
  reset: () => void
}

export const useBrollStore = create<BrollState>((set, get) => ({
  // Initial state
  isPanelOpen: false,
  searchQuery: '',
  videos: [],
  isLoading: false,
  error: null,
  page: 1,
  hasMore: true,
  selectedVideoId: null,
  hoveredVideoId: null,
  insertPosition: null,

  // Actions
  openPanel: (query, insertPosition) => {
    set({
      isPanelOpen: true,
      searchQuery: query,
      insertPosition,
      videos: [],
      page: 1,
      hasMore: true,
      selectedVideoId: null,
      error: null,
    })

    // Auto-fetch videos when panel opens
    get().fetchVideos(query, true)
  },

  closePanel: () => {
    set({
      isPanelOpen: false,
      searchQuery: '',
      videos: [],
      selectedVideoId: null,
      hoveredVideoId: null,
      insertPosition: null,
      error: null,
      page: 1,
      hasMore: true,
    })
  },

  setSearchQuery: (query) => {
    set({ searchQuery: query })
  },

  fetchVideos: async (query?: string, reset = false) => {
    const { searchQuery, page } = get()
    const searchTerm = query || searchQuery

    if (!searchTerm.trim()) {
      set({ error: 'Please enter a search term' })
      return
    }

    set({
      isLoading: true,
      error: null,
      ...(reset ? { videos: [], page: 1, hasMore: true } : {}),
    })

    try {
      const currentPage = reset ? 1 : page
      const params = new URLSearchParams({
        query: searchTerm,
        page: currentPage.toString(),
        perPage: '9',
      })

      const response = await fetch(`/api/broll/search?${params}`)

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || 'Failed to search for B-roll')
      }

      const data = await response.json()

      set((state) => ({
        videos: reset ? data.videos : [...state.videos, ...data.videos],
        hasMore: data.hasMore,
        page: currentPage,
        isLoading: false,
      }))
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to fetch videos',
        isLoading: false,
      })
    }
  },

  loadMore: async () => {
    const { hasMore, isLoading, page } = get()

    if (!hasMore || isLoading) return

    set({ page: page + 1 })
    await get().fetchVideos()
  },

  selectVideo: (id) => {
    set({ selectedVideoId: id })
  },

  hoverVideo: (id) => {
    set({ hoveredVideoId: id })
  },

  getSelectedVideo: () => {
    const { videos, selectedVideoId } = get()
    return videos.find((v) => v.id === selectedVideoId) || null
  },

  reset: () => {
    set({
      isPanelOpen: false,
      searchQuery: '',
      videos: [],
      isLoading: false,
      error: null,
      page: 1,
      hasMore: true,
      selectedVideoId: null,
      hoveredVideoId: null,
      insertPosition: null,
    })
  },
}))

// Helper to create a B-roll segment from a selected video
export function createBrollSegment(
  video: BrollVideo,
  projectId: string,
  insertPosition: InsertPosition,
  durationMs: number = 3000
): Segment {
  return {
    id: generateId(),
    project_id: projectId,
    clip_id: null,
    type: 'broll',
    start_ms: insertPosition.startMs,
    end_ms: insertPosition.startMs + durationMs,
    order_index: 0, // Will be recalculated when added
    properties: {
      brollUrl: video.hdUrl,
      brollSource: 'pexels',
      thumbnailUrl: video.thumbnailUrl,
      pexelsId: video.id,
      photographer: video.photographer,
    },
    created_at: new Date().toISOString(),
  }
}

// Helper to create a caption segment from a style selection
export function createCaptionSegment(
  projectId: string,
  startMs: number,
  endMs: number,
  style: ExtendedCaptionStyle,
  presetName?: string,
  text?: string
): Segment {
  return {
    id: generateId(),
    project_id: projectId,
    clip_id: null,
    type: 'caption',
    start_ms: startMs,
    end_ms: endMs,
    order_index: 0, // Will be recalculated when added
    properties: {
      captionStyle: style,
      presetName,
      text,
    },
    created_at: new Date().toISOString(),
  }
}
