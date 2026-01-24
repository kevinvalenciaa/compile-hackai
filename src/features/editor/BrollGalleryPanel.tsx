"use client"

import { useCallback, useRef, useEffect } from "react"
import { useBrollStore, createBrollSegment } from "@/shared/stores/brollStore"
import { useEditorStore } from "@/shared/stores/editorStore"
import { BrollVideoCard } from "./BrollVideoCard"
import { Button } from "@/shared/components/ui/button"
import { ScrollArea } from "@/shared/components/ui/scroll-area"
import { Skeleton } from "@/shared/components/ui/skeleton"
import { Input } from "@/shared/components/ui/input"
import { toast } from "sonner"
import { cn } from "@/shared/lib/utils"
import {
  X,
  Search,
  RefreshCw,
  Plus,
  Loader2,
  Film,
  AlertCircle,
} from "lucide-react"

export function BrollGalleryPanel() {
  const {
    isPanelOpen,
    searchQuery,
    videos,
    isLoading,
    error,
    selectedVideoId,
    hasMore,
    insertPosition,
    closePanel,
    setSearchQuery,
    fetchVideos,
    loadMore,
    selectVideo,
    hoverVideo,
    getSelectedVideo,
  } = useBrollStore()

  const { project, addSegment } = useEditorStore()
  const searchInputRef = useRef<HTMLInputElement>(null)

  // Focus search input when panel opens
  useEffect(() => {
    if (isPanelOpen && searchInputRef.current) {
      searchInputRef.current.focus()
    }
  }, [isPanelOpen])

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isPanelOpen) return

      if (e.key === "Escape") {
        closePanel()
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isPanelOpen, closePanel])

  const handleSearch = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault()
      if (searchQuery.trim()) {
        fetchVideos(searchQuery, true)
      }
    },
    [searchQuery, fetchVideos]
  )

  const handleRefresh = useCallback(() => {
    fetchVideos(searchQuery, true)
  }, [searchQuery, fetchVideos])

  const handleInsert = useCallback(() => {
    const selectedVideo = getSelectedVideo()

    if (!selectedVideo) {
      toast.error("Please select a video first")
      return
    }

    if (!project?.id) {
      toast.error("No project loaded")
      return
    }

    if (!insertPosition) {
      toast.error("No insert position defined")
      return
    }

    // Create segment and add to store
    const segment = createBrollSegment(
      selectedVideo,
      project.id,
      insertPosition,
      3000 // 3 second default duration
    )

    addSegment(segment)
    toast.success("B-roll inserted successfully")
    closePanel()
  }, [getSelectedVideo, project, insertPosition, addSegment, closePanel])

  if (!isPanelOpen) {
    return null
  }

  const selectedVideo = getSelectedVideo()

  return (
    <div className="h-full flex flex-col bg-background">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <div className="flex items-center gap-2">
          <Film className="h-4 w-4 text-primary" />
          <h3 className="font-semibold text-sm">B-Roll Gallery</h3>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={closePanel}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Search */}
      <div className="px-4 py-3 border-b">
        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              ref={searchInputRef}
              type="text"
              placeholder="Search for B-roll..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9 shrink-0"
            onClick={handleRefresh}
            disabled={isLoading}
          >
            <RefreshCw
              className={cn("h-4 w-4", isLoading && "animate-spin")}
            />
          </Button>
        </form>
      </div>

      {/* Video Grid */}
      <ScrollArea className="flex-1">
        <div className="p-4">
          {/* Loading State */}
          {isLoading && videos.length === 0 && (
            <div className="grid grid-cols-3 gap-3">
              {Array.from({ length: 9 }).map((_, i) => (
                <Skeleton key={i} className="aspect-[9/16] rounded-lg" />
              ))}
            </div>
          )}

          {/* Error State */}
          {error && (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <AlertCircle className="h-8 w-8 text-destructive mb-2" />
              <p className="text-sm text-destructive font-medium">
                Search failed
              </p>
              <p className="text-xs text-muted-foreground mt-1">{error}</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={handleRefresh}
              >
                <RefreshCw className="h-3.5 w-3.5 mr-1" />
                Try Again
              </Button>
            </div>
          )}

          {/* Empty State */}
          {!isLoading && !error && videos.length === 0 && (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Film className="h-8 w-8 text-muted-foreground mb-2" />
              <p className="text-sm text-muted-foreground">
                No videos found for &ldquo;{searchQuery}&rdquo;
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Try a different search term
              </p>
            </div>
          )}

          {/* Video Grid */}
          {videos.length > 0 && (
            <div className="grid grid-cols-3 gap-3">
              {videos.map((video) => (
                <BrollVideoCard
                  key={video.id}
                  video={video}
                  isSelected={selectedVideoId === video.id}
                  onSelect={() =>
                    selectVideo(
                      selectedVideoId === video.id ? null : video.id
                    )
                  }
                  onHover={() => hoverVideo(video.id)}
                />
              ))}
            </div>
          )}

          {/* Load More */}
          {hasMore && videos.length > 0 && (
            <div className="flex justify-center mt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={loadMore}
                disabled={isLoading}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                    Loading...
                  </>
                ) : (
                  "Load More"
                )}
              </Button>
            </div>
          )}
        </div>
      </ScrollArea>

      {/* Selected Video Preview */}
      {selectedVideo && (
        <div className="px-4 py-3 border-t bg-muted/30">
          <div className="flex items-center gap-3">
            <div className="w-12 h-16 rounded overflow-hidden bg-muted shrink-0">
              <img
                src={selectedVideo.thumbnailUrl}
                alt="Selected video"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">
                By {selectedVideo.photographer}
              </p>
              <p className="text-xs text-muted-foreground">
                {selectedVideo.duration}s • {selectedVideo.width}x
                {selectedVideo.height}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Insert Button */}
      <div className="px-4 py-3 border-t">
        <Button
          className="w-full"
          onClick={handleInsert}
          disabled={!selectedVideoId}
        >
          <Plus className="h-4 w-4 mr-2" />
          Insert at Selection
        </Button>
        <p className="text-xs text-muted-foreground text-center mt-2">
          {insertPosition
            ? `Will insert at ${(insertPosition.startMs / 1000).toFixed(1)}s`
            : "Select text in the transcript first"}
        </p>
      </div>
    </div>
  )
}
