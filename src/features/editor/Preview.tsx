'use client'

import { useRef, useEffect, useLayoutEffect, useState, useCallback, useMemo } from 'react'
import { useEditorStore } from '@/shared/stores/editorStore'
import { IS_MOCK_MODE } from '@/config/data'
import { createClient } from '@/database/client'
import { Button } from '@/shared/components/ui/button'
import { Slider } from '@/shared/components/ui/slider'
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Maximize2, Loader2, AlertCircle } from 'lucide-react'
import type { ExtendedCaptionStyle, CaptionAnimationType, TitleOverlayStyle, TitleTextLayer } from '@/shared/types/style'
import type { CaptionStyle, ClipTransition } from '@/shared/types'
// Note: TransitionCanvas (WebGL) removed in favor of simpler CSS-based transitions
// import { TransitionCanvas } from './TransitionCanvas'

// ============================================================================
// CSS TRANSITION OVERLAY - Simple, guaranteed-to-work transition effect
// ============================================================================

interface CSSTransitionOverlayProps {
  transition: ClipTransition
  progress: number // 0 to 1
}

/**
 * Simple CSS-based transition overlay that doesn't depend on WebGL.
 * This provides a visual transition effect that works in all browsers.
 */
function CSSTransitionOverlay({ transition, progress }: CSSTransitionOverlayProps) {
  // Calculate opacity based on transition type and progress
  const getOverlayStyle = (): React.CSSProperties => {
    switch (transition.type) {
      case 'fade':
        // Cross-dissolve: fade through semi-transparent overlay
        // Progress 0-0.5: fade in, 0.5-1: fade out
        const fadeOpacity = progress < 0.5 
          ? progress * 2 * 0.4 // Max 40% opacity at midpoint
          : (1 - progress) * 2 * 0.4
        return {
          backgroundColor: 'rgba(0, 0, 0, 0.3)',
          opacity: fadeOpacity,
        }
      
      case 'fadeBlack':
        // Fade to black: fade in to black, then fade out
        const blackOpacity = progress < 0.5 
          ? progress * 2 // 0 to 1 in first half
          : (1 - progress) * 2 // 1 to 0 in second half
        return {
          backgroundColor: '#000000',
          opacity: blackOpacity,
        }
      
      case 'fadeWhite':
        // Fade to white: fade in to white, then fade out
        const whiteOpacity = progress < 0.5 
          ? progress * 2 
          : (1 - progress) * 2
        return {
          backgroundColor: '#ffffff',
          opacity: whiteOpacity,
        }
      
      default:
        // Default simple fade
        const defaultOpacity = progress < 0.5 
          ? progress * 2 * 0.3
          : (1 - progress) * 2 * 0.3
        return {
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
          opacity: defaultOpacity,
        }
    }
  }

  const overlayStyle = getOverlayStyle()

  return (
    <div className="absolute inset-0 pointer-events-none z-20">
      {/* Main overlay for transition effect */}
      <div 
        className="absolute inset-0"
        style={overlayStyle}
      />
      
      {/* Debug indicator showing transition is active */}
      <div className="absolute top-2 right-2 bg-purple-600 text-white text-xs px-2 py-1 rounded-full shadow-lg">
        {transition.type === 'fade' ? '↔️ Dissolve' : 
         transition.type === 'fadeBlack' ? '⬛ Fade Black' : 
         transition.type === 'fadeWhite' ? '⬜ Fade White' : 
         `🎬 ${transition.type}`} {Math.round(progress * 100)}%
      </div>
    </div>
  )
}

// ============================================================================
// SAFE VIDEO PLAY HELPER
// ============================================================================

/**
 * Safely plays a video element, ignoring AbortError which is expected
 * when the user scrubs the timeline or navigates away quickly.
 */
function safePlay(video: HTMLVideoElement): Promise<void> {
  return video.play().catch((error) => {
    // AbortError is expected when:
    // - User scrubs timeline before play() resolves
    // - Component unmounts during playback
    // - New seek happens before play completes
    if (error?.name === 'AbortError') {
      return // Silently ignore
    }
    console.error('[Preview] Play error:', error)
  })
}

// ============================================================================
// GOOGLE FONTS DYNAMIC LOADING
// ============================================================================

// Track loaded fonts to avoid duplicate requests
const loadedFonts = new Set<string>()

// Comprehensive weights for different font types
// This ensures we load the correct weights for each font from Google Fonts
const FONT_WEIGHTS_MAP: Record<string, number[]> = {
  // === DISPLAY FONTS (often only have 400) ===
  'bebas neue': [400],
  'anton': [400],
  'bangers': [400],
  'permanent marker': [400],
  'black ops one': [400],
  'titan one': [400],
  'bungee': [400],
  'righteous': [400],
  'archivo black': [400],
  'staatliches': [400],
  'alfa slab one': [400],
  'fjalla one': [400],
  'league gothic': [400],
  'abril fatface': [400],
  'dm serif display': [400],
  'pacifico': [400],
  'satisfy': [400],
  'great vibes': [400],
  'lobster': [400],
  'bowlby one sc': [400],
  'passion one': [400, 700, 900],
  
  // === VARIABLE WEIGHT FONTS ===
  'inter': [100, 200, 300, 400, 500, 600, 700, 800, 900],
  'montserrat': [100, 200, 300, 400, 500, 600, 700, 800, 900],
  'poppins': [100, 200, 300, 400, 500, 600, 700, 800, 900],
  'raleway': [100, 200, 300, 400, 500, 600, 700, 800, 900],
  'work sans': [100, 200, 300, 400, 500, 600, 700, 800, 900],
  'nunito': [200, 300, 400, 500, 600, 700, 800, 900],
  'nunito sans': [200, 300, 400, 500, 600, 700, 800, 900],
  'oswald': [200, 300, 400, 500, 600, 700],
  'playfair display': [400, 500, 600, 700, 800, 900],
  'roboto': [100, 300, 400, 500, 700, 900],
  'roboto condensed': [300, 400, 700],
  'open sans': [300, 400, 500, 600, 700, 800],
  'lato': [100, 300, 400, 700, 900],
  'source sans pro': [200, 300, 400, 600, 700, 900],
  'dm sans': [400, 500, 700],
  'rubik': [300, 400, 500, 600, 700, 800, 900],
  'barlow condensed': [100, 200, 300, 400, 500, 600, 700, 800, 900],
  'merriweather': [300, 400, 700, 900],
  'lora': [400, 500, 600, 700],
  'cinzel': [400, 500, 600, 700, 800, 900],
  'bodoni moda': [400, 500, 600, 700, 800, 900],
  'space grotesk': [300, 400, 500, 600, 700],
  'manrope': [200, 300, 400, 500, 600, 700, 800],
  'plus jakarta sans': [200, 300, 400, 500, 600, 700, 800],
  'quicksand': [300, 400, 500, 600, 700],
  'josefin sans': [100, 200, 300, 400, 500, 600, 700],
  'dancing script': [400, 500, 600, 700],
  'caveat': [400, 500, 600, 700],
  'comfortaa': [300, 400, 500, 600, 700],
  'varela round': [400],
  'mulish': [200, 300, 400, 500, 600, 700, 800, 900],
  'karla': [200, 300, 400, 500, 600, 700, 800],
  'libre baskerville': [400, 700],
  'cormorant garamond': [300, 400, 500, 600, 700],
  'pt serif': [400, 700],
  'source serif pro': [200, 300, 400, 600, 700, 900],
}

