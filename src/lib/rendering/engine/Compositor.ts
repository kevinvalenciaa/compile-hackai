/**
 * PIXI.js Compositor for Compile
 *
 * Core rendering engine that manages the canvas, effects, and playback.
 * Adapted from OmniClip's Compositor with dependencies stripped.
 */

import * as PIXI from 'pixi.js'
import { VideoManager } from './VideoManager'
import { ImageManager } from './ImageManager'
import type {
  AnyEffect,
  VideoEffect,
  ImageEffect,
  RenderSettings,
  VisualEffect,
  CompositorEvents,
} from '../types'

type EventCallback<T> = (data: T) => void

/**
 * Main compositor class - manages PIXI application and effect rendering
 */
export class Compositor {
  /** PIXI Application instance */
  public app: PIXI.Application

  /** Current playhead position in milliseconds */
  public timecode = 0

  /** Frames per second */
  public timebase = 30

  /** Currently visible effects */
  public currentlyPlayedEffects = new Map<string, AnyEffect>()

  /** Effect managers */
  public videoManager: VideoManager
  public imageManager: ImageManager

  /** Playback state */
  private isPlaying = false
  private lastTime = 0
  private pauseTime = 0
  private animationFrameId: number | null = null

  /** Track count for z-index calculation */
  private trackCount = 5

  /** Event listeners */
  private eventListeners: {
    [K in keyof CompositorEvents]?: Set<EventCallback<Parameters<CompositorEvents[K]>[0]>>
  } = {}

  /** Whether the compositor has been initialized */
  private initialized = false

  constructor(settings: RenderSettings) {
    // Create PIXI application
    this.app = new PIXI.Application({
      width: settings.width,
      height: settings.height,
      backgroundColor: settings.backgroundColor,
      resolution: settings.resolution ?? window.devicePixelRatio ?? 1,
      autoDensity: true,
      antialias: true,
    })

    // Enable sorting for z-index
    this.app.stage.sortableChildren = true
    this.app.stage.interactive = true
    this.app.stage.hitArea = this.app.screen

    // Initialize managers
    this.videoManager = new VideoManager(this.app.stage)
    this.imageManager = new ImageManager(this.app.stage)

    // Set up click handler for effect selection
    this.app.stage.on('pointerdown', this.handleStageClick.bind(this))

    this.initialized = true
  }

  /**
   * Mount the canvas to a DOM container
   */
  mount(container: HTMLElement): void {
    const canvas = this.app.view as HTMLCanvasElement
    // Make canvas fill its container while maintaining aspect ratio
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.objectFit = 'contain'
    container.appendChild(canvas)
  }

  /**
   * Unmount the canvas from its container
   */
  unmount(): void {
    const canvas = this.app.view as HTMLCanvasElement
    if (canvas.parentElement) {
      canvas.parentElement.removeChild(canvas)
    }
  }

  /**
   * Add an event listener
   */
  on<K extends keyof CompositorEvents>(
    event: K,
    callback: CompositorEvents[K]
  ): void {
    if (!this.eventListeners[event]) {
      this.eventListeners[event] = new Set()
    }
    this.eventListeners[event]!.add(callback as any)
  }

  /**
   * Remove an event listener
   */
  off<K extends keyof CompositorEvents>(
    event: K,
    callback: CompositorEvents[K]
  ): void {
    this.eventListeners[event]?.delete(callback as any)
  }

  /**
   * Emit an event
   */
  private emit<K extends keyof CompositorEvents>(
    event: K,
    data: Parameters<CompositorEvents[K]>[0]
  ): void {
    this.eventListeners[event]?.forEach((cb) => cb(data))
  }

  /**
   * Handle click on stage for effect selection
   */
  private handleStageClick(e: PIXI.FederatedPointerEvent): void {
    const target = e.target as any
    const effect = target?.effect as VisualEffect | undefined
    this.emit('effectSelected', effect ?? null)
  }

  /**
   * Load effects into the compositor
   */
  async loadEffects(effects: AnyEffect[]): Promise<void> {
    console.log('[Compositor] Loading', effects.length, 'effects')

    // Load video effects
    const videoEffects = effects.filter((e): e is VideoEffect => e.kind === 'video')
    console.log('[Compositor] Video effects to load:', videoEffects.length)
    for (const effect of videoEffects) {
      if (!this.videoManager.has(effect.id)) {
        try {
          await this.videoManager.addVideoEffect(effect)
          console.log('[Compositor] Loaded video effect:', effect.id)
        } catch (err) {
          console.error('[Compositor] Failed to load video effect:', effect.id, err)
        }
      }
    }

    // Load image effects
    const imageEffects = effects.filter((e): e is ImageEffect => e.kind === 'image')
    console.log('[Compositor] Image effects to load:', imageEffects.length)
    for (const effect of imageEffects) {
      if (!this.imageManager.has(effect.id)) {
        try {
          await this.imageManager.addImageEffect(effect)
          console.log('[Compositor] Loaded image effect:', effect.id)
        } catch (err) {
          console.error('[Compositor] Failed to load image effect:', effect.id, err)
        }
      }
    }

    // Force update all video textures to ensure they have decoded frames
    // This is critical for displaying the first frame instead of black
    this.videoManager.forceUpdateAllTextures()
  }

