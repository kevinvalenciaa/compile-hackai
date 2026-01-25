'use client'

import { useRef, useEffect, useState, useCallback, useMemo } from 'react'
import type { ExtendedCaptionStyle } from '@/shared/types/style'

interface MaskData {
  maskImageUrl: string
  confidence: number
  width: number
  height: number
}

interface MaskedCaptionRendererProps {
  /** Video element to composite with */
  videoRef: React.RefObject<HTMLVideoElement>
  /** Current caption text to render */
  text: string
  /** Caption style */
  style: ExtendedCaptionStyle
  /** Subject mask data (if available) */
  mask: MaskData | null
  /** Whether the effect is enabled */
  enabled: boolean
  /** Container dimensions */
  containerWidth: number
  containerHeight: number
  /** Highlight the current word */
  highlightWord?: number
  /** Words array for word-by-word highlighting */
  words?: { text: string; isCurrent: boolean }[]
}

/**
 * Renders captions behind the subject using canvas compositing.
 *
 * The technique:
 * 1. Draw caption text to the canvas
 * 2. Draw the video frame
 * 3. Use the mask to cut out the subject from the video
 * 4. Composite so text appears behind subject
 */
export function MaskedCaptionRenderer({
  videoRef,
  text,
  style,
  mask,
  enabled,
  containerWidth,
  containerHeight,
  highlightWord,
  words,
}: MaskedCaptionRendererProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const maskImageRef = useRef<HTMLImageElement | null>(null)
  const [isMaskLoaded, setIsMaskLoaded] = useState(false)
  const animationFrameRef = useRef<number | null>(null)

  // Load mask image
  useEffect(() => {
    if (!mask?.maskImageUrl) {
      setIsMaskLoaded(false)
      return
    }

    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      maskImageRef.current = img
      setIsMaskLoaded(true)
    }
    img.onerror = () => {
      console.error('Failed to load mask image')
      setIsMaskLoaded(false)
    }
    img.src = mask.maskImageUrl

    return () => {
      img.onload = null
      img.onerror = null
    }
  }, [mask?.maskImageUrl])

  // PRECISION MODE: Get position based on style with sub-pixel accuracy
  const getTextPosition = useCallback((ctx: CanvasRenderingContext2D): { x: number; y: number } => {
    const position = style.position || 'bottom'
    const customX = style.customOffsetX
    const customY = style.customOffsetY

    let x = containerWidth / 2
    let y: number

    // Priority 1: Use precision bounding box with anchor
    if (style.precision?.boundingBox && style.sourceVideoHeight && style.sourceVideoWidth) {
      const bb = style.precision.boundingBox
      const anchor = style.precision.anchor || { x: 'center', y: 'middle' }
      
      // Scale from source to container
      const scaleX = containerWidth / style.sourceVideoWidth
      const scaleY = containerHeight / style.sourceVideoHeight
      
      // Calculate position based on anchor (include sub-pixel offset for precision)
      const subPixelX = bb.xSubPixel || 0
      const subPixelY = bb.ySubPixel || 0
      
      if (anchor.x === 'left') {
        x = (bb.x + subPixelX) * scaleX
      } else if (anchor.x === 'right') {
        x = (bb.x + bb.width + subPixelX) * scaleX
      } else {
        x = (bb.x + bb.width / 2 + subPixelX) * scaleX
      }
      
      if (anchor.y === 'top') {
        y = (bb.y + subPixelY) * scaleY
      } else if (anchor.y === 'bottom' || anchor.y === 'baseline') {
        y = (bb.y + bb.height + subPixelY) * scaleY
      } else {
        y = (bb.y + bb.height / 2 + subPixelY) * scaleY
      }
      
      return { x, y }
    }

    // Priority 2: Use customOffsetX/customOffsetY
    if (customX !== undefined) {
      x = containerWidth * customX
    }

    if (customY !== undefined) {
      y = containerHeight * customY
    } else {
      switch (position) {
        case 'top':
          y = containerHeight * 0.15
          break
        case 'center':
          y = containerHeight * 0.5
          break
        case 'bottom':
        default:
          y = containerHeight * 0.85
          break
      }
    }

    return { x, y }
  }, [style.position, style.customOffsetX, style.customOffsetY, style.precision, style.sourceVideoHeight, style.sourceVideoWidth, containerWidth, containerHeight])

  // PRECISION MODE: Draw text to canvas with scaled precision values
  const drawText = useCallback((ctx: CanvasRenderingContext2D) => {
    const { x, y } = getTextPosition(ctx)

    // Calculate scale factor for precision values
    const sourceHeight = style.sourceVideoHeight || 720
    const scaleFactor = containerHeight / sourceHeight

    // Calculate font size using precision data
    let fontSize: number
    if (style.precision?.font?.heightPixels) {
      fontSize = style.precision.font.heightPixels * scaleFactor
    } else if (style.fontSizePercent) {
      fontSize = containerHeight * style.fontSizePercent / 100
    } else {
      fontSize = style.fontSize * scaleFactor
    }

    // Set font
    const fontWeight = typeof style.fontWeight === 'number' ? style.fontWeight : 700
    ctx.font = `${fontWeight} ${fontSize}px ${style.fontFamily}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    // Draw background ONLY if explicitly set to a visible color
    // CRITICAL: Never draw a background for transparent/none/empty values
    const bg = style.backgroundColor
    const hasVisibleBackground = bg && 
      bg !== 'transparent' && 
      bg !== 'none' && 
      bg !== '' &&
      bg !== 'null' &&
      bg !== 'rgba(0,0,0,0)' &&
      bg !== 'rgba(0, 0, 0, 0)'
    
    if (hasVisibleBackground) {
      const metrics = ctx.measureText(text)
      const padding = { x: 20 * scaleFactor, y: 12 * scaleFactor }
      const bgWidth = metrics.width + padding.x * 2
      const bgHeight = fontSize * 1.4 + padding.y * 2

      ctx.fillStyle = bg
      ctx.beginPath()
      ctx.roundRect(x - bgWidth / 2, y - bgHeight / 2, bgWidth, bgHeight, 8 * scaleFactor)
      ctx.fill()
    }

    // Apply shadow BEFORE drawing text (for proper rendering order)
    const precisionShadow = style.precision?.shadow
    if (precisionShadow) {
      ctx.shadowColor = precisionShadow.color
      ctx.shadowBlur = precisionShadow.blurRadiusPixels * scaleFactor
      ctx.shadowOffsetX = precisionShadow.offsetXPixels * scaleFactor
      ctx.shadowOffsetY = precisionShadow.offsetYPixels * scaleFactor
    } else if (style.shadow) {
      ctx.shadowColor = style.shadow.color
      ctx.shadowBlur = style.shadow.blur * scaleFactor
      ctx.shadowOffsetX = style.shadow.offsetX * scaleFactor
      ctx.shadowOffsetY = style.shadow.offsetY * scaleFactor
    }

    // Get stroke settings using precision data
    const strokeWidth = style.precision?.stroke?.widthPixels ?? style.strokeWidth
    const strokeColor = style.precision?.stroke?.color ?? style.strokeColor
    const textColor = style.precision?.colors?.primary ?? style.color

    // Draw stroke if set
    if (strokeColor && strokeWidth > 0) {
      ctx.strokeStyle = strokeColor
      ctx.lineWidth = strokeWidth * scaleFactor * 2
      ctx.lineJoin = 'round'
      ctx.miterLimit = 2

      if (words && words.length > 0) {
        // Draw word by word for highlighting
        let currentX = x - ctx.measureText(text).width / 2
        for (let i = 0; i < words.length; i++) {
          ctx.strokeText(words[i].text, currentX + ctx.measureText(words[i].text).width / 2, y)
          currentX += ctx.measureText(words[i].text + ' ').width
        }
      } else {
        ctx.strokeText(text, x, y)
      }
    }

    // Clear shadow for fill (we don't want double shadow)
    ctx.shadowColor = 'transparent'
    ctx.shadowBlur = 0
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 0

    // Draw text fill
    if (words && words.length > 0) {
      // Draw word by word with highlighting
      let currentX = x - ctx.measureText(text).width / 2
      for (let i = 0; i < words.length; i++) {
        const word = words[i]
        ctx.fillStyle = word.isCurrent && style.highlightColor
          ? style.highlightColor
          : textColor
        ctx.fillText(word.text, currentX + ctx.measureText(word.text).width / 2, y)
        currentX += ctx.measureText(word.text + ' ').width
      }
    } else {
      ctx.fillStyle = textColor
      ctx.fillText(text, x, y)
    }
  }, [text, style, words, getTextPosition, containerHeight])

  // Main render loop
  const render = useCallback(() => {
    const canvas = canvasRef.current
    const video = videoRef.current
    const ctx = canvas?.getContext('2d')

    if (!canvas || !ctx || !video || !enabled) {
      return
    }

    // Clear canvas
    ctx.clearRect(0, 0, containerWidth, containerHeight)

    // Step 1: Draw the caption text (this will be behind the subject)
    ctx.save()
    drawText(ctx)
    ctx.restore()

    // Step 2: Draw the video frame
    if (video.readyState >= 2) {
      // Calculate video dimensions to maintain aspect ratio
      const videoAspect = video.videoWidth / video.videoHeight
      const containerAspect = containerWidth / containerHeight

      let drawWidth = containerWidth
      let drawHeight = containerHeight
      let drawX = 0
      let drawY = 0

      if (videoAspect > containerAspect) {
        // Video is wider - fit to width
        drawHeight = containerWidth / videoAspect
        drawY = (containerHeight - drawHeight) / 2
      } else {
        // Video is taller - fit to height
        drawWidth = containerHeight * videoAspect
        drawX = (containerWidth - drawWidth) / 2
      }

      // If we have a mask, we need to composite properly
      if (isMaskLoaded && maskImageRef.current) {
        // Create temporary canvas for masking
        const tempCanvas = document.createElement('canvas')
        tempCanvas.width = containerWidth
        tempCanvas.height = containerHeight
        const tempCtx = tempCanvas.getContext('2d')

        if (tempCtx) {
          // Draw video frame to temp canvas
          tempCtx.drawImage(video, drawX, drawY, drawWidth, drawHeight)

          // Apply mask using 'destination-in' composite
          // This keeps only the parts of the video where the mask is opaque (the subject)
          tempCtx.globalCompositeOperation = 'destination-in'
          tempCtx.drawImage(maskImageRef.current, drawX, drawY, drawWidth, drawHeight)

          // Draw the masked subject on top of our text
          ctx.drawImage(tempCanvas, 0, 0)
        }
      } else {
        // No mask - just draw video on top (text won't be visible)
        ctx.drawImage(video, drawX, drawY, drawWidth, drawHeight)
      }
    }

    // Request next frame
    animationFrameRef.current = requestAnimationFrame(render)
  }, [videoRef, containerWidth, containerHeight, enabled, drawText, isMaskLoaded])

  // Start/stop render loop
  useEffect(() => {
    if (enabled && text) {
      render()
    }

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [enabled, text, render])

  if (!enabled || !text) {
    return null
  }

  return (
    <canvas
      ref={canvasRef}
      width={containerWidth}
      height={containerHeight}
      className="absolute inset-0 pointer-events-none"
      style={{ zIndex: 60 }}
    />
  )
}

/**
 * Hook to fetch and cache mask data
 */
export function useMaskData(
  imageBase64: string | null,
  enabled: boolean
): { mask: MaskData | null; isLoading: boolean; error: string | null } {
  const [mask, setMask] = useState<MaskData | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cacheRef = useRef<Map<string, MaskData>>(new Map())

  useEffect(() => {
    if (!enabled || !imageBase64) {
      setMask(null)
      return
    }

    // Check cache
    const cacheKey = imageBase64.slice(0, 100) // Use first 100 chars as key
    const cached = cacheRef.current.get(cacheKey)
    if (cached) {
      setMask(cached)
      return
    }

    // Fetch mask
    const fetchMask = async () => {
      setIsLoading(true)
      setError(null)

      try {
        const response = await fetch('/api/masks/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            frames: [{ imageBase64, timestampMs: 0 }],
            singleFrame: true,
          }),
        })

        if (!response.ok) {
          const data = await response.json()
          throw new Error(data.error || 'Failed to generate mask')
        }

        const data = await response.json()
        if (data.success && data.masks && data.masks.length > 0) {
          const maskData: MaskData = {
            maskImageUrl: data.masks[0].maskData,
            confidence: data.masks[0].confidence,
            width: data.masks[0].width,
            height: data.masks[0].height,
          }
          cacheRef.current.set(cacheKey, maskData)
          setMask(maskData)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unknown error')
        setMask(null)
      } finally {
        setIsLoading(false)
      }
    }

    fetchMask()
  }, [imageBase64, enabled])

  return { mask, isLoading, error }
}

/**
 * Helper to extract a frame from video as base64
 */
export async function extractFrameFromVideo(
  video: HTMLVideoElement,
  maxWidth: number = 1280,
  maxHeight: number = 720
): Promise<string | null> {
  if (video.readyState < 2) {
    return null
  }

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // Calculate dimensions
  let width = video.videoWidth
  let height = video.videoHeight

  if (width > maxWidth) {
    height = (height * maxWidth) / width
    width = maxWidth
  }
  if (height > maxHeight) {
    width = (width * maxHeight) / height
    height = maxHeight
  }

  canvas.width = width
  canvas.height = height

  ctx.drawImage(video, 0, 0, width, height)

  // Get base64 without the data URL prefix
  const dataUrl = canvas.toDataURL('image/jpeg', 0.8)
  return dataUrl.split(',')[1]
}
