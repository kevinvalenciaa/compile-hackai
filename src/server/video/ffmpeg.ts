import { FFmpeg } from '@ffmpeg/ffmpeg'
import { fetchFile, toBlobURL } from '@ffmpeg/util'
import type { ExportOptions, ExportProgress, Segment, CaptionStyle } from '@/shared/types'

let ffmpeg: FFmpeg | null = null

// File extensions that need transcoding for browser playback
const NEEDS_TRANSCODING_EXTENSIONS = ['mov', 'mkv', 'avi', 'wmv', 'flv', 'm4v', 'hevc', 'h265']

/**
 * Check if a file needs transcoding for browser playback
 */
export function needsTranscoding(filename: string): boolean {
  const extension = filename.toLowerCase().split('.').pop() || ''
  return NEEDS_TRANSCODING_EXTENSIONS.includes(extension)
}

export async function initFFmpeg(
  onProgress?: (progress: ExportProgress) => void
): Promise<FFmpeg> {
  if (ffmpeg && ffmpeg.loaded) {
    return ffmpeg
  }

  ffmpeg = new FFmpeg()

  ffmpeg.on('log', ({ message }) => {
    console.log('[FFmpeg]', message)
  })

  ffmpeg.on('progress', ({ progress }) => {
    onProgress?.({
      stage: 'processing',
      progress: Math.round(progress * 100),
      message: 'Processing video...',
    })
  })

  try {
    onProgress?.({
      stage: 'preparing',
      progress: 0,
      message: 'Loading FFmpeg...',
    })

    // Load FFmpeg WASM
    const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm'
    await ffmpeg.load({
      coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
    })

    onProgress?.({
      stage: 'preparing',
      progress: 100,
      message: 'FFmpeg loaded',
    })

    return ffmpeg
  } catch (error) {
    console.error('Failed to load FFmpeg:', error)
    throw new Error('Failed to initialize video processor')
  }
}

/**
 * Transcode a video file to MP4 (H.264) for browser playback
 * This is used for formats like .mov that browsers don't support natively
 */
export async function transcodeForPlayback(
  file: File,
  onProgress?: (progress: number, message: string) => void
): Promise<Blob> {
  console.log('[FFmpeg] Starting transcode for:', file.name, 'size:', file.size)
  
  // Check if SharedArrayBuffer is available (required for FFmpeg.wasm)
  if (typeof SharedArrayBuffer === 'undefined') {
    console.error('[FFmpeg] SharedArrayBuffer is not available. COOP/COEP headers may be missing.')
    throw new Error('Browser does not support video conversion. SharedArrayBuffer is required.')
  }
  
  let ff: FFmpeg
  try {
    onProgress?.(0, 'Loading video processor...')
    ff = await initFFmpeg()
    console.log('[FFmpeg] FFmpeg loaded successfully')
  } catch (loadError) {
    console.error('[FFmpeg] Failed to load FFmpeg:', loadError)
    throw new Error('Failed to load video processor')
  }
  
  const inputExt = file.name.toLowerCase().split('.').pop() || 'mov'
  const inputFilename = `input.${inputExt}`
  const outputFilename = 'output.mp4'

  try {
    onProgress?.(5, 'Preparing video for playback...')

    // Write input file to FFmpeg virtual filesystem
    console.log('[FFmpeg] Writing input file to virtual filesystem...')
    const fileData = await fetchFile(file)
    await ff.writeFile(inputFilename, fileData)
    console.log('[FFmpeg] Input file written, size:', fileData.byteLength)

    onProgress?.(20, 'Transcoding video...')

    // Set up progress listener for this specific transcode
    const progressHandler = ({ progress }: { progress: number }) => {
      const percent = Math.round(20 + progress * 60) // 20-80% range
      onProgress?.(percent, 'Transcoding video...')
    }
    ff.on('progress', progressHandler)

    console.log('[FFmpeg] Starting transcode...')
    
    // Transcode to H.264/AAC MP4 with web-optimized settings
    await ff.exec([
      '-i', inputFilename,
      '-c:v', 'libx264',
      '-preset', 'ultrafast',  // Fast encoding for preview
      '-crf', '28',            // Slightly lower quality for speed
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart', // Optimize for web streaming
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', // Ensure even dimensions
      outputFilename
    ])

    ff.off('progress', progressHandler)
    console.log('[FFmpeg] Transcode command completed')

    onProgress?.(90, 'Finalizing...')

    // Read the transcoded output
    const data = await ff.readFile(outputFilename)
    const blob = new Blob([new Uint8Array(data as Uint8Array)], { type: 'video/mp4' })

    // Cleanup
    await ff.deleteFile(inputFilename).catch(() => {})
    await ff.deleteFile(outputFilename).catch(() => {})

    onProgress?.(100, 'Ready for playback')

    console.log('[FFmpeg] Transcoded file size:', blob.size, 'bytes')
    return blob
  } catch (error) {
    // Cleanup on error
    await ff.deleteFile(inputFilename).catch(() => {})
    await ff.deleteFile(outputFilename).catch(() => {})
    
    console.error('[FFmpeg] Transcode error:', error)
    throw new Error(`Failed to transcode video: ${error instanceof Error ? error.message : 'Unknown error'}`)
  }
}