  /**
   * Compose effects at a specific timecode
   */
  composeEffects(effects: AnyEffect[], timecode: number): void {
    if (!this.initialized) return

    this.timecode = timecode

    // Get effects that should be visible at this timecode
    const visibleEffects = this.getEffectsAtTimecode(effects, timecode)

    // Log occasionally (not every frame to avoid spam)
    if (Math.floor(timecode / 1000) !== Math.floor((this.timecode - 100) / 1000)) {
      console.log('[Compositor] Compose at', timecode, 'ms, visible:', visibleEffects.length, 'effects')
    }

    // Determine what to add and remove
    const currentIds = new Set(this.currentlyPlayedEffects.keys())
    const newIds = new Set(visibleEffects.map((e) => e.id))

    // Effects to remove
    for (const id of currentIds) {
      if (!newIds.has(id)) {
        this.removeEffectFromCanvas(id)
      }
    }

    // Effects to add
    for (const effect of visibleEffects) {
      if (!currentIds.has(effect.id)) {
        this.addEffectToCanvas(effect)
      }
    }

    // Update currently played effects
    this.currentlyPlayedEffects.clear()
    for (const effect of visibleEffects) {
      this.currentlyPlayedEffects.set(effect.id, effect)
    }

    // Update effect positions/properties
    this.updateEffects(visibleEffects)

    // Sort children by z-index
    this.app.stage.sortChildren()

    // Render
    this.app.render()
  }

  /**
   * Initial composition that waits for all video seeks to complete
   * Call this after loadEffects for the first render to ensure no black frames
   */
  async composeEffectsAsync(effects: AnyEffect[], timecode: number): Promise<void> {
    if (!this.initialized) return

    this.timecode = timecode

    // Get effects that should be visible at this timecode
    const visibleEffects = this.getEffectsAtTimecode(effects, timecode)
    console.log('[Compositor] Async compose at', timecode, 'ms, visible:', visibleEffects.length, 'effects')

    // Determine what to add and remove
    const currentIds = new Set(this.currentlyPlayedEffects.keys())
    const newIds = new Set(visibleEffects.map((e) => e.id))

    // Effects to remove
    for (const id of currentIds) {
      if (!newIds.has(id)) {
        this.removeEffectFromCanvas(id)
      }
    }

    // Effects to add - await all seeks for initial render
    const addPromises: Promise<void>[] = []
    for (const effect of visibleEffects) {
      if (!currentIds.has(effect.id)) {
        const zIndex = this.trackCount - effect.track

        if (effect.kind === 'video') {
          this.videoManager.addToStage(effect.id, zIndex)
          const currentTime = this.getEffectCurrentTime(effect)
          // Await seek for initial render to ensure texture is updated
          addPromises.push(this.videoManager.seek(effect.id, currentTime))
        } else if (effect.kind === 'image') {
          this.imageManager.addToStage(effect.id, zIndex)
        }
      }
    }

    // Wait for all seeks to complete
    await Promise.all(addPromises)

    // Force update all video textures to ensure they have the seeked frames
    this.videoManager.forceUpdateAllTextures()

    // Update currently played effects
    this.currentlyPlayedEffects.clear()
    for (const effect of visibleEffects) {
      this.currentlyPlayedEffects.set(effect.id, effect)
    }

    // Update effect positions/properties
    this.updateEffects(visibleEffects)

    // Sort children by z-index
    this.app.stage.sortChildren()

    // Render
    this.app.render()
    console.log('[Compositor] Async compose complete, rendered first frame')
  }

  /**
   * Get effects that should be visible at a specific timecode
   */
  private getEffectsAtTimecode(effects: AnyEffect[], timecode: number): AnyEffect[] {
    return effects.filter((effect) => {
      const effectStart = effect.start_at_position
      const effectEnd = effect.start_at_position + (effect.end - effect.start)
      return effectStart <= timecode && timecode < effectEnd
    })
  }

