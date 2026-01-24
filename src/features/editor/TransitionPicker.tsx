'use client'

import { useState, useCallback, useRef, useEffect, memo } from 'react'
import { cn } from '@/shared/lib/utils'
import { Button } from '@/shared/components/ui/button'
import { Slider } from '@/shared/components/ui/slider'
import { Label } from '@/shared/components/ui/label'
import { Separator } from '@/shared/components/ui/separator'
import { 
  ArrowRightLeft, 
  X, 
  Trash2,
  Scissors,
  Blend,
  CircleDot,
  Square,
  Music,
  Zap,
  ZoomIn,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
} from 'lucide-react'
import { TRANSITION_PRESETS, type ClipTransition, type TransitionType, type TransitionInfo } from '@/shared/types'

interface TransitionPickerProps {
  currentTransition: ClipTransition | null
  onSelect: (type: TransitionType, duration: number, audioOffset?: number) => void
  onRemove?: () => void
  onClose: () => void
  /** If true, use absolute positioning relative to parent. If false, no extra positioning */
  positionRelative?: boolean
}

// Icons for each transition type
const transitionIcons: Record<TransitionType, React.ReactNode> = {
  cut: <Scissors className="w-4 h-4" />,
  fade: <Blend className="w-4 h-4" />,
  fadeBlack: <CircleDot className="w-4 h-4" />,
  fadeWhite: <Square className="w-4 h-4" />,
  jCutIn: <Music className="w-4 h-4" />,
  jCutOut: <Music className="w-4 h-4" />,
  cameraShutter: <Zap className="w-4 h-4" />,
  zoom: <ZoomIn className="w-4 h-4" />,
  swipeLeft: <ArrowLeft className="w-4 h-4" />,
  swipeRight: <ArrowRight className="w-4 h-4" />,
  swipeUp: <ArrowUp className="w-4 h-4" />,
  // Legacy
  'swipe-left': <ArrowLeft className="w-4 h-4" />,
  'swipe-right': <ArrowRight className="w-4 h-4" />,
  'swipe-up': <ArrowUp className="w-4 h-4" />,
}

// Category labels
const categoryLabels: Record<string, string> = {
  essential: 'Basic',
  audio: 'Audio-Based',
  creative: 'Creative',
}

export const TransitionPicker = memo(function TransitionPicker({
  currentTransition,
  onSelect,
  onRemove,
  onClose,
  positionRelative = true,
}: TransitionPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [selectedType, setSelectedType] = useState<TransitionType>(
    currentTransition?.type || 'fade'
  )
  const [duration, setDuration] = useState(
    currentTransition?.duration || 500
  )
  const [audioOffset, setAudioOffset] = useState(
    currentTransition?.audioOffset || 300
  )

  // Get the preset info for the selected type
  const selectedPreset = TRANSITION_PRESETS.find(p => p.type === selectedType)

  // Group presets by category
  const groupedPresets = TRANSITION_PRESETS.reduce((acc, preset) => {
    if (!acc[preset.category]) {
      acc[preset.category] = []
    }
    acc[preset.category].push(preset)
    return acc
  }, {} as Record<string, TransitionInfo[]>)

  // Click outside to close
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose()
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [onClose])

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const handleApply = useCallback(() => {
    onSelect(
      selectedType, 
      selectedType === 'cut' ? 0 : duration,
      selectedPreset?.supportsAudioOffset ? audioOffset : undefined
    )
  }, [selectedType, duration, audioOffset, selectedPreset, onSelect])

  const handleTypeSelect = useCallback((type: TransitionType) => {
    setSelectedType(type)
    const preset = TRANSITION_PRESETS.find(p => p.type === type)
    if (preset) {
      setDuration(preset.defaultDuration)
    }
  }, [])

  return (
    <div
      ref={containerRef}
      className={cn(
        "z-50 w-72",
        "bg-popover border border-border rounded-lg shadow-xl",
        "animate-in fade-in-0 zoom-in-95 duration-150",
        positionRelative && "absolute top-full mt-2 left-1/2 -translate-x-1/2"
      )}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b">
        <div className="flex items-center gap-2">
          <ArrowRightLeft className="w-4 h-4 text-purple-400" />
          <span className="text-sm font-medium">Add Transition</span>
        </div>
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      {/* Transition Types Grid */}
      <div className="p-3 space-y-3 max-h-64 overflow-y-auto">
        {Object.entries(groupedPresets).map(([category, presets]) => (
          <div key={category}>
            <div className="text-xs font-medium text-muted-foreground mb-2">
              {categoryLabels[category]}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {presets.map((preset) => (
                <button
                  key={preset.type}
                  className={cn(
                    "flex flex-col items-center justify-center gap-1 p-2 rounded-md",
                    "transition-all duration-150",
                    "hover:bg-accent",
                    selectedType === preset.type
                      ? "bg-purple-500/20 border border-purple-500 text-purple-400"
                      : "bg-muted/50 border border-transparent"
                  )}
                  onClick={() => handleTypeSelect(preset.type)}
                  title={preset.description}
                >
                  {transitionIcons[preset.type]}
                  <span className="text-[10px] font-medium leading-tight text-center">
                    {preset.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <Separator />

      {/* Duration Slider */}
      {selectedType !== 'cut' && (
        <div className="p-3 space-y-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs">Duration</Label>
              <span className="text-xs text-muted-foreground tabular-nums">
                {duration}ms
              </span>
            </div>
            <Slider
              value={[duration]}
              onValueChange={([value]) => setDuration(value)}
              min={100}
              max={2000}
              step={50}
              className="w-full"
            />
          </div>

          {/* Audio Offset for J-cut/L-cut */}
          {selectedPreset?.supportsAudioOffset && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Audio Offset</Label>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {audioOffset}ms
                </span>
              </div>
              <Slider
                value={[audioOffset]}
                onValueChange={([value]) => setAudioOffset(value)}
                min={100}
                max={1000}
                step={50}
                className="w-full"
              />
              <p className="text-[10px] text-muted-foreground">
                {selectedType === 'jCutIn' 
                  ? 'How early the next clip\'s audio starts'
                  : 'How long current clip\'s audio extends'}
              </p>
            </div>
          )}
        </div>
      )}

      <Separator />

      {/* Action Buttons */}
      <div className="flex items-center justify-between p-3">
        {onRemove && currentTransition ? (
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive hover:bg-destructive/10"
            onClick={onRemove}
          >
            <Trash2 className="w-4 h-4 mr-1" />
            Remove
          </Button>
        ) : (
          <div />
        )}
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button 
            size="sm" 
            className="bg-purple-500 hover:bg-purple-600 text-white"
            onClick={handleApply}
          >
            Apply
          </Button>
        </div>
      </div>
    </div>
  )
})