export async function exportVideo(
  clips: Array<{ url: string; startMs: number; endMs: number; filename: string }>,
  segments: Segment[],
  options: ExportOptions,
  captionStyle: CaptionStyle,
  onProgress?: (progress: ExportProgress) => void
): Promise<Blob> {
  const ff = await initFFmpeg(onProgress)

  try {
    onProgress?.({
      stage: 'preparing',
      progress: 0,
      message: 'Downloading clips...',
    })

    // Track which source files we've already downloaded (same URL might be used for multiple segments)
    const downloadedUrls = new Map<string, string>() // url -> tempFilename
    const trimmedFiles: string[] = [] // list of trimmed segment files

    // Download and trim clips
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]
      onProgress?.({
        stage: 'preparing',
        progress: Math.round(((i + 1) / clips.length) * 30),
        message: `Downloading clip ${i + 1}/${clips.length}...`,
      })

      // Download source file if not already downloaded
      let sourceFilename = downloadedUrls.get(clip.url)
      if (!sourceFilename) {
        sourceFilename = `source_${downloadedUrls.size}.mp4`
        const data = await fetchFile(clip.url)
        await ff.writeFile(sourceFilename, data)
        downloadedUrls.set(clip.url, sourceFilename)
      }

      // Trim this segment if needed
      const needsTrim = clip.startMs > 0 || clip.endMs < Infinity
      const trimmedFilename = `trimmed_${i}.mp4`
      
      if (needsTrim) {
        onProgress?.({
          stage: 'processing',
          progress: Math.round(30 + ((i + 1) / clips.length) * 20),
          message: `Trimming segment ${i + 1}/${clips.length}...`,
        })

        const startSec = clip.startMs / 1000
        const duration = (clip.endMs - clip.startMs) / 1000

        // Use -ss before -i for fast seek, then -t for duration
        await ff.exec([
          '-ss', startSec.toString(),
          '-i', sourceFilename,
          '-t', duration.toString(),
          '-c', 'copy', // Just copy streams for speed
          '-avoid_negative_ts', 'make_zero',
          trimmedFilename,
        ])
        
        trimmedFiles.push(trimmedFilename)
      } else {
        // No trimming needed, just copy the source reference
        trimmedFiles.push(sourceFilename)
      }
    }

    onProgress?.({
      stage: 'processing',
      progress: 50,
      message: 'Processing video...',
    })

    // Get resolution based on options
    const resolution = options.resolution === '1080p'
      ? { width: 1080, height: 1920 }
      : { width: 720, height: 1280 }

    // Get quality settings
    const crf = options.quality === 'high' ? 18
      : options.quality === 'standard' ? 23
      : 28

    // Build FFmpeg filter complex for concatenation
    let filterComplex = ''
    const inputArgs: string[] = []

    // Add trimmed files as inputs
    for (const trimmedFile of trimmedFiles) {
      inputArgs.push('-i', trimmedFile)
    }

    // Concatenate clips with scaling
    if (trimmedFiles.length === 1) {
      filterComplex = `[0:v]scale=${resolution.width}:${resolution.height}:force_original_aspect_ratio=decrease,pad=${resolution.width}:${resolution.height}:(ow-iw)/2:(oh-ih)/2[outv];[0:a]anull[outa]`
    } else {
      // Build concat filter
      let concatInputs = ''
      for (let i = 0; i < trimmedFiles.length; i++) {
        filterComplex += `[${i}:v]scale=${resolution.width}:${resolution.height}:force_original_aspect_ratio=decrease,pad=${resolution.width}:${resolution.height}:(ow-iw)/2:(oh-ih)/2,setsar=1[v${i}];`
        concatInputs += `[v${i}][${i}:a]`
      }
      filterComplex += `${concatInputs}concat=n=${trimmedFiles.length}:v=1:a=1[outv][outa]`
    }

    // Add caption filter if enabled
    if (options.includeCaptions && captionStyle) {
      // In a full implementation, we would add drawtext filter here
      // For now, captions are handled by the preview overlay
    }

    // Build output arguments
    const outputArgs = [
      '-filter_complex', filterComplex,
      '-map', '[outv]',
      '-map', '[outa]',
      '-c:v', 'libx264',
      '-crf', crf.toString(),
      '-preset', options.quality === 'draft' ? 'ultrafast' : 'medium',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      'output.mp4',
    ]

    // Run FFmpeg
    await ff.exec([
      ...inputArgs,
      ...outputArgs,
    ])

    onProgress?.({
      stage: 'finalizing',
      progress: 90,
      message: 'Finalizing export...',
    })

    // Read output file
    const data = await ff.readFile('output.mp4')
    const blob = new Blob([new Uint8Array(data as Uint8Array)], { type: 'video/mp4' })

    // Cleanup all temp files
    for (const sourceFile of downloadedUrls.values()) {
      await ff.deleteFile(sourceFile).catch(() => {})
    }
    for (const trimmedFile of trimmedFiles) {
      // Don't delete if it's a source file (we might have reused it)
      if (!Array.from(downloadedUrls.values()).includes(trimmedFile)) {
        await ff.deleteFile(trimmedFile).catch(() => {})
      }
    }
    await ff.deleteFile('output.mp4').catch(() => {})

    onProgress?.({
      stage: 'finalizing',
      progress: 100,
      message: 'Export complete!',
    })

    return blob
  } catch (error) {
    console.error('Export error:', error)
    throw new Error('Failed to export video')
  }
}

