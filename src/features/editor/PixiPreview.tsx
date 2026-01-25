'use client'

/**
 * PIXI.js-based Video Preview Component
 *
 * Uses the OmniClip-derived rendering engine for real-time preview.
 * This component wraps the PIXI compositor with React and syncs with the editor store.
 */

import { useRef, useEffect, useCallback, useMemo, useState } from 'react'
import { useEditorStore } from '@/shared/stores/editorStore'
import { usePreviewEngine } from '@/lib/rendering'
import { IS_MOCK_MODE } from '@/config/data'
import { createClient } from '@/database/client'
import { Button } from '@/shared/components/ui/button'
import { Slider } from '@/shared/components/ui/slider'
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize2,
  Loader2,
} from 'lucide-react'
import type { ExtendedCaptionStyle, CaptionAnimationType, TitleOverlayStyle, TitleTextLayer } from '@/shared/types/style'
import type { CaptionStyle } from '@/shared/types'

// ============================================================================
// GOOGLE FONTS DYNAMIC LOADING (shared with Preview.tsx)
// ============================================================================

const loadedFonts = new Set<string>()

const FONT_WEIGHTS_MAP: Record<string, number[]> = {
  'bebas neue': [400],
  'anton': [400],
  'bangers': [400],
  'permanent marker': [400],
  'inter': [100, 200, 300, 400, 500, 600, 700, 800, 900],
  'montserrat': [100, 200, 300, 400, 500, 600, 700, 800, 900],
  'poppins': [100, 200, 300, 400, 500, 600, 700, 800, 900],
  'oswald': [200, 300, 400, 500, 600, 700],
  'playfair display': [400, 500, 600, 700, 800, 900],
  'roboto': [100, 300, 400, 500, 700, 900],
}

function loadGoogleFont(fontFamily: string, weights?: number[]): void {
  if (loadedFonts.has(fontFamily)) return
  const systemFonts = ['system-ui', 'sans-serif', 'serif', 'monospace', 'Arial', 'Helvetica']
  if (systemFonts.some(sf => fontFamily.toLowerCase().includes(sf.toLowerCase()))) return

  const cleanFamily = fontFamily.split(',')[0].trim()
  if (loadedFonts.has(cleanFamily)) return

  loadedFonts.add(fontFamily)
  loadedFonts.add(cleanFamily)

  const fontKey = cleanFamily.toLowerCase()
  const weightsToLoad = weights || FONT_WEIGHTS_MAP[fontKey] || [400, 500, 600, 700, 800, 900]
  const encodedFamily = encodeURIComponent(cleanFamily)
  const weightString = weightsToLoad.join(';')
  const url = `https://fonts.googleapis.com/css2?family=${encodedFamily}:wght@${weightString}&display=swap`

  const existingLink = document.querySelector(`link[href*="${encodeURIComponent(cleanFamily)}"]`)
  if (existingLink) return

  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = url
  link.crossOrigin = 'anonymous'
  document.head.appendChild(link)
}

// ============================================================================
// CAPTION OVERLAY COMPONENT (DOM-based for precision)
// ============================================================================

interface CaptionOverlayProps {
  captionPhrase: {
    words: { text: string; isCurrent: boolean; style: ExtendedCaptionStyle | null }[]
    fullText: string
    phraseStyle: ExtendedCaptionStyle | null
  }
  globalStyle: ExtendedCaptionStyle
  containerRef: React.RefObject<HTMLDivElement | null>
}

