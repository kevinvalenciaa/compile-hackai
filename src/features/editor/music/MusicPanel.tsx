"use client"

import { useCallback, useRef, useEffect, useState } from "react"
import { useMusicStore, createMusicSegment } from "@/shared/stores/musicStore"
import { useEditorStore } from "@/shared/stores/editorStore"
import { Button } from "@/shared/components/ui/button"
import { ScrollArea } from "@/shared/components/ui/scroll-area"
import { Skeleton } from "@/shared/components/ui/skeleton"
import { Input } from "@/shared/components/ui/input"
import { toast } from "sonner"
import { cn } from "@/shared/lib/utils"
import type { MusicTrack } from "@/shared/types"
import {
  Search,
  Plus,
  Loader2,
  Music2,
  Upload,
  Play,
  Pause,
  X,
} from "lucide-react"

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${secs.toString().padStart(2, "0")}`
}

export function MusicPanel() {
  const {
    searchQuery,
    trendingTracks,
    uploadedTracks,
    isLoading,
    error,
    previewingTrackId,
    isPreviewPlaying,
    setSearchQuery,
    fetchTrendingSounds,
    previewTrack,
    stopPreview,
  } = useMusicStore()

  const { project, addSegment, getTotalDuration, getMusicSegments } = useEditorStore()
  const searchInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isUploading, setIsUploading] = useState(false)

  // Combine all tracks
  const allTracks = [...uploadedTracks, ...trendingTracks]

  // Filter by search
  const filteredTracks = searchQuery.trim()
    ? allTracks.filter(
        (t) =>
          t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          t.artist.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : allTracks

  // Auto-fetch trending sounds on mount
  useEffect(() => {
    if (trendingTracks.length === 0) {
      fetchTrendingSounds()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleFileUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (!file) return

      const validTypes = [
        "audio/mpeg",
        "audio/mp3",
        "audio/wav",
        "audio/x-wav",
        "audio/aac",
        "audio/m4a",
        "audio/mp4",
      ]
      if (!validTypes.includes(file.type)) {
        toast.error("Please upload MP3, WAV, or M4A files")
        return
      }

      if (file.size > 50 * 1024 * 1024) {
        toast.error("File too large (max 50MB)")
        return
      }

      setIsUploading(true)

      try {
        const formData = new FormData()
        formData.append("file", file)

        const response = await fetch("/api/music/upload", {
          method: "POST",
          body: formData,
        })

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}))
          throw new Error(errorData.error || "Upload failed")
        }

        const data = await response.json()
        useMusicStore.getState().addUploadedTrack(data.track)
        toast.success("Music uploaded!")
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Upload failed")
      } finally {
        setIsUploading(false)
        if (fileInputRef.current) {
          fileInputRef.current.value = ""
        }
      }
    },
    []
  )

  const handleAddTrack = useCallback(
    (track: MusicTrack) => {
      if (!project?.id) {
        toast.error("No project loaded")
        return
      }

      const totalDuration = getTotalDuration()
      if (totalDuration <= 0) {
        toast.error("Add a video first")
        return
      }

      const existingMusicSegments = getMusicSegments()
      const orderIndex = existingMusicSegments.length

      const segment = createMusicSegment(
        track,
        project.id,
        0,
        totalDuration,
        {
          volume: 0.5,
          fadeInMs: 500,
          fadeOutMs: 1000,
          duckingLevel: 0.3,
          loop: true,
        },
        orderIndex
      )

      addSegment(segment)
      stopPreview()
      toast.success(`Added "${track.title}"`)
    },
    [project, getTotalDuration, getMusicSegments, addSegment, stopPreview]
  )

  const handlePreviewToggle = useCallback(
    (track: MusicTrack, e: React.MouseEvent) => {
      e.stopPropagation()
      if (previewingTrackId === track.id && isPreviewPlaying) {
        stopPreview()
      } else {
        previewTrack(track.id)
      }
    },
    [previewingTrackId, isPreviewPlaying, previewTrack, stopPreview]
  )

  return (
    <div className="h-full flex flex-col bg-background">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight">Background Music</h2>
          <label className="cursor-pointer">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/aac,audio/m4a,audio/mp4"
              className="hidden"
              onChange={handleFileUpload}
              disabled={isUploading}
            />
            <div
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors",
                "bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground",
                isUploading && "opacity-50 pointer-events-none"
              )}
            >
              {isUploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              Upload
            </div>
          </label>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/60" />
          <Input
            ref={searchInputRef}
            type="text"
            placeholder="Search music..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 h-8 text-xs bg-muted/30 border-0 focus-visible:ring-1 focus-visible:ring-ring/50"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-muted"
            >
              <X className="h-3 w-3 text-muted-foreground" />
            </button>
          )}
        </div>
      </div>

      {/* Track List */}
      <ScrollArea className="flex-1 px-4">
        <div className="space-y-1 pb-4">
          {/* Loading State */}
          {isLoading && filteredTracks.length === 0 && (
            <div className="space-y-1">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-12 rounded-lg" />
              ))}
            </div>
          )}

          {/* Error State */}
          {error && (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <p className="text-xs text-muted-foreground">Couldn&apos;t load sounds</p>
              <Button
                variant="ghost"
                size="sm"
                className="mt-2 h-7 text-xs"
                onClick={() => fetchTrendingSounds()}
              >
                Try again
              </Button>
            </div>
          )}

          {/* Empty State */}
          {!isLoading && !error && filteredTracks.length === 0 && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="w-10 h-10 rounded-full bg-muted/50 flex items-center justify-center mb-3">
                <Music2 className="h-4 w-4 text-muted-foreground/50" />
              </div>
              <p className="text-xs text-muted-foreground">
                {searchQuery ? "No matches found" : "No music available"}
              </p>
            </div>
          )}

          {/* Track Items */}
          {filteredTracks.map((track) => {
            const isPlaying = previewingTrackId === track.id && isPreviewPlaying

            return (
              <div
                key={track.id}
                className={cn(
                  "group flex items-center gap-2.5 p-2 rounded-lg cursor-pointer transition-all",
                  "hover:bg-muted/50",
                  isPlaying && "bg-pink-500/5 hover:bg-pink-500/10"
                )}
                onClick={() => handleAddTrack(track)}
              >
                {/* Thumbnail with Play/Pause */}
                <button
                  className={cn(
                    "relative w-9 h-9 rounded-md overflow-hidden shrink-0 transition-transform",
                    "bg-gradient-to-br from-pink-500/20 to-purple-500/20",
                    "hover:scale-105 active:scale-95"
                  )}
                  onClick={(e) => handlePreviewToggle(track, e)}
                >
                  {track.thumbnailUrl ? (
                    <img
                      src={track.thumbnailUrl}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Music2 className="h-3.5 w-3.5 text-muted-foreground/40" />
                    </div>
                  )}
                  <div
                    className={cn(
                      "absolute inset-0 flex items-center justify-center bg-black/40 transition-opacity",
                      isPlaying ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                    )}
                  >
                    {isPlaying ? (
                      <Pause className="h-3.5 w-3.5 text-white" />
                    ) : (
                      <Play className="h-3.5 w-3.5 text-white ml-0.5" />
                    )}
                  </div>
                </button>

                {/* Track Info */}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium truncate leading-tight">
                    {track.title}
                  </p>
                  <p className="text-[10px] text-muted-foreground truncate mt-0.5">
                    {track.artist} · {formatDuration(track.duration)}
                  </p>
                </div>

                {/* Add Button */}
                <Button
                  size="sm"
                  variant="ghost"
                  className={cn(
                    "h-7 w-7 p-0 shrink-0 transition-all",
                    "opacity-0 group-hover:opacity-100",
                    "bg-pink-500/10 hover:bg-pink-500/20 text-pink-500"
                  )}
                  onClick={(e) => {
                    e.stopPropagation()
                    handleAddTrack(track)
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            )
          })}
        </div>
      </ScrollArea>

      {/* Tip */}
      <div className="px-4 py-3 border-t border-border/40">
        <p className="text-[10px] text-muted-foreground/70 text-center">
          Click a track to add it to your video
        </p>
      </div>
    </div>
  )
}
