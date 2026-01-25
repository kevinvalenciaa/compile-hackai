'use client'

import { useRef, useEffect, useState, useCallback, useMemo } from 'react'
import { useEditorStore } from '@/shared/stores/editorStore'
import { ScrollArea, ScrollBar } from '@/shared/components/ui/scroll-area'
import { Button } from '@/shared/components/ui/button'
import { ZoomIn, ZoomOut, Play, Pause, Scissors } from 'lucide-react'
import { TimelineClip } from './TimelineClip'
import { TransitionsTrack } from './TransitionsTrack'
import { TimelineKeyboardHandler } from './TimelineKeyboardHandler'
import { cn } from '@/shared/lib/utils'

const TRACK_HEIGHT = 60
const TRANSITION_TRACK_HEIGHT = 40
const RULER_HEIGHT = 30
const MIN_ZOOM = 10 // pixels per second
const MAX_ZOOM = 200

export function Timeline() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(50) // pixels per second
  const [isDragging, setIsDragging] = useState(false)

  const {
    clips,
    segments,
    elements,
    playheadPosition,
    setPlayheadPosition,
    isPlaying,
    setIsPlaying,
    getTotalDuration,
    getEditedDuration,
    getEditedTimeFromRaw,
    captionsEnabled,
    selectedTimelineClipId,
    setSelectedTimelineClip,
    clearTimelineSelection,
    splitClipAtPlayhead,
    reorderClips,
    dropTargetIndex,
    setDropTarget,
    isDraggingClip,
  } = useEditorStore()

  const totalDuration = getTotalDuration()
  const editedDuration = getEditedDuration()
  const editedPlayheadPosition = getEditedTimeFromRaw(playheadPosition)
  const timelineWidth = Math.max((totalDuration / 1000) * zoom, 800)
  const playheadX = (playheadPosition / 1000) * zoom

  // Compute deleted time ranges for visualization
  const deletedRanges = useMemo(() => {
    const ranges: Array<{ startMs: number; endMs: number; clipId: string }> = []

    for (const clipData of clips) {
      // Get deleted elements for this clip
      const deletedElements = elements.filter(
        el => el.clipId === clipData.clip.id && el.isDeleted
      )

      for (const el of deletedElements) {
        ranges.push({
          startMs: el.start_ms,
          endMs: el.end_ms,
          clipId: clipData.clip.id,
        })
      }
    }

    return ranges
  }, [clips, elements])

  // Generate ruler marks
  const rulerMarks = []
  const secondsPerMark = zoom > 100 ? 1 : zoom > 50 ? 5 : 10
  for (let t = 0; t <= totalDuration / 1000; t += secondsPerMark) {
    rulerMarks.push(t)
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const handleTimelineClick = useCallback((e: React.MouseEvent) => {
    if (!containerRef.current) return

    // Don't handle clicks while scrubbing - playhead is being dragged
    if (isDragging) return

    // Clear selection when clicking on empty area
    if (e.target === e.currentTarget) {
      clearTimelineSelection()
    }

    const rect = containerRef.current.getBoundingClientRect()
    const scrollLeft = containerRef.current.scrollLeft || 0
    const x = e.clientX - rect.left + scrollLeft - 48 // Account for track labels

    const timeMs = Math.max(0, (x / zoom) * 1000)
    setPlayheadPosition(Math.min(timeMs, totalDuration))
  }, [zoom, totalDuration, setPlayheadPosition, clearTimelineSelection, isDragging])

  const handlePlayheadDrag = useCallback((e: React.MouseEvent) => {
    if (!isDragging || !containerRef.current) return

    const rect = containerRef.current.getBoundingClientRect()
    const scrollLeft = containerRef.current.scrollLeft || 0
    const x = e.clientX - rect.left + scrollLeft - 48

    const timeMs = Math.max(0, (x / zoom) * 1000)
    setPlayheadPosition(Math.min(timeMs, totalDuration))
  }, [isDragging, zoom, totalDuration, setPlayheadPosition])

  const handleMouseUp = useCallback(() => {
    setIsDragging(false)
  }, [])

  useEffect(() => {
    window.addEventListener('mouseup', handleMouseUp)
    return () => window.removeEventListener('mouseup', handleMouseUp)
  }, [handleMouseUp])

  const handleZoomIn = () => setZoom(Math.min(zoom * 1.5, MAX_ZOOM))
  const handleZoomOut = () => setZoom(Math.max(zoom / 1.5, MIN_ZOOM))

  const handleClipSelect = useCallback((clipId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setSelectedTimelineClip(clipId, 'video')
  }, [setSelectedTimelineClip])

  const handleSplit = useCallback(() => {
    if (selectedTimelineClipId) {
      splitClipAtPlayhead(selectedTimelineClipId)
    }
  }, [selectedTimelineClipId, splitClipAtPlayhead])

  // Drag and drop handlers for clip reordering
  const handleTrackDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'

    if (!containerRef.current) return

    // Calculate which position the clip would drop at
    const rect = containerRef.current.getBoundingClientRect()
    const scrollLeft = containerRef.current.scrollLeft || 0
    const x = e.clientX - rect.left + scrollLeft - 48

    let cumulativeX = 0
    let targetIndex = clips.length

    for (let i = 0; i < clips.length; i++) {
      const clipWidth = ((clips[i].clip.duration_ms || 0) / 1000) * zoom
      const clipCenter = cumulativeX + clipWidth / 2
      if (x < clipCenter) {
        targetIndex = i
        break
      }
      cumulativeX += clipWidth
    }

    setDropTarget(targetIndex)
  }, [clips, zoom, setDropTarget])

  const handleTrackDragLeave = useCallback(() => {
    setDropTarget(null)
  }, [setDropTarget])

  const handleTrackDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    const clipId = e.dataTransfer.getData('clipId')
    const fromIndex = parseInt(e.dataTransfer.getData('clipIndex'), 10)

    if (dropTargetIndex !== null && !isNaN(fromIndex) && fromIndex !== dropTargetIndex) {
      // Adjust target index if moving forward
      const adjustedTarget = fromIndex < dropTargetIndex ? dropTargetIndex - 1 : dropTargetIndex
      reorderClips(fromIndex, adjustedTarget)
    }

    setDropTarget(null)
  }, [dropTargetIndex, reorderClips, setDropTarget])

  // Calculate drop indicator position
  const getDropIndicatorPosition = useCallback(() => {
    if (dropTargetIndex === null) return null

    let position = 0
    for (let i = 0; i < dropTargetIndex && i < clips.length; i++) {
      position += (clips[i].clip.duration_ms || 0) / 1000 * zoom
    }
    return position
  }, [dropTargetIndex, clips, zoom])

  const dropIndicatorX = getDropIndicatorPosition()

  return (
    <div className="h-full flex flex-col bg-muted/30 select-none" tabIndex={0}>
      <TimelineKeyboardHandler containerRef={containerRef} />

      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2 border-b bg-background">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsPlaying(!isPlaying)}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4" />
            )}
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums">
            {formatTime(editedPlayheadPosition / 1000)} / {formatTime(editedDuration / 1000)}
          </span>

          {/* Split button */}
          <div className="w-px h-4 bg-border mx-1" />
          <Button
            variant="outline"
            size="sm"
            onClick={handleSplit}
            disabled={!selectedTimelineClipId}
            title="Split clip at playhead (C)"
          >
            <Scissors className="h-4 w-4 mr-1" />
            Split
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" onClick={handleZoomOut}>
            <ZoomOut className="h-4 w-4" />
          </Button>
          <span className="text-xs text-muted-foreground w-12 text-center">
            {Math.round(zoom)}px/s
          </span>
          <Button variant="ghost" size="icon" onClick={handleZoomIn}>
            <ZoomIn className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Timeline content */}
      <ScrollArea className="flex-1">
        <div
          ref={containerRef}
          className="relative"
          style={{ minHeight: RULER_HEIGHT + TRACK_HEIGHT * 3 + TRANSITION_TRACK_HEIGHT + 40 }}
          onMouseMove={handlePlayheadDrag}
        >
          {/* Track labels */}
          <div className="sticky left-0 z-20 w-12 bg-background border-r">
            <div
              className="flex items-center justify-center text-xs text-muted-foreground border-b"
              style={{ height: RULER_HEIGHT }}
            >
              Time
            </div>
            <div
              className="flex items-center justify-center text-xs font-medium border-b"
              style={{ height: TRACK_HEIGHT }}
            >
              Video
            </div>
            <div
              className="flex items-center justify-center text-xs font-medium border-b text-purple-500"
              style={{ height: TRANSITION_TRACK_HEIGHT }}
            >
              Trans
            </div>
            <div
              className="flex items-center justify-center text-xs font-medium border-b"
              style={{ height: TRACK_HEIGHT }}
            >
              B-Roll
            </div>
            <div
              className="flex items-center justify-center text-xs font-medium border-b"
              style={{ height: TRACK_HEIGHT }}
            >
              Caption
            </div>
          </div>

          {/* Timeline tracks area */}
          <div
            className="absolute top-0 left-12"
            style={{ width: timelineWidth }}
            onClick={handleTimelineClick}
          >
            {/* Ruler */}
            <div
              className="border-b bg-background/80 backdrop-blur sticky top-0 z-10"
              style={{ height: RULER_HEIGHT }}
            >
              {rulerMarks.map((seconds) => (
                <div
                  key={seconds}
                  className="absolute top-0 flex flex-col items-center"
                  style={{ left: seconds * zoom }}
                >
                  <div className="w-px h-2 bg-border" />
                  <span className="text-xs text-muted-foreground mt-1">
                    {formatTime(seconds)}
                  </span>
                </div>
              ))}
            </div>

            {/* Video track */}
            <div
              className={cn(
                "relative border-b",
                isDraggingClip && "bg-muted/30"
              )}
              style={{ height: TRACK_HEIGHT }}
              onDragOver={handleTrackDragOver}
              onDragLeave={handleTrackDragLeave}
              onDrop={handleTrackDrop}
            >
              {clips.map((clipData, index) => {
                let startOffset = 0
                for (const c of clips) {
                  if (c.clip.id === clipData.clip.id) break
                  startOffset += c.clip.duration_ms || 0
                }
                const clipDuration = clipData.clip.duration_ms || 0
                const startX = (startOffset / 1000) * zoom
                const width = (clipDuration / 1000) * zoom

                return (
                  <TimelineClip
                    key={clipData.clip.id}
                    clipId={clipData.clip.id}
                    clipIndex={index}
                    fileName={clipData.clip.file_name}
                    color={clipData.color}
                    startX={startX}
                    width={width}
                    zoom={zoom}
                    isSelected={selectedTimelineClipId === clipData.clip.id}
                    isScrubbing={isDragging}
                    onSelect={handleClipSelect}
                  />
                )
              })}

              {/* Drop indicator */}
              {isDraggingClip && dropIndicatorX !== null && (
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-primary animate-pulse z-30"
                  style={{ left: dropIndicatorX }}
                />
              )}

              {/* Deleted segments overlay */}
              {deletedRanges.map((range, idx) => {
                const startX = (range.startMs / 1000) * zoom
                const width = ((range.endMs - range.startMs) / 1000) * zoom

                return (
                  <div
                    key={`deleted-${idx}`}
                    className="absolute top-1 bottom-1 bg-destructive/30 border-2 border-dashed border-destructive/50 pointer-events-none rounded-sm"
                    style={{ left: startX, width: Math.max(width, 4) }}
                  >
                    <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
                      <div className="w-[200%] h-0.5 bg-destructive/60 -rotate-12" />
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Transitions track */}
            <TransitionsTrack zoom={zoom} trackHeight={TRANSITION_TRACK_HEIGHT} />

            {/* B-Roll track */}
            <div
              className="relative border-b bg-muted/20"
              style={{ height: TRACK_HEIGHT }}
            >
              {segments
                .filter(s => s.type === 'broll')
                .map((segment) => {
                  const startX = (segment.start_ms / 1000) * zoom
                  const width = ((segment.end_ms - segment.start_ms) / 1000) * zoom

                  return (
                    <div
                      key={segment.id}
                      className="absolute top-1 bottom-1 rounded-md bg-purple-500/80 overflow-hidden"
                      style={{ left: startX, width: Math.max(width, 20) }}
                    >
                      <div className="px-2 py-1 text-xs text-white font-medium truncate">
                        B-Roll
                      </div>
                    </div>
                  )
                })}
            </div>

            {/* Caption track - shows individual word segments */}
            <div
              className="relative border-b bg-muted/20"
              style={{ height: TRACK_HEIGHT }}
            >
              {captionsEnabled && clips.map((clipData) => {
                // Calculate clip offset
                let clipOffset = 0
                for (const c of clips) {
                  if (c.clip.id === clipData.clip.id) break
                  clipOffset += c.clip.duration_ms || 0
                }

                // Group words into caption segments (every 3-5 words)
                // Filter out deleted words to stay in sync with script view edits
                const words = (clipData.words || []).filter(w => !w.isDeleted)
                const captionSegments: { text: string; start_ms: number; end_ms: number }[] = []
                let currentSegment: { text: string; start_ms: number; end_ms: number } | null = null
                const WORDS_PER_SEGMENT = 4

                words.forEach((word, idx) => {
                  if (!currentSegment) {
                    currentSegment = {
                      text: word.text,
                      start_ms: word.start_ms,
                      end_ms: word.end_ms,
                    }
                  } else {
                    currentSegment.text += ' ' + word.text
                    currentSegment.end_ms = word.end_ms
                  }

                  // Close segment every N words or at end
                  if ((idx + 1) % WORDS_PER_SEGMENT === 0 || idx === words.length - 1) {
                    captionSegments.push(currentSegment)
                    currentSegment = null
                  }
                })

                return captionSegments.map((segment, idx) => {
                  const startX = ((clipOffset + segment.start_ms) / 1000) * zoom
                  const segmentWidth = Math.max(((segment.end_ms - segment.start_ms) / 1000) * zoom, 20)
                  const isActive = playheadPosition >= (clipOffset + segment.start_ms) &&
                                   playheadPosition < (clipOffset + segment.end_ms)

                  return (
                    <div
                      key={`${clipData.clip.id}-caption-${idx}`}
                      className={`absolute top-1 bottom-1 rounded-md overflow-hidden transition-all ${
                        isActive ? 'bg-blue-500 ring-2 ring-blue-400 z-10' : 'bg-blue-500/50'
                      }`}
                      style={{ left: startX, width: segmentWidth }}
                      title={segment.text}
                    >
                      <div className="px-1 py-0.5 text-[10px] text-white font-medium truncate leading-tight">
                        {segment.text}
                      </div>
                    </div>
                  )
                })
              })}
            </div>

            {/* Playhead */}
            <div
              className="absolute top-0 bottom-0 w-px bg-red-500 z-30 cursor-ew-resize"
              style={{ left: playheadX }}
              onMouseDown={() => setIsDragging(true)}
            >
              <div className="absolute -top-0 left-1/2 -translate-x-1/2 w-3 h-3 bg-red-500 rounded-full" />
            </div>
          </div>
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  )
}
