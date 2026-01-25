"use client"

import { useState, useRef, useCallback, useEffect } from "react"
import { cn } from "@/shared/lib/utils"
import { Badge } from "@/shared/components/ui/badge"
import { Check } from "lucide-react"
import type { BrollVideo } from "@/shared/stores/brollStore"

interface BrollVideoCardProps {
  video: BrollVideo
  isSelected: boolean
  onSelect: () => void
  onHover: (hovering: boolean) => void
}

export function BrollVideoCard({
  video,
  isSelected,
  onSelect,
  onHover,
}: BrollVideoCardProps) {
  const [isHovering, setIsHovering] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  const [imageLoaded, setImageLoaded] = useState(false)
  const [imageError, setImageError] = useState(false)
  const hoverTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  // Format duration as MM:SS
  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, "0")}`
  }

  const handleMouseEnter = useCallback(() => {
    setIsHovering(true)
    onHover(true)

    // Delay before showing video preview
    hoverTimeoutRef.current = setTimeout(() => {
      setShowPreview(true)
    }, 500)
  }, [onHover])

  const handleMouseLeave = useCallback(() => {
    setIsHovering(false)
    setShowPreview(false)
    onHover(false)

    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current)
      hoverTimeoutRef.current = null
    }

    // Reset video when leaving
    if (videoRef.current) {
      videoRef.current.currentTime = 0
      videoRef.current.pause()
    }
  }, [onHover])

  // Handle video playback when preview is shown
  useEffect(() => {
    if (!showPreview || !videoRef.current) return

    const video = videoRef.current
    let cancelled = false

    const playVideo = async () => {
      try {
        // Wait for video to be ready
        if (video.readyState < 2) {
          await new Promise<void>((resolve, reject) => {
            const onCanPlay = () => {
              video.removeEventListener("canplay", onCanPlay)
              video.removeEventListener("error", onError)
              resolve()
            }
            const onError = () => {
              video.removeEventListener("canplay", onCanPlay)
              video.removeEventListener("error", onError)
              reject(new Error("Video failed to load"))
            }
            video.addEventListener("canplay", onCanPlay)
            video.addEventListener("error", onError)
          })
        }

        if (cancelled) return
        await video.play()
      } catch {
        // Silently ignore AbortError - this is expected when user moves mouse quickly
      }
    }

    playVideo()

    return () => {
      cancelled = true
      video.pause()
    }
  }, [showPreview])

  const handleClick = useCallback(() => {
    onSelect()
  }, [onSelect])

  return (
    <div
      className={cn(
        "relative aspect-[9/16] rounded-lg overflow-hidden cursor-pointer",
        "border-2 transition-all duration-200",
        "hover:scale-[1.02] hover:shadow-lg",
        isSelected
          ? "border-primary ring-2 ring-primary/20"
          : "border-transparent hover:border-border",
        "bg-muted"
      )}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
    >
      {/* Thumbnail Image */}
      {!showPreview && (
        <img
          src={video.thumbnailUrl}
          alt={`B-roll by ${video.photographer}`}
          className={cn(
            "w-full h-full object-cover transition-opacity duration-300",
            imageLoaded ? "opacity-100" : "opacity-0"
          )}
          loading="lazy"
          onLoad={() => setImageLoaded(true)}
          onError={() => setImageError(true)}
        />
      )}

      {/* Loading placeholder */}
      {!imageLoaded && !imageError && !showPreview && (
        <div className="absolute inset-0 bg-muted animate-pulse" />
      )}

      {/* Error placeholder */}
      {imageError && !showPreview && (
        <div className="absolute inset-0 bg-muted flex items-center justify-center">
          <span className="text-xs text-muted-foreground">Failed to load</span>
        </div>
      )}

      {/* Video Preview on Hover */}
      {showPreview && video.previewUrl && (
        <video
          ref={videoRef}
          src={video.previewUrl}
          muted
          loop
          playsInline
          className="w-full h-full object-cover"
        />
      )}

      {/* Selected Checkmark */}
      {isSelected && (
        <div className="absolute top-2 right-2 w-6 h-6 bg-primary rounded-full flex items-center justify-center shadow-lg">
          <Check className="h-4 w-4 text-primary-foreground" />
        </div>
      )}

      {/* Duration Badge */}
      <Badge
        variant="secondary"
        className="absolute bottom-2 right-2 bg-black/70 text-white text-xs px-1.5 py-0.5"
      >
        {formatDuration(video.duration)}
      </Badge>

      {/* Photographer Credit (on hover) */}
      {isHovering && (
        <div className="absolute bottom-2 left-2 right-12 bg-black/70 rounded px-2 py-1">
          <p className="text-xs text-white truncate">{video.photographer}</p>
        </div>
      )}

      {/* Hover Overlay */}
      {isHovering && !isSelected && (
        <div className="absolute inset-0 bg-primary/10 pointer-events-none" />
      )}
    </div>
  )
}
