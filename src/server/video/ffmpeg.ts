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
      message: `Processing: ${Math.round(progress * 100)}%`,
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
      onProgress?.(percent, `Transcoding: ${Math.round(progress * 100)}%`)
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
