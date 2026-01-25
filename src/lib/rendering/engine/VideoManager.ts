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

    // CRITICAL: Force the browser to actually decode a video frame
    // The browser may fire 'loadedmetadata' and even 'seeked' without having decoded any frame
    // We need to use a combination of techniques to ensure a frame is ready:
    // 1. Seek to a non-zero time (0.1s) to avoid potential black intro frames
    // 2. Use play() + pause() trick to force frame decode
    // 3. Wait for readyState to indicate frame data is available

    const initialSeekTime = 0.1 // 100ms offset to avoid black first frames
    console.log('[VideoManager] Forcing frame decode at', initialSeekTime, 's for:', effect.id)

    // Step 1: Seek to target time
    element.currentTime = initialSeekTime

    // Step 2: Wait for seek to complete
    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        element.removeEventListener('seeked', onSeeked)
        resolve()
      }
      element.addEventListener('seeked', onSeeked, { once: true })
      // Fallback timeout
      setTimeout(resolve, 500)
    })
    console.log('[VideoManager] Seek complete, readyState:', element.readyState, 'for:', effect.id)

    // Step 3: Use play/pause trick to force frame decode
    // This is the key - browsers often don't decode frames until playback starts
    try {
      const playPromise = element.play()
      if (playPromise) {
        await playPromise
      }
      // Immediately pause after starting
      element.pause()
      console.log('[VideoManager] Play/pause trick complete for:', effect.id)
    } catch (e) {
      // Play might fail due to autoplay restrictions, that's OK
      console.log('[VideoManager] Play/pause failed (autoplay restriction), trying alternative:', effect.id)
    }

    // Step 4: Ensure we have frame data (readyState >= HAVE_CURRENT_DATA means current frame is available)
    if (element.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      console.log('[VideoManager] Waiting for frame data, readyState:', element.readyState, 'for:', effect.id)
      await new Promise<void>((resolve) => {
        const checkReady = () => {
          if (element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
            element.removeEventListener('canplay', checkReady)
            element.removeEventListener('loadeddata', checkReady)
            element.removeEventListener('playing', checkReady)
            resolve()
          }
        }
        element.addEventListener('canplay', checkReady, { once: true })
        element.addEventListener('loadeddata', checkReady, { once: true })
        element.addEventListener('playing', checkReady, { once: true })
        // Also poll in case events don't fire
        const pollInterval = setInterval(() => {
          if (element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
            clearInterval(pollInterval)
            resolve()
          }
        }, 50)
        // Fallback timeout
        setTimeout(() => {
          clearInterval(pollInterval)
          resolve()
        }, 2000)
      })
    }

    console.log('[VideoManager] Frame data ready, readyState:', element.readyState, 'videoWidth:', element.videoWidth, 'for:', effect.id)

    // Create PIXI texture from video
    const texture = PIXI.Texture.from(element)
    const resource = texture.baseTexture.resource as any
    resource.autoPlay = false
    // Enable auto update for video texture during playback
    resource.autoUpdate = true

    // Force the texture to update immediately with the decoded frame
    // This ensures the texture has actual pixel data, not a black frame
    if (resource.update) {
      resource.update()
      console.log('[VideoManager] Forced texture update:', effect.id)
    }
    texture.update()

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

    // Avoid seeking to exactly 0 as many videos have black/blank frames there
    // Use a small offset instead
    const seekTime = timeSeconds < 0.05 ? 0.1 : timeSeconds

    video.element.currentTime = seekTime

    // Wait for seek to complete
    await new Promise<void>((resolve) => {
      const handler = () => {
        video.element.removeEventListener('seeked', handler)
        resolve()
      }
      video.element.addEventListener('seeked', handler, { once: true })
      // Fallback timeout
      setTimeout(resolve, 300)
    })

    // Ensure frame is decoded - use play/pause if needed
    if (video.element.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      try {
        const playPromise = video.element.play()
        if (playPromise) await playPromise
        video.element.pause()
      } catch {
        // Autoplay restrictions - that's OK
      }
    }

    // Force texture update after seek to ensure the new frame is displayed
    // Update both the resource and the texture to ensure WebGL gets the new frame
    const resource = video.texture.baseTexture.resource as any
    if (resource.update) {
      resource.update()
    }
    video.texture.update()
    video.texture.baseTexture.update()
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
   * Force update all video textures
   * Call this to ensure all textures have their latest decoded frames
   */
  forceUpdateAllTextures(): void {
    for (const [id, video] of this) {
      // Update the video resource to pull current frame from HTMLVideoElement
      const resource = video.texture.baseTexture.resource as any
      if (resource.update) {
        resource.update()
      }
      // Update both texture and baseTexture to ensure WebGL sync
      video.texture.update()
      video.texture.baseTexture.update()
      console.log('[VideoManager] Force updated texture:', id, 'videoWidth:', video.element.videoWidth, 'readyState:', video.element.readyState)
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
