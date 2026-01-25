/**
 * Video Manager for PIXI.js Compositor
 *
 * Handles video textures, playback, and rendering.
 * Adapted from OmniClip's VideoManager with Lit dependencies removed.
 */

import * as PIXI from 'pixi.js'
import type { VideoEffect } from '../types'

interface VideoObject {
  sprite: PIXI.Sprite
  element: HTMLVideoElement
  texture: PIXI.Texture
}

/**
 * Manages video effects on the PIXI stage
 */
export class VideoManager extends Map<string, VideoObject> {
  private effectCanvas = new Map<string, HTMLCanvasElement>()

  constructor(private stage: PIXI.Container) {
    super()
  }

  /**
   * Add a video effect to the manager (prepares for rendering)
   */
  async addVideoEffect(effect: VideoEffect): Promise<void> {
    console.log('[VideoManager] Loading video:', effect.id, 'from:', effect.sourceUrl?.substring(0, 80))

    // Create video element
    const element = document.createElement('video')
    element.src = effect.sourceUrl
    element.crossOrigin = 'anonymous'
    element.preload = 'auto'
    element.muted = true // Start muted to allow autoplay
    element.playsInline = true

    // Wait for video metadata to load with timeout
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        console.error('[VideoManager] Video load timeout:', effect.id)
        reject(new Error(`Video load timeout: ${effect.sourceUrl}`))
      }, 30000) // 30 second timeout

      element.onloadedmetadata = () => {
        clearTimeout(timeout)
        console.log('[VideoManager] Video metadata loaded:', effect.id, element.videoWidth, 'x', element.videoHeight)
        resolve()
      }
      element.onerror = (e) => {
        clearTimeout(timeout)
        console.error('[VideoManager] Video load error:', effect.id, e)
        reject(new Error(`Failed to load video: ${effect.sourceUrl}`))
      }
    })

    // Set dimensions from metadata if not provided
    const width = effect.rect.width || element.videoWidth
    const height = effect.rect.height || element.videoHeight

    element.width = width
    element.height = height

    // Create PIXI texture from video
    const texture = PIXI.Texture.from(element)
    const resource = texture.baseTexture.resource as any
    resource.autoPlay = false
    // Enable auto update for video texture during playback
    resource.autoUpdate = true

    // Create sprite
    const sprite = new PIXI.Sprite(texture)
    // Use anchor for centering (simpler than pivot)
    sprite.anchor.set(0.5, 0.5)
    sprite.x = effect.rect.position_on_canvas.x
    sprite.y = effect.rect.position_on_canvas.y
    sprite.scale.set(effect.rect.scaleX, effect.rect.scaleY)
    sprite.rotation = effect.rect.rotation * (Math.PI / 180)
    sprite.eventMode = 'static'
    sprite.cursor = 'pointer'
    ;(sprite as any).effect = effect
    ;(sprite as any).effectId = effect.id

    console.log('[VideoManager] Sprite created:', effect.id)
    console.log('  - position:', sprite.x, sprite.y)
    console.log('  - scale:', sprite.scale.x, sprite.scale.y)
    console.log('  - texture:', texture.width, 'x', texture.height)
    console.log('  - effect.rect:', JSON.stringify(effect.rect))

    this.set(effect.id, { sprite, element, texture })

    // Create offscreen canvas for decoded frame rendering during export
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.imageSmoothingEnabled = false
    }
    this.effectCanvas.set(effect.id, canvas)
  }

  /**
   * Add video sprite to the stage
   */
  addToStage(effectId: string, zIndex: number): void {
    const video = this.get(effectId)
    if (video) {
      video.sprite.zIndex = zIndex
      this.stage.addChild(video.sprite)
    }
  }

  /**
   * Remove video sprite from the stage
   */
  removeFromStage(effectId: string): void {
    const video = this.get(effectId)
    if (video) {
      this.stage.removeChild(video.sprite)
    }
  }

  /**
   * Update sprite properties from effect
   */
  updateFromEffect(effect: VideoEffect): void {
    const video = this.get(effect.id)
    if (!video) return

    const { sprite } = video
    sprite.x = effect.rect.position_on_canvas.x
    sprite.y = effect.rect.position_on_canvas.y
    sprite.scale.set(effect.rect.scaleX, effect.rect.scaleY)
    sprite.rotation = effect.rect.rotation * (Math.PI / 180)
    // anchor is already set to 0.5, 0.5 - no need to update pivot
    ;(sprite as any).effect = effect
  }

  /**
   * Seek video to specific time
   */
  async seek(effectId: string, timeSeconds: number): Promise<void> {
    const video = this.get(effectId)
    if (!video) return

    video.element.currentTime = timeSeconds
    await new Promise<void>((resolve) => {
      const handler = () => {
        video.element.removeEventListener('seeked', handler)
        resolve()
      }
      video.element.addEventListener('seeked', handler, { once: true })
      // Fallback timeout
      setTimeout(resolve, 100)
    })
  }

  /**
   * Play video
   */
  async play(effectId: string): Promise<void> {
    const video = this.get(effectId)
    if (video && video.element.paused) {
      try {
        await video.element.play()
      } catch (e) {
        // Autoplay may be blocked, that's ok
        console.warn('Video autoplay blocked:', e)
      }
    }
  }

  /**
   * Pause video
   */
  pause(effectId: string): void {
    const video = this.get(effectId)
    if (video && !video.element.paused) {
      video.element.pause()
    }
  }

  /**
   * Play all currently visible videos
   */
  async playAll(): Promise<void> {
    for (const [id] of this) {
      await this.play(id)
    }
  }

  /**
   * Pause all videos
   */
  pauseAll(): void {
    for (const [id] of this) {
      this.pause(id)
    }
  }

  /**
   * Set video muted state
   */
  setMuted(effectId: string, muted: boolean): void {
    const video = this.get(effectId)
    if (video) {
      video.element.muted = muted
    }
  }

  /**
   * Draw a decoded video frame (for export)
   */
  drawDecodedFrame(effectId: string, frame: VideoFrame): void {
    const video = this.get(effectId)
    const canvas = this.effectCanvas.get(effectId)
    if (!video || !canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    canvas.width = video.sprite.width
    canvas.height = video.sprite.height
    ctx.drawImage(frame, 0, 0, video.sprite.width, video.sprite.height)

    const texture = PIXI.Texture.from(canvas)
    video.sprite.texture = texture
  }

  /**
   * Reset video to use original texture (after export)
   */
  reset(effectId: string): void {
    const video = this.get(effectId)
    if (video) {
      video.sprite.texture = video.texture
    }
  }

  /**
   * Remove a video effect
   */
  removeEffect(effectId: string): void {
    const video = this.get(effectId)
    if (video) {
      this.stage.removeChild(video.sprite)
      video.element.pause()
      video.element.src = ''
      video.texture.destroy(true)
      video.sprite.destroy()
    }
    this.delete(effectId)
    this.effectCanvas.delete(effectId)
  }

  /**
   * Clean up all resources
   */
  destroy(): void {
    for (const [id] of this) {
      this.removeEffect(id)
    }
    this.clear()
    this.effectCanvas.clear()
  }
}