/**
 * Load a Google Font dynamically
 * @param fontFamily - The font family name (e.g., "Playfair Display", "Montserrat")
 * @param weights - Array of weights to load (defaults to common weights)
 */
function loadGoogleFont(fontFamily: string, weights?: number[]): void {
  // Skip if already loaded or a system font
  if (loadedFonts.has(fontFamily)) return
  const systemFonts = ['system-ui', 'sans-serif', 'serif', 'monospace', 'Arial', 'Helvetica', 'Times New Roman', 'Impact']
  if (systemFonts.some(sf => fontFamily.toLowerCase().includes(sf.toLowerCase()))) return

  // Clean font family name (remove fallback fonts like ", sans-serif")
  const cleanFamily = fontFamily.split(',')[0].trim()
  if (loadedFonts.has(cleanFamily)) return

  // Mark as loaded (even before load completes to prevent duplicate requests)
  loadedFonts.add(fontFamily)
  loadedFonts.add(cleanFamily)

  // Determine weights to load based on font type
  const fontKey = cleanFamily.toLowerCase()
  const weightsToLoad = weights || FONT_WEIGHTS_MAP[fontKey] || [400, 500, 600, 700, 800, 900]

  // Create the Google Fonts URL
  const encodedFamily = encodeURIComponent(cleanFamily)
  const weightString = weightsToLoad.join(';')
  const url = `https://fonts.googleapis.com/css2?family=${encodedFamily}:wght@${weightString}&display=swap`

  // Check if link already exists
  const existingLink = document.querySelector(`link[href*="${encodeURIComponent(cleanFamily)}"]`)
  if (existingLink) return

  // Create and append the link element
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = url
  link.crossOrigin = 'anonymous'
  document.head.appendChild(link)

  console.log(`[Preview] Loading Google Font: ${cleanFamily}`)
}

/**
 * Hook to load fonts from caption and title overlay styles
 */
