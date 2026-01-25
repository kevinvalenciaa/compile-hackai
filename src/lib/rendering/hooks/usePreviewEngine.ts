'use client'

/**
 * React Hook for Preview Engine
 *
 * Provides easy integration of the PIXI.js preview engine with React components.
 */

import { useEffect, useRef, useState, useCallback } from 'react'
import { PreviewEngine, createPreviewEngine, PreviewState } from '../PreviewEngine'
import type { Clip, EditorElement, Segment } from '@/shared/types'

/**
 * Editor clip with transcript info
 */
interface EditorClipWithTranscript {
  clip: Clip
  localUrl?: string
}

/**
 * Hook configuration
 */
interface UsePreviewEngineConfig {
  /** Canvas width */
  width: number
  /** Canvas height */
  height: number
  /** Frames per second */
  fps?: number
  /** Background color */
  backgroundColor?: number
  /** Whether the PIXI preview is enabled */
  enabled?: boolean
}

/**
 * Hook return type
 */
interface UsePreviewEngineReturn {
  /** Ref to attach to the container div */
  containerRef: React.RefObject<HTMLDivElement | null>
  /** Current preview state */
  state: PreviewState
  /** Seek to a specific time */
  seek: (timeMs: number) => Promise<void>
  /** Start playback */
  play: () => void
  /** Pause playback */
  pause: () => void
  /** Toggle playback */
  toggle: () => void
  /** Update with new editor state */
  update: (
    clips: EditorClipWithTranscript[],
    elements: EditorElement[],
    segments: Segment[],
    dimensions?: { width: number; height: number }
  ) => Promise<void>
  /** Whether the engine is ready */
  isReady: boolean
  /** Current timecode in ms */
  timecode: number
  /** Whether playing */
  isPlaying: boolean
  /** Total duration in ms */
  duration: number
}

/**
 * Check if PIXI preview is enabled via feature flag
 */
export function isPixiPreviewEnabled(): boolean {
  if (typeof window === 'undefined') return false
  return process.env.NEXT_PUBLIC_PIXI_PREVIEW === 'true'
}

/**
 * Hook for using the PIXI.js preview engine in React
 */
export function usePreviewEngine(
  config: UsePreviewEngineConfig
): UsePreviewEngineReturn {
  const containerRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<PreviewEngine | null>(null)
  const [isReady, setIsReady] = useState(false)
  const [state, setState] = useState<PreviewState>({
    timecode: 0,
    isPlaying: false,
    duration: 0,
  })

  const enabled = config.enabled ?? isPixiPreviewEnabled()

  // Initialize engine - only depends on enabled, NOT on dimensions
  // Dimensions are handled by resize effect to avoid destroying loaded videos
  useEffect(() => {
    console.log('[usePreviewEngine] Init effect running, enabled:', enabled, 'containerRef:', !!containerRef.current)

    if (!enabled) {
      console.log('[usePreviewEngine] Not enabled, skipping init')
      return
    }

    if (!containerRef.current) {
      console.log('[usePreviewEngine] Container ref not ready, skipping init')
      return
    }

    console.log('[usePreviewEngine] Creating engine with dimensions:', config.width, 'x', config.height)

    // Use initial dimensions - will be updated by resize effect
    const engine = createPreviewEngine({
      container: containerRef.current,
      width: config.width || 1920,
      height: config.height || 1080,
      fps: config.fps ?? 30,
      backgroundColor: config.backgroundColor ?? 0x000000,
    })

    engineRef.current = engine
    setIsReady(true)
    console.log('[usePreviewEngine] Engine created, isReady set to true')

    // Subscribe to state changes
    const unsubscribe = engine.subscribe(setState)

    return () => {
      console.log('[usePreviewEngine] Cleanup: destroying engine')
      unsubscribe()
      engine.destroy()
      engineRef.current = null
      setIsReady(false)
    }
  }, [enabled, config.fps, config.backgroundColor]) // Removed config.width/height to prevent recreation

  // Handle resize
  useEffect(() => {
    if (engineRef.current && isReady) {
      engineRef.current.resize(config.width, config.height)
    }
  }, [config.width, config.height, isReady])

  // Update with editor state - also accepts optional dimensions
  const update = useCallback(
    async (
      clips: EditorClipWithTranscript[],
      elements: EditorElement[],
      segments: Segment[],
      dimensions?: { width: number; height: number }
    ) => {
      if (!engineRef.current || !isReady) return
      // Pass dimensions to ensure they're up-to-date before compiling effects
      await engineRef.current.update(clips, elements, segments, dimensions ?? {
        width: config.width,
        height: config.height,
      })
    },
    [isReady, config.width, config.height]
  )

  // Playback controls
  const seek = useCallback(
    async (timeMs: number) => {
      if (!engineRef.current || !isReady) return
      await engineRef.current.seek(timeMs)
    },
    [isReady]
  )

  const play = useCallback(() => {
    if (!engineRef.current || !isReady) return
    engineRef.current.play()
  }, [isReady])

  const pause = useCallback(() => {
    if (!engineRef.current || !isReady) return
    engineRef.current.pause()
  }, [isReady])

  const toggle = useCallback(() => {
    if (!engineRef.current || !isReady) return
    engineRef.current.toggle()
  }, [isReady])

  return {
    containerRef,
    state,
    seek,
    play,
    pause,
    toggle,
    update,
    isReady,
    timecode: state.timecode,
    isPlaying: state.isPlaying,
    duration: state.duration,
  }
}
