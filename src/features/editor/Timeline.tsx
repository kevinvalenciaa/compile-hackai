'use client'

import { useRef, useEffect, useState, useCallback, useMemo } from 'react'
import { useEditorStore } from '@/shared/stores/editorStore'
import { ScrollArea, ScrollBar } from '@/shared/components/ui/scroll-area'
import { Button } from '@/shared/components/ui/button'
import { ZoomIn, ZoomOut, Play, Pause, Scissors } from 'lucide-react'
import { TimelineClip } from './TimelineClip'
import { TransitionsTrack } from './TransitionsTrack'
import { TimelineKeyboardHandler } from './TimelineKeyboardHandler'
import { MusicTimelineTrack } from './music/MusicTimelineTrack'
import { MusicSegmentEditor } from './music/MusicSegmentEditor'
import { cn } from '@/shared/lib/utils'

const TRACK_HEIGHT = 56
const TRANSITION_TRACK_HEIGHT = 36
const MUSIC_TRACK_HEIGHT = 44
const RULER_HEIGHT = 28
const TRACK_LABEL_WIDTH = 56
const MIN_ZOOM = 10 // pixels per second
const MAX_ZOOM = 200

// Track configuration for consistent styling
const TRACKS = [
  { id: 'video', label: 'Video', height: TRACK_HEIGHT, color: undefined, icon: '🎬' },
  { id: 'trans', label: 'Trans', height: TRANSITION_TRACK_HEIGHT, color: 'text-violet-400', icon: '⚡' },
  { id: 'broll', label: 'B-Roll', height: TRACK_HEIGHT, color: 'text-purple-400', icon: '🎞️' },
  { id: 'caption', label: 'Captions', height: TRACK_HEIGHT, color: 'text-blue-400', icon: '💬' },
  { id: 'music', label: 'Music', height: MUSIC_TRACK_HEIGHT, color: 'text-pink-400', icon: '🎵' },
] as const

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
    getMusicSegments,
    updateSegment,
    removeSegment,
    selectedSegmentId,
    setSelectedSegmentId,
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
      setSelectedSegmentId(null) // Also clear segment selection
    }

    const rect = containerRef.current.getBoundingClientRect()
    const scrollLeft = containerRef.current.scrollLeft || 0
    const x = e.clientX - rect.left + scrollLeft - 48 // Account for track labels

    const timeMs = Math.max(0, (x / zoom) * 1000)
    setPlayheadPosition(Math.min(timeMs, totalDuration))
  }, [zoom, totalDuration, setPlayheadPosition, clearTimelineSelection, setSelectedSegmentId, isDragging])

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

  // Calculate total tracks height for scroll affordance
  const totalTracksHeight = TRACKS.reduce((sum, t) => sum + t.height, 0) + RULER_HEIGHT

  return (
    <div className="h-full flex flex-col bg-[#0f0f0f] select-none" tabIndex={0}>
      <TimelineKeyboardHandler containerRef={containerRef} />

      {/* Compact Toolbar */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/5 bg-[#161616]">
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 hover:bg-white/10"
            onClick={() => setIsPlaying(!isPlaying)}
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5 ml-0.5" />
            )}
          </Button>
          <span className="text-xs text-muted-foreground tabular-nums font-mono px-1.5">
            {formatTime(editedPlayheadPosition / 1000)} / {formatTime(editedDuration / 1000)}
          </span>

          <div className="w-px h-4 bg-white/10 mx-1" />
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs hover:bg-white/10"
            onClick={handleSplit}
            disabled={!selectedTimelineClipId}
            title="Split clip at playhead (C)"
          >
            <Scissors className="h-3 w-3 mr-1" />
            Split
          </Button>
        </div>

        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-6 w-6 hover:bg-white/10" onClick={handleZoomOut}>
            <ZoomOut className="h-3 w-3" />
          </Button>
          <span className="text-[10px] text-muted-foreground/60 w-10 text-center tabular-nums">
            {Math.round(zoom)}px/s
          </span>
          <Button variant="ghost" size="icon" className="h-6 w-6 hover:bg-white/10" onClick={handleZoomIn}>
            <ZoomIn className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {/* Timeline content */}
      <ScrollArea className="flex-1">
        <div
          ref={containerRef}
          className="relative"
          style={{ minHeight: totalTracksHeight + 20 }}
          onMouseMove={handlePlayheadDrag}
        >
          {/* Track labels - sleek sidebar design */}
          <div
            className="sticky left-0 z-20 bg-[#0d0d0d] border-r border-white/5"
            style={{ width: TRACK_LABEL_WIDTH }}
          >
            {/* Time header */}
            <div
              className="flex items-center justify-center text-[10px] text-muted-foreground/50 border-b border-white/5 uppercase tracking-wider"
              style={{ height: RULER_HEIGHT }}
            >
              Time
            </div>

            {/* Track labels with visual hierarchy */}
            {TRACKS.map((track, idx) => (
              <div
                key={track.id}
                className={cn(
                  "flex flex-col items-center justify-center border-b border-white/5 transition-colors",
                  "hover:bg-white/[0.02]",
                  track.id === 'music' && "bg-gradient-to-r from-pink-500/5 to-transparent"
                )}
                style={{ height: track.height }}
              >
                <span className={cn(
                  "text-[10px] font-medium tracking-tight",
                  track.color || "text-muted-foreground"
                )}>
                  {track.label}
                </span>
                {/* Subtle track number indicator */}
                <span className="text-[8px] text-muted-foreground/30 mt-0.5">
                  {idx + 1}
                </span>
              </div>
            ))}

            {/* Scroll affordance indicator at bottom */}
            <div className="absolute bottom-0 left-0 right-0 h-6 bg-gradient-to-t from-[#0d0d0d] to-transparent pointer-events-none flex items-end justify-center pb-1">
              <div className="flex flex-col items-center gap-0.5 opacity-30">
                <div className="w-4 h-0.5 bg-white/40 rounded-full" />
                <div className="w-2.5 h-0.5 bg-white/30 rounded-full" />
              </div>
            </div>
          </div>

          {/* Timeline tracks area */}
          <div
            className="absolute top-0"
            style={{ left: TRACK_LABEL_WIDTH, width: timelineWidth }}
            onClick={handleTimelineClick}
          >
            {/* Ruler - minimal design */}
            <div
              className="border-b border-white/5 bg-[#0f0f0f]/90 backdrop-blur-sm sticky top-0 z-10"
              style={{ height: RULER_HEIGHT }}
            >
              {rulerMarks.map((seconds) => (
                <div
                  key={seconds}
                  className="absolute top-0 flex flex-col items-center"
                  style={{ left: seconds * zoom }}
                >
                  <div className="w-px h-2 bg-white/10" />
                  <span className="text-[9px] text-muted-foreground/50 mt-0.5 tabular-nums font-mono">
                    {formatTime(seconds)}
                  </span>
                </div>
              ))}
            </div>

            {/* Video track */}
            <div
              className={cn(
                "relative border-b border-white/5",
                isDraggingClip ? "bg-white/[0.03]" : "bg-transparent"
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

              {/* Deleted segments overlay - visible grey treatment */}
              {deletedRanges.map((range, idx) => {
                const startX = (range.startMs / 1000) * zoom
                const width = ((range.endMs - range.startMs) / 1000) * zoom

                return (
                  <div
                    key={`deleted-${idx}`}
                    className="absolute top-1 bottom-1 pointer-events-none rounded-sm overflow-hidden"
                    style={{ left: startX, width: Math.max(width, 4) }}
                  >
                    {/* Dark grey background with diagonal stripes pattern */}
                    <div
                      className="absolute inset-0 bg-neutral-800/70"
                      style={{
                        backgroundImage: `repeating-linear-gradient(
                          -45deg,
                          transparent,
                          transparent 4px,
                          rgba(80, 80, 80, 0.6) 4px,
                          rgba(80, 80, 80, 0.6) 8px
                        )`,
                      }}
                    />
                    {/* Visible border */}
                    <div className="absolute inset-0 border border-neutral-500/50 rounded-sm" />
                  </div>
                )
              })}
            </div>

            {/* Transitions track */}
            <TransitionsTrack zoom={zoom} trackHeight={TRANSITION_TRACK_HEIGHT} />

            {/* B-Roll track */}
            <div
              className="relative border-b border-white/5 bg-purple-500/[0.02]"
              style={{ height: TRACK_HEIGHT }}
            >
              {segments
                .filter(s => s.type === 'broll')
                .map((segment) => {
                  const startX = (segment.start_ms / 1000) * zoom
                  const width = ((segment.end_ms - segment.start_ms) / 1000) * zoom
                  const isActive = playheadPosition >= segment.start_ms && playheadPosition < segment.end_ms
                  const isSelected = selectedSegmentId === segment.id

                  return (
                    <div
                      key={segment.id}
                      className={cn(
                        "absolute top-1.5 bottom-1.5 rounded-md overflow-hidden cursor-pointer transition-all shadow-sm shadow-purple-500/20",
                        isSelected
                          ? "ring-2 ring-purple-400 z-20 bg-gradient-to-r from-purple-500 to-purple-600"
                          : isActive
                            ? "bg-gradient-to-r from-purple-500/90 to-purple-600/90 ring-2 ring-purple-400/50 z-10"
                            : "bg-gradient-to-r from-purple-500/80 to-purple-600/80 hover:from-purple-500/90 hover:to-purple-600/90"
                      )}
                      style={{ left: startX, width: Math.max(width, 24) }}
                      title={`B-Roll: ${segment.properties.pexelsId || 'Custom video'}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedSegmentId(selectedSegmentId === segment.id ? null : segment.id)
                      }}
                    >
                      <div className="px-2 py-1 text-[10px] text-white font-medium truncate flex items-center gap-1">
                        <span className="opacity-70">🎞️</span>
                        B-Roll
                      </div>
                      {/* Remove button when selected */}
                      {isSelected && (
                        <button
                          className="absolute top-0.5 right-0.5 w-4 h-4 bg-red-500 hover:bg-red-600 rounded-full flex items-center justify-center text-white text-[8px] font-bold"
                          onClick={(e) => {
                            e.stopPropagation()
                            removeSegment(segment.id)
                            setSelectedSegmentId(null)
                          }}
                          title="Remove B-roll"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  )
                })}
            </div>

            {/* Caption track - shows styled caption segments from segments array */}
            <div
              className="relative border-b border-white/5 bg-blue-500/[0.02]"
              style={{ height: TRACK_HEIGHT }}
            >
              {/* Styled caption segments (created via script editor) */}
              {segments
                .filter(s => s.type === 'caption' && s.properties.captionStyle)
                .map((segment) => {
                  const startX = (segment.start_ms / 1000) * zoom
                  const width = ((segment.end_ms - segment.start_ms) / 1000) * zoom
                  const isActive = playheadPosition >= segment.start_ms && playheadPosition < segment.end_ms
                  const isSelected = selectedSegmentId === segment.id

                  // Get preview text from elements in range
                  const segmentElements = elements.filter(
                    el => !el.isDeleted && el.start_ms < segment.end_ms && el.end_ms > segment.start_ms
                  )
                  const previewText = segmentElements
                    .filter(el => el.type === 'word')
                    .slice(0, 6)
                    .map(el => el.text)
                    .join(' ')

                  return (
                    <div
                      key={segment.id}
                      className={cn(
                        "absolute top-1.5 bottom-1.5 rounded-md overflow-hidden cursor-pointer transition-all",
                        isSelected
                          ? "ring-2 ring-blue-400 z-20 bg-gradient-to-r from-blue-500 to-blue-600"
                          : isActive
                            ? "bg-blue-500 ring-2 ring-blue-400/50 z-10"
                            : "bg-blue-500/70 hover:bg-blue-500/90"
                      )}
                      style={{ left: startX, width: Math.max(width, 24) }}
                      title={`Caption: ${segment.properties.presetName || 'Custom Style'}\n${previewText}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedSegmentId(selectedSegmentId === segment.id ? null : segment.id)
                      }}
                    >
                      <div className="px-2 py-1 text-[10px] text-white font-medium truncate flex items-center gap-1">
                        <span className="opacity-70">💬</span>
                        {segment.properties.presetName || previewText || 'Caption'}
                      </div>
                      {/* Remove button when selected */}
                      {isSelected && (
                        <button
                          className="absolute top-0.5 right-0.5 w-4 h-4 bg-red-500 hover:bg-red-600 rounded-full flex items-center justify-center text-white text-[8px] font-bold"
                          onClick={(e) => {
                            e.stopPropagation()
                            removeSegment(segment.id)
                            setSelectedSegmentId(null)
                          }}
                          title="Remove caption style"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  )
                })}

              {/* Auto-generated caption preview (when no styled segments exist and captions are enabled) */}
              {captionsEnabled && segments.filter(s => s.type === 'caption').length === 0 && clips.map((clipData) => {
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
                        isActive ? 'bg-blue-500/60 ring-1 ring-blue-400/30 z-10' : 'bg-blue-500/30'
                      }`}
                      style={{ left: startX, width: segmentWidth }}
                      title={`Auto caption: ${segment.text}`}
                    >
                      <div className="px-1 py-0.5 text-[10px] text-white/70 font-medium truncate leading-tight">
                        {segment.text}
                      </div>
                    </div>
                  )
                })
              })}
            </div>

            {/* Music track */}
            <div
              className="relative border-b border-white/5 bg-gradient-to-r from-pink-500/[0.03] to-purple-500/[0.02]"
              style={{ height: MUSIC_TRACK_HEIGHT }}
            >
              {/* Music segment editor (appears above track when segment selected) */}
              {(() => {
                const musicSegments = getMusicSegments()
                const selectedMusicSegment = musicSegments.find(s => s.id === selectedSegmentId)
                if (selectedMusicSegment) {
                  return (
                    <MusicSegmentEditor
                      segment={selectedMusicSegment}
                      onClose={() => setSelectedSegmentId(null)}
                    />
                  )
                }
                return null
              })()}

              {getMusicSegments().map((segment) => (
                <MusicTimelineTrack
                  key={segment.id}
                  segment={segment}
                  zoom={zoom}
                  totalDuration={totalDuration}
                  isSelected={selectedSegmentId === segment.id}
                  onSelect={(id) => setSelectedSegmentId(selectedSegmentId === id ? null : id)}
                  onRemove={removeSegment}
                  onUpdate={updateSegment}
                />
              ))}
            </div>

            {/* Playhead - prominent scrubber */}
            <div
              className="absolute top-0 bottom-0 z-30 cursor-ew-resize group"
              style={{ left: playheadX - 6, width: 12 }}
              onMouseDown={() => setIsDragging(true)}
            >
              {/* Playhead line */}
              <div className="absolute left-1/2 -translate-x-1/2 top-0 bottom-0 w-0.5 bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]" />

              {/* Playhead handle */}
              <div className="absolute left-1/2 -translate-x-1/2 -top-0.5 w-2.5 h-2.5 bg-red-500 rounded-sm rotate-45 shadow-lg shadow-red-500/30 group-hover:scale-110 transition-transform" />

              {/* Glow effect on hover */}
              <div className="absolute left-1/2 -translate-x-1/2 top-0 bottom-0 w-1 bg-red-500/20 opacity-0 group-hover:opacity-100 transition-opacity blur-sm" />
            </div>
          </div>
        </div>
        <ScrollBar orientation="horizontal" className="h-2 bg-transparent" />
      </ScrollArea>
    </div>
  )
}