function CaptionOverlay({ captionPhrase, globalStyle, containerRef }: CaptionOverlayProps) {
  const activeStyle = captionPhrase.phraseStyle || globalStyle

  const getScaledFontSize = useCallback(() => {
    const containerHeight = containerRef.current?.getBoundingClientRect().height || 360
    const sourceHeight = activeStyle.sourceVideoHeight || 720

    if (activeStyle.precision?.font?.heightPixels && sourceHeight > 0) {
      const scaleFactor = containerHeight / sourceHeight
      return activeStyle.precision.font.heightPixels * scaleFactor
    }

    if (activeStyle.fontSizePercent && activeStyle.fontSizePercent > 0) {
      return containerHeight * activeStyle.fontSizePercent / 100
    }

    const scaleFactor = containerHeight / sourceHeight
    return activeStyle.fontSize * scaleFactor
  }, [activeStyle, containerRef])

  const getPositionOffset = () => {
    if (activeStyle.precision?.positionPercent) {
      return {
        x: activeStyle.precision.positionPercent.x / 100,
        y: activeStyle.precision.positionPercent.y / 100,
      }
    }

    if (activeStyle.customOffsetX !== undefined || activeStyle.customOffsetY !== undefined) {
      return {
        x: activeStyle.customOffsetX ?? 0.5,
        y: activeStyle.customOffsetY ?? 0.85,
      }
    }

    const position = activeStyle.position || 'bottom'
    switch (position) {
      case 'top': return { x: 0.5, y: 0.12 }
      case 'center': return { x: 0.5, y: 0.5 }
      case 'bottom':
      default: return { x: 0.5, y: 0.85 }
    }
  }

  const customOffset = getPositionOffset()
  const scaledFontSize = getScaledFontSize()

  const getTextShadow = (style: ExtendedCaptionStyle): string => {
    const shadows: string[] = []
    const strokeWidth = style.precision?.stroke?.widthPixels ?? style.strokeWidth
    const strokeColor = style.precision?.stroke?.color ?? style.strokeColor

    if (strokeColor && strokeWidth > 0) {
      const containerHeight = containerRef.current?.getBoundingClientRect().height || 360
      const sourceHeight = style.sourceVideoHeight || 720
      const scaleFactor = containerHeight / sourceHeight
      const sw = strokeWidth * scaleFactor

      shadows.push(
        `${sw}px 0 0 ${strokeColor}`,
        `${-sw}px 0 0 ${strokeColor}`,
        `0 ${sw}px 0 ${strokeColor}`,
        `0 ${-sw}px 0 ${strokeColor}`,
        `${sw}px ${sw}px 0 ${strokeColor}`,
        `${-sw}px ${sw}px 0 ${strokeColor}`,
        `${sw}px ${-sw}px 0 ${strokeColor}`,
        `${-sw}px ${-sw}px 0 ${strokeColor}`
      )
    }

    if (shadows.length === 0) {
      return '1px 1px 2px rgba(0,0,0,0.5), -1px -1px 2px rgba(0,0,0,0.3)'
    }

    return shadows.join(', ')
  }

  const rawBg = activeStyle.backgroundColor
  const isTransparentBackground = !rawBg ||
    rawBg === 'transparent' ||
    rawBg === 'none' ||
    rawBg === ''
  const backgroundColor = isTransparentBackground ? 'transparent' : rawBg

  return (
    <div
      className="absolute flex justify-center pointer-events-none"
      style={{
        left: `${customOffset.x * 100}%`,
        top: `${customOffset.y * 100}%`,
        transform: 'translate(-50%, -50%)',
        zIndex: 50,
      }}
    >
      <div
        className={backgroundColor !== 'transparent' ? 'rounded-xl' : ''}
        style={{
          fontFamily: activeStyle.fontFamily,
          fontSize: scaledFontSize,
          fontWeight: activeStyle.fontWeight as number,
          fontStyle: activeStyle.precision?.font?.style || activeStyle.fontStyle || 'normal',
          backgroundColor: backgroundColor !== 'transparent' ? backgroundColor : undefined,
          letterSpacing: activeStyle.letterSpacing || 0,
          lineHeight: activeStyle.precision?.font?.lineHeightMultiplier || activeStyle.lineHeight || 1.2,
          textAlign: 'center',
          textTransform: activeStyle.textTransform || 'none',
          paddingLeft: backgroundColor !== 'transparent' ? 20 : 0,
          paddingRight: backgroundColor !== 'transparent' ? 20 : 0,
          paddingTop: backgroundColor !== 'transparent' ? 12 : 0,
          paddingBottom: backgroundColor !== 'transparent' ? 12 : 0,
        }}
      >
        {captionPhrase.words.map((word, idx) => {
          const wordStyle = word.style || activeStyle
          const animation = wordStyle.animation || 'none'

          let wordColor = wordStyle.precision?.colors?.primary || wordStyle.color || '#ffffff'
          const hasHighlightColor = wordStyle.highlightColor && wordStyle.highlightColor !== 'null'
          const shouldHighlight = animation === 'highlight' && word.isCurrent && hasHighlightColor
          if (shouldHighlight && wordStyle.highlightColor) {
            wordColor = wordStyle.highlightColor
          }

          return (
            <span
              key={idx}
              style={{
                color: wordColor,
                fontWeight: (animation === 'highlight' || animation === 'pop') && word.isCurrent
                  ? Math.min((wordStyle.fontWeight as number) + 100, 1000)
                  : wordStyle.fontWeight as number,
                textShadow: getTextShadow(wordStyle),
                letterSpacing: wordStyle.letterSpacing,
                textTransform: wordStyle.textTransform,
                transition: animation !== 'none' ? 'color 0.1s, font-weight 0.1s, transform 0.2s' : undefined,
                display: 'inline-block',
                marginRight: idx < captionPhrase.words.length - 1 ? '0.3em' : 0,
                fontSize: scaledFontSize,
              }}
            >
              {word.text}
            </span>
          )
        })}
      </div>
    </div>
  )
}

