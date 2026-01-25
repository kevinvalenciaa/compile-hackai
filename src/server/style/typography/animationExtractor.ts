/**
 * Animation Keyframe Extractor
 *
 * Extracts animation characteristics from video frames by tracking
 * text position, scale, and opacity changes across frames.
 */

import Anthropic from '@anthropic-ai/sdk'
import type { CaptionAnimationType } from '@/shared/types/style'

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
})

/**
 * Animation keyframe data
 */
export interface AnimationKeyframe {
  time: number           // Relative time in animation (0-1)
  opacity: number        // 0-1
  scale: { x: number; y: number }
  position: { x: number; y: number }  // Relative offset from center
  rotation: number       // Degrees
}

/**
 * Detected animation style
 */
export interface DetectedAnimation {
  type: CaptionAnimationType
  duration: number         // Estimated duration in ms
  easing: string          // CSS easing function
  keyframes: AnimationKeyframe[]
  cssAnimation: string    // Generated CSS @keyframes
  confidence: number      // 0-1
  description: string
}

/**
 * Text region detected in a frame
 */
interface TextRegion {
  x: number           // Center X (0-1)
  y: number           // Center Y (0-1)
  width: number       // Width (0-1)
  height: number      // Height (0-1)
  opacity: number     // Estimated opacity (0-1)
  scale: number       // Estimated scale (1 = normal)
  text: string        // The text content
}

/**
 * Analyze text animation across multiple frames
 */
export async function extractAnimationKeyframes(
  frames: Array<{ imageBase64: string; timestampMs: number }>
): Promise<DetectedAnimation> {
  if (frames.length < 2) {
    return createDefaultAnimation()
  }

  // Sort frames by timestamp
  const sortedFrames = [...frames].sort((a, b) => a.timestampMs - b.timestampMs)

  // Analyze each frame for text regions
  const frameAnalyses: Array<{
    timestamp: number
    regions: TextRegion[]
  }> = []

  for (const frame of sortedFrames.slice(0, 5)) {
    const analysis = await analyzeFrameForTextMotion(frame.imageBase64)
    if (analysis) {
      frameAnalyses.push({
        timestamp: frame.timestampMs,
        regions: analysis.regions,
      })
    }

    await new Promise(resolve => setTimeout(resolve, 100))
  }

  if (frameAnalyses.length < 2) {
    return createDefaultAnimation()
  }

  // Track text motion across frames
  const motionData = trackTextMotion(frameAnalyses)

  // Classify the animation type
  return classifyAnimation(motionData)
}

/**
 * Analyze a single frame for text positions
 */
async function analyzeFrameForTextMotion(
  imageBase64: string
): Promise<{ regions: TextRegion[] } | null> {
  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: imageBase64,
              },
            },
            {
              type: 'text',
              text: `Analyze the text/caption in this video frame for animation tracking.

For each visible text element, estimate:
- Position (x, y as 0-1 relative to frame)
- Size/scale (width, height as 0-1 relative to frame)
- Opacity (0-1, 1 = fully visible)
- The actual text content

Return JSON only (no markdown):
{
  "regions": [
    {
      "x": 0.5,
      "y": 0.8,
      "width": 0.6,
      "height": 0.1,
      "opacity": 1.0,
      "scale": 1.0,
      "text": "the text content"
    }
  ],
  "hasAnimation": true/false (if text appears mid-animation),
  "animationPhase": "entering|visible|exiting|none"
}

If no text is visible, return: { "regions": [], "hasAnimation": false }

Return ONLY the JSON object.`,
            },
          ],
        },
      ],
    })

    const content = response.content[0]
    if (content.type !== 'text') return null

    let jsonStr = content.text.trim()
    if (jsonStr.startsWith('```')) {
      jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
    }

    try {
      const parsed = JSON.parse(jsonStr)
      return { regions: parsed.regions || [] }
    } catch {
      return null
    }
  } catch (error) {
    console.error('Animation analysis error:', error)
    return null
  }
}

