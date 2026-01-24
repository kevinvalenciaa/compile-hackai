'use client'

import { useState } from 'react'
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
import { Download, Loader2, Check, AlertCircle } from 'lucide-react'
import type { ExportOptions, ExportProgress } from '@/shared/types'

interface ExportModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ExportModal({ open, onOpenChange }: ExportModalProps) {
  const { project, clips, segments, captionStyle, captionsEnabled, getEffectiveTimeRanges } = useEditorStore()

  const [options, setOptions] = useState<ExportOptions>({
    quality: 'standard',
    resolution: '1080p',
    format: 'mp4',
    includeCaptions: captionsEnabled,
  })

  const [isExporting, setIsExporting] = useState(false)
  const [progress, setProgress] = useState<ExportProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null)

  const handleExport = async () => {
    if (!project || clips.length === 0) return

    setIsExporting(true)
    setError(null)
    setProgress({ stage: 'preparing', progress: 0, message: 'Starting export...' })

    try {
      // Mock mode - simulate export progress
      if (IS_MOCK_MODE) {
        const stages = [
          { stage: 'preparing', progress: 20, message: 'Preparing clips...' },
          { stage: 'processing', progress: 40, message: 'Processing video...' },
          { stage: 'processing', progress: 60, message: 'Adding captions...' },
          { stage: 'processing', progress: 80, message: 'Encoding...' },
          { stage: 'finalizing', progress: 100, message: 'Export complete!' },
        ] as ExportProgress[]

        for (const stage of stages) {
          await new Promise(resolve => setTimeout(resolve, 800))
          setProgress(stage)
        }

        // Create a mock download (just a text file in mock mode)
        const mockContent = `Mock export of "${project.name}"\n\nThis is a simulated export.\nIn production, this would be a real video file.`
        const blob = new Blob([mockContent], { type: 'text/plain' })
        const url = URL.createObjectURL(blob)
        setDownloadUrl(url)

        setIsExporting(false)
        return
      }

      // Real mode - use FFmpeg
      const { exportVideo } = await import('@/server/video/ffmpeg')
      const supabase = createClient()

      // Get effective time ranges (accounts for deleted elements)
      const effectiveRanges = getEffectiveTimeRanges()
      
      // Group ranges by clipId to prepare clip data
      const rangesByClip = new Map<string, Array<{ startMs: number; endMs: number }>>()
      for (const range of effectiveRanges) {
        const existing = rangesByClip.get(range.clipId) || []
        existing.push({ startMs: range.startMs, endMs: range.endMs })
        rangesByClip.set(range.clipId, existing)
      }

      // Prepare clips with signed URLs for secure access
      // Each effective range becomes a separate clip segment for export
      let segmentIndex = 0
      const clipData: Array<{ url: string; startMs: number; endMs: number; filename: string }> = []
      
      for (const c of clips) {
        const ranges = rangesByClip.get(c.clip.id) || []
        
        // Skip clips with no active ranges (all content deleted)
        if (ranges.length === 0) continue
        
        // Use local URL if available, otherwise get signed URL
        let url = c.localUrl
        
        if (!url) {
          const { data, error } = await supabase.storage
            .from('videos')
            .createSignedUrl(c.clip.file_path, 3600) // 1 hour expiry
          
          if (error) {
            console.error('[Export] Failed to create signed URL:', error)
            // Fall back to public URL
            const { data: publicData } = supabase.storage
              .from('videos')
              .getPublicUrl(c.clip.file_path)
            url = publicData.publicUrl
          } else {
            url = data.signedUrl
          }
        }

        // Add a segment for each effective range in this clip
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

      // Export video
      const blob = await exportVideo(
        clipData,
        segments,
        options,
        captionStyle,
        setProgress
      )

      // Create download URL
      const url = URL.createObjectURL(blob)
      setDownloadUrl(url)

      // Update project status
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any)
        .from('projects')
        .update({ status: 'exported', updated_at: new Date().toISOString() })
        .eq('id', project.id)

      setProgress({ stage: 'finalizing', progress: 100, message: 'Export complete!' })
    } catch (err) {
      console.error('Export failed:', err)
      setError(err instanceof Error ? err.message : 'Export failed')
      setProgress(null)
    } finally {
      setIsExporting(false)
    }
  }

  const handleDownload = () => {
    if (!downloadUrl || !project) return

    const a = document.createElement('a')
    a.href = downloadUrl
    a.download = `${project.name.replace(/[^a-z0-9]/gi, '_')}.${options.format}`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }

  const handleClose = () => {
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl)
      setDownloadUrl(null)
    }
    setProgress(null)
    setError(null)
    onOpenChange(false)
  }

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

        {isExporting && progress && (
          <div className="py-8 space-y-4">
            <div className="flex items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
            <div className="text-center">
              <p className="text-sm font-medium">{progress.message}</p>
              <Progress value={progress.progress} className="mt-2" />
            </div>
          </div>
        )}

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

        <DialogFooter>
          {!isExporting && !downloadUrl && !error && (
            <>
              <Button variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button onClick={handleExport} disabled={clips.length === 0}>
                <Download className="h-4 w-4 mr-2" />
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