// ============================================================================
// TITLE OVERLAY COMPONENT
// ============================================================================

interface TitleOverlayProps {
  titleOverlay: TitleOverlayStyle
  containerRef: React.RefObject<HTMLDivElement | null>
}

function TitleOverlay({ titleOverlay, containerRef }: TitleOverlayProps) {
  const getPositionStyle = (): React.CSSProperties => {
    const position = titleOverlay.position || 'top'
    const customX = titleOverlay.customOffsetX
    const customY = titleOverlay.customOffsetY

    if (customX !== undefined || customY !== undefined) {
      return {
        left: `${(customX ?? 0.5) * 100}%`,
        top: `${(customY ?? (position === 'top' ? 0.15 : position === 'bottom' ? 0.85 : 0.5)) * 100}%`,
        transform: 'translate(-50%, -50%)',
      }
    }

    return {
      left: '50%',
      transform: 'translateX(-50%)',
      top: position === 'top' ? '15%' : position === 'center' ? '50%' : undefined,
      bottom: position === 'bottom' ? '15%' : undefined,
    }
  }

  const getTextShadow = (layer: TitleTextLayer): string => {
    const shadows: string[] = []

    if (layer.strokeColor && layer.strokeWidth > 0) {
      const sw = layer.strokeWidth
      shadows.push(
        `${sw}px 0 0 ${layer.strokeColor}`,
        `${-sw}px 0 0 ${layer.strokeColor}`,
        `0 ${sw}px 0 ${layer.strokeColor}`,
        `0 ${-sw}px 0 ${layer.strokeColor}`,
        `${sw}px ${sw}px 0 ${layer.strokeColor}`,
        `${-sw}px ${sw}px 0 ${layer.strokeColor}`,
        `${sw}px ${-sw}px 0 ${layer.strokeColor}`,
        `${-sw}px ${-sw}px 0 ${layer.strokeColor}`
      )
    }

    if (layer.shadow) {
      shadows.push(
        `${layer.shadow.offsetX}px ${layer.shadow.offsetY}px ${layer.shadow.blur}px ${layer.shadow.color}`
      )
    }

    if (shadows.length === 0) {
      return '1px 1px 2px rgba(0,0,0,0.5), -1px -1px 2px rgba(0,0,0,0.3)'
    }

    return shadows.join(', ')
  }

  if (titleOverlay.layers.length === 0) return null

  const showBackground = titleOverlay.backgroundColor &&
    titleOverlay.backgroundColor !== 'transparent' &&
    titleOverlay.backgroundColor !== 'none'

  return (
    <div
      className="absolute flex flex-col items-center text-center pointer-events-none"
      style={{
        ...getPositionStyle(),
        backgroundColor: showBackground ? titleOverlay.backgroundColor : 'transparent',
        padding: `${titleOverlay.paddingY}px ${titleOverlay.paddingX}px`,
        borderRadius: showBackground ? 8 : 0,
        zIndex: 50,
      }}
    >
      {titleOverlay.layers.map((layer, index) => (
        <div
          key={index}
          style={{
            fontFamily: layer.fontFamily,
            fontSize: layer.fontSize,
            fontWeight: layer.fontWeight as number,
            fontStyle: layer.fontStyle || 'normal',
            color: layer.color,
            letterSpacing: layer.letterSpacing,
            textTransform: layer.textTransform,
            textAlign: 'center',
            textShadow: getTextShadow(layer),
            lineHeight: layer.lineHeight,
            marginTop: index > 0 ? -4 : 0,
          }}
        >
          {layer.text}
        </div>
      ))}
    </div>
  )
}

