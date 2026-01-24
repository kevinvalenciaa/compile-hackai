'use client'

import { useRef, useEffect, useCallback, memo } from 'react'
import type { TransitionType, ClipTransition } from '@/shared/types'

// Custom uniforms for certain transitions
const TRANSITION_UNIFORMS: Record<TransitionType, Record<string, number | number[]>> = {
  cut: {},
  fade: {},
  fadeBlack: { color: [0, 0, 0], colorPhase: 0.4 },
  fadeWhite: { color: [1, 1, 1], colorPhase: 0.4 },
  jCutIn: {},
  jCutOut: {},
  cameraShutter: {},
  zoom: { ratio: 0.2 },
  swipeLeft: { direction: [-1, 0] },
  swipeRight: { direction: [1, 0] },
  swipeUp: { direction: [0, 1] },
  'swipe-left': { direction: [-1, 0] },
  'swipe-right': { direction: [1, 0] },
  'swipe-up': { direction: [0, 1] },
}

// Simple fade transition GLSL shader (fallback)
const FADE_SHADER = `
precision mediump float;
varying vec2 _uv;
uniform sampler2D from, to;
uniform float progress;

void main() {
  gl_FragColor = mix(
    texture2D(from, _uv),
    texture2D(to, _uv),
    progress
  );
}
`

// Fade through color shader
const FADE_COLOR_SHADER = `
precision mediump float;
varying vec2 _uv;
uniform sampler2D from, to;
uniform float progress;
uniform vec3 color;
uniform float colorPhase;

void main() {
  vec4 fromColor = texture2D(from, _uv);
  vec4 toColor = texture2D(to, _uv);
  vec4 midColor = vec4(color, 1.0);
  
  float phase = colorPhase;
  if (progress < phase) {
    gl_FragColor = mix(fromColor, midColor, progress / phase);
  } else {
    gl_FragColor = mix(midColor, toColor, (progress - phase) / (1.0 - phase));
  }
}
`

// Camera shutter effect shader (rapid black flash)
const CAMERA_SHUTTER_SHADER = `
precision mediump float;
varying vec2 _uv;
uniform sampler2D from, to;
uniform float progress;

void main() {
  // Create rapid black flashes
  float flashCount = 3.0;
  float flashPhase = mod(progress * flashCount * 2.0, 2.0);
  float isFlash = step(1.0, flashPhase);
  
  vec4 fromColor = texture2D(from, _uv);
  vec4 toColor = texture2D(to, _uv);
  vec4 black = vec4(0.0, 0.0, 0.0, 1.0);
  
  // Mix between source and black for flash effect
  vec4 current = progress < 0.5 ? fromColor : toColor;
  float flashIntensity = isFlash * (1.0 - abs(progress - 0.5) * 2.0);
  
  gl_FragColor = mix(current, black, flashIntensity * 0.8);
}
`

// Directional warp shader
const DIRECTIONAL_WARP_SHADER = `
precision mediump float;
varying vec2 _uv;
uniform sampler2D from, to;
uniform float progress;
uniform vec2 direction;

const float smoothness = 0.5;

void main() {
  vec2 v = normalize(direction);
  v /= abs(v.x) + abs(v.y);
  float d = v.x * _uv.x + v.y * _uv.y;
  float m = 1.0 - smoothstep(-smoothness, 0.0, d - progress * (1.0 + smoothness));
  gl_FragColor = mix(texture2D(to, _uv), texture2D(from, _uv), m);
}
`

// Zoom in circles shader
const ZOOM_IN_CIRCLES_SHADER = `
precision mediump float;
varying vec2 _uv;
uniform sampler2D from, to;
uniform float progress;
uniform float ratio;

void main() {
  vec2 center = vec2(0.5, 0.5);
  float dist = distance(center, _uv);
  float radius = progress * ratio;
  
  if (dist < radius) {
    gl_FragColor = texture2D(to, _uv);
  } else {
    gl_FragColor = texture2D(from, _uv);
  }
}
`

