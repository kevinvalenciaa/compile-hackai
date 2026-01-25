'use client'

import { useState, useEffect, useRef } from 'react'
import { useEditorStore } from '@/shared/stores/editorStore'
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
import { Progress } from '@/shared/components/ui/progress'
import { Download, Check, AlertCircle, Sparkles } from 'lucide-react'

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

// Fixed export settings - only precision mode with standard quality at 1080p works reliably
const FIXED_EXPORT_OPTIONS = {
  quality: 'standard' as const,
  resolution: '1080p' as const,
  format: 'mp4' as const,
  includeCaptions: true,
  exportMode: 'precision' as const,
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
  /** Clip transitions for smooth cuts between clips */
  clipTransitions?: Array<{
    fromClipIndex: number
    type: 'fade' | 'fadeBlack' | 'fadeWhite' | 'cut'
    durationMs: number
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
    globalCaptionStyle,
    getEffectiveTimeRanges,
    clipTransitions,
  } = useEditorStore()

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  const [isExporting, setIsExporting] = useState(false)
  const [progress, setProgress] = useState<ExportProgressWithEta | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null)
  const hasStartedRef = useRef(false)

  // Use fixed options - precision mode, standard quality, 1080p
  const options = FIXED_EXPORT_OPTIONS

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
    // CRITICAL: Match preview's filter exactly - preview uses s.properties.captionStyle
    // Preview: segments.filter(s => s.type === 'caption' && s.properties.captionStyle)
    // This ensures export finds the same segments that preview displays
    const captionSegs = segments.filter(s => s.type === 'caption' && s.properties.captionStyle)

    for (const seg of captionSegs) {
      // Find word elements within this caption segment's time range
      // Use overlapping logic instead of strict containment to avoid missing edge words
      const wordsInRange = elements
        .filter(el =>
          el.type === 'word' &&
          !el.isDeleted &&
          el.start_ms >= seg.start_ms &&
          el.start_ms < seg.end_ms  // Word starts within segment (not strict containment)
        )
        .map(el => ({
          text: el.text,
          start_ms: el.start_ms,
          end_ms: el.end_ms,
        }))

      // Include per-segment captionStyle
      // This ensures export uses the exact same styles as preview
      const segmentStyle = seg.properties.captionStyle as ExtendedCaptionStyle | undefined

      // Build text from words if not explicitly provided
      // This matches how preview builds captionPhrase from words
      const text = seg.properties.text || wordsInRange.map(w => w.text).join(' ')

      // CRITICAL FIX: Use word timestamps if available, as they're in the correct coordinate system
      // The segment's start_ms/end_ms might be in a different coordinate system than expected
      // Word timestamps are always in GLOBAL coordinates (cumulativeOffset + clip-local)
      let effectiveStartMs = seg.start_ms
      let effectiveEndMs = seg.end_ms
      let finalWordsInRange = wordsInRange

      if (wordsInRange.length > 0) {
        const wordStart = wordsInRange[0].start_ms
        const wordEnd = wordsInRange[wordsInRange.length - 1].end_ms

        // Check if segment timestamps differ significantly from word timestamps
        // This catches coordinate system mismatches
        if (Math.abs(effectiveStartMs - wordStart) > 1000) {
          console.warn(`[ExportModal] WARNING: Segment ${seg.id} start_ms (${effectiveStartMs}) differs from first word start (${wordStart}) by ${effectiveStartMs - wordStart}ms`)
          console.warn(`[ExportModal] Using word timestamps instead for correct coordinate system`)
          effectiveStartMs = wordStart
          effectiveEndMs = wordEnd
        }
      } else {
        // No words found in the segment's time range - this is suspicious
        // Try to find ANY words that might belong to this caption by looking at all non-deleted words
        console.warn(`[ExportModal] WARNING: No words found in segment ${seg.id} range (${seg.start_ms}-${seg.end_ms}ms)`)

        // Find all active words and see if the segment's stored text matches any of them
        const allActiveWords = elements.filter(el => el.type === 'word' && !el.isDeleted)
        const segmentText = seg.properties.text || ''

        if (segmentText && allActiveWords.length > 0) {
          // Try to find words that match the segment's text
          const textWords = segmentText.toLowerCase().split(/\s+/).filter(w => w.length > 0)
          const matchingWords = allActiveWords.filter(w =>
            textWords.some(tw => w.text.toLowerCase().includes(tw) || tw.includes(w.text.toLowerCase()))
          )

          if (matchingWords.length > 0) {
            console.warn(`[ExportModal] Found ${matchingWords.length} matching words by text comparison`)
            effectiveStartMs = matchingWords[0].start_ms
            effectiveEndMs = matchingWords[matchingWords.length - 1].end_ms
            finalWordsInRange = matchingWords.map(el => ({
              text: el.text,
              start_ms: el.start_ms,
              end_ms: el.end_ms,
            }))
          }
        }

        console.warn(`[ExportModal] Word range in timeline: ${allActiveWords[0]?.start_ms || 'none'} to ${allActiveWords[allActiveWords.length - 1]?.end_ms || 'none'}`)
      }

      captionSegments.push({
        id: seg.id,
        text,
        startMs: effectiveStartMs,
        endMs: effectiveEndMs,
        words: finalWordsInRange.length > 0 ? finalWordsInRange : undefined,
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

      // DEBUG: Log clip data to diagnose production issues
      console.log('[ExportModal] DEBUG - Clips data:', clips.map(c => ({
        id: c.clip.id,
        duration_ms: c.clip.duration_ms,
        hasLocalUrl: !!c.localUrl,
        file_path: c.clip.file_path?.slice(0, 50),
      })))
      console.log('[ExportModal] DEBUG - Effective ranges:', effectiveRanges)

      // Build per-clip video segments with URLs and global offsets
      // globalOffsetMs represents where this clip starts in the ORIGINAL timeline
      // This MUST use FULL clip duration to match how word timestamps are calculated in editorStore
      // Word timestamps = word.start_ms + cumulativeOffset (where cumulativeOffset uses full duration)
      const clipSegments: Array<{ clipId: string; url: string; ranges: Array<{ startMs: number; endMs: number }>; globalOffsetMs: number }> = []
      let cumulativeOffset = 0

      for (const c of clips) {
        const ranges = rangesByClip.get(c.clip.id) || []
        const clipDuration = c.clip.duration_ms || 0

        // WARN if clip duration is 0 - this would break timestamp mapping
        if (clipDuration === 0) {
          console.error(`[ExportModal] WARNING: Clip ${c.clip.id} has duration_ms=0! This will break caption timestamp mapping.`)
        }

        if (ranges.length > 0) {
          // IMPORTANT: Always use signed URLs for server-side export
          // Blob URLs (c.localUrl) only exist in browser memory and cannot be accessed by FFmpeg on the server
          const { data, error } = await supabase.storage
            .from('videos')
            .createSignedUrl(c.clip.file_path, 3600)

          if (error || !data?.signedUrl) {
            throw new Error(`Failed to get video URL for clip ${c.clip.id}`)
          }
          const url = data.signedUrl

          console.log(`[ExportModal] DEBUG - Clip ${c.clip.id}: globalOffsetMs=${cumulativeOffset}, ranges=${JSON.stringify(ranges)}, duration=${clipDuration}`)

          clipSegments.push({
            clipId: c.clip.id,
            url,
            ranges,
            globalOffsetMs: cumulativeOffset,
          })
        }

        // Use FULL clip duration to match editorStore's cumulativeOffset calculation
        // This ensures caption/broll timestamps (which use original global timeline) can be
        // correctly matched to the rangeMapping built in precisionVideoExporter
        cumulativeOffset += clipDuration
      }

      console.log('[ExportModal] Clip segments for export:', clipSegments.length, 'clips')
      console.log('[ExportModal] Total ranges:', effectiveRanges.length)
      console.log('[ExportModal] Total cumulative offset (should match total video duration):', cumulativeOffset)

      // Use first clip URL as primary source (for backwards compatibility)
      const sourceVideoUrl = clipSegments[0]?.url
      if (!sourceVideoUrl) {
        throw new Error('No video clips with valid ranges found')
      }

      setProgress({ stage: 'preparing', progress: 5, message: 'Building caption segments...', eta: null })

      // Build caption segments with word timing
      const captionSegments = buildPrecisionCaptionSegments()

      // DEBUG: Log caption segments to diagnose production issues
      console.log('[ExportModal] DEBUG - Caption segments:', captionSegments.length)
      if (captionSegments.length > 0) {
        captionSegments.slice(0, 5).forEach((seg, i) => {
          console.log(`[ExportModal] DEBUG - Caption ${i}: startMs=${seg.startMs}, endMs=${seg.endMs}, text="${seg.text?.slice(0, 30)}..."`)
        })

        // Check if captions will overlap with ranges
        const totalRangeStart = clipSegments.length > 0
          ? clipSegments[0].globalOffsetMs + (clipSegments[0].ranges[0]?.startMs || 0)
          : 0
        const lastClip = clipSegments[clipSegments.length - 1]
        const lastRange = lastClip?.ranges[lastClip.ranges.length - 1]
        const totalRangeEnd = lastClip
          ? lastClip.globalOffsetMs + (lastRange?.endMs || 0)
          : 0

        console.log(`[ExportModal] DEBUG - Video timeline spans approximately ${totalRangeStart}ms to ${totalRangeEnd}ms`)
        console.log(`[ExportModal] DEBUG - Caption timestamps span ${captionSegments[0]?.startMs}ms to ${captionSegments[captionSegments.length-1]?.endMs}ms`)

        // Warn if captions are outside video range
        const firstCaptionStart = captionSegments[0]?.startMs || 0
        const lastCaptionEnd = captionSegments[captionSegments.length - 1]?.endMs || 0
        if (firstCaptionStart > totalRangeEnd || lastCaptionEnd < totalRangeStart) {
          console.error(`[ExportModal] ERROR: Captions (${firstCaptionStart}-${lastCaptionEnd}ms) are OUTSIDE video range (${totalRangeStart}-${totalRangeEnd}ms)!`)
          console.error('[ExportModal] This will cause all captions to be filtered out during export.')
        }
      }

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
      const exportRequest: PrecisionExportRequest & {
        useFirstFrameAsThumbnail?: boolean
        firstFrameHoldDurationMs?: number
      } = {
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
        // Include clip transitions for smooth cuts between clips
        clipTransitions: clips.length > 1 ? clips.slice(0, -1).map((c, index) => {
          const transition = clipTransitions.get(c.clip.id)
          if (!transition || transition.type === 'cut') {
            return null
          }
          // Map transition type to export format
          let exportType: 'fade' | 'fadeBlack' | 'fadeWhite' | 'cut' = 'fade'
          if (transition.type === 'fadeBlack') exportType = 'fadeBlack'
          else if (transition.type === 'fadeWhite') exportType = 'fadeWhite'
          else if (transition.type === 'fade') exportType = 'fade'
          else exportType = 'cut'
          
          return {
            fromClipIndex: index,
            type: exportType,
            durationMs: transition.duration || 300,
          }
        }).filter((t): t is NonNullable<typeof t> => t !== null) : undefined,
        // Social media thumbnail: use first frame as the video thumbnail
        // This ensures Instagram, TikTok, etc. display the intended thumbnail
        // Enabled by default for social media compatibility
        useFirstFrameAsThumbnail: true,
        // Hold the first frame for 100ms (3 frames at 30fps)
        // Brief enough to not be noticeable during playback
        firstFrameHoldDurationMs: 100,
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
            let data: Record<string, unknown>
            try {
              data = JSON.parse(currentData)
            } catch (parseError) {
              console.error('[PrecisionExport] Failed to parse SSE data:', parseError)
              currentEvent = ''
              currentData = ''
              continue
            }

            if (currentEvent === 'progress') {
              setProgress({
                stage: data.stage as 'preparing' | 'processing' | 'rendering' | 'encoding' | 'finalizing',
                progress: data.progress as number,
                message: data.message as string,
                eta: data.eta as number | null,
              })
            } else if (currentEvent === 'complete') {
              videoBase64 = data.videoBase64 as string
              exportStats = data.stats as Record<string, unknown>
              outputFilename = (data.filename as string) || outputFilename
              console.log('[PrecisionExport] Stats:', exportStats)
            } else if (currentEvent === 'error') {
              throw new Error((data.error as string) || 'Export failed')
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
  // Auto-start export when modal opens
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (open && !hasStartedRef.current && !isExporting && !downloadUrl && !error && clips.length > 0) {
      hasStartedRef.current = true
      handlePrecisionExport()
    }
    // Reset the ref when modal closes
    if (!open) {
      hasStartedRef.current = false
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, clips.length])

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
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Export Video
          </DialogTitle>
          <DialogDescription>
            Exporting in 1080p with precision rendering
          </DialogDescription>
        </DialogHeader>

        {/* Progress State - shown while exporting or initially */}
        {(isExporting || (!downloadUrl && !error)) && (
          <div className="py-8 space-y-4">
            <div className="flex items-center justify-center">
              <Sparkles className="h-8 w-8 animate-pulse text-primary" />
            </div>
            <div className="text-center">
              <p className="text-sm font-medium">
                {progress?.message || 'Starting export...'}
              </p>
              <Progress value={progress?.progress || 0} className="mt-2" />
              <div className="flex items-center justify-between mt-2 text-xs text-muted-foreground">
                <span>{progress?.progress || 0}%</span>
                {progress?.eta !== null && progress?.eta !== undefined && progress.eta > 0 && (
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
              <p className="text-sm font-medium">Export complete!</p>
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
          {isExporting && (
            <Button variant="outline" onClick={handleClose}>
              Cancel
            </Button>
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
              <Button onClick={handlePrecisionExport}>Try Again</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
