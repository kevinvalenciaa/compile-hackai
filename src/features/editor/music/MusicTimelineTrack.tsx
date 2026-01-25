"use client"

import { useState, useCallback, useRef, useEffect, memo } from "react"
import { cn } from "@/shared/lib/utils"
import type { Segment } from "@/shared/types"
import { Music2, Trash2 } from "lucide-react"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/shared/components/ui/context-menu"

interface MusicTimelineTrackProps {
  segment: Segment
  zoom: number
  totalDuration: number
  isSelected: boolean
  onSelect: (segmentId: string) => void
  onRemove: (segmentId: string) => void
  onUpdate: (segmentId: string, updates: Partial<Segment>) => void
}

export const MusicTimelineTrack = memo(function MusicTimelineTrack({
  segment,
  zoom,
  totalDuration,
  isSelected,
  onSelect,
  onRemove,
  onUpdate,
}: MusicTimelineTrackProps) {
  const [isHovered, setIsHovered] = useState(false)
  const [isDragging, setIsDragging] = useState<"start" | "end" | null>(null)
  const [previewStart, setPreviewStart] = useState<number | null>(null)
  const [previewEnd, setPreviewEnd] = useState<number | null>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const initialMouseX = useRef(0)
  const initialStart = useRef(0)
  const initialEnd = useRef(0)

  // Calculate position and width
  const startX = (segment.start_ms / 1000) * zoom
  const width = ((segment.end_ms - segment.start_ms) / 1000) * zoom

  // Get display values (with preview adjustments)
  let displayStartX = startX
  let displayWidth = width

  if (isDragging && previewStart !== null && previewEnd !== null) {
    displayStartX = (previewStart / 1000) * zoom
    displayWidth = ((previewEnd - previewStart) / 1000) * zoom
  }

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      onSelect(segment.id)
    },
    [segment.id, onSelect]
  )

  const handleResizeStart = useCallback(
    (edge: "start" | "end", e: React.MouseEvent) => {
      e.stopPropagation()
      e.preventDefault()
      setIsDragging(edge)
      initialMouseX.current = e.clientX
      initialStart.current = segment.start_ms
      initialEnd.current = segment.end_ms
      setPreviewStart(segment.start_ms)
      setPreviewEnd(segment.end_ms)
    },
    [segment.start_ms, segment.end_ms]
  )

  // Handle resize dragging
  useEffect(() => {
    if (!isDragging) return

    const handleMouseMove = (e: MouseEvent) => {
      const deltaX = e.clientX - initialMouseX.current
      const deltaMs = (deltaX / zoom) * 1000

      if (isDragging === "start") {
        const newStart = Math.max(
          0,
          Math.min(initialStart.current + deltaMs, initialEnd.current - 500)
        )
        setPreviewStart(newStart)
      } else {
        const newEnd = Math.min(
          totalDuration,
          Math.max(initialStart.current + 500, initialEnd.current + deltaMs)
        )
        setPreviewEnd(newEnd)
      }
    }

    const handleMouseUp = () => {
      if (previewStart !== null && previewEnd !== null) {
        onUpdate(segment.id, {
          start_ms: previewStart,
          end_ms: previewEnd,
        })
      }
      setIsDragging(null)
      setPreviewStart(null)
      setPreviewEnd(null)
    }

    window.addEventListener("mousemove", handleMouseMove)
    window.addEventListener("mouseup", handleMouseUp)

    return () => {
      window.removeEventListener("mousemove", handleMouseMove)
      window.removeEventListener("mouseup", handleMouseUp)
    }
  }, [isDragging, previewStart, previewEnd, segment.id, zoom, totalDuration, onUpdate])

  const showHandles = isHovered || isSelected || isDragging
  const musicTitle = segment.properties.musicTitle || "Background Music"
  const musicVolume = segment.properties.musicVolume ?? 0.5

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={trackRef}
          className={cn(
            "absolute top-1 bottom-1 rounded-lg overflow-hidden cursor-pointer transition-all",
            "bg-gradient-to-r from-pink-500 to-purple-500",
            isSelected && "ring-2 ring-white shadow-lg shadow-pink-500/20 z-10",
            !isSelected && "hover:ring-1 hover:ring-white/50",
            isDragging && "z-20"
          )}
          style={{
            left: displayStartX,
            width: Math.max(displayWidth, 40),
            opacity: 0.7 + musicVolume * 0.3, // Visual volume indicator
          }}
          onClick={handleClick}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          {/* Simple waveform pattern */}
          <div className="absolute inset-0 opacity-20 pointer-events-none">
            <div
              className="h-full w-full"
              style={{
                backgroundImage: `repeating-linear-gradient(
                  90deg,
                  transparent,
                  transparent 3px,
                  rgba(255,255,255,0.3) 3px,
                  rgba(255,255,255,0.3) 4px
                )`,
              }}
            />
          </div>

          {/* Track content */}
          <div className="relative px-2.5 h-full flex items-center gap-2">
            <Music2 className="h-3.5 w-3.5 text-white/90 shrink-0" />
            <span className="text-xs text-white font-medium truncate">
              {musicTitle}
            </span>
          </div>

          {/* Left resize handle */}
          <div
            className={cn(
              "absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize z-20 transition-opacity",
              "bg-gradient-to-r from-white/30 to-transparent",
              showHandles ? "opacity-100" : "opacity-0"
            )}
            onMouseDown={(e) => handleResizeStart("start", e)}
          />

          {/* Right resize handle */}
          <div
            className={cn(
              "absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize z-20 transition-opacity",
              "bg-gradient-to-l from-white/30 to-transparent",
              showHandles ? "opacity-100" : "opacity-0"
            )}
            onMouseDown={(e) => handleResizeStart("end", e)}
          />

          {/* Resize preview tooltip */}
          {isDragging && previewStart !== null && previewEnd !== null && (
            <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-popover border rounded px-1.5 py-0.5 text-[10px] tabular-nums whitespace-nowrap shadow-sm z-30">
              {((isDragging === "start" ? previewStart : previewEnd) / 1000).toFixed(1)}s
            </div>
          )}
        </div>
      </ContextMenuTrigger>

      <ContextMenuContent>
        <ContextMenuItem
          className="text-destructive focus:text-destructive"
          onClick={() => onRemove(segment.id)}
        >
          <Trash2 className="h-4 w-4 mr-2" />
          Remove
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
})