// ============================================================================
// MAIN PIXI PREVIEW COMPONENT
// ============================================================================

interface PixiPreviewProps {
  width?: number
  height?: number
}

export function PixiPreview({ width = 1920, height = 1080 }: PixiPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasContainerRef = useRef<HTMLDivElement>(null)

  const [isMuted, setIsMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [isLoading, setIsLoading] = useState(true)
  const [containerSize, setContainerSize] = useState({ width: 640, height: 360 })
  const [clipUrls, setClipUrls] = useState<Map<string, string>>(new Map())

  const {
    clips,
    segments,
    elements,
    playheadPosition,
    setPlayheadPosition,
    isPlaying,
    setIsPlaying,
    getElementAtTime,
    getEditedDuration,
    getEditedTimeFromRaw,
    getRawTimeFromEdited,
    project,
  } = useEditorStore()

  // Initialize preview engine
  const {
    containerRef: pixiContainerRef,
    state: previewState,
    seek,
    play,
    pause,
    toggle,
    update,
    isReady,
    timecode,
  } = usePreviewEngine({
    width: containerSize.width,
    height: containerSize.height,
    fps: 30,
    backgroundColor: 0x000000,
    enabled: true,
  })

  // Track container size for responsive canvas
  useEffect(() => {
    if (!canvasContainerRef.current) return

    let resizeTimeout: NodeJS.Timeout | null = null

    const observer = new ResizeObserver((entries) => {
      // Debounce rapid resize events
      if (resizeTimeout) clearTimeout(resizeTimeout)

      resizeTimeout = setTimeout(() => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect
          // Only update if size is reasonable (prevents collapsed state)
          if (width >= 100 && height >= 50) {
            // Calculate canvas size maintaining 16:9 aspect ratio within container
            const aspectRatio = 16 / 9
            let canvasWidth = width
            let canvasHeight = width / aspectRatio

            if (canvasHeight > height) {
              canvasHeight = height
              canvasWidth = height * aspectRatio
            }

            console.log('[PixiPreview] ResizeObserver: container', width, 'x', height, '→ canvas', Math.floor(canvasWidth), 'x', Math.floor(canvasHeight))
            setContainerSize({ width: Math.floor(canvasWidth), height: Math.floor(canvasHeight) })
          }
        }
      }, 50) // 50ms debounce
    })

    observer.observe(canvasContainerRef.current)
    return () => {
      if (resizeTimeout) clearTimeout(resizeTimeout)
      observer.disconnect()
    }
  }, [])

  // Load clip URLs - prioritize local Object URLs for instant playback
  useEffect(() => {
    console.log('[PixiPreview] URL resolution effect triggered, clips:', clips.length, 'IS_MOCK_MODE:', IS_MOCK_MODE)

    // Cancellation flag to ignore stale async operations (React strict mode causes double renders)
    let cancelled = false

    if (clips.length === 0) {
      setClipUrls(new Map())
      return
    }

    // Mock mode - use local file URLs (Object URLs stored in file_path)
    if (IS_MOCK_MODE) {
      const urls = new Map<string, string>()
      for (const clipData of clips) {
        if (clipData.clip.file_path) {
          urls.set(clipData.clip.id, clipData.clip.file_path)
        }
      }
      console.log('[PixiPreview] Mock mode URLs:', Array.from(urls.entries()))
      setClipUrls(urls)
      return
    }

    // Real mode - prioritize localUrl (Object URL) for instant playback
    // Fall back to signed URLs for clips loaded from database
    const loadClipUrls = async () => {
      console.log('[PixiPreview] Starting URL resolution for', clips.length, 'clips (parallel)')
      const supabase = createClient()
      const urls = new Map<string, string>()

      // Process all clips in parallel for faster loading
      const resolveClipUrl = async (clipData: typeof clips[0]): Promise<[string, string] | null> => {
        try {
          // Use local Object URL if available (newly uploaded clips)
          if (clipData.localUrl) {
            console.log('[PixiPreview] Using localUrl for clip:', clipData.clip.id)
            return [clipData.clip.id, clipData.localUrl]
          } else if (clipData.clip.file_path) {
            // Use signed URL for secure access (works even if bucket is private)
            const { data, error } = await supabase.storage
              .from('videos')
              .createSignedUrl(clipData.clip.file_path, 3600) // 1 hour expiry

            if (error) {
              console.error('[PixiPreview] Failed to create signed URL:', clipData.clip.id, error)
              // Fall back to public URL as last resort
              const { data: publicData } = supabase.storage
                .from('videos')
                .getPublicUrl(clipData.clip.file_path)
              if (publicData?.publicUrl) {
                return [clipData.clip.id, publicData.publicUrl]
              }
            } else if (data?.signedUrl) {
              console.log('[PixiPreview] Got signed URL for clip:', clipData.clip.id)
              return [clipData.clip.id, data.signedUrl]
            }
          } else {
            console.warn('[PixiPreview] Clip has no localUrl or file_path:', clipData.clip.id)
          }
        } catch (err) {
          console.error('[PixiPreview] Error processing clip URL:', clipData.clip.id, err)
        }
        return null
      }

      // Resolve all URLs in parallel
      const results = await Promise.all(clips.map(resolveClipUrl))

      // Check cancellation after all requests complete
      if (cancelled) {
        console.log('[PixiPreview] URL resolution cancelled, not updating state')
        return
      }

      // Populate the map from results
      for (const result of results) {
        if (result) {
          urls.set(result[0], result[1])
        }
      }

      console.log('[PixiPreview] URL resolution complete, resolved:', urls.size, '/', clips.length, 'URLs')
      setClipUrls(urls)
    }

    loadClipUrls().catch((err) => {
      if (!cancelled) {
        console.error('[PixiPreview] URL resolution failed:', err)
        setClipUrls(new Map()) // Set empty map to unblock loading state
      }
    })

    // Cleanup: cancel any in-flight URL resolution
    return () => {
      console.log('[PixiPreview] URL resolution effect cleanup, cancelling')
      cancelled = true
    }
  }, [clips])

  // Create clips with resolved URLs for the engine
  const clipsWithUrls = useMemo(() => {
    return clips.map((clipData) => ({
      ...clipData,
      localUrl: clipUrls.get(clipData.clip.id) || clipData.localUrl,
    }))
  }, [clips, clipUrls])

  // Update rendering engine when editor state changes OR when container resizes
  useEffect(() => {
    console.log('[PixiPreview] Update effect triggered:', {
      clips: clips.length,
      isReady,
      clipUrls: clipUrls.size,
      containerSize,
    })

    // No clips to load - not loading
    if (clips.length === 0) {
      console.log('[PixiPreview] No clips, setting isLoading=false')
      setIsLoading(false)
      return
    }

    // Engine not ready yet - still initializing
    if (!isReady) {
      console.log('[PixiPreview] Engine not ready, showing loading')
      setIsLoading(true)
      return
    }

    // Wait for URLs to be resolved - show loading
    if (clipUrls.size === 0) {
      console.log('[PixiPreview] URLs not resolved yet, showing loading')
      setIsLoading(true)
      return
    }

    // Wait for reasonable container size (avoid tiny initial dimensions)
    if (containerSize.width < 100 || containerSize.height < 50) {
      console.log('[PixiPreview] Waiting for container resize, current:', containerSize, 'showing loading')
      setIsLoading(true)
      return
    }

    const updateEngine = async () => {
      setIsLoading(true)
      try {
        console.log('[PixiPreview] Updating engine with', clipsWithUrls.length, 'clips, containerSize:', containerSize)
        console.log('[PixiPreview] Clip URLs:', Array.from(clipUrls.entries()))
        // Pass dimensions explicitly to ensure correct scaling
        await update(clipsWithUrls, elements, segments, {
          width: containerSize.width,
          height: containerSize.height,
        })
        console.log('[PixiPreview] Engine update complete')
      } catch (err) {
        console.error('[PixiPreview] Failed to update engine:', err)
      } finally {
        console.log('[PixiPreview] Setting isLoading=false')
        setIsLoading(false)
      }
    }

    updateEngine()
  }, [isReady, clipsWithUrls, clipUrls, clips.length, elements, segments, update, containerSize])

  // Sync playhead position with engine
  useEffect(() => {
    if (!isReady) return

    // Only seek if there's a significant difference
    if (Math.abs(timecode - playheadPosition) > 100) {
      seek(playheadPosition)
    }
  }, [isReady, playheadPosition, timecode, seek])

  // Sync engine timecode back to store
  useEffect(() => {
    if (!isReady || !previewState.isPlaying) return

    // Update store playhead from engine during playback
    // Use 16ms (~60fps) for smooth caption transitions
    const interval = setInterval(() => {
      setPlayheadPosition(timecode)
    }, 16) // ~60fps updates for smooth caption transitions

    return () => clearInterval(interval)
  }, [isReady, previewState.isPlaying, timecode, setPlayheadPosition])

  // Handle play/pause sync
  useEffect(() => {
    if (!isReady) return

    if (isPlaying && !previewState.isPlaying) {
      play()
    } else if (!isPlaying && previewState.isPlaying) {
      pause()
    }
  }, [isReady, isPlaying, previewState.isPlaying, play, pause])

  // Get project settings for overlays
  const { appliedTitleOverlay } = useMemo(() => {
    const settings = project?.settings as {
      titleOverlay?: TitleOverlayStyle
    } | null
    return {
      appliedTitleOverlay: settings?.titleOverlay || null,
    }
  }, [project?.settings])

  // Get current caption segment
  const currentCaptionSegment = useMemo(() => {
    return segments
      .filter(s => s.type === 'caption' && s.properties.captionStyle)
      .find(s => playheadPosition >= s.start_ms && playheadPosition < s.end_ms) || null
  }, [segments, playheadPosition])

  // Get active word elements for captions, sorted by start time
  const activeWordElements = useMemo(() => {
    return elements
      .filter(el => el.type === 'word' && !el.isDeleted)
      .sort((a, b) => a.start_ms - b.start_ms)
  }, [elements])

  // Get current element
  const currentElement = getElementAtTime(playheadPosition)

  // Build caption phrase
  const captionPhrase = useMemo(() => {
    if (activeWordElements.length === 0 || !currentCaptionSegment) return null

    // Filter words to only those within the current caption segment's time range
    const segmentWords = activeWordElements.filter(w =>
      w.start_ms >= currentCaptionSegment.start_ms && w.start_ms < currentCaptionSegment.end_ms
    )

    if (segmentWords.length === 0) return null

    // Find the current word based on playhead position
    // Show a word from when it starts until the NEXT word starts (not when current word ends)
    // This ensures short words like "i" and "the" aren't skipped during playback
    let currentIndex = -1

    for (let i = 0; i < segmentWords.length; i++) {
      const word = segmentWords[i]
      const nextWord = segmentWords[i + 1]

      // Word's display range: from its start until the next word starts
      // For the last word in segment, use segment end time
      const displayEnd = nextWord ? nextWord.start_ms : currentCaptionSegment.end_ms

      if (playheadPosition >= word.start_ms && playheadPosition < displayEnd) {
        currentIndex = i
        break
      }
    }

    // If playhead is past all segment words but still in segment, show the last word
    if (currentIndex === -1 && segmentWords.length > 0) {
      const lastWord = segmentWords[segmentWords.length - 1]
      if (playheadPosition >= lastWord.start_ms && playheadPosition < currentCaptionSegment.end_ms) {
        currentIndex = segmentWords.length - 1
      }
    }

    if (currentIndex === -1) return null

    const CONTEXT_WORDS = 2
    const startIdx = Math.max(0, currentIndex - CONTEXT_WORDS)
    const endIdx = Math.min(segmentWords.length - 1, currentIndex + CONTEXT_WORDS)

    const phraseWords = segmentWords.slice(startIdx, endIdx + 1)
    const currentWordInPhrase = currentIndex - startIdx

    return {
      words: phraseWords.map((w, i) => ({
        text: w.text,
        isCurrent: i === currentWordInPhrase,
        style: null as ExtendedCaptionStyle | null,
      })),
      fullText: phraseWords.map(w => w.text).join(' '),
      phraseStyle: null as ExtendedCaptionStyle | null,
    }
  }, [playheadPosition, activeWordElements, currentCaptionSegment])

  // Playback controls
  const editedDuration = getEditedDuration()
  const editedPlayheadPosition = getEditedTimeFromRaw(playheadPosition)

  const formatTime = (ms: number) => {
    const seconds = Math.floor(ms / 1000)
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const handlePlayPause = () => {
    setIsPlaying(!isPlaying)
  }

  const handleSeek = (value: number[]) => {
    const editedTime = value[0]
    const rawTime = getRawTimeFromEdited(editedTime)
    setPlayheadPosition(rawTime)
    seek(rawTime)
  }

  const handleSkipBack = () => {
    const newTime = Math.max(0, playheadPosition - 5000)
    setPlayheadPosition(newTime)
    seek(newTime)
  }

  const handleSkipForward = () => {
    const totalDuration = clips.reduce((sum, c) => sum + (c.clip.duration_ms || 0), 0)
    const newTime = Math.min(totalDuration, playheadPosition + 5000)
    setPlayheadPosition(newTime)
    seek(newTime)
  }

  const handleVolumeChange = (value: number[]) => {
    const newVolume = value[0]
    setVolume(newVolume)
    setIsMuted(newVolume === 0)
  }

  const toggleMute = () => {
    setIsMuted(!isMuted)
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

  // Load fonts
  useEffect(() => {
    const fontsToLoad = new Set<string>()

    if (appliedTitleOverlay?.layers) {
      for (const layer of appliedTitleOverlay.layers) {
        if (layer.fontFamily) {
          fontsToLoad.add(layer.fontFamily)
        }
      }
    }

    for (const segment of segments) {
      if (segment.type === 'caption' && segment.properties.captionStyle) {
        const style = segment.properties.captionStyle as ExtendedCaptionStyle
        if (style.fontFamily) {
          fontsToLoad.add(style.fontFamily)
        }
      }
    }

    fontsToLoad.forEach(font => loadGoogleFont(font))
  }, [appliedTitleOverlay, segments])

  return (
    <div className="h-full flex flex-col border-l bg-background" ref={containerRef}>
      {/* Video container */}
      <div
        ref={canvasContainerRef}
        className="flex-1 relative flex items-center justify-center bg-black/95 overflow-hidden rounded-lg m-2 shadow-inner"
      >
        {hasClips ? (
          <>
            {/* PIXI Canvas Container - HIDDEN until loading complete to prevent black frame flash */}
            <div
              ref={pixiContainerRef}
              className="absolute inset-0"
              style={{
                opacity: isLoading ? 0 : 1,
                transition: 'opacity 0.15s ease-in-out'
              }}
            />

            {/* Loading indicator - fully opaque to hide the black canvas underneath */}
            {isLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black pointer-events-none">
                <Loader2 className="h-8 w-8 animate-spin text-white" />
              </div>
            )}

            {/* Title overlay - DOM layer on top of PIXI */}
            {appliedTitleOverlay && appliedTitleOverlay.layers.length > 0 && (
              <TitleOverlay
                titleOverlay={appliedTitleOverlay}
                containerRef={canvasContainerRef}
              />
            )}

            {/* Caption overlay - DOM layer for precision */}
            {!appliedTitleOverlay && currentCaptionSegment && captionPhrase && (
              <CaptionOverlay
                captionPhrase={captionPhrase}
                globalStyle={currentCaptionSegment.properties.captionStyle as ExtendedCaptionStyle}
                containerRef={canvasContainerRef}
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
