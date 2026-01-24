'use client'

import { useState, useCallback } from 'react'
import { useEditorStore } from '@/shared/stores/editorStore'
import { createClient } from '@/database/client'
import { IS_MOCK_MODE, generateMockTranscript } from '@/config/data'
import { ScrollArea } from '@/shared/components/ui/scroll-area'
import { Progress } from '@/shared/components/ui/progress'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/shared/components/ui/context-menu'
import { Film, Upload, Trash2, Loader2, Clock, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'
import { nanoid } from 'nanoid'
import type { Clip } from '@/shared/types'

// Security: File upload constraints
const MAX_FILE_SIZE_MB = 500 // Maximum file size in MB
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024
const MAX_FILES_PER_UPLOAD = 10
const ALLOWED_VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov', 'avi', 'mkv', 'm4v']
const ALLOWED_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-msvideo',
  'video/x-matroska',
  'video/x-m4v',
]

interface MediaBrowserProps {
  projectId: string
}

interface UploadingFile {
  id: string
  name: string
  progress: number
  status: 'uploading' | 'transcribing' | 'complete' | 'error'
}

// Validate file extension
function getFileExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.')
  return parts.length > 1 ? parts[parts.length - 1] : ''
}

// Sanitize filename to prevent path traversal
function sanitizeFilename(filename: string): string {
  // Remove any path components and keep only the filename
  const name = filename.split(/[/\\]/).pop() || 'video'
  // Remove any characters that could be problematic
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

export function MediaBrowser({ projectId }: MediaBrowserProps) {
  const { clips, addClip, removeClip } = useEditorStore()
  const [isDragOver, setIsDragOver] = useState(false)
  const [uploadingFiles, setUploadingFiles] = useState<UploadingFile[]>([])

  const handleUpload = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return

    // Security: Limit number of files per upload
    if (files.length > MAX_FILES_PER_UPLOAD) {
      toast.error(`Maximum ${MAX_FILES_PER_UPLOAD} files per upload`)
      return
    }

    const validFiles = Array.from(files).filter(file => {
      // Check MIME type
      const isValidMime = ALLOWED_MIME_TYPES.some(
        mime => file.type === mime || file.type.startsWith('video/')
      )
      if (!isValidMime) {
        toast.error(`${file.name} is not a valid video file`)
        return false
      }

      // Check file extension
      const extension = getFileExtension(file.name)
      const isValidExtension = ALLOWED_VIDEO_EXTENSIONS.includes(extension)
      if (!isValidExtension) {
        toast.error(`${file.name} has an unsupported file extension`)
        return false
      }

      // Check file size
      if (file.size > MAX_FILE_SIZE_BYTES) {
        toast.error(`${file.name} exceeds maximum size of ${MAX_FILE_SIZE_MB}MB`)
        return false
      }

      // Check for empty files
      if (file.size === 0) {
        toast.error(`${file.name} is empty`)
        return false
      }

      return true
    })

    for (const file of validFiles) {
      const uploadId = nanoid()
      setUploadingFiles(prev => [
        ...prev,
        { id: uploadId, name: file.name, progress: 0, status: 'uploading' },
      ])

      try {
        if (IS_MOCK_MODE) {
          // Mock mode - simulate upload progress
          for (let i = 0; i <= 100; i += 20) {
            await new Promise(resolve => setTimeout(resolve, 200))
            setUploadingFiles(prev =>
              prev.map(f =>
                f.id === uploadId ? { ...f, progress: i } : f
              )
            )
          }

          // Update status to transcribing
          setUploadingFiles(prev =>
            prev.map(f =>
              f.id === uploadId ? { ...f, status: 'transcribing', progress: 100 } : f
            )
          )

          // Simulate transcription delay
          await new Promise(resolve => setTimeout(resolve, 1000))

          // Create mock clip
          const clipId = nanoid()
          const mockClip: Clip = {
            id: clipId,
            project_id: projectId,
            file_path: `mock/${file.name}`,
            file_name: file.name,
            file_size: file.size,
            duration_ms: 10000, // 10 seconds mock duration
            width: 1080,
            height: 1920,
            thumbnail_url: null,
            order_index: clips.length,
            created_at: new Date().toISOString(),
          }

          // Generate mock transcript
          const mockTranscript = generateMockTranscript(clipId)

          // Add clip to store
          addClip(mockClip, mockTranscript)

          // Mark complete
          setUploadingFiles(prev =>
            prev.map(f =>
              f.id === uploadId ? { ...f, status: 'complete' } : f
            )
          )

          toast.success(`${file.name} uploaded successfully`)

          // Remove from uploading list after delay
          setTimeout(() => {
            setUploadingFiles(prev => prev.filter(f => f.id !== uploadId))
          }, 2000)
        } else {
          // Real mode - use Supabase
          const supabase = createClient()

          // Security: Generate safe file path with sanitized extension
          const fileExt = getFileExtension(file.name)
          const safeFilename = `${nanoid()}.${fileExt}`
          const filePath = `${projectId}/${safeFilename}`

          // Upload to Supabase Storage
          const { error: uploadError } = await supabase.storage
            .from('videos')
            .upload(filePath, file)

          if (uploadError) throw uploadError

          // Update progress to 100% after upload completes
          setUploadingFiles(prev =>
            prev.map(f =>
              f.id === uploadId ? { ...f, progress: 100 } : f
            )
          )

          // Create clip record
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const { data: clip, error: clipError } = await (supabase as any)
            .from('clips')
            .insert({
              project_id: projectId,
              file_path: filePath,
              file_name: file.name,
              file_size: file.size,
              order_index: clips.length,
            })
            .select()
            .single()

          if (clipError) throw clipError

          // Update status to transcribing
          setUploadingFiles(prev =>
            prev.map(f =>
              f.id === uploadId ? { ...f, status: 'transcribing', progress: 100 } : f
            )
          )

          // Trigger transcription
          const transcribeRes = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ clipId: clip.id }),
          })

          if (!transcribeRes.ok) {
            console.warn('Transcription failed, but clip was uploaded')
          }

          const transcriptData = transcribeRes.ok ? await transcribeRes.json() : null

          // Add clip to store
          addClip(clip, transcriptData?.transcript || null)

          // Mark complete
          setUploadingFiles(prev =>
            prev.map(f =>
              f.id === uploadId ? { ...f, status: 'complete' } : f
            )
          )

          toast.success(`${file.name} uploaded successfully`)

          // Remove from uploading list after delay
          setTimeout(() => {
            setUploadingFiles(prev => prev.filter(f => f.id !== uploadId))
          }, 2000)
        }
      } catch (error) {
        console.error('Upload error:', error)
        setUploadingFiles(prev =>
          prev.map(f =>
            f.id === uploadId ? { ...f, status: 'error' } : f
          )
        )
        toast.error(`Failed to upload ${file.name}`)
      }
    }
  }, [projectId, clips.length, addClip])

  const handleDelete = async (clipId: string) => {
    const clip = clips.find(c => c.clip.id === clipId)
    if (!clip) return

    if (IS_MOCK_MODE) {
      // Mock mode - just remove from store
      removeClip(clipId)
      toast.success('Clip deleted')
      return
    }

    // Real mode - use Supabase
    const supabase = createClient()

    // Delete from storage
    await supabase.storage.from('videos').remove([clip.clip.file_path])

    // Delete from database
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any).from('clips').delete().eq('id', clipId)

    // Remove from store
    removeClip(clipId)
    toast.success('Clip deleted')
  }

  const formatDuration = (ms: number | null) => {
    if (!ms) return '--:--'
    const seconds = Math.floor(ms / 1000)
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  return (
    <div className="h-full flex flex-col">
      <div className="p-3">
        <label
          className={`
            flex flex-col items-center justify-center w-full h-24 border-2 border-dashed rounded-lg cursor-pointer
            transition-colors hover:bg-muted/50
            ${isDragOver ? 'border-primary bg-primary/5' : 'border-muted-foreground/25'}
          `}
          onDragOver={(e) => {
            e.preventDefault()
            setIsDragOver(true)
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setIsDragOver(false)
            handleUpload(e.dataTransfer.files)
          }}
        >
          <Upload className="h-6 w-6 text-muted-foreground mb-1" />
          <span className="text-xs text-muted-foreground">Drop videos here</span>
          <input
            type="file"
            accept="video/*"
            multiple
            className="hidden"
            onChange={(e) => handleUpload(e.target.files)}
          />
        </label>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-2 space-y-2">
          {/* Uploading files */}
          {uploadingFiles.map((file) => (
            <div
              key={file.id}
              className="p-2 rounded-lg border bg-card"
            >
              <div className="flex items-center gap-2 mb-2">
                {file.status === 'error' ? (
                  <AlertCircle className="h-4 w-4 text-destructive" />
                ) : (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                )}
                <span className="text-xs truncate flex-1">{file.name}</span>
              </div>
              <Progress value={file.progress} className="h-1" />
              <span className="text-xs text-muted-foreground mt-1 block">
                {file.status === 'uploading' && `Uploading... ${file.progress}%`}
                {file.status === 'transcribing' && 'Transcribing...'}
                {file.status === 'complete' && 'Complete'}
                {file.status === 'error' && 'Failed'}
              </span>
            </div>
          ))}

          {/* Clips */}
          {clips.map((clipData, index) => (
            <ContextMenu key={clipData.clip.id}>
              <ContextMenuTrigger>
                <div
                  className="group relative aspect-video rounded-lg overflow-hidden border bg-card cursor-pointer hover:ring-2 hover:ring-primary transition-all"
                  style={{ borderLeftColor: clipData.color, borderLeftWidth: 4 }}
                >
                  {clipData.clip.thumbnail_url ? (
                    <img
                      src={clipData.clip.thumbnail_url}
                      alt={clipData.clip.file_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-muted">
                      <Film className="h-8 w-8 text-muted-foreground" />
                    </div>
                  )}

                  {/* Overlay */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />

                  {/* Duration badge */}
                  <div className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-xs flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatDuration(clipData.clip.duration_ms)}
                  </div>

                  {/* Clip number */}
                  <div
                    className="absolute top-1 left-1 w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold text-white"
                    style={{ backgroundColor: clipData.color }}
                  >
                    {index + 1}
                  </div>

                  {/* Transcription status */}
                  {!clipData.transcript && (
                    <div className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-yellow-500/80 text-white text-xs">
                      No transcript
                    </div>
                  )}
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ContextMenuItem
                  className="text-destructive"
                  onClick={() => handleDelete(clipData.clip.id)}
                >
                  <Trash2 className="h-4 w-4 mr-2" />
                  Delete
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          ))}

          {/* Empty state */}
          {clips.length === 0 && uploadingFiles.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">
              <Film className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No clips yet</p>
              <p className="text-xs mt-1">Upload videos to get started</p>
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
