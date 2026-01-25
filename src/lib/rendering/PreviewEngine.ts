/**
 * Preview Engine
 *
 * High-level wrapper around the Compositor for easy React integration.
 * Manages the lifecycle of the rendering engine and provides a simple API.
 */

import { Compositor } from './engine/Compositor'
import { compileToEffects } from './adapter/compileToEffects'
import type { Clip, EditorElement, Segment } from '@/shared/types'
import type { AnyEffect, RenderSettings, CompositorEvents } from './types'

/**
 * Editor clip with transcript info (matches useEditorStore)
 */
interface EditorClipWithTranscript {
  clip: Clip
  localUrl?: string
}

/**
 * Preview engine configuration
 */
export interface PreviewEngineConfig {
  /** Container element to mount the canvas */
  container: HTMLElement
  /** Canvas width */
  width: number
  /** Canvas height */
  height: number
  /** Optional background color (default: black) */
  backgroundColor?: number
  /** Frames per second (default: 30) */
  fps?: number
}

/**
 * Preview state for external consumption
 */
export interface PreviewState {
  timecode: number
  isPlaying: boolean
  duration: number
}

/**
 * PreviewEngine - manages PIXI compositor for video preview
 */
export class PreviewEngine {
  private compositor: Compositor
  private effects: AnyEffect[] = []
  private config: PreviewEngineConfig
  private stateListeners = new Set<(state: PreviewState) => void>()
  private duration = 0

  constructor(config: PreviewEngineConfig) {
    this.config = config

    const settings: RenderSettings = {
      width: config.width,
      height: config.height,
      backgroundColor: config.backgroundColor ?? 0x000000,
      resolution: window.devicePixelRatio ?? 1,
      preferWebGL: true,
    }

    this.compositor = new Compositor(settings)
    this.compositor.setTimebase(config.fps ?? 30)
    this.compositor.mount(config.container)

    // Forward events
    this.compositor.on('timeUpdate', this.handleTimeUpdate.bind(this))
    this.compositor.on('playbackChange', this.handlePlaybackChange.bind(this))
  }

  /**
   * Update the preview with new editor state
   * @param clips - Editor clips
   * @param elements - Editor elements
   * @param segments - Timeline segments
   * @param dimensions - Optional canvas dimensions (overrides config)
   */
  async update(
    clips: EditorClipWithTranscript[],
    elements: EditorElement[],
    segments: Segment[],
    dimensions?: { width: number; height: number }
  ): Promise<void> {
    // Update config with provided dimensions
    if (dimensions) {
      this.config.width = dimensions.width
      this.config.height = dimensions.height
      this.compositor.setResolution(dimensions.width, dimensions.height)
    }

    console.log('[PreviewEngine] update() with dimensions:', this.config.width, 'x', this.config.height)

    // Convert editor state to effects
    this.effects = compileToEffects(clips, elements, segments, {
      canvasWidth: this.config.width,
      canvasHeight: this.config.height,
    })

    // Calculate total duration
    this.duration = this.calculateDuration()

    // Load new effects
    await this.compositor.loadEffects(this.effects)

    // Use async compose for initial render to ensure video frames are decoded
    // This prevents black screen on first frame
    await this.compositor.composeEffectsAsync(this.effects, this.compositor.timecode)
  }

  /**
   * Seek to a specific time
   */
  async seek(timeMs: number): Promise<void> {
    await this.compositor.seek(timeMs, this.effects)
    this.notifyStateChange()
  }

  /**
   * Start playback
   */
  play(): void {
    this.compositor.play(this.effects)
  }

  /**
   * Pause playback
   */
  pause(): void {
    this.compositor.pause()
  }

  /**
   * Toggle playback
   */
  toggle(): void {
    this.compositor.toggle(this.effects)
  }

  /**
   * Get current state
   */
  getState(): PreviewState {
    return {
      timecode: this.compositor.timecode,
      isPlaying: this.compositor.playing,
      duration: this.duration,
    }
  }

  /**
   * Subscribe to state changes
   */
  subscribe(listener: (state: PreviewState) => void): () => void {
    this.stateListeners.add(listener)
    return () => this.stateListeners.delete(listener)
  }

  /**
   * Add event listener to compositor
   */
  on<K extends keyof CompositorEvents>(event: K, callback: CompositorEvents[K]): void {
    this.compositor.on(event, callback)
  }

  /**
   * Remove event listener
   */
  off<K extends keyof CompositorEvents>(event: K, callback: CompositorEvents[K]): void {
    this.compositor.off(event, callback)
  }

  /**
   * Resize the canvas
   */
  resize(width: number, height: number): void {
    this.config.width = width
    this.config.height = height
    this.compositor.setResolution(width, height)
  }

  /**
   * Get the canvas element
   */
  get canvas(): HTMLCanvasElement {
    return this.compositor.canvas
  }

  /**
   * Get current timecode
   */
  get timecode(): number {
    return this.compositor.timecode
  }

  /**
   * Get playback state
   */
  get isPlaying(): boolean {
    return this.compositor.playing
  }

  /**
   * Clean up resources
   */
  destroy(): void {
    this.compositor.destroy()
    this.stateListeners.clear()
    this.effects = []
  }

  /**
   * Calculate total duration from effects
   */
  private calculateDuration(): number {
    let maxEnd = 0
    for (const effect of this.effects) {
      const effectEnd = effect.start_at_position + (effect.end - effect.start)
      maxEnd = Math.max(maxEnd, effectEnd)
    }
    return maxEnd
  }

  /**
   * Handle time update from compositor
   */
  private handleTimeUpdate(timecode: number): void {
    this.notifyStateChange()
  }

  /**
   * Handle playback state change
   */
  private handlePlaybackChange(isPlaying: boolean): void {
    this.notifyStateChange()
  }

  /**
   * Notify all state listeners
   */
  private notifyStateChange(): void {
    const state = this.getState()
    this.stateListeners.forEach((listener) => listener(state))
  }
}

/**
 * Create a preview engine instance
 */
export function createPreviewEngine(config: PreviewEngineConfig): PreviewEngine {
  return new PreviewEngine(config)
}
