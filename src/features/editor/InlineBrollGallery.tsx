"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useBrollStore, createBrollSegment } from "@/shared/stores/brollStore"
import { useEditorStore } from "@/shared/stores/editorStore"
import { Button } from "@/shared/components/ui/button"
import { Skeleton } from "@/shared/components/ui/skeleton"
import { Input } from "@/shared/components/ui/input"
import { cn } from "@/shared/lib/utils"
import {
  Search,
  RefreshCw,
  Loader2,
  Film,
  AlertCircle,
  Check,
  Sparkles,
} from "lucide-react"

interface InsertPosition {
  startMs: number
  endMs: number
}

interface InlineBrollGalleryProps {
  initialQuery: string
  insertPosition: InsertPosition
  onComplete: (success: boolean, message: string) => void
  onCancel: () => void
}

export function InlineBrollGallery({
  initialQuery,
  insertPosition,
  onComplete,
  onCancel,
}: InlineBrollGalleryProps) {
  const {
    videos,
    isLoading,
    error,
    hasMore,
    fetchVideos,
    loadMore,
  } = useBrollStore()

  const { project, addSegment } = useEditorStore()

  const [searchQuery, setSearchQuery] = useState(initialQuery)
  const [selectedVideoId, setSelectedVideoId] = useState<number | null>(null)
  const [hoveredVideoId, setHoveredVideoId] = useState<number | null>(null)
  const [isInserting, setIsInserting] = useState(false)
  const hoverTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const videoRefs = useRef<Map<number, HTMLVideoElement>>(new Map())

  // Fetch videos on mount
  useEffect(() => {
    if (initialQuery) {
      fetchVideos(initialQuery, true)
    }
  }, [initialQuery, fetchVideos])

  // Handle hover preview
  useEffect(() => {
    return () => {
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current)
      }
    }
  }, [])

  const handleMouseEnter = useCallback((videoId: number) => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current)
    }

    hoverTimeoutRef.current = setTimeout(() => {
      setHoveredVideoId(videoId)
      const videoEl = videoRefs.current.get(videoId)
      if (videoEl) {
        videoEl.play().catch(() => {})
      }
    }, 500)
  }, [])

  const handleMouseLeave = useCallback((videoId: number) => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current)
    }

    setHoveredVideoId(null)
    const videoEl = videoRefs.current.get(videoId)
    if (videoEl) {
      videoEl.pause()
      videoEl.currentTime = 0
    }
  }, [])

  const handleSearch = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault()
      if (searchQuery.trim()) {
        fetchVideos(searchQuery, true)
      }
    },
    [searchQuery, fetchVideos]
  )

  const handleSelectAndInsert = useCallback(
    async (videoId: number) => {
      const video = videos.find((v) => v.id === videoId)
      if (!video || !project?.id) return

      setSelectedVideoId(videoId)
      setIsInserting(true)

      // Calculate duration based on selection range
      const duration = insertPosition.endMs - insertPosition.startMs
      const clampedDuration = Math.max(1000, Math.min(duration, 10000)) // 1-10 seconds

      try {
        // Create and add the segment
        const segment = createBrollSegment(
          video,
          project.id,
          insertPosition,
          clampedDuration
        )

        addSegment(segment)

        // Small delay for visual feedback
        await new Promise((resolve) => setTimeout(resolve, 500))

        onComplete(
          true,
          `Added "${video.photographer}" B-roll (${(clampedDuration / 1000).toFixed(1)}s) at ${(insertPosition.startMs / 1000).toFixed(1)}s`
        )
      } catch (err) {
        onComplete(false, "Failed to insert B-roll")
      } finally {
        setIsInserting(false)
      }
    },
    [videos, project, insertPosition, addSegment, onComplete]
  )

  const selectedVideo = videos.find((v) => v.id === selectedVideoId)

  return (
    <div className="flex flex-col gap-3 p-3 bg-muted/30 border rounded-lg">
      {/* Header */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Film className="h-3 w-3 text-primary" />
        <span>Select B-Roll</span>
        <span className="text-primary">
          • Inserting at {(insertPosition.startMs / 1000).toFixed(1)}s
        </span>
      </div>

      {/* Search */}
      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search B-roll..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-7 h-8 text-sm"
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          size="sm"
          className="h-8 px-2"
          disabled={isLoading}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", isLoading && "animate-spin")} />
        </Button>
      </form>

      {/* Loading State */}
      {isLoading && videos.length === 0 && (
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[9/16] rounded-md" />
          ))}
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="flex items-center gap-2 p-2 bg-destructive/10 rounded-md text-xs text-destructive">
          <AlertCircle className="h-3.5 w-3.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && videos.length === 0 && (
        <div className="flex flex-col items-center py-4 text-center">
          <Film className="h-6 w-6 text-muted-foreground mb-1" />
          <p className="text-xs text-muted-foreground">
            No videos found for &ldquo;{searchQuery}&rdquo;
          </p>
        </div>
      )}

      {/* Video Grid */}
      {videos.length > 0 && (
        <div className="grid grid-cols-4 gap-2 max-h-[200px] overflow-y-auto">
          {videos.map((video) => {
            const isSelected = selectedVideoId === video.id
            const isHovered = hoveredVideoId === video.id

            return (
              <button
                key={video.id}
                type="button"
                className={cn(
                  "relative aspect-[9/16] rounded-md overflow-hidden bg-muted transition-all",
                  "hover:ring-2 hover:ring-primary/50",
                  isSelected && "ring-2 ring-primary",
                  isInserting && isSelected && "opacity-50"
                )}
                onClick={() => handleSelectAndInsert(video.id)}
                onMouseEnter={() => handleMouseEnter(video.id)}
                onMouseLeave={() => handleMouseLeave(video.id)}
                disabled={isInserting}
              >
                {/* Thumbnail */}
                <img
                  src={video.thumbnailUrl}
                  alt={`By ${video.photographer}`}
                  className={cn(
                    "w-full h-full object-cover transition-opacity",
                    isHovered && "opacity-0"
                  )}
                  loading="lazy"
                />

                {/* Video Preview on Hover */}
                <video
                  ref={(el) => {
                    if (el) videoRefs.current.set(video.id, el)
                    else videoRefs.current.delete(video.id)
                  }}
                  src={video.previewUrl}
                  className={cn(
                    "absolute inset-0 w-full h-full object-cover transition-opacity",
                    isHovered ? "opacity-100" : "opacity-0"
                  )}
                  muted
                  loop
                  playsInline
                />

                {/* Duration Badge */}
                <div className="absolute bottom-1 right-1 px-1 py-0.5 bg-black/70 rounded text-[10px] text-white">
                  {video.duration}s
                </div>

                {/* Selected/Inserting Overlay */}
                {isSelected && isInserting && (
                  <div className="absolute inset-0 bg-primary/20 flex items-center justify-center">
                    <Loader2 className="h-5 w-5 text-primary animate-spin" />
                  </div>
                )}

                {isSelected && !isInserting && (
                  <div className="absolute inset-0 bg-primary/20 flex items-center justify-center">
                    <Check className="h-5 w-5 text-primary" />
                  </div>
                )}
              </button>
            )
          })}
        </div>
      )}

      {/* Load More */}
      {hasMore && videos.length > 0 && !isLoading && (
        <Button
          variant="ghost"
          size="sm"
          onClick={loadMore}
          className="text-xs h-7"
        >
          Load More
        </Button>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between pt-2 border-t border-border/50">
        <p className="text-xs text-muted-foreground">
          Click a video to insert it
        </p>
        <Button
          variant="ghost"
          size="sm"
          onClick={onCancel}
          className="h-7 px-2 text-xs"
          disabled={isInserting}
        >
          Cancel
        </Button>
      </div>
    </div>
  )
}