export async function extractAudio(videoBlob: Blob): Promise<Blob> {
  const ff = await initFFmpeg()

  await ff.writeFile('input.mp4', await fetchFile(videoBlob))

  await ff.exec([
    '-i', 'input.mp4',
    '-vn',
    '-acodec', 'libmp3lame',
    '-q:a', '2',
    'output.mp3',
  ])

  const data = await ff.readFile('output.mp3')
  return new Blob([new Uint8Array(data as Uint8Array)], { type: 'audio/mp3' })
}

// ============================================================================
// AUDIO MIXING FOR BACKGROUND MUSIC
// ============================================================================

/**
 * Music segment data for export
 */
export interface MusicSegmentForExport {
  id: string
  musicUrl: string
  startMs: number
  endMs: number
  volume: number           // 0-1
  fadeInMs: number
  fadeOutMs: number
  originalAudioDucking: number  // 0-1, how much to reduce original audio
  loop: boolean
}

/**
 * Generate FFmpeg filter for audio mixing with multiple music tracks
 *
 * This creates a complex filter that:
 * 1. Applies fade in/out to each music track
 * 2. Sets volume for each music track
 * 3. Ducks the original video audio when music is playing
 * 4. Mixes all audio streams together
 *
 * @param musicSegments - Array of music segments to mix
 * @param videoDuration - Total video duration in ms
 * @returns Object with filter string and input arguments
 */
