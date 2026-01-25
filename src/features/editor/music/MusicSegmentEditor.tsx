"use client"

import { memo, useCallback, useState } from "react"
import { useEditorStore } from "@/shared/stores/editorStore"
import { Slider } from "@/shared/components/ui/slider"
import { Button } from "@/shared/components/ui/button"
import { cn } from "@/shared/lib/utils"
import type { Segment } from "@/shared/types"
import {
  Music2,
  Volume2,
  Trash2,
  ChevronDown,
  ChevronUp,
} from "lucide-react"

interface MusicSegmentEditorProps {
  segment: Segment
  onClose: () => void
}

export const MusicSegmentEditor = memo(function MusicSegmentEditor({
  segment,
  onClose,
}: MusicSegmentEditorProps) {
  const { updateSegment, removeSegment } = useEditorStore()
  const [showAdvanced, setShowAdvanced] = useState(false)

  const musicTitle = segment.properties.musicTitle || "Background Music"
  const musicVolume = segment.properties.musicVolume ?? 0.5
  const fadeInMs = segment.properties.musicFadeInMs ?? 500
  const fadeOutMs = segment.properties.musicFadeOutMs ?? 1000
  const originalAudioDucking = segment.properties.originalAudioDucking ?? 0.3

  const handleVolumeChange = useCallback(
    (value: number[]) => {
      updateSegment(segment.id, {
        properties: {
          ...segment.properties,
          musicVolume: value[0],
        },
      })
    },
    [segment.id, segment.properties, updateSegment]
  )

  const handleFadeInChange = useCallback(
    (value: number[]) => {
      updateSegment(segment.id, {
        properties: {
          ...segment.properties,
          musicFadeInMs: value[0],
        },
      })
    },
    [segment.id, segment.properties, updateSegment]
  )

  const handleFadeOutChange = useCallback(
    (value: number[]) => {
      updateSegment(segment.id, {
        properties: {
          ...segment.properties,
          musicFadeOutMs: value[0],
        },
      })
    },
    [segment.id, segment.properties, updateSegment]
  )

  const handleDuckingChange = useCallback(
    (value: number[]) => {
      updateSegment(segment.id, {
        properties: {
          ...segment.properties,
          originalAudioDucking: value[0],
        },
      })
    },
    [segment.id, segment.properties, updateSegment]
  )

  const handleRemove = useCallback(() => {
    removeSegment(segment.id)
    onClose()
  }, [segment.id, removeSegment, onClose])

  return (
    <div
      className="absolute bottom-full left-0 mb-2 z-50"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="bg-popover border border-border/60 rounded-xl shadow-xl overflow-hidden min-w-[280px]">
        {/* Header */}
        <div className="flex items-center gap-2.5 px-3 py-2.5 bg-gradient-to-r from-pink-500/10 to-purple-500/10 border-b border-border/40">
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-pink-500/30 to-purple-500/30 flex items-center justify-center">
            <Music2 className="h-3.5 w-3.5 text-pink-400" />
          </div>
          <span className="text-xs font-medium truncate flex-1">{musicTitle}</span>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            onClick={handleRemove}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>

        {/* Main Volume Control */}
        <div className="p-3">
          <div className="flex items-center gap-3">
            <Volume2 className="h-4 w-4 text-muted-foreground shrink-0" />
            <Slider
              value={[musicVolume]}
              onValueChange={handleVolumeChange}
              min={0}
              max={1}
              step={0.05}
              className="flex-1"
            />
            <span className="text-xs font-medium tabular-nums w-9 text-right text-muted-foreground">
              {Math.round(musicVolume * 100)}%
            </span>
          </div>
        </div>

        {/* Advanced Toggle */}
        <button
          onClick={() => setShowAdvanced(!showAdvanced)}
          className={cn(
            "w-full flex items-center justify-center gap-1.5 py-1.5 text-[10px] text-muted-foreground/70",
            "border-t border-border/40 hover:bg-muted/30 transition-colors",
            showAdvanced && "bg-muted/20"
          )}
        >
          {showAdvanced ? (
            <>
              <ChevronUp className="h-3 w-3" />
              Hide settings
            </>
          ) : (
            <>
              <ChevronDown className="h-3 w-3" />
              More settings
            </>
          )}
        </button>

        {/* Advanced Settings */}
        {showAdvanced && (
          <div className="px-3 pb-3 pt-2 space-y-3 border-t border-border/40 bg-muted/10">
            {/* Original Audio Level */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-muted-foreground">Original audio</span>
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {Math.round(originalAudioDucking * 100)}%
                </span>
              </div>
              <Slider
                value={[originalAudioDucking]}
                onValueChange={handleDuckingChange}
                min={0}
                max={1}
                step={0.05}
                className="w-full"
              />
            </div>

            {/* Fade In/Out */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-muted-foreground">Fade in</span>
                  <span className="text-[10px] text-muted-foreground tabular-nums">
                    {(fadeInMs / 1000).toFixed(1)}s
                  </span>
                </div>
                <Slider
                  value={[fadeInMs]}
                  onValueChange={handleFadeInChange}
                  min={0}
                  max={3000}
                  step={100}
                  className="w-full"
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-muted-foreground">Fade out</span>
                  <span className="text-[10px] text-muted-foreground tabular-nums">
                    {(fadeOutMs / 1000).toFixed(1)}s
                  </span>
                </div>
                <Slider
                  value={[fadeOutMs]}
                  onValueChange={handleFadeOutChange}
                  min={0}
                  max={3000}
                  step={100}
                  className="w-full"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
})
