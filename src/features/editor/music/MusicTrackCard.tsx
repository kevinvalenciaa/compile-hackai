"use client"

import { memo } from "react"
import type { MusicTrack } from "@/shared/types"
import { cn } from "@/shared/lib/utils"
import { Play, Pause, Music2 } from "lucide-react"

interface MusicTrackCardProps {
  track: MusicTrack
  isSelected: boolean
  isPlaying: boolean
  onSelect: () => void
  onPreview: () => void
}

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export const MusicTrackCard = memo(function MusicTrackCard({
  track,
  isSelected,
  isPlaying,
  onSelect,
  onPreview,
}: MusicTrackCardProps) {
  return (
    <div
      className={cn(
        "group relative rounded-xl border border-border/40 bg-background overflow-hidden cursor-pointer transition-all duration-200",
        "hover:border-border hover:shadow-sm",
        isSelected && "border-primary/50 bg-primary/5 shadow-sm ring-1 ring-primary/20"
      )}
      onClick={onSelect}
    >
      <div className="flex items-center gap-3 p-2.5">
        {/* Thumbnail with Play Button */}
        <div className="relative w-11 h-11 rounded-lg overflow-hidden bg-gradient-to-br from-pink-500/10 to-purple-500/10 shrink-0">
          {track.thumbnailUrl ? (
            <img
              src={track.thumbnailUrl}
              alt={track.title}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Music2 className="h-5 w-5 text-muted-foreground/50" />
            </div>
          )}

          {/* Play/Pause Overlay */}
          <button
            className={cn(
              "absolute inset-0 flex items-center justify-center bg-black/50 transition-opacity",
              isPlaying ? "opacity-100" : "opacity-0 group-hover:opacity-100"
            )}
            onClick={(e) => {
              e.stopPropagation()
              onPreview()
            }}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 text-white" />
            ) : (
              <Play className="h-4 w-4 text-white ml-0.5" />
            )}
          </button>
        </div>

        {/* Track Info */}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate leading-tight">{track.title}</p>
          <p className="text-xs text-muted-foreground truncate mt-0.5">{track.artist}</p>
        </div>

        {/* Duration & Platform */}
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className="text-xs text-muted-foreground tabular-nums font-medium">
            {formatDuration(track.duration)}
          </span>
          {track.platform && (
            <span
              className={cn(
                "text-[9px] px-1.5 py-0.5 rounded font-medium uppercase tracking-wide",
                track.platform === 'tiktok'
                  ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                  : "bg-gradient-to-r from-purple-500 to-pink-500 text-white"
              )}
            >
              {track.platform === 'tiktok' ? 'TikTok' : 'IG'}
            </span>
          )}
        </div>
      </div>
    </div>
  )
})
