"use client"

import { useState, useCallback } from "react"
import { cn } from "@/shared/lib/utils"
import { Badge } from "@/shared/components/ui/badge"
import { Button } from "@/shared/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip"
import {
  Check,
  Palette,
  Type,
  Zap,
  Trash2,
  Star,
  Lock,
  Globe,
} from "lucide-react"
import type { StyleProfile } from "@/shared/types/style"
import { getPacingDescription } from "@/shared/stores/styleStore"

interface StyleProfileCardProps {
  profile: StyleProfile
  isSelected: boolean
  isPreset?: boolean
  onSelect: () => void
  onHover: (hovering: boolean) => void
  onDelete?: () => void
}

export function StyleProfileCard({
  profile,
  isSelected,
  isPreset = false,
  onSelect,
  onHover,
  onDelete,
}: StyleProfileCardProps) {
  const [isHovering, setIsHovering] = useState(false)

  const handleMouseEnter = useCallback(() => {
    setIsHovering(true)
    onHover(true)
  }, [onHover])

  const handleMouseLeave = useCallback(() => {
    setIsHovering(false)
    onHover(false)
  }, [onHover])

  const handleClick = useCallback(() => {
    onSelect()
  }, [onSelect])

  const handleDelete = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      onDelete?.()
    },
    [onDelete]
  )

  // Get caption style preview
  const captionStyle = profile.caption_style
  const colorGrading = profile.color_grading
  const pacing = profile.pacing

  // Extract dominant colors for palette preview
  const dominantColors =
    colorGrading?.dominantColors?.slice(0, 3) || ["#3b82f6", "#10b981", "#f59e0b"]

  return (
    <div
      className={cn(
        "relative rounded-lg overflow-hidden cursor-pointer",
        "border-2 transition-all duration-200",
        "hover:scale-[1.02] hover:shadow-lg",
        isSelected
          ? "border-primary ring-2 ring-primary/20"
          : "border-transparent hover:border-border",
        "bg-card"
      )}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
    >
      {/* Preview Area - Caption Style */}
      <div
        className="aspect-video relative flex items-center justify-center p-3"
        style={{
          background: `linear-gradient(135deg, ${dominantColors[0]}20, ${dominantColors[1] || dominantColors[0]}20)`,
        }}
      >
        {/* Sample Caption Text */}
        <div
          className="text-center px-2 py-1 rounded"
          style={{
            fontFamily: captionStyle?.fontFamily || "Inter, sans-serif",
            fontSize: Math.min(captionStyle?.fontSize || 24, 20),
            fontWeight: captionStyle?.fontWeight || 700,
            color: captionStyle?.color || "#ffffff",
            textTransform:
              (captionStyle?.textTransform as "none" | "uppercase" | "lowercase") ||
              "none",
            letterSpacing: captionStyle?.letterSpacing || 0,
            WebkitTextStroke:
              captionStyle?.strokeWidth && captionStyle?.strokeColor
                ? `${Math.min(captionStyle.strokeWidth, 2)}px ${captionStyle.strokeColor}`
                : undefined,
            textShadow: captionStyle?.shadow
              ? `${captionStyle.shadow.offsetX}px ${captionStyle.shadow.offsetY}px ${captionStyle.shadow.blur}px ${captionStyle.shadow.color}`
              : "1px 1px 2px rgba(0,0,0,0.5)",
          }}
        >
          {profile.name}
        </div>

        {/* Preset Badge */}
        {isPreset && (
          <div className="absolute top-2 left-2">
            <Badge variant="secondary" className="gap-1 text-[10px]">
              <Star className="h-3 w-3" />
              Preset
            </Badge>
          </div>
        )}

        {/* Selected Checkmark */}
        {isSelected && (
          <div className="absolute top-2 right-2 w-6 h-6 bg-primary rounded-full flex items-center justify-center shadow-lg">
            <Check className="h-4 w-4 text-primary-foreground" />
          </div>
        )}

        {/* Behind Subject Badge */}
        {captionStyle?.behindSubject && (
          <div className="absolute bottom-2 left-2">
            <Badge variant="outline" className="bg-black/60 text-white text-[10px]">
              Behind Subject
            </Badge>
          </div>
        )}
      </div>

      {/* Info Section */}
      <div className="p-3 space-y-2">
        {/* Name and Status */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <h4 className="font-medium text-sm truncate">{profile.name}</h4>
            {profile.description && (
              <p className="text-xs text-muted-foreground line-clamp-1">
                {profile.description}
              </p>
            )}
          </div>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <div>
                  {profile.is_public ? (
                    <Globe className="h-3.5 w-3.5 text-muted-foreground" />
                  ) : (
                    <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                  )}
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <p>{profile.is_public ? "Public" : "Private"}</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>

        {/* Stats */}
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {/* Font Info */}
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger className="flex items-center gap-1">
                <Type className="h-3 w-3" />
                <span className="truncate max-w-[60px]">
                  {captionStyle?.fontFamily?.split(",")[0] || "Inter"}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                <p>
                  {captionStyle?.fontFamily || "Inter"}, {captionStyle?.fontSize || 24}
                  px
                </p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          {/* Pacing Info */}
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger className="flex items-center gap-1">
                <Zap className="h-3 w-3" />
                <span>{getPacingDescription(pacing?.cutsPerMinute || 0)}</span>
              </TooltipTrigger>
              <TooltipContent>
                <p>
                  {pacing?.cutsPerMinute || 0} cuts/min, avg{" "}
                  {((pacing?.averageCutLengthMs || 2000) / 1000).toFixed(1)}s
                </p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          {/* Color Palette */}
          <div className="flex items-center gap-0.5">
            <Palette className="h-3 w-3 mr-1" />
            {dominantColors.map((color, i) => (
              <div
                key={i}
                className="w-3 h-3 rounded-full border border-border"
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Delete Button (only for non-presets, on hover) */}
      {!isPreset && isHovering && onDelete && (
        <Button
          variant="destructive"
          size="icon"
          className="absolute bottom-2 right-2 h-7 w-7"
          onClick={handleDelete}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      )}

      {/* Hover Overlay */}
      {isHovering && !isSelected && (
        <div className="absolute inset-0 bg-primary/5 pointer-events-none" />
      )}
    </div>
  )
}
