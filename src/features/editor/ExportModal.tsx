'use client'

import { useState, useMemo } from 'react'
import { useEditorStore } from '@/shared/stores/editorStore'
import { IS_MOCK_MODE } from '@/config/data'
import { createClient } from '@/database/client'
import { Button } from '@/shared/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { Label } from '@/shared/components/ui/label'
import { Progress } from '@/shared/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import { Download, Loader2, Check, AlertCircle, Sparkles, Zap } from 'lucide-react'
import type { ExportOptions } from '@/shared/types'

// Extended progress type with ETA
interface ExportProgressWithEta {
  stage: 'preparing' | 'processing' | 'rendering' | 'encoding' | 'finalizing'
  progress: number
  message: string
  eta?: number | null // seconds remaining
}
import type { ExtendedCaptionStyle } from '@/shared/types/style'

// =============================================================================
// TYPES
// =============================================================================

type ExportMode = 'fast' | 'precision'

interface ExtendedExportOptions extends ExportOptions {
  exportMode: ExportMode
}

interface PrecisionExportSegment {
  id: string
  text: string
  startMs: number
  endMs: number
  words?: Array<{ text: string; start_ms: number; end_ms: number }>
  /** Per-segment caption style (takes priority over global style in export) */
  captionStyle?: ExtendedCaptionStyle
}

interface PrecisionExportRequest {
  sourceVideoUrl: string
  outputFilename?: string
  /** Global fallback style (used when segment doesn't have its own style) */
  style: ExtendedCaptionStyle
  /** Caption segments - each can have its own captionStyle that overrides global */
  segments: PrecisionExportSegment[]
  options?: {
    width?: number
    height?: number
    fps?: number
    codec?: 'h264' | 'h265' | 'vp9'
    quality?: number
    preset?: 'ultrafast' | 'fast' | 'medium' | 'slow' | 'veryslow'
    wordHighlighting?: boolean
    enableAnimations?: boolean
  }
  colorGrading?: {
    enabled: boolean
    intensity?: number
    brightness?: number
    contrast?: number
    saturation?: number
    temperature?: number
    lutCubeData?: string | null
    lutSize?: 17 | 33 | 65
  }
  trimRanges?: Array<{ startMs: number; endMs: number }>
  /** Per-clip video segments with their time ranges and global offsets */
  clipSegments?: Array<{
    url: string
    ranges: Array<{ startMs: number; endMs: number }>
    globalOffsetMs?: number
  }>
  /** B-roll video segments to overlay on top of the main video */
  brollSegments?: Array<{
    url: string
    startMs: number
    endMs: number
  }>
}

interface ExportModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function ExportModal({ open, onOpenChange }: ExportModalProps) {
  const {
    project,
    clips,
    segments,
    elements,
    captionStyle,
    globalCaptionStyle,
    captionsEnabled,
    getEffectiveTimeRanges
  } = useEditorStore()

  // ---------------------------------------------------------------------------
  // Determine if precision export should be recommended
  // ---------------------------------------------------------------------------
  const hasPrecisionStyles = useMemo(() => {
    const settings = project?.settings as {
      captionStyle?: ExtendedCaptionStyle
      colorGrading?: { enabled: boolean }
    } | null

    const hasAppliedStyle = settings?.captionStyle?.precision !== undefined
    const hasColorGrading = settings?.colorGrading?.enabled === true
    const hasCustomPosition = globalCaptionStyle?.customOffsetX !== undefined ||
                              globalCaptionStyle?.customOffsetY !== undefined
    const hasPrecisionData = globalCaptionStyle?.precision !== undefined

    return hasAppliedStyle || hasColorGrading || hasCustomPosition || hasPrecisionData
  }, [project?.settings, globalCaptionStyle])

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  const [options, setOptions] = useState<ExtendedExportOptions>({
    quality: 'standard',
    resolution: '1080p',
    format: 'mp4',
    includeCaptions: true,
    exportMode: hasPrecisionStyles ? 'precision' : 'fast',
  })