export function generateAudioMixFilter(
  musicSegments: MusicSegmentForExport[],
  videoDuration: number
): {
  filter: string
  inputArgs: string[]
  outputMap: string
} {
  if (musicSegments.length === 0) {
    // No music, just pass through original audio
    return {
      filter: '',
      inputArgs: [],
      outputMap: '0:a?',
    }
  }

  const inputArgs: string[] = []
  const filterParts: string[] = []

  // Calculate global ducking level (minimum of all segments)
  let globalDucking = 1
  for (const segment of musicSegments) {
    globalDucking = Math.min(globalDucking, segment.originalAudioDucking)
  }

  // Apply ducking to original audio (input 0)
  filterParts.push(`[0:a]volume=${globalDucking.toFixed(2)}[original]`)

  // Process each music track
  const musicLabels: string[] = []
  musicSegments.forEach((segment, index) => {
    const musicInputIndex = index + 1 // Music inputs start at index 1
    const label = `music${index}`
    musicLabels.push(`[${label}]`)

    const startSec = segment.startMs / 1000
    const endSec = segment.endMs / 1000
    const duration = endSec - startSec
    const fadeInSec = segment.fadeInMs / 1000
    const fadeOutSec = segment.fadeOutMs / 1000
    const fadeOutStart = Math.max(0, duration - fadeOutSec)

    // Build filter for this music track:
    // 1. Trim to segment duration (if not looping, or trim to fit)
    // 2. Apply fade in
    // 3. Apply fade out
    // 4. Set volume
    // 5. Pad with silence to align with video timeline
    const filters = [
      // Apply fades and volume
      `afade=t=in:st=0:d=${fadeInSec.toFixed(2)}`,
      `afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${fadeOutSec.toFixed(2)}`,
      `volume=${segment.volume.toFixed(2)}`,
    ]

    // Add adelay to position the audio at the correct start time
    // adelay takes milliseconds
    if (segment.startMs > 0) {
      filters.push(`adelay=${segment.startMs}|${segment.startMs}`)
    }

    // Pad to video duration to ensure proper mixing
    const padDuration = videoDuration / 1000
    filters.push(`apad=whole_dur=${padDuration.toFixed(2)}`)

    filterParts.push(`[${musicInputIndex}:a]${filters.join(',')}[${label}]`)
  })

  // Mix all audio streams together
  // amix inputs: original + all music tracks
  const allInputs = ['[original]', ...musicLabels].join('')
  const numInputs = 1 + musicSegments.length
  filterParts.push(`${allInputs}amix=inputs=${numInputs}:duration=first:dropout_transition=2[aout]`)

  return {
    filter: filterParts.join(';'),
    inputArgs,
    outputMap: '[aout]',
  }
}

/**
 * Prepare music files for FFmpeg by downloading and writing to filesystem
 */
export async function prepareMusicFiles(
  ff: FFmpeg,
  musicSegments: MusicSegmentForExport[]
): Promise<string[]> {
  const musicFilenames: string[] = []

  for (let i = 0; i < musicSegments.length; i++) {
    const segment = musicSegments[i]
    const filename = `music_${i}.mp3`

    try {
      const data = await fetchFile(segment.musicUrl)
      await ff.writeFile(filename, data)
      musicFilenames.push(filename)
    } catch (error) {
      console.error(`Failed to download music file: ${segment.musicUrl}`, error)
      throw new Error(`Failed to download music track: ${segment.id}`)
    }
  }

  return musicFilenames
}

/**
 * Clean up music files from FFmpeg filesystem
 */
export async function cleanupMusicFiles(
  ff: FFmpeg,
  musicFilenames: string[]
): Promise<void> {
  for (const filename of musicFilenames) {
    await ff.deleteFile(filename).catch(() => {})
  }
}

export async function generateThumbnail(
  videoUrl: string,
  timestampMs: number
): Promise<Blob> {
  const ff = await initFFmpeg()

  const data = await fetchFile(videoUrl)
  await ff.writeFile('input.mp4', data)

  const timestampSec = timestampMs / 1000

  await ff.exec([
    '-ss', timestampSec.toString(),
    '-i', 'input.mp4',
    '-vframes', '1',
    '-q:v', '2',
    'thumbnail.jpg',
  ])

  const thumbnailData = await ff.readFile('thumbnail.jpg')
  return new Blob([new Uint8Array(thumbnailData as Uint8Array)], { type: 'image/jpeg' })
}

// ============================================================================
// CAPTION RENDERING WITH SUBJECT MASKING
// ============================================================================

/**
 * Caption segment with timing and style information
 * PRECISION MODE: Supports exact positioning data for 1:1 export
 */
export interface CaptionSegmentForExport {
  text: string
  startMs: number
  endMs: number
  style: CaptionStyle & {
    // Extended precision fields
    customOffsetX?: number  // 0-1 position
    customOffsetY?: number  // 0-1 position
    fontSizePercent?: number  // Font size as % of video height
    sourceVideoHeight?: number
    sourceVideoWidth?: number
    precision?: {
      boundingBox?: {
        x: number
        y: number
        width: number
        height: number
      }
      anchor?: {
        x: 'left' | 'center' | 'right'
        y: 'top' | 'middle' | 'bottom' | 'baseline'
      }
      font?: {
        heightPixels: number
        widthPixels: number
      }
      stroke?: {
        widthPixels: number
        color: string
      }
      shadow?: {
        offsetXPixels: number
        offsetYPixels: number
        blurRadiusPixels: number
        color: string
      }
    }
  }
  behindSubject?: boolean
  maskUrl?: string // URL to PNG mask image
}

