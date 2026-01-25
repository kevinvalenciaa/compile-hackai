'use client'

import { useRef, useEffect, useState, useCallback, useMemo } from 'react'
import { useEditorStore } from '@/shared/stores/editorStore'
import { IS_MOCK_MODE } from '@/config/data'
import { createClient } from '@/database/client'
import { Button } from '@/shared/components/ui/button'
import { Slider } from '@/shared/components/ui/slider'
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Maximize2, Loader2, AlertCircle } from 'lucide-react'
import type { ExtendedCaptionStyle, CaptionAnimationType } from '@/shared/types/style'
import type { CaptionStyle } from '@/shared/types'

// Caption Overlay Component with extended styling support
interface CaptionOverlayProps {
  captionPhrase: {
    words: { text: string; isCurrent: boolean; style: ExtendedCaptionStyle | null }[]
    fullText: string
    phraseStyle: ExtendedCaptionStyle | null
  }
  defaultStyle: CaptionStyle
  globalStyle: ExtendedCaptionStyle
  getAnimationStyle: (animation: CaptionAnimationType, isCurrent: boolean) => React.CSSProperties
  containerRef: React.RefObject<HTMLDivElement | null>
  onPositionChange?: (offsetX: number, offsetY: number) => void
  onSizeChange?: (fontSize: number, paddingX?: number, paddingY?: number) => void
}