  const [isExporting, setIsExporting] = useState(false)
  const [progress, setProgress] = useState<ExportProgressWithEta | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null)

  // ---------------------------------------------------------------------------
  // Helper: Build caption segments with word timing for precision export
  //
  // IMPORTANT: This now includes per-segment captionStyle to ensure
  // export matches preview exactly. Each segment can have its own style
  // (set when a style is applied to specific segments in the editor).
  // ---------------------------------------------------------------------------
  const buildPrecisionCaptionSegments = (): PrecisionExportSegment[] => {
    const captionSegments: PrecisionExportSegment[] = []

    // Get explicit caption segments from timeline
    const captionSegs = segments.filter(s => s.type === 'caption' && s.properties.text)

    for (const seg of captionSegs) {
      // Find word elements within this caption segment's time range
      const wordsInRange = elements
        .filter(el =>
          el.type === 'word' &&
          !el.isDeleted &&
          el.start_ms >= seg.start_ms &&
          el.end_ms <= seg.end_ms
        )
        .map(el => ({
          text: el.text,
          start_ms: el.start_ms,
          end_ms: el.end_ms,
        }))

      // Include per-segment captionStyle if present
      // This ensures export uses the exact same styles as preview
      const segmentStyle = seg.properties.captionStyle as ExtendedCaptionStyle | undefined

      captionSegments.push({
        id: seg.id,
        text: seg.properties.text || '',
        startMs: seg.start_ms,
        endMs: seg.end_ms,
        words: wordsInRange.length > 0 ? wordsInRange : undefined,
        captionStyle: segmentStyle,
      })
    }

    // If no explicit caption segments, auto-generate from transcript words
    if (captionSegments.length === 0 && options.includeCaptions) {
      const activeWords = elements.filter(el => el.type === 'word' && !el.isDeleted)

      if (activeWords.length > 0) {
        const WORDS_PER_PHRASE = 5
        const GAP_THRESHOLD_MS = 1000

        let currentPhrase: typeof activeWords = []
        let phraseStartMs = activeWords[0].start_ms

        for (let i = 0; i < activeWords.length; i++) {
          const word = activeWords[i]
          const prevWord = activeWords[i - 1]

          const hasGap = prevWord && (word.start_ms - prevWord.end_ms > GAP_THRESHOLD_MS)
          const isPhraseFull = currentPhrase.length >= WORDS_PER_PHRASE

          if ((hasGap || isPhraseFull) && currentPhrase.length > 0) {
            captionSegments.push({
              id: `auto_caption_${captionSegments.length}`,
              text: currentPhrase.map(w => w.text).join(' '),
              startMs: phraseStartMs,
              endMs: currentPhrase[currentPhrase.length - 1].end_ms,
              words: currentPhrase.map(w => ({
                text: w.text,
                start_ms: w.start_ms,
                end_ms: w.end_ms,
              })),
            })

            currentPhrase = []
            phraseStartMs = word.start_ms
          }

          currentPhrase.push(word)
        }

        // Add final phrase
        if (currentPhrase.length > 0) {
          captionSegments.push({
            id: `auto_caption_${captionSegments.length}`,
            text: currentPhrase.map(w => w.text).join(' '),
            startMs: phraseStartMs,
            endMs: currentPhrase[currentPhrase.length - 1].end_ms,
            words: currentPhrase.map(w => ({
              text: w.text,
              start_ms: w.start_ms,
              end_ms: w.end_ms,
            })),
          })
        }
      }
    }

    return captionSegments
  }

  // ---------------------------------------------------------------------------
  // Helper: Get color grading settings from project
  // ---------------------------------------------------------------------------
  const getColorGradingSettings = () => {
    const settings = project?.settings as {
      colorGrading?: {
        enabled: boolean
        intensity?: number
        brightness?: number
        contrast?: number
        saturation?: number
        temperature?: number
        lutCubeData?: string | null
        lutSize?: 17 | 33 | 65
      }
    } | null

    return settings?.colorGrading || null
  }

  // ---------------------------------------------------------------------------
  // Helper: Get the effective caption style
  // ---------------------------------------------------------------------------
  const getEffectiveCaptionStyle = (): ExtendedCaptionStyle => {
    const settings = project?.settings as {
      captionStyle?: ExtendedCaptionStyle
    } | null

    return settings?.captionStyle || globalCaptionStyle
  }

  // ---------------------------------------------------------------------------
  // Helper: Format ETA for display
  // ---------------------------------------------------------------------------
  const formatEta = (seconds: number | null | undefined): string => {
    if (seconds === null || seconds === undefined || seconds <= 0) return ''
    if (seconds < 60) return `${seconds}s remaining`
    const minutes = Math.floor(seconds / 60)
    const secs = seconds % 60
    if (minutes < 60) return `${minutes}m ${secs}s remaining`
    const hours = Math.floor(minutes / 60)
    const mins = minutes % 60
    return `${hours}h ${mins}m remaining`
  }

  // ---------------------------------------------------------------------------
  // Precision Export (server-side, 98%+ accuracy) with real-time progress
  // ---------------------------------------------------------------------------
  const handlePrecisionExport = async () => {
    if (!project || clips.length === 0) return

    setIsExporting(true)
    setError(null)
    setProgress({ stage: 'preparing', progress: 0, message: 'Starting precision export...', eta: null })

    try {
      const supabase = createClient()

      setProgress({ stage: 'preparing', progress: 2, message: 'Getting video URLs...', eta: null })

      // Get effective time ranges grouped by clip (like standard export does)
      const effectiveRanges = getEffectiveTimeRanges()
      const rangesByClip = new Map<string, Array<{ startMs: number; endMs: number }>>()
      for (const range of effectiveRanges) {
        const existing = rangesByClip.get(range.clipId) || []
        existing.push({ startMs: range.startMs, endMs: range.endMs })
        rangesByClip.set(range.clipId, existing)
      }

      // Build per-clip video segments with URLs and global offsets
      // Global offset is needed for caption timestamp remapping
      const clipSegments: Array<{ clipId: string; url: string; ranges: Array<{ startMs: number; endMs: number }>; globalOffsetMs: number }> = []
      let cumulativeOffset = 0

      for (const c of clips) {
        const ranges = rangesByClip.get(c.clip.id) || []
        const clipDuration = c.clip.duration_ms || 0

        if (ranges.length > 0) {
          let url = c.localUrl
          if (!url) {
            const { data, error } = await supabase.storage
              .from('videos')
              .createSignedUrl(c.clip.file_path, 3600)

            if (error || !data?.signedUrl) {
              throw new Error(`Failed to get video URL for clip ${c.clip.id}`)
            }
            url = data.signedUrl
          }

          clipSegments.push({
            clipId: c.clip.id,
            url,
            ranges,
            globalOffsetMs: cumulativeOffset,
          })
        }

        cumulativeOffset += clipDuration
      }

      console.log('[ExportModal] Clip segments for export:', clipSegments.length, 'clips')
      console.log('[ExportModal] Total ranges:', effectiveRanges.length)

      // Use first clip URL as primary source (for backwards compatibility)
      const sourceVideoUrl = clipSegments[0]?.url
      if (!sourceVideoUrl) {
        throw new Error('No video clips with valid ranges found')
      }

      setProgress({ stage: 'preparing', progress: 5, message: 'Building caption segments...', eta: null })

      // Build caption segments with word timing
      const captionSegments = buildPrecisionCaptionSegments()

      if (captionSegments.length === 0 && options.includeCaptions) {
        console.warn('[PrecisionExport] No caption segments found')
      }

      // Get style and color grading
      const baseStyle = getEffectiveCaptionStyle()
      const colorGrading = getColorGradingSettings()

      console.log('[ExportModal] Caption style from getEffectiveCaptionStyle():', JSON.stringify({
        fontFamily: baseStyle.fontFamily,
        fontSize: baseStyle.fontSize,
        fontSizePercent: baseStyle.fontSizePercent,
        precision: baseStyle.precision,
      }, null, 2))

      // Resolution mapping
      const resolution = options.resolution === '1080p'
        ? { width: 1080, height: 1920 }  // Portrait 9:16
        : { width: 720, height: 1280 }

      // IMPORTANT: Ensure source video dimensions are set on the style for proper positioning
      const effectiveCaptionStyle: ExtendedCaptionStyle = {
        ...baseStyle,
        sourceVideoWidth: baseStyle.sourceVideoWidth || resolution.width,
        sourceVideoHeight: baseStyle.sourceVideoHeight || resolution.height,
      }

      // Quality mapping
      const qualityMap = {
        'draft': { crf: 28, preset: 'ultrafast' as const },
        'standard': { crf: 23, preset: 'medium' as const },
        'high': { crf: 18, preset: 'slow' as const },
      }
      const qualitySettings = qualityMap[options.quality]

      // Log caption segment styles for debugging
      const segmentsWithStyle = captionSegments.filter(s => s.captionStyle)
      console.log('[ExportModal] Caption segments:', captionSegments.length,
        'with per-segment styles:', segmentsWithStyle.length,
        'using fallback:', captionSegments.length - segmentsWithStyle.length)
      if (segmentsWithStyle.length > 0) {
        console.log('[ExportModal] First segment with style:', JSON.stringify({
          fontFamily: segmentsWithStyle[0].captionStyle?.fontFamily,
          fontSize: segmentsWithStyle[0].captionStyle?.fontSize,
          fontWeight: segmentsWithStyle[0].captionStyle?.fontWeight,
          color: segmentsWithStyle[0].captionStyle?.color,
          strokeColor: segmentsWithStyle[0].captionStyle?.strokeColor,
          strokeWidth: segmentsWithStyle[0].captionStyle?.strokeWidth,
        }, null, 2))
      }

      // Build request
      const exportRequest: PrecisionExportRequest = {
        sourceVideoUrl,
        outputFilename: `${project.name.replace(/[^a-z0-9]/gi, '_')}.mp4`,
        style: effectiveCaptionStyle,
        segments: captionSegments,
        options: {
          width: resolution.width,
          height: resolution.height,
          fps: 30,
          codec: 'h264',
          quality: qualitySettings.crf,
          preset: qualitySettings.preset,
          wordHighlighting: true,
          enableAnimations: effectiveCaptionStyle.animation !== 'none',
        },
        colorGrading: colorGrading ? {
          enabled: colorGrading.enabled,
          intensity: colorGrading.intensity,
          brightness: colorGrading.brightness,
          contrast: colorGrading.contrast,
          saturation: colorGrading.saturation,
          temperature: colorGrading.temperature,
          lutCubeData: colorGrading.lutCubeData,
          lutSize: colorGrading.lutSize,
        } : undefined,
        // Include per-clip video segments with their time ranges and global offsets
        clipSegments: clipSegments.map(cs => ({
          url: cs.url,
          ranges: cs.ranges,
          globalOffsetMs: cs.globalOffsetMs,
        })),
        // Include B-roll video segments
        brollSegments: segments
          .filter(s => s.type === 'broll' && s.properties.brollUrl)
          .map(s => ({
            url: s.properties.brollUrl as string,
            startMs: s.start_ms,
            endMs: s.end_ms,
          })),
      }

      // Use streaming endpoint for real-time progress
      const response = await fetch('/api/export/precision/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(exportRequest),
      })

      if (!response.ok) {
        throw new Error(`Export failed with status ${response.status}`)
      }

      if (!response.body) {
        throw new Error('No response body')
      }

      // Read the SSE stream
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let videoBase64: string | null = null
      let exportStats: Record<string, unknown> | null = null
      let outputFilename = `${project.name.replace(/[^a-z0-9]/gi, '_')}.mp4`
      let currentEvent = ''
      let currentData = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })

        // Parse SSE events from buffer
        const lines = buffer.split('\n')
        buffer = lines.pop() || '' // Keep incomplete line in buffer

        for (const line of lines) {
          if (line.startsWith('event: ')) {
            currentEvent = line.slice(7)
          } else if (line.startsWith('data: ')) {
            currentData = line.slice(6)
          } else if (line === '' && currentEvent && currentData) {
            // End of event, process it
            try {
              const data = JSON.parse(currentData)

              if (currentEvent === 'progress') {
                setProgress({
                  stage: data.stage,
                  progress: data.progress,
                  message: data.message,
                  eta: data.eta,
                })
              } else if (currentEvent === 'complete') {
                videoBase64 = data.videoBase64
                exportStats = data.stats
                outputFilename = data.filename || outputFilename
                console.log('[PrecisionExport] Stats:', exportStats)
              } else if (currentEvent === 'error') {
                throw new Error(data.error || 'Export failed')
              }
            } catch (parseError) {
              console.error('[PrecisionExport] Failed to parse SSE data:', parseError)
            }

            currentEvent = ''
            currentData = ''
          }
        }
      }

      if (!videoBase64) {
        throw new Error('Export did not return video data')
      }

      // Convert base64 to blob
      const binaryString = atob(videoBase64)
      const bytes = new Uint8Array(binaryString.length)
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i)
      }
      const blob = new Blob([bytes], { type: 'video/mp4' })

      if (blob.size === 0) {
        throw new Error('Export returned empty file')
      }

      // Create download URL
      const url = URL.createObjectURL(blob)
      setDownloadUrl(url)

      // Update project status
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any)
        .from('projects')
        .update({ status: 'exported', updated_at: new Date().toISOString() })
        .eq('id', project.id)

      setProgress({ stage: 'finalizing', progress: 100, message: 'Precision export complete!', eta: null })
    } catch (err) {
      console.error('[PrecisionExport] Failed:', err)
      setError(err instanceof Error ? err.message : 'Precision export failed')
      setProgress(null)
    } finally {
      setIsExporting(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Fast Export (client-side FFmpeg WASM) with ETA tracking
  // ---------------------------------------------------------------------------
  const handleFastExport = async () => {
    if (!project || clips.length === 0) return

    setIsExporting(true)
    setError(null)
    setProgress({ stage: 'preparing', progress: 0, message: 'Starting export...', eta: null })

    // Track timing for ETA
    const startTime = Date.now()
    let lastProgress = 0

    const updateProgressWithEta = (progressData: { stage: string; progress: number; message: string }) => {
      const elapsed = Date.now() - startTime
      let eta: number | null = null

      if (progressData.progress > 5 && progressData.progress > lastProgress) {
        const remainingProgress = 100 - progressData.progress
        const timePerProgress = elapsed / progressData.progress
        eta = Math.round((timePerProgress * remainingProgress) / 1000)
      }

      lastProgress = progressData.progress

      setProgress({
        stage: progressData.stage as ExportProgressWithEta['stage'],
        progress: progressData.progress,
        message: progressData.message,
        eta,
      })
    }

    try {
      // Mock mode
      if (IS_MOCK_MODE) {
        const stages = [
          { stage: 'preparing', progress: 20, message: 'Preparing clips...' },
          { stage: 'processing', progress: 40, message: 'Processing video...' },
          { stage: 'processing', progress: 60, message: 'Adding captions...' },
          { stage: 'processing', progress: 80, message: 'Encoding...' },
          { stage: 'finalizing', progress: 100, message: 'Export complete!' },
        ]

        for (const stage of stages) {
          await new Promise(resolve => setTimeout(resolve, 800))
          updateProgressWithEta(stage)
        }

        const mockContent = `Mock export of "${project.name}"\n\nThis is a simulated export.`
        const blob = new Blob([mockContent], { type: 'text/plain' })
        const url = URL.createObjectURL(blob)
        setDownloadUrl(url)
        setIsExporting(false)
        return
      }

      // Real mode - FFmpeg WASM
      const { exportVideo } = await import('@/server/video/ffmpeg')
      const supabase = createClient()

      const effectiveRanges = getEffectiveTimeRanges()

      const rangesByClip = new Map<string, Array<{ startMs: number; endMs: number }>>()
      for (const range of effectiveRanges) {
        const existing = rangesByClip.get(range.clipId) || []
        existing.push({ startMs: range.startMs, endMs: range.endMs })
        rangesByClip.set(range.clipId, existing)
      }

      let segmentIndex = 0
      const clipData: Array<{ url: string; startMs: number; endMs: number; filename: string }> = []

      for (const c of clips) {
        const ranges = rangesByClip.get(c.clip.id) || []
        if (ranges.length === 0) continue

        let url = c.localUrl
        if (!url) {
          const { data, error } = await supabase.storage
            .from('videos')
            .createSignedUrl(c.clip.file_path, 3600)

          if (error) {
            const { data: publicData } = supabase.storage
              .from('videos')
              .getPublicUrl(c.clip.file_path)
            url = publicData.publicUrl
          } else {
            url = data.signedUrl
          }
        }

        for (const range of ranges) {
          clipData.push({
            url,
            startMs: range.startMs,
            endMs: range.endMs,
            filename: `segment_${segmentIndex}.mp4`,
          })
          segmentIndex++
        }
      }

      const blob = await exportVideo(
        clipData,
        segments,
        options,
        captionStyle,
        updateProgressWithEta
      )

      const url = URL.createObjectURL(blob)
      setDownloadUrl(url)

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any)
        .from('projects')
        .update({ status: 'exported', updated_at: new Date().toISOString() })
        .eq('id', project.id)

      setProgress({ stage: 'finalizing', progress: 100, message: 'Export complete!', eta: null })
    } catch (err) {
      console.error('Export failed:', err)
      setError(err instanceof Error ? err.message : 'Export failed')
      setProgress(null)
    } finally {
      setIsExporting(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Main export handler
  // ---------------------------------------------------------------------------
  const handleExport = async () => {
    if (options.exportMode === 'precision') {
      await handlePrecisionExport()
    } else {
      await handleFastExport()
    }
  }

  // ---------------------------------------------------------------------------
  // Download handler
  // ---------------------------------------------------------------------------
  const handleDownload = () => {
    if (!downloadUrl || !project) return

    const a = document.createElement('a')
    a.href = downloadUrl
    a.download = `${project.name.replace(/[^a-z0-9]/gi, '_')}.${options.format}`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }

  // ---------------------------------------------------------------------------
  // Close handler
  // ---------------------------------------------------------------------------
  const handleClose = () => {
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl)
      setDownloadUrl(null)
    }
    setProgress(null)
    setError(null)
    onOpenChange(false)
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Export Video</DialogTitle>
          <DialogDescription>
            Configure your export settings and download your video
          </DialogDescription>
        </DialogHeader>

        {!isExporting && !downloadUrl && !error && (
          <div className="space-y-4 py-4">
            {/* Export Mode Selection */}
            <div className="space-y-2">
              <Label>Export Mode</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setOptions({ ...options, exportMode: 'fast' })}
                  className={`flex flex-col items-center p-3 rounded-lg border-2 transition-all ${
                    options.exportMode === 'fast'
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:border-primary/50'
                  }`}
                >
                  <Zap className={`h-5 w-5 mb-1 ${options.exportMode === 'fast' ? 'text-primary' : 'text-muted-foreground'}`} />
                  <span className="text-sm font-medium">Fast</span>
                  <span className="text-xs text-muted-foreground">Quick export</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOptions({ ...options, exportMode: 'precision' })}
                  className={`flex flex-col items-center p-3 rounded-lg border-2 transition-all ${
                    options.exportMode === 'precision'
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:border-primary/50'
                  }`}
                >
                  <Sparkles className={`h-5 w-5 mb-1 ${options.exportMode === 'precision' ? 'text-primary' : 'text-muted-foreground'}`} />
                  <span className="text-sm font-medium">Precision</span>
                  <span className="text-xs text-muted-foreground">Best quality</span>
                </button>
              </div>
              {options.exportMode === 'precision' && (
                <p className="text-xs text-muted-foreground mt-1">
                  Server-side rendering with all styling effects preserved.
                </p>
              )}
              {hasPrecisionStyles && options.exportMode === 'fast' && (
                <p className="text-xs text-amber-600 mt-1">
                  You have applied styles. Consider using Precision mode for best results.
                </p>
              )}
            </div>

            {/* Quality Selection */}
            <div className="space-y-2">
              <Label>Quality</Label>
              <Select
                value={options.quality}
                onValueChange={(value) =>
                  setOptions({ ...options, quality: value as ExportOptions['quality'] })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft (fast, lower quality)</SelectItem>
                  <SelectItem value="standard">Standard (balanced)</SelectItem>
                  <SelectItem value="high">High (slower, best quality)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Resolution Selection */}
            <div className="space-y-2">
              <Label>Resolution</Label>
              <Select
                value={options.resolution}
                onValueChange={(value) =>
                  setOptions({ ...options, resolution: value as ExportOptions['resolution'] })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="720p">720p (1280x720)</SelectItem>
                  <SelectItem value="1080p">1080p (1920x1080)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Captions Toggle */}
            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="captions"
                checked={options.includeCaptions}
                onChange={(e) =>
                  setOptions({ ...options, includeCaptions: e.target.checked })
                }
                className="rounded border-gray-300"
              />
              <Label htmlFor="captions" className="cursor-pointer">
                Include captions
              </Label>
            </div>
          </div>
        )}

        {/* Progress State */}
        {isExporting && progress && (
          <div className="py-8 space-y-4">
            <div className="flex items-center justify-center">
              {options.exportMode === 'precision' ? (
                <Sparkles className="h-8 w-8 animate-pulse text-primary" />
              ) : (
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              )}
            </div>
            <div className="text-center">
              <p className="text-sm font-medium">{progress.message}</p>
              <Progress value={progress.progress} className="mt-2" />
              <div className="flex items-center justify-between mt-2 text-xs text-muted-foreground">
                <span>{progress.progress}%</span>
                {progress.eta !== null && progress.eta !== undefined && progress.eta > 0 && (
                  <span>{formatEta(progress.eta)}</span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Success State */}
        {downloadUrl && (
          <div className="py-8 space-y-4">
            <div className="flex items-center justify-center">
              <div className="w-12 h-12 rounded-full bg-green-500/10 flex items-center justify-center">
                <Check className="h-6 w-6 text-green-500" />
              </div>
            </div>
            <div className="text-center">
              <p className="text-sm font-medium">
                {options.exportMode === 'precision' ? 'Precision export complete!' : 'Export complete!'}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Your video is ready to download
              </p>
            </div>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="py-8 space-y-4">
            <div className="flex items-center justify-center">
              <div className="w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center">
                <AlertCircle className="h-6 w-6 text-destructive" />
              </div>
            </div>
            <div className="text-center">
              <p className="text-sm font-medium text-destructive">Export failed</p>
              <p className="text-xs text-muted-foreground mt-1">{error}</p>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <DialogFooter>
          {!isExporting && !downloadUrl && !error && (
            <>
              <Button variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button onClick={handleExport} disabled={clips.length === 0}>
                {options.exportMode === 'precision' ? (
                  <Sparkles className="h-4 w-4 mr-2" />
                ) : (
                  <Download className="h-4 w-4 mr-2" />
                )}
                Export
              </Button>
            </>
          )}

          {downloadUrl && (
            <>
              <Button variant="outline" onClick={handleClose}>
                Close
              </Button>
              <Button onClick={handleDownload}>
                <Download className="h-4 w-4 mr-2" />
                Download
              </Button>
            </>
          )}

          {error && (
            <>
              <Button variant="outline" onClick={handleClose}>
                Close
              </Button>
              <Button onClick={handleExport}>Try Again</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