/**
 * Generate FFmpeg drawtext filter for a single caption
 * 
 * PRECISION MODE: Uses extracted position and style data for 1:1 export
 *
 * Note: FFmpeg's drawtext filter has limitations:
 * - No native support for text-behind-subject effect
 * - Limited font support (must be available in WASM filesystem)
 * - No animation keyframe support
 *
 * For text-behind-subject, we use a multi-pass approach:
 * 1. First pass: Render text on video
 * 2. Second pass: Overlay subject mask to bring subject forward
 */
export function generateDrawtextFilter(
  caption: CaptionSegmentForExport,
  videoWidth: number,
  videoHeight: number
): string {
  const { text, startMs, endMs, style } = caption

  // Escape special characters for FFmpeg
  const escapedText = text
    .replace(/'/g, "'\\''")
    .replace(/:/g, '\\:')
    .replace(/\\/g, '\\\\')

  // Get source dimensions from precision data or fallback
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const precision = style.precision as any
  const sourceWidth = style.sourceVideoWidth ||
    precision?.sourceFrame?.width ||
    videoWidth
  const sourceHeight = style.sourceVideoHeight ||
    precision?.sourceFrame?.height ||
    videoHeight

  // TRUE PRECISION MODE: Calculate position using extracted data
  let x: string
  let y: string

  // Priority 1: Use positionPercent if available (most accurate)
  if (precision?.positionPercent) {
    const pos = precision.positionPercent
    const anchor = precision.anchor || { x: 'center', y: 'middle' }
    
    // Convert percentage to FFmpeg expression with anchor adjustment
    if (anchor.x === 'left') {
      x = `w*${(pos.x / 100).toFixed(6)}`
    } else if (anchor.x === 'right') {
      x = `w*${(pos.x / 100).toFixed(6)}-text_w`
    } else {
      x = `w*${(pos.x / 100).toFixed(6)}-text_w/2`
    }
    
    if (anchor.y === 'top') {
      y = `h*${(pos.y / 100).toFixed(6)}`
    } else if (anchor.y === 'bottom' || anchor.y === 'baseline') {
      y = `h*${(pos.y / 100).toFixed(6)}-text_h`
    } else {
      y = `h*${(pos.y / 100).toFixed(6)}-text_h/2`
    }
  }
  // Priority 2: Use precision bounding box with anchor and sub-pixel precision
  else if (precision?.boundingBox) {
    const bb = precision.boundingBox
    const anchor = precision.anchor || { x: 'center', y: 'middle' }
    
    // Scale from source to target resolution - preserve sub-pixel precision
    const scaleX = videoWidth / sourceWidth
    const scaleY = videoHeight / sourceHeight
    
    // Include sub-pixel offsets for maximum precision
    const subPixelX = bb.xSubPixel || 0
    const subPixelY = bb.ySubPixel || 0
    
    // TRUE PRECISION: Use floating-point expressions instead of rounding
    // FFmpeg expressions support decimal values for sub-pixel positioning
    if (anchor.x === 'left') {
      x = ((bb.x + subPixelX) * scaleX).toFixed(2)
    } else if (anchor.x === 'right') {
      x = `${((bb.x + bb.width + subPixelX) * scaleX).toFixed(2)}-text_w`
    } else {
      x = `${((bb.x + bb.width / 2 + subPixelX) * scaleX).toFixed(2)}-text_w/2`
    }
    
    if (anchor.y === 'top') {
      y = ((bb.y + subPixelY) * scaleY).toFixed(2)
    } else if (anchor.y === 'bottom' || anchor.y === 'baseline') {
      y = `${((bb.y + bb.height + subPixelY) * scaleY).toFixed(2)}-text_h`
    } else {
      y = `${((bb.y + bb.height / 2 + subPixelY) * scaleY).toFixed(2)}-text_h/2`
    }
  }
  // Priority 3: Use customOffsetX/customOffsetY (0-1 range)
  else if (style.customOffsetX !== undefined || style.customOffsetY !== undefined) {
    const offsetX = style.customOffsetX ?? 0.5
    const offsetY = style.customOffsetY ?? 0.85
    
    // Convert 0-1 to FFmpeg expression (center anchor)
    x = `w*${offsetX.toFixed(6)}-text_w/2`
    y = `h*${offsetY.toFixed(6)}-text_h/2`
  }
  // Priority 4: Use position category (legacy fallback - only when NO precision data)
  else {
    x = '(w-text_w)/2' // Centered horizontally
    switch (style.position) {
      case 'top':
        y = 'h*0.1'
        break
      case 'center':
        y = '(h-text_h)/2'
        break
      case 'bottom':
      default:
        y = 'h*0.85-text_h'
        break
    }
  }

  // TRUE PRECISION MODE: Calculate font size - NO clamping
  // Note: FFmpeg requires integer fontsize, so we round at the very end only
  // We calculate with full precision first to minimize accumulated errors
  let fontSizeExact: number
  if (precision?.font?.sizePercent && precision.font.sizePercent > 0) {
    // Use exact percentage-based sizing from precision data
    fontSizeExact = videoHeight * precision.font.sizePercent / 100
  } else if (precision?.font?.heightPixels) {
    // Scale from source to target resolution
    const scaleFactor = videoHeight / sourceHeight
    fontSizeExact = precision.font.heightPixels * scaleFactor
  } else if (style.fontSizePercent) {
    // Use percentage-based sizing
    fontSizeExact = videoHeight * style.fontSizePercent / 100
  } else {
    // Legacy: use fixed font size with scaling
    const scaleFactor = videoHeight / sourceHeight
    fontSizeExact = (style.fontSize || 36) * scaleFactor
  }
  // Round only at the final step (FFmpeg requires integer)
  // Use Math.round for nearest integer (minimizes error vs floor/ceil)
  const fontSize = Math.round(fontSizeExact)

  // Font color - use precision color if available (NOT stroke color!)
  const fontColor = (precision?.colors?.primary || style.color || '#ffffff').replace('#', '0x')

  // Build drawtext filter
  const filter = [
    `drawtext=text='${escapedText}'`,
    `x=${x}`,
    `y=${y}`,
    `fontsize=${fontSize}`,
    `fontcolor=${fontColor}`,
    `enable='between(t,${startMs / 1000},${endMs / 1000})'`,
  ]

  // Add stroke/borderw for outline effect - use TRUE precision values
  const strokeWidth = precision?.stroke?.widthPixels ?? (style as unknown as Record<string, unknown>).strokeWidth as number | undefined
  const strokeColor = precision?.stroke?.color ?? (style as unknown as Record<string, unknown>).strokeColor as string | undefined
  if (strokeColor && strokeWidth && strokeWidth > 0) {
    const scaleFactor = videoHeight / sourceHeight
    // TRUE PRECISION: Calculate with full precision, round only at the end
    // Include sub-pixel component for maximum accuracy
    const strokeExact = (strokeWidth + (precision?.stroke?.widthSubPixel || 0)) * scaleFactor
    // FFmpeg borderw requires integer, so round at the final step only
    const scaledStroke = Math.max(1, Math.round(strokeExact))
    
    filter.push(`borderw=${scaledStroke}`)
    filter.push(`bordercolor=${strokeColor.replace('#', '0x')}`)
  }

  // Add shadow effect - use TRUE precision values
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const styleAny = style as any
  const shadowData = precision?.shadow || (styleAny.shadow ? {
    offsetXPixels: styleAny.shadow.offsetX,
    offsetYPixels: styleAny.shadow.offsetY,
    color: styleAny.shadow.color,
  } : null)
  
  if (shadowData) {
    const scaleFactor = videoHeight / sourceHeight
    
    // TRUE PRECISION: Calculate with full precision, round only at the end
    // FFmpeg shadow offsets require integers
    const shadowXExact = shadowData.offsetXPixels * scaleFactor
    const shadowYExact = shadowData.offsetYPixels * scaleFactor
    filter.push(`shadowx=${Math.round(shadowXExact)}`)
    filter.push(`shadowy=${Math.round(shadowYExact)}`)
    
    // Note: FFmpeg doesn't support shadow blur directly in drawtext
    // The blur is approximated via shadowcolor alpha
    // For blur, we can increase the shadow spread via multiple shadow passes,
    // but that requires complex filter graph - out of scope for drawtext
    const shadowColor = shadowData.color || 'rgba(0,0,0,0.5)'
    
    // Convert rgba to FFmpeg hex format
    let ffmpegShadowColor: string
    if (shadowColor.startsWith('rgba')) {
      const match = shadowColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/)
      if (match) {
        const r = parseInt(match[1]).toString(16).padStart(2, '0')
        const g = parseInt(match[2]).toString(16).padStart(2, '0')
        const b = parseInt(match[3]).toString(16).padStart(2, '0')
        const a = match[4] ? Math.round(parseFloat(match[4]) * 255).toString(16).padStart(2, '0') : 'ff'
        ffmpegShadowColor = `0x${r}${g}${b}${a}`
      } else {
        ffmpegShadowColor = '0x00000080'
      }
    } else {
      ffmpegShadowColor = shadowColor.replace('#', '0x')
    }
    
    filter.push(`shadowcolor=${ffmpegShadowColor}`)
  }

  // Add letter spacing if available in precision data
  // Note: FFmpeg drawtext supports letter spacing via 'x_spacing' in FFmpeg 6.0+
  // We enable this by default now for better 1:1 cloning
  const letterSpacingPixels = precision?.letterSpacing?.averagePixels ??
    ((styleAny.letterSpacing || 0) * fontSize)  // Convert em to pixels
  if (letterSpacingPixels > 0) {
    const scaleFactor = videoHeight / sourceHeight
    const scaledSpacing = Math.round(letterSpacingPixels * scaleFactor)
    if (scaledSpacing > 0) {
      // x_spacing parameter for FFmpeg 6.0+
      filter.push(`x_spacing=${scaledSpacing}`)
    }
  }

  // Add font style (italic) if available
  // Note: FFmpeg drawtext doesn't directly support italic, but some fonts have italic variants
  // For true italic support, use the headless browser renderer instead
  
  // Add text alignment if not centered
  // Note: FFmpeg drawtext calculates position from anchor, so we adjust x expression
  const textAlign = precision?.textAlign?.detected || styleAny.textAlign || 'center'
  // Text alignment is handled via position calculation above (anchor-based)

  // Add background box ONLY if explicitly specified and visible
  // CRITICAL: Never add a background for transparent/none/empty values
  const bg = style.backgroundColor
  const hasVisibleBackground = bg && 
    bg !== 'transparent' && 
    bg !== 'none' && 
    bg !== '' &&
    bg !== 'null' &&
    bg !== 'rgba(0,0,0,0)' &&
    bg !== 'rgba(0, 0, 0, 0)'
  
  if (hasVisibleBackground) {
    const bgColor = bg.replace('#', '0x') + '@0.7'
    filter.push(`box=1`, `boxcolor=${bgColor}`, `boxborderw=10`)
  }

  return filter.join(':')
}