  /**
   * Add an effect to the canvas
   */
  private addEffectToCanvas(effect: AnyEffect): void {
    const zIndex = this.trackCount - effect.track

    if (effect.kind === 'video') {
      this.videoManager.addToStage(effect.id, zIndex)
      // Seek to correct time
      // Note: seek() now handles time 0 by using 0.1s offset and updates texture
      const currentTime = this.getEffectCurrentTime(effect)
      // Don't await - for render loop performance
      // The texture was already pre-loaded with a frame during addVideoEffect()
      this.videoManager.seek(effect.id, currentTime)
    } else if (effect.kind === 'image') {
      this.imageManager.addToStage(effect.id, zIndex)
    }
  }

  /**
   * Remove an effect from the canvas
   */
  private removeEffectFromCanvas(id: string): void {
    const effect = this.currentlyPlayedEffects.get(id)
    if (!effect) return

    if (effect.kind === 'video') {
      this.videoManager.removeFromStage(id)
      this.videoManager.pause(id)
    } else if (effect.kind === 'image') {
      this.imageManager.removeFromStage(id)
    }

    this.currentlyPlayedEffects.delete(id)
  }

  /**
   * Update effect sprites from current state
   */
  private updateEffects(effects: AnyEffect[]): void {
    for (const effect of effects) {
      if (effect.kind === 'video') {
        this.videoManager.updateFromEffect(effect as VideoEffect)
      } else if (effect.kind === 'image') {
        this.imageManager.updateFromEffect(effect as ImageEffect)
      }
    }
  }

  /**
   * Get the current time within an effect relative to the global timecode
   */
  private getEffectCurrentTime(effect: AnyEffect): number {
    const currentTime = this.timecode - effect.start_at_position + effect.start
    return currentTime / 1000 // Convert to seconds for video element
  }

  /**
   * Seek to a specific timecode
   */
  async seek(timecode: number, effects: AnyEffect[]): Promise<void> {
    this.timecode = timecode

    // Compose to show correct effects
    this.composeEffects(effects, timecode)

    // Seek all visible video effects
    for (const effect of this.currentlyPlayedEffects.values()) {
      if (effect.kind === 'video') {
        const currentTime = this.getEffectCurrentTime(effect)
        await this.videoManager.seek(effect.id, currentTime)
      }
    }

    this.app.render()
    this.emit('seeked', timecode)
  }

  /**
   * Start playback
   */
  play(effects: AnyEffect[]): void {
    if (this.isPlaying) return

    this.isPlaying = true
    this.lastTime = performance.now() - this.pauseTime

    // Start video playback
    this.videoManager.playAll()

    // Start animation loop
    this.startPlaybackLoop(effects)

    this.emit('playbackChange', true)
  }

  /**
   * Pause playback
   */
  pause(): void {
    if (!this.isPlaying) return

    this.isPlaying = false
    this.pauseTime = performance.now() - this.lastTime

    // Stop video playback
    this.videoManager.pauseAll()

    // Stop animation loop
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId)
      this.animationFrameId = null
    }

    this.emit('playbackChange', false)
  }

  /**
   * Toggle playback
   */
  toggle(effects: AnyEffect[]): void {
    if (this.isPlaying) {
      this.pause()
    } else {
      this.play(effects)
    }
  }

  /**
   * Start the playback animation loop
   */
  private startPlaybackLoop(effects: AnyEffect[]): void {
    const loop = () => {
      if (!this.isPlaying) return

      const now = performance.now()
      const elapsed = now - this.lastTime
      this.lastTime = now

      this.timecode += elapsed
      this.emit('timeUpdate', this.timecode)

      this.composeEffects(effects, this.timecode)

      this.animationFrameId = requestAnimationFrame(loop)
    }

    this.animationFrameId = requestAnimationFrame(loop)
  }

  /**
   * Set the canvas resolution
   */
  setResolution(width: number, height: number): void {
    this.app.renderer.resize(width, height)
  }

  /**
   * Set the timebase (FPS)
   */
  setTimebase(fps: number): void {
    this.timebase = fps
  }

  /**
   * Set track count for z-index calculation
   */
  setTrackCount(count: number): void {
    this.trackCount = count
  }

  /**
   * Clear the canvas
   */
  clear(): void {
    this.app.stage.removeChildren()
    this.currentlyPlayedEffects.clear()
  }

  /**
   * Clean up and destroy the compositor
   */
  destroy(): void {
    this.pause()
    this.unmount()
    this.videoManager.destroy()
    this.imageManager.destroy()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.app.destroy(true, { children: true, texture: true, baseTexture: true } as any)
    this.eventListeners = {}
  }

  /**
   * Get the canvas element
   */
  get canvas(): HTMLCanvasElement {
    return this.app.view as HTMLCanvasElement
  }

  /**
   * Get current playback state
   */
  get playing(): boolean {
    return this.isPlaying
  }
}
