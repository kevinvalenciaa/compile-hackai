'use client'

import { useState, useCallback, useRef, useEffect, memo } from 'react'
import { cn } from '@/shared/lib/utils'
import { useEditorStore } from '@/shared/stores/editorStore'

interface TimelineClipProps {
  clipId: string
  clipIndex: number
  fileName: string
  color: string
  startX: number
  width: number
  zoom: number
  isSelected: boolean
  isScrubbing?: boolean
  onSelect: (clipId: string, e: React.MouseEvent) => void
}

export const TimelineClip = memo(function TimelineClip({
  clipId,
  clipIndex,
  fileName,
  color,
  startX,
  width,
  zoom,
  isSelected,
  isScrubbing = false,
  onSelect,
}: TimelineClipProps) {
  const {
    setTrimMode,
    trimClip,
    setDragState,
    setDropTarget,
    getClipOffset,
    clips,
  } = useEditorStore()

  const [isHovered, setIsHovered] = useState(false)
  const [isTrimming, setIsTrimming] = useState<'in' | 'out' | null>(null)
  const [trimPreview, setTrimPreview] = useState<number | null>(null)
  const clipRef = useRef<HTMLDivElement>(null)
  const initialMouseX = useRef(0)
  const initialWidth = useRef(0)

  // Get clip data for trimming
  const clipData = clips[clipIndex]
  const clipDuration = clipData?.clip.duration_ms || 0

  const handleClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    // Don't select clips while scrubbing the timeline
    if (isScrubbing) return
    onSelect(clipId, e)
  }, [clipId, isScrubbing, onSelect])

  // Trim handle mouse down
  const handleTrimMouseDown = useCallback((edge: 'in' | 'out', e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    setIsTrimming(edge)
    setTrimMode(edge, clipId)
    initialMouseX.current = e.clientX
    initialWidth.current = width
  }, [clipId, width, setTrimMode])

  // Handle trim dragging
  useEffect(() => {
    if (!isTrimming) return

    const handleMouseMove = (e: MouseEvent) => {
      const deltaX = e.clientX - initialMouseX.current
      const deltaMs = (deltaX / zoom) * 1000

      if (isTrimming === 'in') {
        // Trimming in-point: shrink from left
        const newInMs = Math.max(0, Math.min(deltaMs, clipDuration - 500))
        setTrimPreview(newInMs)
      } else {
        // Trimming out-point: shrink from right
        const newOutMs = Math.max(500, clipDuration + deltaMs)
        setTrimPreview(newOutMs)
      }
    }

    const handleMouseUp = () => {
      if (trimPreview !== null) {
        const clipOffset = getClipOffset(clipIndex)
        if (isTrimming === 'in') {
          trimClip(clipId, trimPreview, clipDuration)
        } else {
          trimClip(clipId, 0, trimPreview)
        }
      }
      setIsTrimming(null)
      setTrimMode(null, null)
      setTrimPreview(null)
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)

    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isTrimming, trimPreview, clipId, clipIndex, clipDuration, zoom, trimClip, setTrimMode, getClipOffset])

  // Drag and drop for reordering
  const handleDragStart = useCallback((e: React.DragEvent) => {
    e.dataTransfer.setData('clipId', clipId)
    e.dataTransfer.setData('clipIndex', String(clipIndex))
    e.dataTransfer.effectAllowed = 'move'
    setDragState(true, clipId)

    // Create a semi-transparent drag image
    if (clipRef.current) {
      const rect = clipRef.current.getBoundingClientRect()
      e.dataTransfer.setDragImage(clipRef.current, rect.width / 2, rect.height / 2)
    }
  }, [clipId, clipIndex, setDragState])

  const handleDragEnd = useCallback(() => {
    setDragState(false, null)
    setDropTarget(null)
  }, [setDragState, setDropTarget])

  // Calculate visual adjustments for trim preview
  let displayStartX = startX
  let displayWidth = width

  if (isTrimming && trimPreview !== null) {
    if (isTrimming === 'in') {
      const trimDeltaX = (trimPreview / 1000) * zoom
      displayStartX = startX + trimDeltaX
      displayWidth = width - trimDeltaX
    } else {
      displayWidth = (trimPreview / 1000) * zoom
    }
  }

  const showHandles = isHovered || isSelected || isTrimming

  return (
    <div
      ref={clipRef}
      className={cn(
        "absolute top-1 bottom-1 rounded-md overflow-visible cursor-pointer transition-all group",
        isSelected && "ring-2 ring-primary shadow-lg shadow-primary/20 z-10",
        !isSelected && "hover:ring-2 hover:ring-primary/50",
        isTrimming && "z-20"
      )}
      style={{
        left: displayStartX,
        width: Math.max(displayWidth, 20),
        backgroundColor: color,
      }}
      onClick={handleClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      draggable={!isTrimming}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      {/* Clip content */}
      <div className="px-2 py-1 text-xs text-white font-medium truncate h-full flex items-center">
        {fileName}
      </div>

      {/* Left trim handle (in-point) */}
      <div
        className={cn(
          "absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize z-20",
          "bg-primary/60 hover:bg-primary rounded-l transition-opacity",
          showHandles ? "opacity-100" : "opacity-0",
          isTrimming === 'in' && "bg-primary"
        )}
        onMouseDown={(e) => handleTrimMouseDown('in', e)}
      >
        <div className="absolute inset-y-0 left-0 w-0.5 bg-white/50" />
      </div>

      {/* Right trim handle (out-point) */}
      <div
        className={cn(
          "absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize z-20",
          "bg-primary/60 hover:bg-primary rounded-r transition-opacity",
          showHandles ? "opacity-100" : "opacity-0",
          isTrimming === 'out' && "bg-primary"
        )}
        onMouseDown={(e) => handleTrimMouseDown('out', e)}
      >
        <div className="absolute inset-y-0 right-0 w-0.5 bg-white/50" />
      </div>

      {/* Trim preview tooltip */}
      {isTrimming && trimPreview !== null && (
        <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-background border rounded px-1.5 py-0.5 text-[10px] tabular-nums whitespace-nowrap shadow-sm z-30">
          {isTrimming === 'in' ? 'In: ' : 'Out: '}
          {(trimPreview / 1000).toFixed(1)}s
        </div>
      )}
    </div>
  )
})