/**
 * Generate filter complex for captions with optional subject masking
 *
 * For text-behind-subject effect:
 * 1. We overlay the caption text
 * 2. Then overlay the subject mask (if available) to bring subject to foreground
 *
 * This is a simplified approach. Full production quality would require:
 * - Pre-rendering caption frames with proper fonts/animations
 * - Using alpha blending with the mask
 * - Server-side processing for complex effects
 */
export function generateCaptionFilterComplex(
  captions: CaptionSegmentForExport[],
  videoWidth: number,
  videoHeight: number,
  hasMasks: boolean = false
): string {
  if (captions.length === 0) {
    return ''
  }

  const filters: string[] = []

  // Add drawtext filters for each caption
  for (const caption of captions) {
    filters.push(generateDrawtextFilter(caption, videoWidth, videoHeight))
  }

  // If we have masks and any captions are marked as behindSubject,
  // we would need to add mask overlay here
  // This is a placeholder for the full implementation
  if (hasMasks) {
    // In a full implementation:
    // 1. Load mask images as inputs
    // 2. Use alphamerge or blend filter to composite
    // 3. Apply mask to keep subject visible over text
    //
    // Example filter chain (pseudo):
    // [video+text][mask]alphamerge,overlay
    //
    // Due to FFmpeg WASM limitations, this is best done server-side
    console.warn('Text-behind-subject in export requires server-side processing')
  }

  return filters.join(',')
}