interface TransitionCanvasProps {
  fromVideo: HTMLVideoElement | null
  toVideo: HTMLVideoElement | null
  transition: ClipTransition
  progress: number // 0.0 to 1.0
  width: number
  height: number
  className?: string
}

export const TransitionCanvas = memo(function TransitionCanvas({
  fromVideo,
  toVideo,
  transition,
  progress,
  width,
  height,
  className,
}: TransitionCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const glRef = useRef<WebGLRenderingContext | null>(null)
  const programRef = useRef<WebGLProgram | null>(null)
  const fromTextureRef = useRef<WebGLTexture | null>(null)
  const toTextureRef = useRef<WebGLTexture | null>(null)
  const isInitializedRef = useRef(false)
  const lastTransitionTypeRef = useRef<TransitionType | null>(null)

  // Get the appropriate shader for the transition type
  const getShaderSource = useCallback((type: TransitionType): string => {
    switch (type) {
      case 'fadeBlack':
      case 'fadeWhite':
        return FADE_COLOR_SHADER
      case 'cameraShutter':
        return CAMERA_SHUTTER_SHADER
      case 'swipeLeft':
      case 'swipeRight':
      case 'swipeUp':
      case 'swipe-left':
      case 'swipe-right':
      case 'swipe-up':
        return DIRECTIONAL_WARP_SHADER
      case 'zoom':
        return ZOOM_IN_CIRCLES_SHADER
      default:
        return FADE_SHADER
    }
  }, [])

  // Initialize WebGL
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      console.error('[TransitionCanvas] Canvas ref is null')
      return
    }

    console.log('[TransitionCanvas] Initializing WebGL...')
    const gl = canvas.getContext('webgl', {
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    })
    if (!gl) {
      console.error('[TransitionCanvas] WebGL not supported')
      return
    }

    console.log('[TransitionCanvas] WebGL context created successfully')
    glRef.current = gl

    // Create vertex shader
    const vertexShader = gl.createShader(gl.VERTEX_SHADER)!
    gl.shaderSource(vertexShader, `
      attribute vec2 position;
      varying vec2 _uv;
      void main() {
        gl_Position = vec4(position, 0.0, 1.0);
        _uv = (position + 1.0) / 2.0;
      }
    `)
    gl.compileShader(vertexShader)

    // Create buffer for full-screen quad
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1,
       1, -1,
      -1,  1,
       1,  1,
    ]), gl.STATIC_DRAW)

    // Create textures
    fromTextureRef.current = createTexture(gl)
    toTextureRef.current = createTexture(gl)

    isInitializedRef.current = true

    return () => {
      glRef.current = null
      programRef.current = null
      isInitializedRef.current = false
    }
  }, [])

  // Compile shader program when transition type changes
  useEffect(() => {
    const gl = glRef.current
    if (!gl || !isInitializedRef.current) return

    const transitionType = transition.type
    
    // Only recompile if transition type changed
    if (lastTransitionTypeRef.current === transitionType && programRef.current) {
      return
    }
    lastTransitionTypeRef.current = transitionType

    // Clean up old program
    if (programRef.current) {
      gl.deleteProgram(programRef.current)
    }

    // Create vertex shader
    const vertexShader = gl.createShader(gl.VERTEX_SHADER)!
    gl.shaderSource(vertexShader, `
      attribute vec2 position;
      varying vec2 _uv;
      void main() {
        gl_Position = vec4(position, 0.0, 1.0);
        _uv = (position + 1.0) / 2.0;
      }
    `)
    gl.compileShader(vertexShader)

    // Create fragment shader
    const fragmentShader = gl.createShader(gl.FRAGMENT_SHADER)!
    const shaderSource = getShaderSource(transitionType)
    gl.shaderSource(fragmentShader, shaderSource)
    gl.compileShader(fragmentShader)

    // Check for compilation errors
    if (!gl.getShaderParameter(fragmentShader, gl.COMPILE_STATUS)) {
      console.error('Fragment shader compilation error:', gl.getShaderInfoLog(fragmentShader))
      return
    }

    // Create program
    const program = gl.createProgram()!
    gl.attachShader(program, vertexShader)
    gl.attachShader(program, fragmentShader)
    gl.linkProgram(program)

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('Program linking error:', gl.getProgramInfoLog(program))
      return
    }

    programRef.current = program
  }, [transition.type, getShaderSource])

  // Store current progress in a ref for animation loop access
  const progressRef = useRef(progress)
  progressRef.current = progress

  // Render frame function
  const renderFrame = useCallback(() => {
    const gl = glRef.current
    const program = programRef.current
    const canvas = canvasRef.current

    if (!gl || !program || !canvas || !fromVideo || !toVideo) return

    // Update canvas size if needed
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
      gl.viewport(0, 0, width, height)
    }

    // Use program
    gl.useProgram(program)

    // Update textures from videos (captures current video frame)
    updateTexture(gl, fromTextureRef.current!, fromVideo)
    updateTexture(gl, toTextureRef.current!, toVideo)

    // Set uniforms
    const progressLoc = gl.getUniformLocation(program, 'progress')
    gl.uniform1f(progressLoc, progressRef.current)

    // Set from texture
    const fromLoc = gl.getUniformLocation(program, 'from')
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, fromTextureRef.current)
    gl.uniform1i(fromLoc, 0)

    // Set to texture
    const toLoc = gl.getUniformLocation(program, 'to')
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, toTextureRef.current)
    gl.uniform1i(toLoc, 1)

    // Set custom uniforms based on transition type
    const uniforms = TRANSITION_UNIFORMS[transition.type]
    for (const [name, value] of Object.entries(uniforms)) {
      const loc = gl.getUniformLocation(program, name)
      if (loc) {
        if (Array.isArray(value)) {
          if (value.length === 2) {
            gl.uniform2fv(loc, value)
          } else if (value.length === 3) {
            gl.uniform3fv(loc, value)
          }
        } else {
          gl.uniform1f(loc, value)
        }
      }
    }

    // Set position attribute
    const positionLoc = gl.getAttribLocation(program, 'position')
    gl.enableVertexAttribArray(positionLoc)
    gl.vertexAttribPointer(positionLoc, 2, gl.FLOAT, false, 0, 0)

    // Draw
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }, [fromVideo, toVideo, width, height, transition.type])

  // Animation loop for smooth rendering during transitions
  useEffect(() => {
    if (!fromVideo || !toVideo) {
      console.log('[TransitionCanvas] Animation loop not starting - missing videos')
      return
    }

    console.log('[TransitionCanvas] Starting animation loop (will wait for WebGL)')
    let animationFrameId: number
    let frameCount = 0
    let isRunning = true

    const animate = () => {
      if (!isRunning) return
      
      // Check if WebGL is ready - keep polling if not
      if (!glRef.current || !programRef.current) {
        if (frameCount === 0) {
          console.log('[TransitionCanvas] Waiting for WebGL initialization...')
        }
        frameCount++
        // Keep trying
        animationFrameId = requestAnimationFrame(animate)
        return
      }

      // Reset frame count once WebGL is ready
      if (frameCount > 0 && frameCount % 60 !== 0) {
        console.log('[TransitionCanvas] WebGL ready, starting actual rendering')
        frameCount = 0
      }

      renderFrame()
      frameCount++
      if (frameCount % 60 === 0) {
        console.log('[TransitionCanvas] Animation frame count:', frameCount, 'progress:', progressRef.current)
      }
      animationFrameId = requestAnimationFrame(animate)
    }

    // Start animation loop
    animationFrameId = requestAnimationFrame(animate)

    return () => {
      console.log('[TransitionCanvas] Stopping animation loop')
      isRunning = false
      cancelAnimationFrame(animationFrameId)
    }
  }, [fromVideo, toVideo, renderFrame, transition.type])

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className={className}
      style={{ display: 'block' }}
    />
  )
})

// Helper to create a WebGL texture
function createTexture(gl: WebGLRenderingContext): WebGLTexture {
  const texture = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  return texture
}

// Helper to update texture from video
function updateTexture(gl: WebGLRenderingContext, texture: WebGLTexture, video: HTMLVideoElement): void {
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
}
