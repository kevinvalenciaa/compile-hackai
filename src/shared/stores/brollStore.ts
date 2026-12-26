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
  searchQuery: string

  // Videos
  videos: BrollVideo[]
  isLoading: boolean
  error: string | null

  // Pagination
  page: number
  hasMore: boolean

  // Actions
  fetchVideos: (query?: string, reset?: boolean) => Promise<void>
}

export const useBrollStore = create<BrollState>((set, get) => ({
  // Initial state
  searchQuery: '',
  videos: [],
  isLoading: false,
  error: null,
  page: 1,
  hasMore: true,

  // Actions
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