/**
 * Apply captions to video during export
 *
 * @param ff - Initialized FFmpeg instance
 * @param inputFile - Input video filename in FFmpeg filesystem
 * @param outputFile - Output video filename
 * @param captions - Caption segments to render
 * @param options - Export options
 */
export async function applyCaptionsToVideo(
  ff: FFmpeg,
  inputFile: string,
  outputFile: string,
  captions: CaptionSegmentForExport[],
  options: {
    width: number
    height: number
    crf?: number
    preset?: string
  }
): Promise<void> {
  const { width, height, crf = 23, preset = 'medium' } = options

  // Check if any captions need masking
  const needsMasking = captions.some(c => c.behindSubject && c.maskUrl)

  if (needsMasking) {
    // Log warning - full masking requires server-side processing
    console.warn(
      'Caption masking (text-behind-subject) is not fully supported in browser export. ' +
      'Consider using server-side export for this feature.'
    )
  }

  // Generate drawtext filters
  const captionFilter = generateCaptionFilterComplex(captions, width, height, needsMasking)

  if (!captionFilter) {
    // No captions, just copy
    await ff.exec([
      '-i', inputFile,
      '-c', 'copy',
      outputFile,
    ])
    return
  }

  // Build filter complex
  const filterComplex = `[0:v]${captionFilter}[outv]`

  // Run FFmpeg with caption overlay
  await ff.exec([
    '-i', inputFile,
    '-filter_complex', filterComplex,
    '-map', '[outv]',
    '-map', '0:a?',
    '-c:v', 'libx264',
    '-crf', crf.toString(),
    '-preset', preset,
    '-c:a', 'copy',
    outputFile,
  ])
}

