'use client'

import { useState, useCallback, memo } from 'react'
import { cn } from '@/shared/lib/utils'
import { Plus, ArrowRightLeft } from 'lucide-react'
import { TransitionPicker } from './TransitionPicker'
import type { ClipTransition, TransitionType, Clip } from '@/shared/types'

interface ClipTransitionZoneProps {
  fromClip: Clip
  toClip: Clip
  transition: ClipTransition | null
  position: number // x position in pixels
  zoom: number // pixels per second
  onSetTransition: (type: TransitionType, duration: number, audioOffset?: number) => void
  onRemoveTransition: () => void
}

export const ClipTransitionZone = memo(function ClipTransitionZone({
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  fromClip, // Reserved for future use (e.g., tooltip showing clip names)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  toClip,   // Reserved for future use
  transition,
  position,
  zoom,
  onSetTransition,
  onRemoveTransition,
}: ClipTransitionZoneProps) {
  const [isHovered, setIsHovered] = useState(false)
  const [isPickerOpen, setIsPickerOpen] = useState(false)

  const handleClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    setIsPickerOpen(true)
  }, [])

  const handleSelectTransition = useCallback((type: TransitionType, duration: number, audioOffset?: number) => {
    onSetTransition(type, duration, audioOffset)
    setIsPickerOpen(false)
  }, [onSetTransition])

  const handleRemoveTransition = useCallback(() => {
    onRemoveTransition()
    setIsPickerOpen(false)
  }, [onRemoveTransition])

  // Calculate visual width for transition indicator
  const transitionWidth = transition ? (transition.duration / 1000) * zoom : 0
  const halfTransitionWidth = transitionWidth / 2

  return (
    <div
      className={cn(
        "absolute top-0 bottom-0 flex items-center justify-center cursor-pointer z-10",
        "transition-all duration-150",
        isHovered || isPickerOpen ? "w-8" : "w-6"
      )}
      style={{
        left: position - (isHovered || isPickerOpen ? 16 : 12),
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => !isPickerOpen && setIsHovered(false)}
      onClick={handleClick}
    >
      {/* Transition duration indicator (visual overlay on clips) */}
      {transition && transition.type !== 'cut' && (
        <>
          {/* Left overlap indicator */}
          <div
            className="absolute top-1 bottom-1 bg-purple-500/30 rounded-r-none rounded-l-sm pointer-events-none"
            style={{
              right: '50%',
              width: halfTransitionWidth,
            }}
          />
          {/* Right overlap indicator */}
          <div
            className="absolute top-1 bottom-1 bg-purple-500/30 rounded-l-none rounded-r-sm pointer-events-none"
            style={{
              left: '50%',
              width: halfTransitionWidth,
            }}
          />
        </>
      )}

      {/* Diamond/Icon indicator */}
      <div
        className={cn(
          "relative flex items-center justify-center",
          "w-5 h-5 rounded-sm rotate-45",
          "border-2 transition-all duration-150",
          transition && transition.type !== 'cut'
            ? "bg-purple-500 border-purple-400 shadow-md shadow-purple-500/30"
            : isHovered || isPickerOpen
              ? "bg-muted border-muted-foreground/50 shadow-sm"
              : "bg-background border-border hover:border-muted-foreground/50"
        )}
      >
        <div className="-rotate-45">
          {transition && transition.type !== 'cut' ? (
            <ArrowRightLeft className="w-3 h-3 text-white" />
          ) : (
            <Plus 
              className={cn(
                "w-3 h-3 transition-colors",
                isHovered || isPickerOpen ? "text-foreground" : "text-muted-foreground"
              )} 
            />
          )}
        </div>
      </div>

      {/* Transition type label on hover */}
      {(isHovered || isPickerOpen) && transition && transition.type !== 'cut' && (
        <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap">
          <span className="text-[10px] font-medium text-purple-400 capitalize">
            {transition.type.replace(/([A-Z])/g, ' $1').trim()}
          </span>
        </div>
      )}

      {/* Transition Picker Popover */}
      {isPickerOpen && (
        <TransitionPicker
          currentTransition={transition}
          onSelect={handleSelectTransition}
          onRemove={transition ? handleRemoveTransition : undefined}
          onClose={() => {
            setIsPickerOpen(false)
            setIsHovered(false)
          }}
        />
      )}
    </div>
  )
})