/**
 * Track text motion across frames
 */
interface MotionData {
  hasMotion: boolean
  positionChange: { dx: number; dy: number }
  scaleChange: number
  opacityChange: number
  direction: 'up' | 'down' | 'left' | 'right' | 'zoom-in' | 'zoom-out' | 'fade' | 'none'
  speed: 'slow' | 'normal' | 'fast'
  frames: Array<{
    timestamp: number
    position: { x: number; y: number }
    scale: number
    opacity: number
  }>
}

function trackTextMotion(
  frameAnalyses: Array<{ timestamp: number; regions: TextRegion[] }>
): MotionData {
  const frames: MotionData['frames'] = []

  for (const analysis of frameAnalyses) {
    if (analysis.regions.length > 0) {
      // Use the first/primary text region
      const region = analysis.regions[0]
      frames.push({
        timestamp: analysis.timestamp,
        position: { x: region.x, y: region.y },
        scale: region.scale || 1,
        opacity: region.opacity || 1,
      })
    }
  }

  if (frames.length < 2) {
    return {
      hasMotion: false,
      positionChange: { dx: 0, dy: 0 },
      scaleChange: 0,
      opacityChange: 0,
      direction: 'none',
      speed: 'normal',
      frames,
    }
  }

  // Calculate total changes
  const first = frames[0]
  const last = frames[frames.length - 1]

  const dx = last.position.x - first.position.x
  const dy = last.position.y - first.position.y
  const scaleChange = last.scale - first.scale
  const opacityChange = last.opacity - first.opacity

  // Determine if there's significant motion
  const hasMotion =
    Math.abs(dx) > 0.05 ||
    Math.abs(dy) > 0.05 ||
    Math.abs(scaleChange) > 0.1 ||
    Math.abs(opacityChange) > 0.3

  // Determine direction
  let direction: MotionData['direction'] = 'none'
  if (Math.abs(scaleChange) > Math.abs(dx) && Math.abs(scaleChange) > Math.abs(dy)) {
    direction = scaleChange > 0 ? 'zoom-in' : 'zoom-out'
  } else if (Math.abs(opacityChange) > 0.3) {
    direction = 'fade'
  } else if (Math.abs(dy) > Math.abs(dx)) {
    direction = dy > 0 ? 'down' : 'up'
  } else if (Math.abs(dx) > 0.05) {
    direction = dx > 0 ? 'right' : 'left'
  }

  // Estimate speed based on duration
  const duration = last.timestamp - first.timestamp
  let speed: MotionData['speed'] = 'normal'
  if (duration < 150) {
    speed = 'fast'
  } else if (duration > 400) {
    speed = 'slow'
  }

  return {
    hasMotion,
    positionChange: { dx, dy },
    scaleChange,
    opacityChange,
    direction,
    speed,
    frames,
  }
}

/**
 * Classify animation type based on motion data
 */
