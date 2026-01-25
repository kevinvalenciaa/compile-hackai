'use client'

import { useEffect } from 'react'
import { useEditorStore } from '@/shared/stores/editorStore'

interface TimelineKeyboardHandlerProps {
  containerRef: React.RefObject<HTMLDivElement | null>
}

export function TimelineKeyboardHandler({ containerRef }: TimelineKeyboardHandlerProps) {
  const {
    selectedTimelineClipId,
    selectedSegmentId,
    clips,
    playheadPosition,
    removeClip,
    removeSegment,
    splitClipAtPlayhead,
    clearTimelineSelection,
    setSelectedTimelineClip,
    setSelectedSegmentId,
    undo,
    redo,
    pushEditAction,
  } = useEditorStore()

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Only handle when timeline container or its children are focused
      const container = containerRef.current
      if (!container) return

      // Check if the event target is within the timeline
      const isTimelineFocused = container.contains(document.activeElement) ||
        container === document.activeElement ||
        document.activeElement === document.body

      if (!isTimelineFocused) return

      // Don't handle if typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return
      }

      const isMod = e.metaKey || e.ctrlKey

      // Delete selected segment (B-roll or caption)
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedSegmentId) {
        e.preventDefault()
        removeSegment(selectedSegmentId)
        setSelectedSegmentId(null)
        return
      }

      // Delete selected clip
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedTimelineClipId) {
        e.preventDefault()
        removeClip(selectedTimelineClipId)
        clearTimelineSelection()
      }

      // Split at playhead (Cmd+X or just C for cut)
      if (e.key === 'c' && !isMod && selectedTimelineClipId) {
        e.preventDefault()
        splitClipAtPlayhead(selectedTimelineClipId)
      }

      // Undo
      if (isMod && e.key === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      }

      // Redo
      if (isMod && ((e.key === 'z' && e.shiftKey) || e.key === 'y')) {
        e.preventDefault()
        redo()
      }

      // Escape - clear selection (both clip and segment)
      if (e.key === 'Escape') {
        e.preventDefault()
        clearTimelineSelection()
        setSelectedSegmentId(null)
      }

      // Arrow keys - navigate between clips
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        const currentIndex = clips.findIndex(c => c.clip.id === selectedTimelineClipId)

        if (e.key === 'ArrowLeft') {
          // Select previous clip
          if (currentIndex > 0) {
            setSelectedTimelineClip(clips[currentIndex - 1].clip.id, 'video')
          } else if (currentIndex === -1 && clips.length > 0) {
            // If nothing selected, select the last clip
            setSelectedTimelineClip(clips[clips.length - 1].clip.id, 'video')
          }
        } else {
          // Select next clip
          if (currentIndex < clips.length - 1 && currentIndex !== -1) {
            setSelectedTimelineClip(clips[currentIndex + 1].clip.id, 'video')
          } else if (currentIndex === -1 && clips.length > 0) {
            // If nothing selected, select the first clip
            setSelectedTimelineClip(clips[0].clip.id, 'video')
          }
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    containerRef,
    selectedTimelineClipId,
    selectedSegmentId,
    clips,
    playheadPosition,
    removeClip,
    removeSegment,
    splitClipAtPlayhead,
    clearTimelineSelection,
    setSelectedTimelineClip,
    setSelectedSegmentId,
    undo,
    redo,
    pushEditAction,
  ])

  return null
}
