/**
 * Image Manager for PIXI.js Compositor
 *
 * Handles image/B-roll textures and rendering.
 * Adapted from OmniClip's ImageManager.
 */

import * as PIXI from 'pixi.js'
import type { ImageEffect } from '../types'

interface ImageObject {
  sprite: PIXI.Sprite
  texture: PIXI.Texture
}

/**
 * Manages image effects (B-roll, overlays) on the PIXI stage
 */
export class ImageManager extends Map<string, ImageObject> {
  constructor(private stage: PIXI.Container) {
    super()
  }

  /**
   * Add an image effect to the manager
   */
  async addImageEffect(effect: ImageEffect): Promise<void> {
    // Load texture from URL
    const texture = await PIXI.Assets.load(effect.sourceUrl)

    // Create sprite
    const sprite = new PIXI.Sprite(texture)
    sprite.pivot.set(effect.rect.pivot.x, effect.rect.pivot.y)
    sprite.x = effect.rect.position_on_canvas.x
    sprite.y = effect.rect.position_on_canvas.y
    sprite.scale.set(effect.rect.scaleX, effect.rect.scaleY)
    sprite.rotation = effect.rect.rotation * (Math.PI / 180)
    sprite.width = effect.rect.width
    sprite.height = effect.rect.height
    sprite.eventMode = 'static'
    sprite.cursor = 'pointer'
    ;(sprite as any).effect = effect
    ;(sprite as any).effectId = effect.id

    this.set(effect.id, { sprite, texture })
  }

  /**
   * Add image sprite to the stage
   */
  addToStage(effectId: string, zIndex: number): void {
    const image = this.get(effectId)
    if (image) {
      image.sprite.zIndex = zIndex
      this.stage.addChild(image.sprite)
    }
  }

  /**
   * Remove image sprite from the stage
   */
  removeFromStage(effectId: string): void {
    const image = this.get(effectId)
    if (image) {
      this.stage.removeChild(image.sprite)
    }
  }

  /**
   * Update sprite properties from effect
   */
  updateFromEffect(effect: ImageEffect): void {
    const image = this.get(effect.id)
    if (!image) return

    const { sprite } = image
    sprite.x = effect.rect.position_on_canvas.x
    sprite.y = effect.rect.position_on_canvas.y
    sprite.scale.set(effect.rect.scaleX, effect.rect.scaleY)
    sprite.rotation = effect.rect.rotation * (Math.PI / 180)
    sprite.pivot.set(effect.rect.pivot.x, effect.rect.pivot.y)
    ;(sprite as any).effect = effect
  }

  /**
   * Remove an image effect
   */
  removeEffect(effectId: string): void {
    const image = this.get(effectId)
    if (image) {
      this.stage.removeChild(image.sprite)
      image.sprite.destroy()
    }
    this.delete(effectId)
  }

  /**
   * Clean up all resources
   */
  destroy(): void {
    for (const [id] of this) {
      this.removeEffect(id)
    }
    this.clear()
  }
}