function classifyAnimation(motionData: MotionData): DetectedAnimation {
  const { direction, speed, opacityChange, scaleChange, frames } = motionData

  // Map speed to duration
  const durationMap = {
    fast: 150,
    normal: 300,
    slow: 500,
  }
  const duration = durationMap[speed]

  // Map speed to easing
  const easingMap = {
    fast: 'cubic-bezier(0.25, 0.1, 0.25, 1)',
    normal: 'ease-out',
    slow: 'ease-in-out',
  }
  const easing = easingMap[speed]

  // Determine animation type and generate keyframes
  let type: CaptionAnimationType = 'none'
  let keyframes: AnimationKeyframe[] = []
  let cssAnimation = ''
  let description = ''

  if (!motionData.hasMotion) {
    // No motion detected - simple highlight or none
    type = 'highlight'
    keyframes = [
      { time: 0, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
      { time: 1, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
    ]
    description = 'Static text with highlight effect'
    cssAnimation = generateCSSKeyframes('caption-highlight', keyframes)
  } else if (direction === 'zoom-in' || direction === 'zoom-out') {
    // Pop animation
    type = 'pop'
    const startScale = direction === 'zoom-in' ? 0.8 : 1.2
    keyframes = [
      { time: 0, opacity: 0.5, scale: { x: startScale, y: startScale }, position: { x: 0, y: 0 }, rotation: 0 },
      { time: 0.5, opacity: 1, scale: { x: 1.05, y: 1.05 }, position: { x: 0, y: 0 }, rotation: 0 },
      { time: 1, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
    ]
    description = `Pop animation - text ${direction === 'zoom-in' ? 'scales up' : 'scales down'} into view`
    cssAnimation = generateCSSKeyframes('caption-pop', keyframes)
  } else if (direction === 'fade') {
    // Fade animation
    type = 'fade'
    const startOpacity = opacityChange > 0 ? 0 : 1
    const endOpacity = opacityChange > 0 ? 1 : 0
    keyframes = [
      { time: 0, opacity: startOpacity, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
      { time: 1, opacity: endOpacity, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
    ]
    description = `Fade ${opacityChange > 0 ? 'in' : 'out'} animation`
    cssAnimation = generateCSSKeyframes('caption-fade', keyframes)
  } else if (direction === 'up' || direction === 'down') {
    // Slide or bounce
    const slideDistance = Math.abs(motionData.positionChange.dy)

    if (slideDistance > 0.1) {
      // Bounce (larger movement)
      type = 'bounce'
      const startY = direction === 'up' ? 0.1 : -0.1
      keyframes = [
        { time: 0, opacity: 0.5, scale: { x: 1, y: 1 }, position: { x: 0, y: startY }, rotation: 0 },
        { time: 0.5, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: startY * -0.3 }, rotation: 0 },
        { time: 0.7, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: startY * 0.1 }, rotation: 0 },
        { time: 1, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
      ]
      description = `Bounce animation from ${direction}`
    } else {
      // Subtle slide
      type = 'slide'
      const startY = direction === 'up' ? 0.05 : -0.05
      keyframes = [
        { time: 0, opacity: 0, scale: { x: 1, y: 1 }, position: { x: 0, y: startY }, rotation: 0 },
        { time: 1, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
      ]
      description = `Slide animation from ${direction}`
    }
    cssAnimation = generateCSSKeyframes(`caption-${type}`, keyframes)
  } else if (direction === 'left' || direction === 'right') {
    // Horizontal slide
    type = 'slide'
    const startX = direction === 'left' ? -0.1 : 0.1
    keyframes = [
      { time: 0, opacity: 0, scale: { x: 1, y: 1 }, position: { x: startX, y: 0 }, rotation: 0 },
      { time: 1, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
    ]
    description = `Slide animation from ${direction}`
    cssAnimation = generateCSSKeyframes('caption-slide', keyframes)
  } else {
    // Default to pop
    type = 'pop'
    keyframes = [
      { time: 0, opacity: 0.5, scale: { x: 0.8, y: 0.8 }, position: { x: 0, y: 0 }, rotation: 0 },
      { time: 1, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
    ]
    description = 'Default pop animation'
    cssAnimation = generateCSSKeyframes('caption-pop', keyframes)
  }

  // Calculate confidence based on number of frames analyzed
  const confidence = Math.min(0.9, 0.5 + (frames.length / 10))

  return {
    type,
    duration,
    easing,
    keyframes,
    cssAnimation,
    confidence,
    description,
  }
}

/**
 * Generate CSS @keyframes from animation keyframes
 */
function generateCSSKeyframes(name: string, keyframes: AnimationKeyframe[]): string {
  const cssFrames = keyframes.map(kf => {
    const percent = Math.round(kf.time * 100)
    const transforms: string[] = []

    if (kf.scale.x !== 1 || kf.scale.y !== 1) {
      if (kf.scale.x === kf.scale.y) {
        transforms.push(`scale(${kf.scale.x})`)
      } else {
        transforms.push(`scale(${kf.scale.x}, ${kf.scale.y})`)
      }
    }

    if (kf.position.x !== 0 || kf.position.y !== 0) {
      transforms.push(`translate(${kf.position.x * 100}%, ${kf.position.y * 100}%)`)
    }

    if (kf.rotation !== 0) {
      transforms.push(`rotate(${kf.rotation}deg)`)
    }

    const properties: string[] = []

    if (kf.opacity !== 1) {
      properties.push(`    opacity: ${kf.opacity};`)
    }

    if (transforms.length > 0) {
      properties.push(`    transform: ${transforms.join(' ')};`)
    }

    return `  ${percent}% {\n${properties.join('\n')}\n  }`
  })

  return `@keyframes ${name} {\n${cssFrames.join('\n')}\n}`
}

/**
 * Create default animation
 */
function createDefaultAnimation(): DetectedAnimation {
  return {
    type: 'pop',
    duration: 300,
    easing: 'ease-out',
    keyframes: [
      { time: 0, opacity: 0.5, scale: { x: 0.9, y: 0.9 }, position: { x: 0, y: 0 }, rotation: 0 },
      { time: 0.6, opacity: 1, scale: { x: 1.02, y: 1.02 }, position: { x: 0, y: 0 }, rotation: 0 },
      { time: 1, opacity: 1, scale: { x: 1, y: 1 }, position: { x: 0, y: 0 }, rotation: 0 },
    ],
    cssAnimation: `@keyframes caption-pop {
  0% {
    opacity: 0.5;
    transform: scale(0.9);
  }
  60% {
    opacity: 1;
    transform: scale(1.02);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}`,
    confidence: 0.5,
    description: 'Default pop animation',
  }
}

/**
 * Analyze word-by-word timing patterns
 */
export async function analyzeWordTiming(
  frames: Array<{ imageBase64: string; timestampMs: number }>
): Promise<{
  style: 'simultaneous' | 'sequential' | 'word-by-word' | 'karaoke'
  averageDelay: number
  confidence: number
}> {
  if (frames.length < 3) {
    return {
      style: 'simultaneous',
      averageDelay: 0,
      confidence: 0.3,
    }
  }

  // Analyze frames for word appearance patterns
  // This is a simplified version - a more sophisticated approach would
  // track individual words across frames

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 512,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: frames[0].imageBase64,
              },
            },
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: frames[Math.floor(frames.length / 2)].imageBase64,
              },
            },
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: frames[frames.length - 1].imageBase64,
              },
            },
            {
              type: 'text',
              text: `Analyze these 3 sequential video frames to determine how the captions appear.

Caption appearance styles:
- simultaneous: All words appear at once
- sequential: Words appear one after another, left to right
- word-by-word: Current word is highlighted/emphasized, others dimmed
- karaoke: Words progressively highlight as they're spoken

Return JSON only (no markdown):
{
  "style": "simultaneous|sequential|word-by-word|karaoke",
  "confidence": 0.0-1.0,
  "observation": "brief description of what you see"
}

Return ONLY the JSON object.`,
            },
          ],
        },
      ],
    })

    const content = response.content[0]
    if (content.type !== 'text') {
      return { style: 'simultaneous', averageDelay: 0, confidence: 0.3 }
    }

    let jsonStr = content.text.trim()
    if (jsonStr.startsWith('```')) {
      jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
    }

    try {
      const parsed = JSON.parse(jsonStr)
      const style = parsed.style || 'simultaneous'

      // Estimate delay based on style
      let averageDelay = 0
      if (style === 'sequential') {
        averageDelay = 150
      } else if (style === 'word-by-word' || style === 'karaoke') {
        averageDelay = 100
      }

      return {
        style,
        averageDelay,
        confidence: parsed.confidence || 0.5,
      }
    } catch {
      return { style: 'simultaneous', averageDelay: 0, confidence: 0.3 }
    }
  } catch (error) {
    console.error('Word timing analysis error:', error)
    return { style: 'simultaneous', averageDelay: 0, confidence: 0.3 }
  }
}