function useFontLoader(
  captionStyle: ExtendedCaptionStyle | null,
  titleOverlay: TitleOverlayStyle | null
): void {
  useEffect(() => {
    const fontsToLoad = new Set<string>()

    // Collect fonts from caption style
    if (captionStyle?.fontFamily) {
      fontsToLoad.add(captionStyle.fontFamily)
    }

    // Collect fonts from title overlay layers
    if (titleOverlay?.layers) {
      for (const layer of titleOverlay.layers) {
        if (layer.fontFamily) {
          fontsToLoad.add(layer.fontFamily)
        }
      }
    }

    // Load all fonts
    fontsToLoad.forEach(font => loadGoogleFont(font))
  }, [captionStyle, titleOverlay])
}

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

  // TRUE PRECISION MODE: Scale font size based on container dimensions
  // Uses TRUE precision measurements when available for 1:1 accuracy
  // Clamps to reasonable bounds to prevent text overflow
  const getScaledFontSize = useCallback(() => {
    const containerHeight = containerRef.current?.getBoundingClientRect().height || 360
    const sourceHeight = activeStyle.sourceVideoHeight ||
      activeStyle.precision?.sourceFrame?.height || 720

    // Maximum font size: 12% of container height to ensure text fits
    const maxFontSize = containerHeight * 0.12
    // Minimum font size for readability
    const minFontSize = 12

    let fontSize: number

    // PRIORITY 1: Use TRUE precision font height if available
    if (activeStyle.precision?.font?.heightPixels && sourceHeight > 0) {
      const scaleFactor = containerHeight / sourceHeight
      fontSize = activeStyle.precision.font.heightPixels * scaleFactor
    }
    // PRIORITY 2: Use precision sizePercent if available
    else if (activeStyle.precision?.font?.sizePercent && activeStyle.precision.font.sizePercent > 0) {
      fontSize = containerHeight * activeStyle.precision.font.sizePercent / 100
    }
    // PRIORITY 3: Use fontSizePercent for scaling
    else if (activeStyle.fontSizePercent && activeStyle.fontSizePercent > 0) {
      fontSize = containerHeight * activeStyle.fontSizePercent / 100
    }
    // PRIORITY 4: Scale the extracted fontSize proportionally
    else {
      const scaleFactor = containerHeight / sourceHeight
      fontSize = activeStyle.fontSize * scaleFactor
    }

    // Clamp font size to reasonable bounds
    return Math.max(minFontSize, Math.min(maxFontSize, fontSize))
  }, [activeStyle.fontSize, activeStyle.fontSizePercent, activeStyle.sourceVideoHeight, activeStyle.precision?.font?.heightPixels, activeStyle.precision?.font?.sizePercent, activeStyle.precision?.sourceFrame?.height, containerRef])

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

  // IMPROVED: Use scaled font size based on container
  const scaledFontSize = getScaledFontSize()

  // Auto-fit state: track scale transform to ensure text fits within bounds
  const textContentRef = useRef<HTMLDivElement>(null)
  const [textScale, setTextScale] = useState(1)
  const [measureKey, setMeasureKey] = useState(0)

  // Sync values with style changes
  useEffect(() => {
    setCurrentFontSize(scaledFontSize)
    setCurrentPaddingX(activeStyle.paddingX ?? defaultPaddingX)
    setCurrentPaddingY(activeStyle.paddingY ?? defaultPaddingY)
    // Reset scale and trigger re-measure when font size changes
    setTextScale(1)
    setMeasureKey(k => k + 1)
  }, [scaledFontSize, activeStyle.paddingX, activeStyle.paddingY])

  // Auto-fit: measure text and apply CSS scale transform to fit within container bounds
  // Uses useLayoutEffect to measure before paint, preventing flash of oversized text
  useLayoutEffect(() => {
    if (!textContentRef.current || !containerRef.current) return

    // Small delay to ensure fonts are loaded and rendered
    const measureAndFit = () => {
      if (!textContentRef.current || !containerRef.current) return

      const container = containerRef.current.getBoundingClientRect()
      const textEl = textContentRef.current

      // Reset scale to 1 to get true text width
      textEl.style.transform = 'scale(1)'
      const textRect = textEl.getBoundingClientRect()

      // Max width is 90% of container to leave margin
      const maxWidth = container.width * 0.90
      const padding = 20 // Extra padding for safety

      if (textRect.width > maxWidth - padding) {
        // Calculate scale to fit text within bounds
        const newScale = (maxWidth - padding) / textRect.width
        setTextScale(Math.max(0.3, Math.min(1, newScale))) // Clamp between 0.3 and 1
      } else {
        setTextScale(1)
      }
    }

    // Run immediately and also after a short delay for font loading
    measureAndFit()
    const timer = setTimeout(measureAndFit, 100)

    return () => clearTimeout(timer)
  }, [scaledFontSize, captionPhrase.words, containerRef, measureKey])

  // TRUE PRECISION MODE: Get position offset using EXACT precision data when available
  // Returns position as 0-1 values with anchor information - NO hardcoded fallbacks when precision exists
  const getPositionOffset = () => {
    // Priority 1: Use positionPercent if available (most accurate)
    if (activeStyle.precision?.positionPercent) {
      const anchor = activeStyle.precision.anchor || { x: 'center', y: 'middle' }
      return { 
        x: activeStyle.precision.positionPercent.x / 100,  // Convert 0-100 to 0-1
        y: activeStyle.precision.positionPercent.y / 100,  // Convert 0-100 to 0-1
        anchor,
        hasPrecision: true,
      }
    }
    
    // Priority 2: Use precision bounding box with anchor for pixel-perfect positioning
    if (activeStyle.precision?.boundingBox) {
      // Get actual source dimensions from precision data
      const sourceWidth = activeStyle.sourceVideoWidth || 
        activeStyle.precision?.sourceFrame?.width || 
        1920
      const sourceHeight = activeStyle.sourceVideoHeight || 
        activeStyle.precision?.sourceFrame?.height || 
        1080
      
      const bb = activeStyle.precision.boundingBox
      const anchor = activeStyle.precision.anchor || { x: 'center', y: 'middle' }
      
      // Calculate position based on anchor point
      let x: number
      let y: number
      
      // X position - use sub-pixel data if available
      if (anchor.x === 'left') {
        x = (bb.x + (bb.xSubPixel || 0)) / sourceWidth
      } else if (anchor.x === 'right') {
        x = (bb.x + bb.width + (bb.xSubPixel || 0)) / sourceWidth
      } else {
        x = (bb.x + bb.width / 2 + (bb.xSubPixel || 0)) / sourceWidth
      }
      
      // Y position - use sub-pixel data if available
      if (anchor.y === 'top') {
        y = (bb.y + (bb.ySubPixel || 0)) / sourceHeight
      } else if (anchor.y === 'bottom' || anchor.y === 'baseline') {
        y = (bb.y + bb.height + (bb.ySubPixel || 0)) / sourceHeight
      } else {
        y = (bb.y + bb.height / 2 + (bb.ySubPixel || 0)) / sourceHeight
      }
      
      return { 
        x, 
        y,
        anchor,
        hasPrecision: true,
      }
    }
    
    // Priority 3: Use customOffsetX/customOffsetY if set (from style extraction)
    if (activeStyle.customOffsetX !== undefined || activeStyle.customOffsetY !== undefined) {
      return {
        x: activeStyle.customOffsetX ?? 0.5,
        y: activeStyle.customOffsetY ?? 0.85,
        anchor: { x: 'center' as const, y: 'middle' as const },
        hasPrecision: true,  // Mark as precision since we have extracted values
      }
    }
    
    // Priority 4: Convert position category to offset values (only when NO precision data)
    const position = activeStyle.position || 'bottom'
    switch (position) {
      case 'top':
        return { x: 0.5, y: 0.12, anchor: { x: 'center' as const, y: 'middle' as const }, hasPrecision: false }
      case 'center':
        return { x: 0.5, y: 0.5, anchor: { x: 'center' as const, y: 'middle' as const }, hasPrecision: false }
      case 'bottom':
      default:
        return { x: 0.5, y: 0.85, anchor: { x: 'center' as const, y: 'middle' as const }, hasPrecision: false }
    }
  }

  const rawOffset = getPositionOffset()

  // BOUNDS CLAMPING: Ensure caption stays within visible area after cloning
  // Clamp position to safe bounds (5-95% vertically, 10-90% horizontally)
  const customOffset = {
    ...rawOffset,
    x: Math.max(0.1, Math.min(0.9, rawOffset.x)),
    y: Math.max(0.05, Math.min(0.95, rawOffset.y)),
  }

  // PRECISION MODE: Use anchor-aware positioning for 1:1 accuracy
  // Different anchor points require different CSS transforms
  const getTransformForAnchor = (anchor: { x: 'left' | 'center' | 'right'; y: 'top' | 'middle' | 'bottom' | 'baseline' }) => {
    // Calculate transform based on anchor
    let translateX = '-50%' // default center
    let translateY = '-50%' // default middle
    
    if (anchor.x === 'left') translateX = '0%'
    else if (anchor.x === 'right') translateX = '-100%'
    
    if (anchor.y === 'top') translateY = '0%'
    else if (anchor.y === 'bottom' || anchor.y === 'baseline') translateY = '-100%'
    
    return `translate(${translateX}, ${translateY})`
  }

  // Calculate position style with precision anchor support
  const positionStyle: React.CSSProperties = isDragging
    ? {
        left: `${dragOffset.x * 100}%`,
        top: `${dragOffset.y * 100}%`,
        transform: 'translate(-50%, -50%)',
      }
    : {
        left: `${customOffset.x * 100}%`,
        top: `${customOffset.y * 100}%`,
        transform: customOffset.anchor 
          ? getTransformForAnchor(customOffset.anchor)
          : 'translate(-50%, -50%)',
      }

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

  // PRECISION MODE: Compute text shadow using precision data when available
  // IMPORTANT: Only apply shadows that are explicitly set - no heavy defaults
  const getTextShadow = (style: ExtendedCaptionStyle): string => {
    const shadows: string[] = []
    
    // Use precision stroke data if available
    const strokeWidth = style.precision?.stroke?.widthPixels ?? style.strokeWidth
    const strokeColor = style.precision?.stroke?.color ?? style.strokeColor
    
    // Add stroke effect using text-shadow technique (for broader browser support)
    if (strokeColor && strokeWidth > 0) {
      // Scale stroke width based on container vs source ratio for 1:1 appearance
      const containerHeight = containerRef.current?.getBoundingClientRect().height || 360
      const sourceHeight = style.sourceVideoHeight || 720
      const scaleFactor = containerHeight / sourceHeight
      const scaledStroke = strokeWidth * scaleFactor
      
      const sw = scaledStroke
      // Create stroke effect with multiple shadows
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
    
    // Use precision shadow data if available
    const precisionShadow = style.precision?.shadow
    if (precisionShadow) {
      // Scale shadow values based on container vs source ratio
      const containerHeight = containerRef.current?.getBoundingClientRect().height || 360
      const sourceHeight = style.sourceVideoHeight || 720
      const scaleFactor = containerHeight / sourceHeight
      
      shadows.push(
        `${precisionShadow.offsetXPixels * scaleFactor}px ${precisionShadow.offsetYPixels * scaleFactor}px ${precisionShadow.blurRadiusPixels * scaleFactor}px ${precisionShadow.color}`
      )
    } else if (style.shadow) {
      // Use legacy shadow data
      const containerHeight = containerRef.current?.getBoundingClientRect().height || 360
      const sourceHeight = style.sourceVideoHeight || 720
      const scaleFactor = containerHeight / sourceHeight
      
      shadows.push(
        `${style.shadow.offsetX * scaleFactor}px ${style.shadow.offsetY * scaleFactor}px ${style.shadow.blur * scaleFactor}px ${style.shadow.color}`
      )
    }
    
    // Only return a subtle default shadow if no stroke/shadow is set
    // This provides minimal readability without looking like a background
    if (shadows.length === 0) {
      // Very subtle shadow for readability - NOT a heavy blur
      return '1px 1px 2px rgba(0,0,0,0.5), -1px -1px 2px rgba(0,0,0,0.3)'
    }
    
    return shadows.join(', ')
  }

  // Get background color - respect transparent when set (no forced fallback)
  // CRITICAL: Only use actual backgroundColor if it's a valid, visible color
  // Never force a default background - transparent means NO background
  const rawBg = activeStyle.backgroundColor
  const isTransparentBackground = !rawBg || 
    rawBg === 'transparent' || 
    rawBg === 'none' || 
    rawBg === 'null' ||
    rawBg === '' ||
    rawBg === 'rgba(0,0,0,0)' ||
    rawBg === 'rgba(0, 0, 0, 0)'
  const backgroundColor = isTransparentBackground ? 'transparent' : rawBg

  return (
    <div
      ref={captionRef}
      className="absolute flex justify-center"
      style={{
        ...positionStyle,
        cursor: isDragging ? 'grabbing' : isResizing ? getResizeCursor(resizeHandle.current || '') : 'move',
        userSelect: 'none',
        zIndex: isInteracting ? 100 : 50,
        // Force single line display
        whiteSpace: 'nowrap',
        // Constrain to container bounds
        maxWidth: '90%',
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
        className={backgroundColor !== 'transparent' ? 'rounded-xl' : ''}
        style={{
          fontFamily: activeStyle.fontFamily,
          fontSize: isResizing ? currentFontSize : activeStyle.fontSize,
          fontWeight: activeStyle.fontWeight as number,
          // NEW: Font style (italic/oblique) support for 1:1 cloning
          fontStyle: activeStyle.precision?.font?.style || activeStyle.fontStyle || 'normal',
          // Only apply background if explicitly set (not transparent)
          backgroundColor: backgroundColor !== 'transparent' ? backgroundColor : undefined,
          letterSpacing: activeStyle.letterSpacing || 0,
          // NEW: Line height support for 1:1 cloning
          lineHeight: activeStyle.precision?.font?.lineHeightMultiplier || activeStyle.lineHeight || 1.2,
          // Text alignment support for 1:1 cloning
          textAlign: (activeStyle.precision?.textAlign?.detected || activeStyle.textAlign || 'center') as React.CSSProperties['textAlign'],
          textTransform: activeStyle.textTransform || 'none',
          // Text decoration support for 1:1 cloning (underline/strikethrough)
          textDecoration: activeStyle.textDecoration || 'none',
          // Only apply padding if there's a visible background
          paddingLeft: backgroundColor !== 'transparent' ? currentPaddingX : 0,
          paddingRight: backgroundColor !== 'transparent' ? currentPaddingX : 0,
          paddingTop: backgroundColor !== 'transparent' ? currentPaddingY : 0,
          paddingBottom: backgroundColor !== 'transparent' ? currentPaddingY : 0,
          transition: isInteracting ? 'none' : 'all 0.15s ease-out',
          boxShadow: isInteracting ? '0 4px 20px rgba(0,0,0,0.3)' : undefined,
          // SINGLE LINE: Force text to stay on one line
          whiteSpace: 'nowrap',
        }}
      >
        <div
          ref={textContentRef}
          style={{
            display: 'inline-block',
            transform: `scale(${textScale})`,
            transformOrigin: 'center center',
          }}
        >
        {captionPhrase.words.map((word, idx) => {
          const wordStyle = word.style || activeStyle
          // FIXED: Don't default to 'highlight' - use the actual extracted animation
          // 'none' means no animation effects should be applied
          const animation = wordStyle.animation || 'none'
          const animationStyles = getAnimationStyle(animation, word.isCurrent)
          
          // PRECISION MODE: Use precision color data when available
          // FIXED: Only apply highlight color if the animation is explicitly 'highlight'
          // and a highlightColor was specifically extracted from the source video
          let wordColor: string = wordStyle.precision?.colors?.primary || wordStyle.color || '#ffffff'
          const hasHighlightColor = wordStyle.highlightColor && wordStyle.highlightColor !== 'null'
          const shouldHighlight = animation === 'highlight' && word.isCurrent && hasHighlightColor
          if (shouldHighlight && wordStyle.highlightColor) {
            wordColor = wordStyle.highlightColor
          }

          return (
            <span
              key={idx}
              style={{
                // PRECISION: Use precision color if available
                color: wordColor,
                // FIXED: Don't increase font weight for current word unless animation requires it
                fontWeight: (animation === 'highlight' || animation === 'pop') && word.isCurrent
                  ? Math.min((wordStyle.fontWeight as number) + 100, 1000)
                  : wordStyle.fontWeight as number,
                textShadow: getTextShadow(wordStyle),
                letterSpacing: wordStyle.letterSpacing,
                textTransform: wordStyle.textTransform,
                transition: animation !== 'none' ? 'color 0.1s, font-weight 0.1s, transform 0.2s' : undefined,
                display: 'inline-block',
                marginRight: idx < captionPhrase.words.length - 1 ? '0.3em' : 0,
                // Use scaled font size - container scaling handles overflow
                fontSize: scaledFontSize,
                ...animationStyles,
              }}
            >
              {word.text}
            </span>
          )
        })}
        </div>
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

// Title Overlay Component for layered thematic text like "PART TIME CREATOR"
interface TitleOverlayProps {
  titleOverlay: TitleOverlayStyle
  containerRef: React.RefObject<HTMLDivElement | null>
}

function TitleOverlay({ titleOverlay, containerRef }: TitleOverlayProps) {
  // Get position styles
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

  // Get text shadow for a layer
  // IMPORTANT: Only apply shadows that are explicitly set - no heavy defaults
  const getTextShadow = (layer: TitleTextLayer): string => {
    const shadows: string[] = []

    // Add stroke effect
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

    // Add drop shadow ONLY if explicitly set
    if (layer.shadow) {
      shadows.push(
        `${layer.shadow.offsetX}px ${layer.shadow.offsetY}px ${layer.shadow.blur}px ${layer.shadow.color}`
      )
    }

    // Only return a subtle default shadow if no stroke/shadow is set
    if (shadows.length === 0) {
      return '1px 1px 2px rgba(0,0,0,0.5), -1px -1px 2px rgba(0,0,0,0.3)'
    }

    return shadows.join(', ')
  }

  if (titleOverlay.layers.length === 0) return null

  // Only show background if explicitly set and not transparent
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
            // NEW: Font style support for title overlays
            fontStyle: layer.fontStyle || 'normal',
            color: layer.color,
            letterSpacing: layer.letterSpacing,
            textTransform: layer.textTransform,
            // NEW: Text alignment support for title overlays
            textAlign: (layer.textAlign || 'center') as React.CSSProperties['textAlign'],
            textShadow: getTextShadow(layer),
            lineHeight: layer.lineHeight,
            marginTop: index > 0 ? -4 : 0, // Tight line spacing for title overlays
          }}
        >
          {layer.text}
        </div>
      ))}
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
    project,
    setVideoReady,
    getMusicSegments,
    clipTransitions, // Subscribe to clipTransitions Map to trigger re-renders
    getClipTransition,
  } = useEditorStore()

  const [isMuted, setIsMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [clipUrls, setClipUrls] = useState<Map<string, string>>(new Map())

  // Music playback refs and state
  const musicAudioRefs = useRef<Map<string, HTMLAudioElement>>(new Map())
  const [preloadVersion, setPreloadVersion] = useState(0)
  const [isVideoLoading, setIsVideoLoading] = useState(false)
  const [videoError, setVideoError] = useState<string | null>(null)

  // Get color grading and title overlay from project settings (applied by style cloning)
  const { colorGrading, appliedTitleOverlay } = useMemo(() => {
    const settings = project?.settings as {
      colorGrading?: {
        brightness: number
        contrast: number
        saturation: number
        temperature: number
        intensity: number
      }
      titleOverlay?: TitleOverlayStyle
    } | null
    return {
      colorGrading: settings?.colorGrading || null,
      appliedTitleOverlay: settings?.titleOverlay || null,
    }
  }, [project?.settings])

  // Generate CSS filter string from color grading settings
  // ENHANCED: With anti-purple protection to prevent unnatural skin tones
  const colorGradingFilter = useMemo(() => {
    if (!colorGrading) return 'none'

    const intensity = colorGrading.intensity ?? 1.0
    const filters: string[] = []

    // Brightness: -100 to 100 maps to 0.6 to 1.4 (reduced range for skin safety)
    if (colorGrading.brightness !== 0) {
      const brightness = 1 + (colorGrading.brightness / 100) * 0.4 * intensity
      filters.push(`brightness(${brightness.toFixed(2)})`)
    }

    // Contrast: -100 to 100 maps to 0.6 to 1.4 (reduced range for skin safety)
    if (colorGrading.contrast !== 0) {
      const contrast = 1 + (colorGrading.contrast / 100) * 0.4 * intensity
      filters.push(`contrast(${contrast.toFixed(2)})`)
    }

    // Saturation: -100 to 100 maps to 0.2 to 1.8 (clamped for safety)
    // Over-saturation can cause purple tints on some skin tones
    if (colorGrading.saturation !== 0) {
      const saturation = 1 + (colorGrading.saturation / 100) * 0.8 * intensity
      // Clamp to prevent extreme values that cause color artifacts
      const clampedSaturation = Math.max(0.2, Math.min(1.8, saturation))
      filters.push(`saturate(${clampedSaturation.toFixed(2)})`)
    }

    // Temperature: -100 to 100 - warm (orange) or cool (blue)
    // CRITICAL: Do NOT use hue-rotate as it shifts ALL colors including skin tones
    // causing people to look blue/green/purple. Use subtle RGB-safe adjustments only.
    if (colorGrading.temperature !== 0) {
      const temp = colorGrading.temperature * intensity
      if (temp > 0) {
        // Warm - add subtle sepia for orange/yellow tint
        // REDUCED from 0.15 to 0.10 to prevent over-orange skin
        const sepiaAmount = (temp / 100) * 0.10
        filters.push(`sepia(${sepiaAmount.toFixed(2)})`)
      } else {
        // Cool - use very subtle brightness/saturation adjustments
        // DO NOT use hue-rotate as it creates purple/green skin tones
        // REDUCED values to minimize skin tone impact
        const coolAmount = Math.abs(temp) / 100
        const brightnessBoost = 1 + coolAmount * 0.02  // Reduced from 0.03
        const satReduction = 1 - coolAmount * 0.05    // Reduced from 0.08
        filters.push(`brightness(${brightnessBoost.toFixed(2)})`)
        filters.push(`saturate(${satReduction.toFixed(2)})`)
      }
    }

    return filters.length > 0 ? filters.join(' ') : 'none'
  }, [colorGrading])

  // Get applied caption style from project settings for font loading
  const appliedCaptionStyle = useMemo(() => {
    const settings = project?.settings as {
      captionStyle?: ExtendedCaptionStyle
    } | null
    return settings?.captionStyle || null
  }, [project?.settings])

  // Collect all fonts from segments and load them
  useEffect(() => {
    const fontsToLoad = new Set<string>()

    // Get fonts from project settings
    if (appliedCaptionStyle?.fontFamily) {
      fontsToLoad.add(appliedCaptionStyle.fontFamily)
    }
    if (globalCaptionStyle?.fontFamily) {
      fontsToLoad.add(globalCaptionStyle.fontFamily)
    }

    // Get fonts from title overlay layers
    if (appliedTitleOverlay?.layers) {
      for (const layer of appliedTitleOverlay.layers) {
        if (layer.fontFamily) {
          fontsToLoad.add(layer.fontFamily)
        }
      }
    }

    // Get fonts from all caption segments
    for (const segment of segments) {
      if (segment.type === 'caption' && segment.properties.captionStyle) {
        const style = segment.properties.captionStyle as ExtendedCaptionStyle
        if (style.fontFamily) {
          fontsToLoad.add(style.fontFamily)
        }
      }
    }

    // Load all collected fonts
    fontsToLoad.forEach(font => loadGoogleFont(font))
  }, [appliedCaptionStyle, globalCaptionStyle, appliedTitleOverlay, segments])

  // Also load fonts via the hook (for initial load)
  useFontLoader(appliedCaptionStyle || globalCaptionStyle, appliedTitleOverlay)

  // B-roll overlay state
  const brollVideoRef = useRef<HTMLVideoElement>(null)
  const [brollOpacity, setBrollOpacity] = useState(0)
  const [isBrollLoading, setIsBrollLoading] = useState(false)

  // Note: Transition rendering now uses CSS overlay (CSSTransitionOverlay component)
  // WebGL-based TransitionCanvas removed for simplicity and reliability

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
  
  // Get non-deleted word elements only (for captions), sorted by start time
  const activeWordElements = useMemo(() => {
    return elements
      .filter(el => el.type === 'word' && !el.isDeleted)
      .sort((a, b) => a.start_ms - b.start_ms)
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

  // Get all music segments
  const musicSegments = useMemo(() => {
    return getMusicSegments()
  }, [getMusicSegments])

  // Get music segments that are active at current playhead position
  const activeMusicSegments = useMemo(() => {
    return musicSegments.filter(
      s => playheadPosition >= s.start_ms && playheadPosition < s.end_ms
    )
  }, [musicSegments, playheadPosition])

  // Force re-sync when music segment properties change (volume, fades, ducking)
  // This creates a key that changes when any music property is updated,
  // ensuring the playback sync effect re-runs and updates audio.volume
  const musicPropertiesKey = useMemo(() => {
    return musicSegments.map(s =>
      `${s.id}:${s.properties.musicVolume ?? 0.5}:${s.properties.musicFadeInMs ?? 500}:${s.properties.musicFadeOutMs ?? 1000}:${s.properties.originalAudioDucking ?? 0.3}`
    ).join('|')
  }, [musicSegments])

  // Preload music audio elements when segments change
  useEffect(() => {
    const currentRefs = musicAudioRefs.current
    const createdInThisEffect: string[] = []

    // Create audio elements for all music segments
    musicSegments.forEach(segment => {
      const musicUrl = segment.properties.musicUrl
      if (!musicUrl) return

      // Skip if already created
      if (currentRefs.has(segment.id)) return

      // Create and configure audio element
      const audio = new Audio()
      audio.preload = 'auto'
      audio.loop = segment.properties.musicLoop ?? true

      // Normalize URL - ensure it starts with '/' for relative paths
      // and handle potential edge cases with URL construction
      let normalizedUrl = musicUrl
      if (!musicUrl.startsWith('http') && !musicUrl.startsWith('/')) {
        normalizedUrl = '/' + musicUrl
      }

      // Add load event handler
      audio.addEventListener('canplaythrough', () => {
        console.log('[Preview] Music loaded:', segment.properties.musicTitle || segment.id)
      })

      audio.addEventListener('error', () => {
        // Ignore abort errors - these happen during cleanup when React Strict Mode remounts
        if (!audio.src || audio.error?.message?.includes('aborted')) {
          return
        }
        // Log detailed error info for debugging
        const errorCode = audio.error?.code
        const errorMessage = audio.error?.message || 'Unknown error'
        console.error(
          '[Preview] Music load error:',
          segment.properties.musicTitle,
          normalizedUrl,
          `Code: ${errorCode}, Message: ${errorMessage}`
        )
      })

      // Set the source after adding event listeners
      audio.src = normalizedUrl

      currentRefs.set(segment.id, audio)
      createdInThisEffect.push(segment.id)
    })

    // Remove audio elements for deleted segments
    currentRefs.forEach((audio, segmentId) => {
      if (!musicSegments.find(s => s.id === segmentId)) {
        audio.pause()
        audio.src = ''
        currentRefs.delete(segmentId)
      }
    })

    // Cleanup function to handle React Strict Mode double-mounting
    return () => {
      createdInThisEffect.forEach(segmentId => {
        const audio = currentRefs.get(segmentId)
        if (audio) {
          audio.pause()
          audio.src = ''
          currentRefs.delete(segmentId)
        }
      })
    }
  }, [musicSegments])

  // Sync music playback with video playhead
  useEffect(() => {
    const currentRefs = musicAudioRefs.current

    // Update playback state for each music segment
    musicSegments.forEach(segment => {
      const audio = currentRefs.get(segment.id)
      if (!audio) return

      // Check if this segment should be playing at current playhead
      const isInRange = playheadPosition >= segment.start_ms && playheadPosition < segment.end_ms
      // IMPORTANT: Explicitly check for undefined/null - 0 is a valid volume (muted)
      const segmentVolume = typeof segment.properties.musicVolume === 'number'
        ? segment.properties.musicVolume
        : 0.5

      if (isInRange) {
        // Calculate position within the music track
        const musicTime = (playheadPosition - segment.start_ms) / 1000

        // Sync time if significantly different (prevent constant seeking)
        if (Math.abs(audio.currentTime - musicTime) > 0.5) {
          audio.currentTime = musicTime
        }

        // Apply volume with fade calculation
        const fadeInMs = segment.properties.musicFadeInMs ?? 500
        const fadeOutMs = segment.properties.musicFadeOutMs ?? 1000
        const segmentDuration = segment.end_ms - segment.start_ms
        const positionInSegment = playheadPosition - segment.start_ms

        let fadeMultiplier = 1
        // Fade in
        if (positionInSegment < fadeInMs && fadeInMs > 0) {
          fadeMultiplier = positionInSegment / fadeInMs
        }
        // Fade out
        else if (segmentDuration - positionInSegment < fadeOutMs && fadeOutMs > 0) {
          fadeMultiplier = (segmentDuration - positionInSegment) / fadeOutMs
        }

        const targetVolume = isMuted ? 0 : Math.max(0, Math.min(1, segmentVolume * fadeMultiplier))
        audio.volume = targetVolume

        // Play if video is playing and audio is paused
        if (isPlaying && audio.paused && audio.readyState >= 2) {
          audio.play().catch(err => {
            // AbortError is expected during scrubbing - ignore it
            if (err?.name === 'AbortError') return
            // Autoplay might be blocked - user interaction required
            console.warn('[Preview] Music autoplay blocked:', err.message)
          })
        }
      } else {
        // Pause if out of range
        if (!audio.paused) {
          audio.pause()
        }
      }
    })
  }, [musicSegments, playheadPosition, isPlaying, isMuted, musicPropertiesKey])

  // Apply audio ducking when music is playing
  useEffect(() => {
    if (!videoRef.current) return

    // Calculate ducking based on active music segments
    let duckingLevel = 1 // Default: no ducking
    for (const segment of activeMusicSegments) {
      const segmentDucking = segment.properties.originalAudioDucking ?? 0.3
      duckingLevel = Math.min(duckingLevel, segmentDucking)
    }

    // Apply ducking to video volume
    videoRef.current.volume = isMuted ? 0 : volume * duckingLevel
  }, [activeMusicSegments, volume, isMuted, musicPropertiesKey])

  // Pause all music when not playing
  useEffect(() => {
    if (!isPlaying) {
      musicAudioRefs.current.forEach(audio => {
        if (!audio.paused) {
          audio.pause()
        }
      })
    }
  }, [isPlaying])

  // Cleanup music audio elements on unmount
  useEffect(() => {
    return () => {
      musicAudioRefs.current.forEach(audio => {
        audio.pause()
        audio.src = ''
      })
      musicAudioRefs.current.clear()
    }
  }, [])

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

    // Show only current word - single line at a time (no context words)
    const CONTEXT_WORDS = 0
    const startIdx = Math.max(0, currentIndex - CONTEXT_WORDS)
    const endIdx = Math.min(segmentWords.length - 1, currentIndex + CONTEXT_WORDS)

    const phraseWords = segmentWords.slice(startIdx, endIdx + 1)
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
  }, [playheadPosition, activeWordElements, currentCaptionSegment, getStyleForElement])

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

  // Compute transition info based on playhead position
  // Detects when playhead is in a transition zone between clips
  // IMPORTANT: Use clipTransitions Map directly so React re-renders when it changes
  const currentTransitionInfo = useMemo(() => {
    if (clips.length < 2) {
      return { isInTransition: false, fromClipId: null, toClipId: null, transition: null, progress: 0 }
    }

    // Calculate clip boundary positions (in RAW time - includes deleted segments)
    let cumulativeOffset = 0
    for (let i = 0; i < clips.length - 1; i++) {
      const fromClip = clips[i]
      const toClip = clips[i + 1]
      const fromClipDuration = fromClip.clip.duration_ms || 0
      const clipBoundary = cumulativeOffset + fromClipDuration

      // Check if there's a transition at this boundary - use Map directly
      const transition = clipTransitions.get(fromClip.clip.id) || null
      
      if (transition && transition.type !== 'cut' && transition.duration > 0) {
        // Transition zone: starts (duration/2) before boundary, ends (duration/2) after
        // This centers the transition on the cut point
        const halfDuration = transition.duration / 2
        const transitionStart = clipBoundary - halfDuration
        const transitionEnd = clipBoundary + halfDuration

        if (playheadPosition >= transitionStart && playheadPosition < transitionEnd) {
          // We're in a transition zone!
          const progress = (playheadPosition - transitionStart) / transition.duration

          return {
            isInTransition: true,
            fromClipId: fromClip.clip.id,
            toClipId: toClip.clip.id,
            transition,
            progress: Math.max(0, Math.min(1, progress)),
            fromClipOffset: cumulativeOffset,
            toClipOffset: clipBoundary,
            transitionStart,
            transitionEnd,
          }
        }
      }

      cumulativeOffset += fromClipDuration
    }

    return { isInTransition: false, fromClipId: null, toClipId: null, transition: null, progress: 0 }
  }, [clips, playheadPosition, clipTransitions]) // Use clipTransitions Map directly, not getClipTransition function

  // Debug: Log when transition state changes
  const prevIsInTransition = useRef(false)
  useEffect(() => {
    if (currentTransitionInfo.isInTransition && !prevIsInTransition.current) {
      console.log('🎬 [Preview] Transition STARTED:', {
        type: currentTransitionInfo.transition?.type,
        duration: currentTransitionInfo.transition?.duration,
        fromClipId: currentTransitionInfo.fromClipId,
        toClipId: currentTransitionInfo.toClipId,
      })
    } else if (!currentTransitionInfo.isInTransition && prevIsInTransition.current) {
      console.log('🎬 [Preview] Transition ENDED')
    }
    prevIsInTransition.current = currentTransitionInfo.isInTransition
  }, [currentTransitionInfo])

  // Debug: Log clip boundaries and transition zones once when transitions change
  useEffect(() => {
    if (clips.length < 2 || clipTransitions.size === 0) return
    
    let cumulativeOffset = 0
    const boundaries: Array<{clipId: string, boundary: number, transition: string | null, zone: [number, number] | null}> = []
    
    for (let i = 0; i < clips.length - 1; i++) {
      const clip = clips[i]
      const duration = clip.clip.duration_ms || 0
      const boundary = cumulativeOffset + duration
      const transition = clipTransitions.get(clip.clip.id)
      
      let zone: [number, number] | null = null
      if (transition && transition.type !== 'cut' && transition.duration > 0) {
        const half = transition.duration / 2
        zone = [boundary - half, boundary + half]
      }
      
      boundaries.push({
        clipId: clip.clip.id.slice(-6),
        boundary,
        transition: transition ? `${transition.type} ${transition.duration}ms` : null,
        zone,
      })
      
      cumulativeOffset += duration
    }
    
    console.log('🎬 [Preview] Clip boundaries and transition zones:', boundaries)
  }, [clips, clipTransitions])

  // Note: Transition rendering now uses CSS overlay (CSSTransitionOverlay component)
  // WebGL-based TransitionCanvas was removed for simplicity and reliability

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
  // Only seek when NOT playing (scrubbing) or when drift is significant
  useEffect(() => {
    if (!videoRef.current || !currentClipInfo) return

    const clipTime = (playheadPosition - currentClipInfo.offset) / 1000
    const video = videoRef.current
    const drift = Math.abs(video.currentTime - clipTime)

    // During playback, only seek if drift is very large (>0.5s means we jumped)
    // When paused (scrubbing), seek with smaller threshold
    const threshold = isPlaying ? 0.5 : 0.1

    if (drift > threshold) {
      video.currentTime = Math.max(0, clipTime)
      // If playing, ensure we continue after seek
      if (isPlaying && video.paused) {
        safePlay(video)
      }
    }
  }, [playheadPosition, currentClipInfo, isPlaying])

  // Handle playback - ensure video plays and audio is properly configured
  useEffect(() => {
    if (!videoRef.current) return

    const video = videoRef.current

    // Always sync volume and muted state
    video.volume = isMuted ? 0 : volume
    video.muted = isMuted

    if (isPlaying) {
      // Use a play promise to handle autoplay restrictions
      video.play().catch((error) => {
        // AbortError is expected during scrubbing - ignore it
        if (error?.name === 'AbortError') return
        // If autoplay is blocked, try playing muted first
        if (error?.name === 'NotAllowedError') {
          console.warn('[Preview] Autoplay blocked, trying muted playback')
          video.muted = true
          setIsMuted(true)
          safePlay(video)
        } else {
          console.error('[Preview] Play error:', error)
        }
      })
    } else {
      video.pause()
    }
  }, [isPlaying, currentClipInfo?.url, isMuted, volume])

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
        safePlay(brollVideo)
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

    const video = videoRef.current
    const videoTime = video.currentTime * 1000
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
      if (nextClip && video) {
        let newOffset = 0
        for (const c of clips) {
          if (c.clip.id === nextClip.clip.id) break
          newOffset += c.clip.duration_ms || 0
        }
        const newVideoTime = (nextSegment.startMs - newOffset) / 1000

        // Only seek if we need to jump to a different position
        if (Math.abs(video.currentTime - newVideoTime) > 0.1) {
          video.currentTime = newVideoTime
          // Resume playback after seeking (seeking can pause the video)
          if (isPlaying && video.paused) {
            safePlay(video)
          }
        }
      }
    } else {
      // No more active content
      setIsPlaying(false)
      setPlayheadPosition(activeSegments[0]?.startMs ?? 0)
    }
  }, [isPlaying, currentClipInfo, activeSegments, getActiveSegmentAt, getNextActiveSegment, getClipAtTime, clips, setIsPlaying, setPlayheadPosition])

  // High-frequency playhead update for smooth caption transitions
  // The video's timeupdate event only fires ~4Hz which is too slow for word-by-word captions
  useEffect(() => {
    if (!isPlaying || !videoRef.current || !currentClipInfo) return

    let animationFrameId: number

    const updatePlayhead = () => {
      if (!videoRef.current || !isPlaying) return

      const video = videoRef.current
      const videoTime = video.currentTime * 1000
      const globalTime = currentClipInfo.offset + videoTime

      // Update playhead position at 60fps for smooth caption transitions
      setPlayheadPosition(globalTime)

      animationFrameId = requestAnimationFrame(updatePlayhead)
    }

    animationFrameId = requestAnimationFrame(updatePlayhead)

    return () => {
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId)
      }
    }
  }, [isPlaying, currentClipInfo, setPlayheadPosition])

  // Handle video seeking completed - ensure playback resumes
  const handleSeeked = useCallback(() => {
    if (!videoRef.current || !isPlaying) return

    const video = videoRef.current
    // If we should be playing but the video is paused, resume playback
    if (video.paused && isPlaying) {
      safePlay(video)
    }
  }, [isPlaying])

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
      videoRef.current.muted = newVolume === 0
    }
  }

  // Ensure video stays in sync with playback state
  // This catches cases where the video might pause unexpectedly
  useEffect(() => {
    if (!videoRef.current) return

    const video = videoRef.current
    const checkPlaybackState = () => {
      if (isPlaying && video.paused && !video.ended && video.readyState >= 2) {
        // Video should be playing but is paused - resume
        safePlay(video)
      }
    }

    // Check periodically during playback
    const interval = isPlaying ? setInterval(checkPlaybackState, 500) : null

    return () => {
      if (interval) clearInterval(interval)
    }
  }, [isPlaying])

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
            {/* Main video - hidden during transitions when TransitionCanvas is active */}
            <video
              ref={videoRef}
              src={currentClipInfo.url}
              className="max-h-full max-w-full object-contain"
              style={{ 
                filter: colorGradingFilter,
                // Hide main video during transitions (TransitionCanvas handles blending)
                opacity: currentTransitionInfo.isInTransition ? 0 : 1,
                transition: 'opacity 50ms ease-out',
              }}
              onTimeUpdate={handleTimeUpdate}
              onEnded={handleEnded}
              onSeeked={handleSeeked}
              onLoadStart={() => {
                setIsVideoLoading(true)
                setVideoError(null)
              }}
              onCanPlay={() => {
                setIsVideoLoading(false)
                setVideoReady(true)
                // Ensure volume is set when video can play
                if (videoRef.current) {
                  videoRef.current.volume = isMuted ? 0 : volume
                  videoRef.current.muted = isMuted
                  // If we should be playing, start playback
                  if (isPlaying && videoRef.current.paused) {
                    safePlay(videoRef.current)
                  }
                }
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

            {/* CSS-based transition overlay - simple and guaranteed to work */}
            {currentTransitionInfo.isInTransition && currentTransitionInfo.transition && (
              <CSSTransitionOverlay 
                transition={currentTransitionInfo.transition}
                progress={currentTransitionInfo.progress}
              />
            )}


            {/* B-roll overlay */}
            {currentBrollSegment?.properties.brollUrl && (
              <video
                ref={brollVideoRef}
                src={currentBrollSegment.properties.brollUrl}
                className="absolute inset-0 w-full h-full object-contain transition-opacity duration-300 pointer-events-none"
                style={{ opacity: brollOpacity, filter: colorGradingFilter }}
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

            {/* Title overlay - for layered thematic text styles */}
            {appliedTitleOverlay && appliedTitleOverlay.layers.length > 0 && (
              <TitleOverlay
                titleOverlay={appliedTitleOverlay}
                containerRef={videoContainerRef}
              />
            )}

            {/* Caption overlay - only shows for segments with explicit caption styles (word-by-word) */}
            {!appliedTitleOverlay && currentCaptionSegment && captionPhrase && (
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