function CaptionOverlay({ captionPhrase, defaultStyle, globalStyle, getAnimationStyle, containerRef, onPositionChange, onSizeChange }: CaptionOverlayProps) {
  // Use phrase style if available, otherwise fall back to global extended style
  const activeStyle = captionPhrase.phraseStyle || globalStyle

  // Default padding values
  const defaultPaddingX = 20
  const defaultPaddingY = 12

  // Interaction state
  const [isHovered, setIsHovered] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [isResizing, setIsResizing] = useState(false)
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 })
  const [currentFontSize, setCurrentFontSize] = useState(activeStyle.fontSize)
  const [currentPaddingX, setCurrentPaddingX] = useState(activeStyle.paddingX ?? defaultPaddingX)
  const [currentPaddingY, setCurrentPaddingY] = useState(activeStyle.paddingY ?? defaultPaddingY)
  const captionRef = useRef<HTMLDivElement>(null)
  const dragStartPos = useRef({ x: 0, y: 0 })
  const initialOffset = useRef({ x: 0, y: 0 })
  const initialFontSize = useRef(activeStyle.fontSize)
  const initialPadding = useRef({ x: defaultPaddingX, y: defaultPaddingY })
  const resizeHandle = useRef<string | null>(null)

  // Sync values with style changes
  useEffect(() => {
    setCurrentFontSize(activeStyle.fontSize)
    setCurrentPaddingX(activeStyle.paddingX ?? defaultPaddingX)
    setCurrentPaddingY(activeStyle.paddingY ?? defaultPaddingY)
  }, [activeStyle.fontSize, activeStyle.paddingX, activeStyle.paddingY])

  // Get custom offset from style or use defaults based on position
  const getDefaultOffset = () => {
    const position = activeStyle.position || 'bottom'
    let y = 0.88 // bottom default
    if (position === 'top') y = 0.1
    else if (position === 'center') y = 0.5
    return { x: 0.5, y }
  }

  const customOffset = {
    x: activeStyle.customOffsetX ?? getDefaultOffset().x,
    y: activeStyle.customOffsetY ?? getDefaultOffset().y,
  }

  // Compute position based on custom offset or fall back to position preset
  const hasCustomPosition = activeStyle.customOffsetX !== undefined || activeStyle.customOffsetY !== undefined
  const positionStyle: React.CSSProperties = hasCustomPosition || isDragging
    ? {
        left: `${((isDragging ? dragOffset.x : customOffset.x)) * 100}%`,
        top: `${((isDragging ? dragOffset.y : customOffset.y)) * 100}%`,
        transform: 'translate(-50%, -50%)',
      }
    : (() => {
        const position = activeStyle.position || defaultStyle.position || 'bottom'
        return {
          bottom: position === 'bottom' ? '12%' : undefined,
          top: position === 'top' ? '10%' : position === 'center' ? '50%' : undefined,
          transform: position === 'center' ? 'translateY(-50%)' : undefined,
          left: '50%',
          ...(position !== 'center' && { transform: 'translateX(-50%)' }),
        }
      })()

  // Handle drag start
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (!containerRef.current || !captionRef.current) return
    // Don't start drag if clicking on resize handle
    if ((e.target as HTMLElement).dataset.resize) return
    e.preventDefault()
    e.stopPropagation()

    const containerRect = containerRef.current.getBoundingClientRect()
    const captionRect = captionRef.current.getBoundingClientRect()

    // Calculate current center position as percentage
    const centerX = (captionRect.left + captionRect.width / 2 - containerRect.left) / containerRect.width
    const centerY = (captionRect.top + captionRect.height / 2 - containerRect.top) / containerRect.height

    dragStartPos.current = { x: e.clientX, y: e.clientY }
    initialOffset.current = { x: centerX, y: centerY }
    setDragOffset({ x: centerX, y: centerY })
    setIsDragging(true)
  }, [containerRef])

  // Handle resize start
  const handleResizeStart = useCallback((e: React.MouseEvent, handle: string) => {
    e.preventDefault()
    e.stopPropagation()
    dragStartPos.current = { x: e.clientX, y: e.clientY }
    initialFontSize.current = currentFontSize
    initialPadding.current = { x: currentPaddingX, y: currentPaddingY }
    resizeHandle.current = handle
    setIsResizing(true)
  }, [currentFontSize, currentPaddingX, currentPaddingY])

  // Get cursor for resize handle
  const getResizeCursor = (handle: string): string => {
    if (handle === 'n' || handle === 's') return 'ns-resize'
    if (handle === 'e' || handle === 'w') return 'ew-resize'
    if (handle === 'nw' || handle === 'se') return 'nwse-resize'
    return 'nesw-resize'
  }

  // Handle drag/resize move
  useEffect(() => {
    if (!isDragging && !isResizing) return
    if (!containerRef.current) return

    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        const containerRect = containerRef.current!.getBoundingClientRect()
        const deltaX = (e.clientX - dragStartPos.current.x) / containerRect.width
        const deltaY = (e.clientY - dragStartPos.current.y) / containerRect.height

        // Clamp to container bounds (with some padding)
        const newX = Math.max(0.1, Math.min(0.9, initialOffset.current.x + deltaX))
        const newY = Math.max(0.05, Math.min(0.95, initialOffset.current.y + deltaY))

        setDragOffset({ x: newX, y: newY })
      } else if (isResizing) {
        const deltaX = e.clientX - dragStartPos.current.x
        const deltaY = e.clientY - dragStartPos.current.y
        const handle = resizeHandle.current

        // Corner handles: scale font size
        if (handle === 'nw' || handle === 'ne' || handle === 'sw' || handle === 'se') {
          let delta = 0
          if (handle === 'se' || handle === 'ne') {
            delta = (deltaX - deltaY) / 2
          } else {
            delta = (-deltaX + deltaY) / 2
          }
          const newSize = Math.max(12, Math.min(72, initialFontSize.current + delta * 0.3))
          setCurrentFontSize(Math.round(newSize))
        }
        // Edge handles: adjust padding
        else if (handle === 'e' || handle === 'w') {
          // Horizontal edges adjust horizontal padding
          const delta = handle === 'e' ? deltaX : -deltaX
          const newPaddingX = Math.max(8, Math.min(80, initialPadding.current.x + delta * 0.5))
          setCurrentPaddingX(Math.round(newPaddingX))
        }
        else if (handle === 'n' || handle === 's') {
          // Vertical edges adjust vertical padding
          const delta = handle === 's' ? deltaY : -deltaY
          const newPaddingY = Math.max(4, Math.min(40, initialPadding.current.y + delta * 0.5))
          setCurrentPaddingY(Math.round(newPaddingY))
        }
      }
    }

    const handleMouseUp = () => {
      if (isDragging) {
        setIsDragging(false)
        if (onPositionChange) {
          onPositionChange(dragOffset.x, dragOffset.y)
        }
      }
      if (isResizing) {
        setIsResizing(false)
        const handle = resizeHandle.current
        const isCorner = handle === 'nw' || handle === 'ne' || handle === 'sw' || handle === 'se'
        const fontSizeChanged = currentFontSize !== activeStyle.fontSize
        const paddingChanged = currentPaddingX !== (activeStyle.paddingX ?? defaultPaddingX) ||
                               currentPaddingY !== (activeStyle.paddingY ?? defaultPaddingY)

        if (onSizeChange && (fontSizeChanged || paddingChanged)) {
          onSizeChange(
            isCorner ? currentFontSize : activeStyle.fontSize,
            currentPaddingX,
            currentPaddingY
          )
        }
      }
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isDragging, isResizing, containerRef, onPositionChange, onSizeChange, dragOffset, currentFontSize, currentPaddingX, currentPaddingY, activeStyle.fontSize, activeStyle.paddingX, activeStyle.paddingY])

  const isInteracting = isDragging || isResizing
  const showControls = isHovered || isInteracting

  // Compute text shadow from extended style
  const getTextShadow = (style: ExtendedCaptionStyle): string => {
    const shadows: string[] = []
    
    // Add stroke effect using text-shadow technique (for broader browser support)
    if (style.strokeColor && style.strokeWidth > 0) {
      const sw = style.strokeWidth
      // Create stroke effect with multiple shadows
      shadows.push(
        `${sw}px 0 0 ${style.strokeColor}`,
        `${-sw}px 0 0 ${style.strokeColor}`,
        `0 ${sw}px 0 ${style.strokeColor}`,
        `0 ${-sw}px 0 ${style.strokeColor}`,
        `${sw}px ${sw}px 0 ${style.strokeColor}`,
        `${-sw}px ${sw}px 0 ${style.strokeColor}`,
        `${sw}px ${-sw}px 0 ${style.strokeColor}`,
        `${-sw}px ${-sw}px 0 ${style.strokeColor}`
      )
    }
    
    // Add drop shadow
    if (style.shadow) {
      shadows.push(
        `${style.shadow.offsetX}px ${style.shadow.offsetY}px ${style.shadow.blur}px ${style.shadow.color}`
      )
    }
    
    return shadows.length > 0 ? shadows.join(', ') : '0 2px 8px rgba(0,0,0,0.9)'
  }

  // Get background color
  const backgroundColor = activeStyle.backgroundColor !== 'transparent'
    ? activeStyle.backgroundColor
    : 'rgba(0, 0, 0, 0.75)'

  return (
    <div
      ref={captionRef}
      className="absolute flex justify-center"
      style={{
        ...positionStyle,
        cursor: isDragging ? 'grabbing' : isResizing ? getResizeCursor(resizeHandle.current || '') : 'move',
        userSelect: 'none',
        zIndex: isInteracting ? 100 : 50,
      }}
      onMouseDown={handleMouseDown}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => !isInteracting && setIsHovered(false)}
    >
      {/* Selection border */}
      <div
        className="absolute -inset-2 rounded-lg pointer-events-none transition-opacity duration-150"
        style={{
          opacity: showControls ? 1 : 0,
          border: '2px dashed rgba(59, 130, 246, 0.8)',
          backgroundColor: isInteracting ? 'rgba(59, 130, 246, 0.05)' : 'transparent',
        }}
      />

      {/* Resize handles */}
      {showControls && (
        <>
          {/* Corner handles - for font size */}
          {['nw', 'ne', 'sw', 'se'].map((corner) => (
            <div
              key={corner}
              data-resize={corner}
              className="absolute w-3 h-3 bg-white border-2 border-blue-500 rounded-sm pointer-events-auto z-10"
              style={{
                cursor: getResizeCursor(corner),
                top: corner.includes('n') ? -8 : undefined,
                bottom: corner.includes('s') ? -8 : undefined,
                left: corner.includes('w') ? -8 : undefined,
                right: corner.includes('e') ? -8 : undefined,
              }}
              onMouseDown={(e) => handleResizeStart(e, corner)}
            />
          ))}
          {/* Edge handles - for width/height (padding) */}
          {/* Top edge */}
          <div
            data-resize="n"
            className="absolute h-2 bg-white border-2 border-blue-500 rounded-sm pointer-events-auto z-10"
            style={{
              cursor: 'ns-resize',
              top: -8,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 24,
            }}
            onMouseDown={(e) => handleResizeStart(e, 'n')}
          />
          {/* Bottom edge */}
          <div
            data-resize="s"
            className="absolute h-2 bg-white border-2 border-blue-500 rounded-sm pointer-events-auto z-10"
            style={{
              cursor: 'ns-resize',
              bottom: -8,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 24,
            }}
            onMouseDown={(e) => handleResizeStart(e, 's')}
          />
          {/* Left edge */}
          <div
            data-resize="w"
            className="absolute w-2 bg-white border-2 border-blue-500 rounded-sm pointer-events-auto z-10"
            style={{
              cursor: 'ew-resize',
              left: -8,
              top: '50%',
              transform: 'translateY(-50%)',
              height: 24,
            }}
            onMouseDown={(e) => handleResizeStart(e, 'w')}
          />
          {/* Right edge */}
          <div
            data-resize="e"
            className="absolute w-2 bg-white border-2 border-blue-500 rounded-sm pointer-events-auto z-10"
            style={{
              cursor: 'ew-resize',
              right: -8,
              top: '50%',
              transform: 'translateY(-50%)',
              height: 24,
            }}
            onMouseDown={(e) => handleResizeStart(e, 'e')}
          />
        </>
      )}

      {/* Size indicator while resizing */}
      {isResizing && (
        <div
          className="absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-1 bg-blue-500 text-white text-xs rounded whitespace-nowrap"
        >
          {resizeHandle.current === 'n' || resizeHandle.current === 's'
            ? `H: ${currentPaddingY}px`
            : resizeHandle.current === 'e' || resizeHandle.current === 'w'
            ? `W: ${currentPaddingX}px`
            : `${currentFontSize}px`}
        </div>
      )}

      <div
        className="rounded-xl"
        style={{
          fontFamily: activeStyle.fontFamily,
          fontSize: isResizing ? currentFontSize : activeStyle.fontSize,
          fontWeight: activeStyle.fontWeight as number,
          backgroundColor,
          letterSpacing: activeStyle.letterSpacing || 0,
          textTransform: activeStyle.textTransform || 'none',
          paddingLeft: currentPaddingX,
          paddingRight: currentPaddingX,
          paddingTop: currentPaddingY,
          paddingBottom: currentPaddingY,
          transition: isInteracting ? 'none' : 'all 0.15s ease-out',
          boxShadow: isInteracting ? '0 4px 20px rgba(0,0,0,0.3)' : undefined,
        }}
      >
        {captionPhrase.words.map((word, idx) => {
          const wordStyle = word.style || activeStyle
          const animation = wordStyle.animation || 'highlight'
          const animationStyles = getAnimationStyle(animation, word.isCurrent)
          
          // Determine color based on animation type and current state
          let wordColor = wordStyle.color
          if (animation === 'highlight' && word.isCurrent && wordStyle.highlightColor) {
            wordColor = wordStyle.highlightColor
          }

          return (
            <span
              key={idx}
              style={{
                color: word.isCurrent && animation === 'highlight'
                  ? wordStyle.highlightColor || '#3b82f6'
                  : wordColor,
                fontWeight: word.isCurrent ? Math.min((wordStyle.fontWeight as number) + 100, 900) : wordStyle.fontWeight as number,
                textShadow: getTextShadow(wordStyle),
                letterSpacing: wordStyle.letterSpacing,
                textTransform: wordStyle.textTransform,
                transition: 'color 0.1s, font-weight 0.1s, transform 0.2s',
                display: 'inline-block',
                marginRight: idx < captionPhrase.words.length - 1 ? '0.3em' : 0,
                ...animationStyles,
              }}
            >
              {word.text}
            </span>
          )
        })}
      </div>

      {/* CSS animations for captions */}
      <style jsx>{`
        @keyframes caption-pop {
          0% { transform: scale(0.8); opacity: 0.5; }
          50% { transform: scale(1.1); }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes caption-bounce {
          0% { transform: translateY(10px); opacity: 0.5; }
          50% { transform: translateY(-5px); }
          70% { transform: translateY(2px); }
          100% { transform: translateY(0); opacity: 1; }
        }
        @keyframes caption-slide {
          0% { transform: translateX(-20px); opacity: 0; }
          100% { transform: translateX(0); opacity: 1; }
        }
        @keyframes caption-fade {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        @keyframes caption-typewriter {
          0% { opacity: 0; transform: scale(0.9) translateY(2px); }
          60% { opacity: 1; transform: scale(1.02) translateY(-1px); }
          100% { opacity: 1; transform: scale(1) translateY(0); }
        }
      `}</style>
    </div>
  )
}

