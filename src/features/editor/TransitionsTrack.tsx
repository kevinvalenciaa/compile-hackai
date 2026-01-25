'use client'

import { memo, useCallback } from 'react'
import { useEditorStore } from '@/shared/stores/editorStore'
import { ClipTransitionZone } from './ClipTransitionZone'
import type { TransitionType } from '@/shared/types'

interface TransitionsTrackProps {
  zoom: number
  trackHeight?: number
}

export const TransitionsTrack = memo(function TransitionsTrack({
  zoom,
  trackHeight = 40,
}: TransitionsTrackProps) {
  const { clips, clipTransitions, setClipTransition } = useEditorStore()

  const handleSetTransition = useCallback((
    fromClipId: string,
    type: TransitionType,
    duration: number,
    audioOffset?: number
  ) => {
    setClipTransition(fromClipId, { type, duration, audioOffset })
  }, [setClipTransition])

  const handleRemoveTransition = useCallback((fromClipId: string) => {
    setClipTransition(fromClipId, null)
  }, [setClipTransition])

  // Only show transitions between clips (not after the last clip)
  if (clips.length < 2) {
    return (
      <div
        className="relative border-b bg-muted/10"
        style={{ height: trackHeight }}
      >
        <div className="flex items-center justify-center h-full text-xs text-muted-foreground/50">
          Add more clips to create transitions
        </div>
      </div>
    )
  }

  return (
    <div
      className="relative border-b bg-muted/10"
      style={{ height: trackHeight }}
    >
      {clips.slice(0, -1).map((clipData, index) => {
        const nextClip = clips[index + 1]
        if (!nextClip) return null

        // Calculate position at the boundary between clips
        let position = 0
        for (let i = 0; i <= index; i++) {
          position += clips[i].clip.duration_ms || 0
        }
        const x = (position / 1000) * zoom

        const transition = clipTransitions.get(clipData.clip.id) || null

        return (
          <ClipTransitionZone
            key={`transition-${clipData.clip.id}`}
            fromClip={clipData.clip}
            toClip={nextClip.clip}
            transition={transition}
            position={x}
            zoom={zoom}
            onSetTransition={(type, duration, audioOffset) =>
              handleSetTransition(clipData.clip.id, type, duration, audioOffset)
            }
            onRemoveTransition={() => handleRemoveTransition(clipData.clip.id)}
          />
        )
      })}
    </div>
  )
})