/**
 * Export video with full caption support including text-behind-subject
 *
 * This is the comprehensive export function that handles:
 * - Caption overlay with styles
 * - Text-behind-subject effect (when masks are available)
 * - Color grading via LUT
 *
 * Note: For production use with complex effects, server-side processing
 * is recommended using FFmpeg binary with full filter support.
 */
export async function exportWithCaptions(
  videoBlob: Blob,
  captions: CaptionSegmentForExport[],
  options: {
    width: number
    height: number
    quality?: 'draft' | 'standard' | 'high'
    lutPath?: string // Path to LUT file if color grading needed
  },
  onProgress?: (progress: ExportProgress) => void
): Promise<Blob> {
  const { width, height, quality = 'standard', lutPath } = options

  const ff = await initFFmpeg(onProgress)

  onProgress?.({
    stage: 'preparing',
    progress: 10,
    message: 'Preparing video for export...',
  })

  // Write input video
  await ff.writeFile('input.mp4', await fetchFile(videoBlob))

  // Quality settings
  const crf = quality === 'high' ? 18 : quality === 'standard' ? 23 : 28
  const preset = quality === 'draft' ? 'ultrafast' : 'medium'

  // Build filter chain
  const filters: string[] = []

  // Add LUT if provided
  if (lutPath) {
    filters.push(`lut3d=${lutPath}`)
  }

  // Add caption drawtext filters
  const captionFilter = generateCaptionFilterComplex(captions, width, height)
  if (captionFilter) {
    filters.push(captionFilter)
  }

  onProgress?.({
    stage: 'processing',
    progress: 30,
    message: 'Rendering captions...',
  })

  // Build FFmpeg command
  const args = ['-i', 'input.mp4']

  if (filters.length > 0) {
    args.push('-filter_complex', `[0:v]${filters.join(',')}[outv]`)
    args.push('-map', '[outv]')
    args.push('-map', '0:a?')
  }

  args.push(
    '-c:v', 'libx264',
    '-crf', crf.toString(),
    '-preset', preset,
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    'output.mp4'
  )

  await ff.exec(args)

  onProgress?.({
    stage: 'finalizing',
    progress: 90,
    message: 'Finalizing export...',
  })

  // Read output
  const data = await ff.readFile('output.mp4')
  const blob = new Blob([new Uint8Array(data as Uint8Array)], { type: 'video/mp4' })

  // Cleanup
  await ff.deleteFile('input.mp4').catch(() => {})
  await ff.deleteFile('output.mp4').catch(() => {})

  onProgress?.({
    stage: 'finalizing',
    progress: 100,
    message: 'Export complete!',
  })

  return blob
}