export function Preview() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const preloadedClipUrlsRef = useRef<Map<string, string>>(new Map())
  const createdPreloadUrlsRef = useRef<Set<string>>(new Set())
  const videoContainerRef = useRef<HTMLDivElement>(null)

  const {
    clips,
    segments,
    playheadPosition,
    setPlayheadPosition,
    isPlaying,
    setIsPlaying,
    getClipAtTime,
    getElementAtTime,
    getTotalDuration,
    getEditedDuration,
    getEditedTimeFromRaw,
    getRawTimeFromEdited,
    captionStyle,
    elements,
    globalCaptionStyle,
    updateSegment,
    setVideoReady,
  } = useEditorStore()

  const [isMuted, setIsMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [clipUrls, setClipUrls] = useState<Map<string, string>>(new Map())
  const [preloadVersion, setPreloadVersion] = useState(0)
  const [isVideoLoading, setIsVideoLoading] = useState(false)
  const [videoError, setVideoError] = useState<string | null>(null)

  // B-roll overlay state
  const brollVideoRef = useRef<HTMLVideoElement>(null)
  const [brollOpacity, setBrollOpacity] = useState(0)
  const [isBrollLoading, setIsBrollLoading] = useState(false)

  // Signal video ready immediately if no clips
  useEffect(() => {
    if (clips.length === 0) {
      setVideoReady(true)
    }
  }, [clips.length, setVideoReady])

  const totalDuration = getTotalDuration()
  const editedDuration = getEditedDuration()
  const editedPlayheadPosition = getEditedTimeFromRaw(playheadPosition)
  const currentElement = getElementAtTime(playheadPosition)
  
  // Get non-deleted word elements only (for captions)
  const activeWordElements = useMemo(() => {
    return elements.filter(el => el.type === 'word' && !el.isDeleted)
  }, [elements])

  // Get caption style from segments for a given element (like B-roll)
  const getStyleForElement = useCallback((elementId: string): ExtendedCaptionStyle | null => {
    const element = elements.find(e => e.id === elementId)
    if (!element) return null

    // Find caption segments that cover this element's time range
    const captionSegments = segments.filter(s => s.type === 'caption' && s.properties.captionStyle)
    for (const caption of captionSegments) {
      if (element.start_ms < caption.end_ms && element.end_ms > caption.start_ms) {
        return caption.properties.captionStyle as ExtendedCaptionStyle
      }
    }
    return null
  }, [segments, elements])

  // Check if current playhead position is within a caption segment
  const currentCaptionSegment = useMemo(() => {
    return segments
      .filter(s => s.type === 'caption' && s.properties.captionStyle)
      .find(s => playheadPosition >= s.start_ms && playheadPosition < s.end_ms) || null
  }, [segments, playheadPosition])

  // Handle caption position change (drag)
  const handleCaptionPositionChange = useCallback((offsetX: number, offsetY: number) => {
    if (!currentCaptionSegment) return

    const currentStyle = currentCaptionSegment.properties.captionStyle as ExtendedCaptionStyle
    updateSegment(currentCaptionSegment.id, {
      properties: {
        ...currentCaptionSegment.properties,
        captionStyle: {
          ...currentStyle,
          customOffsetX: offsetX,
          customOffsetY: offsetY,
        },
      },
    })
  }, [currentCaptionSegment, updateSegment])

  // Handle caption size change (resize)
  const handleCaptionSizeChange = useCallback((fontSize: number, paddingX?: number, paddingY?: number) => {
    if (!currentCaptionSegment) return

    const currentStyle = currentCaptionSegment.properties.captionStyle as ExtendedCaptionStyle
    updateSegment(currentCaptionSegment.id, {
      properties: {
        ...currentCaptionSegment.properties,
        captionStyle: {
          ...currentStyle,
          fontSize,
          ...(paddingX !== undefined && { paddingX }),
          ...(paddingY !== undefined && { paddingY }),
        },
      },
    })
  }, [currentCaptionSegment, updateSegment])

  // Get animation class for caption
  const getAnimationStyle = useCallback((animation: CaptionAnimationType, isCurrent: boolean): React.CSSProperties => {
    if (!isCurrent) return {}
    
    switch (animation) {
      case 'pop':
        return {
          animation: 'caption-pop 0.3s ease-out',
          transform: 'scale(1)',
        }
      case 'bounce':
        return {
          animation: 'caption-bounce 0.5s ease-out',
        }
      case 'slide':
        return {
          animation: 'caption-slide 0.3s ease-out',
        }
      case 'fade':
        return {
          animation: 'caption-fade 0.2s ease-out',
        }
      case 'typewriter':
        return {
          animation: 'caption-typewriter 0.15s ease-out',
        }
      default:
        return {}
    }
  }, [])

  // Pre-compute active time segments from clip durations minus deleted ranges.
  const activeSegments = useMemo(() => {
    const segments: Array<{ startMs: number; endMs: number; clipId: string }> = []
    if (clips.length === 0) return segments

    let clipOffset = 0
    for (const clipData of clips) {
      const clipDuration = clipData.clip.duration_ms || 0
      const clipStart = clipOffset
      const clipEnd = clipOffset + clipDuration

      if (clipDuration <= 0) {
        clipOffset += clipDuration
        continue
      }

      const deletedRanges = elements
        .filter(el => el.clipId === clipData.clip.id && el.isDeleted)
        .map(el => ({
          startMs: Math.max(el.start_ms, clipStart),
          endMs: Math.min(el.end_ms, clipEnd),
        }))
        .filter(range => range.endMs > range.startMs)
        .sort((a, b) => a.startMs - b.startMs)

      const mergedDeleted: Array<{ startMs: number; endMs: number }> = []
      const MERGE_GAP_MS = 10

      for (const range of deletedRanges) {
        const last = mergedDeleted[mergedDeleted.length - 1]
        if (!last) {
          mergedDeleted.push({ ...range })
          continue
        }
        if (range.startMs <= last.endMs + MERGE_GAP_MS) {
          last.endMs = Math.max(last.endMs, range.endMs)
        } else {
          mergedDeleted.push({ ...range })
        }
      }

      let cursor = clipStart
      for (const range of mergedDeleted) {
        if (range.startMs > cursor) {
          segments.push({
            startMs: cursor,
            endMs: range.startMs,
            clipId: clipData.clip.id,
          })
        }
        cursor = Math.max(cursor, range.endMs)
      }

      if (cursor < clipEnd) {
        segments.push({
          startMs: cursor,
          endMs: clipEnd,
          clipId: clipData.clip.id,
        })
      }

      clipOffset += clipDuration
    }

    return segments
  }, [clips, elements])

  // Get current B-roll segment at playhead position
  const currentBrollSegment = useMemo(() => {
    return segments
      .filter(s => s.type === 'broll' && s.properties.brollUrl)
      .find(s => playheadPosition >= s.start_ms && playheadPosition < s.end_ms) || null
  }, [segments, playheadPosition])

  // Find which active segment contains a given time
  const getActiveSegmentAt = useCallback((ms: number) => {
    return activeSegments.find(seg => ms >= seg.startMs && ms < seg.endMs)
  }, [activeSegments])

  // Find the next active segment after a given time
  const getNextActiveSegment = useCallback((fromMs: number) => {
    return activeSegments.find(seg => seg.startMs >= fromMs)
  }, [activeSegments])

  // Check if a time position is in a deleted segment
  const isTimeDeleted = useCallback((ms: number): boolean => {
    return !getActiveSegmentAt(ms)
  }, [getActiveSegmentAt])

  // Ensure playhead stays at a valid (non-deleted) position when content is deleted
  // Only check when not playing (during playback, handleTimeUpdate handles this)
  useEffect(() => {
    if (isPlaying || activeSegments.length === 0) return

    // If current playhead position is in a deleted segment, move to nearest active
    const currentSegment = getActiveSegmentAt(playheadPosition)
    if (!currentSegment) {
      const nextSegment = getNextActiveSegment(playheadPosition)
      if (nextSegment) {
        setPlayheadPosition(nextSegment.startMs)
      } else {
        // No segment after, go to first active segment
        setPlayheadPosition(activeSegments[0].startMs)
      }
    }
  // Only depend on activeSegments changing - not playheadPosition to avoid loops
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSegments])

  // Get caption phrase (current word + surrounding context) - only non-deleted words
  const captionPhrase = useMemo(() => {
    if (!currentElement || currentElement.type !== 'word' || activeWordElements.length === 0) return null

    const currentIndex = activeWordElements.findIndex(
      w => w.start_ms === currentElement.start_ms && w.end_ms === currentElement.end_ms
    )
    if (currentIndex === -1) return null

    // Get 2 words before and 2 words after for context (only non-deleted)
    const CONTEXT_WORDS = 2
    const startIdx = Math.max(0, currentIndex - CONTEXT_WORDS)
    const endIdx = Math.min(activeWordElements.length - 1, currentIndex + CONTEXT_WORDS)

    const phraseWords = activeWordElements.slice(startIdx, endIdx + 1)
    const currentWordInPhrase = currentIndex - startIdx

    // Get style override for the phrase (check if any word has a caption style annotation)
    let phraseStyle: ExtendedCaptionStyle | null = null
    for (const word of phraseWords) {
      const wordStyle = getStyleForElement(word.id)
      if (wordStyle) {
        phraseStyle = wordStyle
        break
      }
    }

    return {
      words: phraseWords.map((w, i) => ({
        text: w.text,
        isCurrent: i === currentWordInPhrase,
        style: getStyleForElement(w.id),
      })),
      fullText: phraseWords.map(w => w.text).join(' '),
      phraseStyle,
    }
  }, [currentElement, activeWordElements, getStyleForElement])

  // Compute current clip info based on playhead position
  const currentClipInfo = useMemo(() => {
    const clipAtTime = getClipAtTime(playheadPosition)
    if (!clipAtTime) return null

    const preloadedUrl = preloadedClipUrlsRef.current.get(clipAtTime.clip.id)
    const url = preloadedUrl || clipUrls.get(clipAtTime.clip.id)
    if (!url) return null

    // Calculate offset within clip
    let offset = 0
    for (const c of clips) {
      if (c.clip.id === clipAtTime.clip.id) break
      offset += c.clip.duration_ms || 0
    }

    return {
      id: clipAtTime.clip.id,
      url,
      offset,
    }
  }, [playheadPosition, clips, clipUrls, getClipAtTime, preloadVersion])

  const preloadClipUrl = useCallback(async (clipId: string, url: string, fileSize?: number | null) => {
    if (!url || url.startsWith('blob:') || url.startsWith('data:')) return
    if (preloadedClipUrlsRef.current.has(clipId)) return

    const MAX_PRELOAD_BYTES = 200 * 1024 * 1024
    if (fileSize != null && fileSize > MAX_PRELOAD_BYTES) return

    try {
      const response = await fetch(url)
      if (!response.ok) return
      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)

      preloadedClipUrlsRef.current.set(clipId, objectUrl)
      createdPreloadUrlsRef.current.add(objectUrl)

      const MAX_PRELOADED_CLIPS = 6
      while (preloadedClipUrlsRef.current.size > MAX_PRELOADED_CLIPS) {
        let removed = false
        for (const [oldestClipId, oldestUrl] of preloadedClipUrlsRef.current.entries()) {
          if (oldestClipId === currentClipInfo?.id) {
            continue
          }
          preloadedClipUrlsRef.current.delete(oldestClipId)
          if (createdPreloadUrlsRef.current.delete(oldestUrl)) {
            URL.revokeObjectURL(oldestUrl)
          }
          removed = true
          break
        }
        if (!removed) break
      }

      setPreloadVersion((version) => version + 1)
    } catch (error) {
      console.warn('[Preview] Failed to preload clip', clipId, error)
    }
  }, [currentClipInfo?.id])

  // Load clip URLs - prioritize local Object URLs for instant playback
  useEffect(() => {
    if (clips.length === 0) return

    // Mock mode - use local file URLs (Object URLs stored in file_path)
    if (IS_MOCK_MODE) {
      const urls = new Map<string, string>()
      for (const clipData of clips) {
        if (clipData.clip.file_path) {
          urls.set(clipData.clip.id, clipData.clip.file_path)
        }
      }
      setClipUrls(urls)
      return
    }

    // Real mode - prioritize localUrl (Object URL) for instant playback
    // Fall back to signed URLs for clips loaded from database
    const loadClipUrls = async () => {
      const supabase = createClient()
      const urls = new Map<string, string>()

      for (const clipData of clips) {
        // Use local Object URL if available (newly uploaded clips)
        if (clipData.localUrl) {
          urls.set(clipData.clip.id, clipData.localUrl)
        } else {
          // Use signed URL for secure access (works even if bucket is private)
          const { data, error } = await supabase.storage
            .from('videos')
            .createSignedUrl(clipData.clip.file_path, 3600) // 1 hour expiry

          if (error) {
            console.error('[Preview] Failed to create signed URL:', error)
            // Fall back to public URL as last resort
            const { data: publicData } = supabase.storage
              .from('videos')
              .getPublicUrl(clipData.clip.file_path)
            if (publicData?.publicUrl) {
              urls.set(clipData.clip.id, publicData.publicUrl)
            }
          } else if (data?.signedUrl) {
            urls.set(clipData.clip.id, data.signedUrl)
          }
        }
      }

      setClipUrls(urls)
    }

    loadClipUrls()
  }, [clips])

  // Preload the next clip for smoother cuts and scrubbing.
  useEffect(() => {
    if (!currentClipInfo) return

    const nextSegment = getNextActiveSegment(Math.min(playheadPosition + 1, totalDuration))
    if (!nextSegment) return

    const nextClip = getClipAtTime(nextSegment.startMs)
    if (!nextClip || nextClip.clip.id === currentClipInfo.id) return

    const nextUrl = clipUrls.get(nextClip.clip.id)
    if (!nextUrl) return

    preloadClipUrl(nextClip.clip.id, nextUrl, nextClip.clip.file_size)
  }, [
    playheadPosition,
    totalDuration,
    currentClipInfo,
    clipUrls,
    getNextActiveSegment,
    getClipAtTime,
    preloadClipUrl,
  ])

  // Preload the current clip to keep within-clip cuts responsive.
  useEffect(() => {
    if (!currentClipInfo) return

    const clipData = clips.find((c) => c.clip.id === currentClipInfo.id)
    const url = clipUrls.get(currentClipInfo.id)
    if (!clipData || !url) return

    preloadClipUrl(currentClipInfo.id, url, clipData.clip.file_size)
  }, [clips, clipUrls, currentClipInfo, preloadClipUrl])

  // Sync video time with playhead
  useEffect(() => {
    if (!videoRef.current || !currentClipInfo) return

    const clipTime = (playheadPosition - currentClipInfo.offset) / 1000
    const video = videoRef.current

    if (Math.abs(video.currentTime - clipTime) > 0.1) {
      video.currentTime = Math.max(0, clipTime)
    }
  }, [playheadPosition, currentClipInfo])

  // Handle playback
  useEffect(() => {
    if (!videoRef.current) return

    if (isPlaying) {
      videoRef.current.play().catch(console.error)
    } else {
      videoRef.current.pause()
    }
  }, [isPlaying, currentClipInfo?.url])

  // Sync B-roll video with playhead
  useEffect(() => {
    if (!brollVideoRef.current || !currentBrollSegment) return

    const brollTime = (playheadPosition - currentBrollSegment.start_ms) / 1000
    const brollVideo = brollVideoRef.current

    // Seek if drift exceeds threshold
    if (Math.abs(brollVideo.currentTime - brollTime) > 0.15) {
      brollVideo.currentTime = Math.max(0, brollTime)
    }
  }, [playheadPosition, currentBrollSegment])

  // Control B-roll playback and visibility
  useEffect(() => {
    const brollVideo = brollVideoRef.current
    if (!brollVideo) return

    if (currentBrollSegment) {
      // Fade in and play
      setBrollOpacity(1)
      if (isPlaying) {
        brollVideo.play().catch(console.error)
      } else {
        brollVideo.pause()
      }
    } else {
      // Fade out
      setBrollOpacity(0)
      brollVideo.pause()
    }
  }, [isPlaying, currentBrollSegment])

  // Update playhead from video time - skip deleted segments smoothly
  const handleTimeUpdate = useCallback(() => {
    if (!videoRef.current || !isPlaying || !currentClipInfo) return

    const videoTime = videoRef.current.currentTime * 1000
    const globalTime = currentClipInfo.offset + videoTime

    // Check if we've reached the end of all content
    if (activeSegments.length === 0) {
      setIsPlaying(false)
      setPlayheadPosition(0)
      return
    }

    const lastSegment = activeSegments[activeSegments.length - 1]
    if (globalTime >= lastSegment.endMs) {
      setIsPlaying(false)
      setPlayheadPosition(activeSegments[0].startMs) // Reset to start of first active segment
      return
    }

    const activeSegmentAtTime = getActiveSegmentAt(globalTime)
    if (activeSegmentAtTime && globalTime >= activeSegmentAtTime.startMs && globalTime < activeSegmentAtTime.endMs) {
      // Still in active segment, just update playhead
      setPlayheadPosition(globalTime)
      return
    }

    // We've left the current segment - find the next one
    const nextSegment = getNextActiveSegment(globalTime)
    
    if (nextSegment) {
      // Jump to the next active segment
      setPlayheadPosition(nextSegment.startMs)
      
      // Seek video to the correct position in the next segment's clip
      const nextClip = getClipAtTime(nextSegment.startMs)
      if (nextClip && videoRef.current) {
        let newOffset = 0
        for (const c of clips) {
          if (c.clip.id === nextClip.clip.id) break
          newOffset += c.clip.duration_ms || 0
        }
        const newVideoTime = (nextSegment.startMs - newOffset) / 1000
        
        // Only seek if we need to jump to a different position
        if (Math.abs(videoRef.current.currentTime - newVideoTime) > 0.1) {
          videoRef.current.currentTime = newVideoTime
        }
      }
    } else {
      // No more active content
      setIsPlaying(false)
      setPlayheadPosition(activeSegments[0]?.startMs ?? 0)
    }
  }, [isPlaying, currentClipInfo, activeSegments, getActiveSegmentAt, getNextActiveSegment, getClipAtTime, clips, setIsPlaying, setPlayheadPosition])

  // Handle clip ended
  const handleEnded = useCallback(() => {
    if (!currentClipInfo) return

    // Find next clip
    const currentIndex = clips.findIndex(c => c.clip.id === currentClipInfo.id)
    if (currentIndex < clips.length - 1) {
      // Move to next clip
      let nextOffset = 0
      for (let i = 0; i <= currentIndex; i++) {
        nextOffset += clips[i].clip.duration_ms || 0
      }
      setPlayheadPosition(nextOffset)
    } else {
      // End of all clips
      setIsPlaying(false)
      setPlayheadPosition(0)
    }
  }, [clips, currentClipInfo, setIsPlaying, setPlayheadPosition])

  const formatTime = (ms: number) => {
    const seconds = Math.floor(ms / 1000)
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const handlePlayPause = () => {
    // If starting playback and current position is deleted, jump to first active segment
    if (!isPlaying && activeSegments.length > 0) {
      const currentSegment = getActiveSegmentAt(playheadPosition)
      if (!currentSegment) {
        // Current position is deleted, find nearest active segment
        const nextSegment = getNextActiveSegment(playheadPosition)
        if (nextSegment) {
          setPlayheadPosition(nextSegment.startMs)
        } else {
          // No segment after current position, go to first segment
          setPlayheadPosition(activeSegments[0].startMs)
        }
      }
    }
    setIsPlaying(!isPlaying)
  }

  const handleSeek = (value: number[]) => {
    // Slider value is in edited time, convert to raw time
    const editedTime = value[0]
    const rawTime = getRawTimeFromEdited(editedTime)
    setPlayheadPosition(rawTime)
  }

  const handleSkipBack = () => {
    if (activeSegments.length === 0) return
    
    // Find the segment we're currently in or the previous one
    const currentSegmentIndex = activeSegments.findIndex(
      seg => playheadPosition >= seg.startMs && playheadPosition < seg.endMs
    )
    
    let targetTime: number
    
    if (currentSegmentIndex > 0) {
      // If we're more than 2 seconds into current segment, go to its start
      // Otherwise go to previous segment
      const currentSeg = activeSegments[currentSegmentIndex]
      if (playheadPosition - currentSeg.startMs > 2000) {
        targetTime = currentSeg.startMs
      } else {
        targetTime = activeSegments[currentSegmentIndex - 1].startMs
      }
    } else if (currentSegmentIndex === 0) {
      // At first segment, go to its start
      targetTime = activeSegments[0].startMs
    } else {
      // Not in any segment, find the previous one
      const prevSegment = [...activeSegments]
        .reverse()
        .find(seg => seg.endMs <= playheadPosition)
      targetTime = prevSegment?.startMs ?? activeSegments[0].startMs
    }
    
    setPlayheadPosition(targetTime)
  }

  const handleSkipForward = () => {
    if (activeSegments.length === 0) return
    
    // Find the segment we're currently in
    const currentSegmentIndex = activeSegments.findIndex(
      seg => playheadPosition >= seg.startMs && playheadPosition < seg.endMs
    )
    
    let targetTime: number
    
    if (currentSegmentIndex >= 0 && currentSegmentIndex < activeSegments.length - 1) {
      // Go to next segment
      targetTime = activeSegments[currentSegmentIndex + 1].startMs
    } else if (currentSegmentIndex === activeSegments.length - 1) {
      // At last segment, go to its end (will stop playback)
      targetTime = activeSegments[currentSegmentIndex].endMs - 100
    } else {
      // Not in any segment, find the next one
      const nextSegment = getNextActiveSegment(playheadPosition)
      targetTime = nextSegment?.startMs ?? activeSegments[activeSegments.length - 1].startMs
    }
    
    setPlayheadPosition(targetTime)
  }

  const handleVolumeChange = (value: number[]) => {
    const newVolume = value[0]
    setVolume(newVolume)
    setIsMuted(newVolume === 0)
    if (videoRef.current) {
      videoRef.current.volume = newVolume
    }
  }

  const toggleMute = () => {
    if (videoRef.current) {
      if (isMuted) {
        videoRef.current.volume = volume || 1
        setIsMuted(false)
      } else {
        videoRef.current.volume = 0
        setIsMuted(true)
      }
    }
  }

  const handleFullscreen = () => {
    if (containerRef.current) {
      if (document.fullscreenElement) {
        document.exitFullscreen()
      } else {
        containerRef.current.requestFullscreen()
      }
    }
  }

  const hasClips = clips.length > 0

  useEffect(() => {
    return () => {
      for (const url of preloadedClipUrlsRef.current.values()) {
        if (createdPreloadUrlsRef.current.has(url)) {
          URL.revokeObjectURL(url)
        }
      }
      preloadedClipUrlsRef.current.clear()
      createdPreloadUrlsRef.current.clear()
    }
  }, [])

  return (
    <div className="h-full flex flex-col border-l bg-background" ref={containerRef}>
      {/* Video container */}
      <div ref={videoContainerRef} className="flex-1 relative flex items-center justify-center bg-black/95 overflow-hidden rounded-lg m-2 shadow-inner">
        {hasClips && currentClipInfo?.url ? (
          <>
            <video
              ref={videoRef}
              src={currentClipInfo.url}
              className="max-h-full max-w-full object-contain"
              onTimeUpdate={handleTimeUpdate}
              onEnded={handleEnded}
              onLoadStart={() => {
                setIsVideoLoading(true)
                setVideoError(null)
              }}
              onCanPlay={() => {
                setIsVideoLoading(false)
                setVideoReady(true)
              }}
              onError={(e) => {
                setIsVideoLoading(false)
                const video = e.currentTarget
                const clipName = getClipAtTime(playheadPosition)?.clip.file_name || 'Unknown'
                const isMovFile = clipName.toLowerCase().endsWith('.mov')
                const errorMessage = video.error?.message || 'Failed to decode media'
                const userMessage = isMovFile 
                  ? `Cannot play "${clipName}" - MOV files uploaded before conversion fix need to be re-uploaded`
                  : errorMessage
                setVideoError(userMessage)
                console.error('[Preview] Video error:', errorMessage, { clipName, isMovFile }, video.error)
              }}
              playsInline
              muted={isMuted}
              preload="auto"
            />

            {/* B-roll overlay */}
            {currentBrollSegment?.properties.brollUrl && (
              <video
                ref={brollVideoRef}
                src={currentBrollSegment.properties.brollUrl}
                className="absolute inset-0 w-full h-full object-contain transition-opacity duration-300 pointer-events-none"
                style={{ opacity: brollOpacity }}
                muted
                playsInline
                preload="auto"
                onLoadStart={() => setIsBrollLoading(true)}
                onCanPlay={() => setIsBrollLoading(false)}
                onError={(e) => {
                  setIsBrollLoading(false)
                  console.error('[Preview] B-roll error:', e)
                }}
              />
            )}

            {/* B-roll loading indicator */}
            {isBrollLoading && currentBrollSegment && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/30 pointer-events-none">
                <Loader2 className="h-6 w-6 animate-spin text-white" />
              </div>
            )}

            {/* Loading indicator */}
            {isVideoLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                <Loader2 className="h-8 w-8 animate-spin text-white" />
              </div>
            )}

            {/* Error message */}
            {videoError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-white p-4">
                <AlertCircle className="h-8 w-8 mb-2 text-red-400" />
                <p className="text-sm font-medium">Failed to load video</p>
                <p className="text-xs text-gray-400 mt-1 max-w-[280px] text-center">{videoError}</p>
                {videoError.includes('re-uploaded') && (
                  <p className="text-xs text-blue-400 mt-2 max-w-[280px] text-center">
                    Delete this clip in the Media tab and upload it again
                  </p>
                )}
              </div>
            )}

            {/* Caption overlay - only shows for segments with explicit caption styles */}
            {currentCaptionSegment && captionPhrase && (
              <CaptionOverlay
                captionPhrase={captionPhrase}
                defaultStyle={captionStyle}
                globalStyle={currentCaptionSegment.properties.captionStyle as ExtendedCaptionStyle}
                getAnimationStyle={getAnimationStyle}
                containerRef={videoContainerRef}
                onPositionChange={handleCaptionPositionChange}
                onSizeChange={handleCaptionSizeChange}
              />
            )}
          </>
        ) : (
          <div className="text-muted-foreground text-center p-8">
            <p className="text-lg mb-2">No preview available</p>
            <p className="text-sm opacity-70">Upload clips to preview your video</p>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="p-4 bg-background/95 backdrop-blur border-t space-y-3">
        {/* Progress bar */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground tabular-nums w-12 font-mono">
            {formatTime(editedPlayheadPosition)}
          </span>
          <Slider
            value={[editedPlayheadPosition]}
            max={editedDuration || 100}
            step={100}
            onValueChange={handleSeek}
            disabled={!hasClips}
            className="flex-1"
          />
          <span className="text-xs text-muted-foreground tabular-nums w-12 text-right font-mono">
            {formatTime(editedDuration)}
          </span>
        </div>

        {/* Playback controls */}
        <div className="flex items-center justify-between">
          {/* Left controls - playback */}
          <div className="flex items-center gap-0.5 bg-muted/30 rounded-lg p-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleSkipBack}
              disabled={!hasClips}
              className="h-8 w-8 hover:bg-muted"
            >
              <SkipBack className="h-4 w-4" />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={handlePlayPause}
              disabled={!hasClips}
              className="h-10 w-10 hover:bg-muted"
            >
              {isPlaying ? (
                <Pause className="h-5 w-5" />
              ) : (
                <Play className="h-5 w-5 ml-0.5" />
              )}
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={handleSkipForward}
              disabled={!hasClips}
              className="h-8 w-8 hover:bg-muted"
            >
              <SkipForward className="h-4 w-4" />
            </Button>
          </div>

          {/* Right controls - volume and fullscreen */}
          <div className="flex items-center gap-1 bg-muted/30 rounded-lg p-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleMute}
              className="h-8 w-8 hover:bg-muted"
            >
              {isMuted ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </Button>
            <div className="w-20 px-2">
              <Slider
                value={[isMuted ? 0 : volume]}
                max={1}
                step={0.1}
                onValueChange={handleVolumeChange}
              />
            </div>
            <div className="w-px h-4 bg-border" />
            <Button
              variant="ghost"
              size="icon"
              onClick={handleFullscreen}
              className="h-8 w-8 hover:bg-muted"
            >
              <Maximize2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
