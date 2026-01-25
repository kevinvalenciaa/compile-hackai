'use client'

import { useState, useCallback, useEffect } from 'react'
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
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import { Slider } from '@/shared/components/ui/slider'
import { Switch } from '@/shared/components/ui/switch'
import {
  Image as ImageIcon,
  Loader2,
  Download,
  RefreshCw,
  Sparkles,
  Type,
  Palette,
  Plus,
  Check,
} from 'lucide-react'
import { toast } from 'sonner'

interface ThumbnailModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

interface ThumbnailStyle {
  titleFontFamily: string
  titleFontSize: number
  titleFontWeight: number
  titleColor: string
  titlePosition: 'top' | 'center' | 'bottom'
  subtitleItalic: boolean
}

const FONT_OPTIONS = [
  { value: 'Bebas Neue', label: 'Bebas Neue (Bold Display)' },
  { value: 'Anton', label: 'Anton (Impact)' },
  { value: 'Montserrat', label: 'Montserrat' },
  { value: 'Inter', label: 'Inter (Clean)' },
  { value: 'Oswald', label: 'Oswald' },
  { value: 'Poppins', label: 'Poppins' },
]

const TITLE_STYLES = [
  { value: 'hook', label: 'Hook (Create curiosity)' },
  { value: 'question', label: 'Question' },
  { value: 'statement', label: 'Bold Statement' },
  { value: 'how-to', label: 'How-To / Tutorial' },
]

const COLOR_PRESETS = [
  { value: '#FFF44F', label: 'Yellow' },
  { value: '#FFFFFF', label: 'White' },
  { value: '#FF6B6B', label: 'Red' },
  { value: '#4ECDC4', label: 'Teal' },
  { value: '#A855F7', label: 'Purple' },
  { value: '#F97316', label: 'Orange' },
]

export function ThumbnailModal({ open, onOpenChange }: ThumbnailModalProps) {
  const { project, clips, updateProjectThumbnail } = useEditorStore()

  // Generation state
  const [isGenerating, setIsGenerating] = useState(false)
  const [thumbnailBase64, setThumbnailBase64] = useState<string | null>(null)
  const [generatedTitle, setGeneratedTitle] = useState<string>('')
  const [generatedSubtitle, setGeneratedSubtitle] = useState<string>('')
  const [isSaved, setIsSaved] = useState(false)

  // User inputs
  const [customTitle, setCustomTitle] = useState('')
  const [customSubtitle, setCustomSubtitle] = useState('')
  const [titleStyle, setTitleStyle] = useState<'hook' | 'question' | 'statement' | 'how-to'>('hook')
  const [useAutoTitle, setUseAutoTitle] = useState(true)

  // Style options
  const [style, setStyle] = useState<ThumbnailStyle>({
    titleFontFamily: 'Bebas Neue',
    titleFontSize: 18,
    titleFontWeight: 700,
    titleColor: '#FFF44F',
    titlePosition: 'top',
    subtitleItalic: true,
  })

  // Feature availability
  const [features, setFeatures] = useState<{
    subjectSegmentation: boolean
    titleGeneration: boolean
  } | null>(null)

  // Check feature availability and existing thumbnail on mount
  useEffect(() => {
    if (open) {
      fetch('/api/thumbnail/generate')
        .then(res => res.json())
        .then(data => setFeatures(data.features))
        .catch(() => setFeatures({ subjectSegmentation: false, titleGeneration: false }))

      // Load existing thumbnail if project has one
      if (project?.thumbnail_url) {
        setThumbnailBase64(project.thumbnail_url)
        setIsSaved(true)
      } else {
        // Reset state if no saved thumbnail
        setThumbnailBase64(null)
        setIsSaved(false)
      }
    }
  }, [open, project?.thumbnail_url])

  const handleGenerate = useCallback(async () => {
    if (!project) return

    setIsGenerating(true)

    try {
      const response = await fetch('/api/thumbnail/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          title: useAutoTitle ? undefined : customTitle || undefined,
          subtitle: useAutoTitle ? undefined : customSubtitle || undefined,
          style: {
            titleFontFamily: style.titleFontFamily,
            titleFontSize: style.titleFontSize,
            titleFontWeight: style.titleFontWeight,
            titleColor: style.titleColor,
            titlePosition: style.titlePosition,
            subtitleItalic: style.subtitleItalic,
          },
          width: 1080,
          height: 1920,
          format: 'jpeg',
          quality: 90,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Failed to generate thumbnail')
      }

      setThumbnailBase64(result.imageBase64)
      setGeneratedTitle(result.title || '')
      setGeneratedSubtitle(result.subtitle || '')
      setIsSaved(false) // Reset saved state when regenerating

      if (result.metadata?.maskGenerated) {
        toast.success('Thumbnail generated with text-behind-subject effect!')
      } else {
        toast.success('Thumbnail generated!')
      }
    } catch (error) {
      console.error('Thumbnail generation error:', error)
      toast.error(error instanceof Error ? error.message : 'Failed to generate thumbnail')
    } finally {
      setIsGenerating(false)
    }
  }, [project, customTitle, customSubtitle, useAutoTitle, style])

  const handleDownload = useCallback(() => {
    if (!thumbnailBase64) return

    const link = document.createElement('a')
    link.href = thumbnailBase64
    link.download = `${project?.name || 'thumbnail'}_thumbnail.jpg`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)

    toast.success('Thumbnail downloaded!')
  }, [thumbnailBase64, project])

  const handleSaveToProject = useCallback(async () => {
    if (!project || !thumbnailBase64) return

    setIsGenerating(true)

    try {
      const response = await fetch('/api/thumbnail/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          frameBase64: thumbnailBase64.replace(/^data:image\/\w+;base64,/, ''),
          title: generatedTitle,
          subtitle: generatedSubtitle,
          saveToProject: true,
          style: {
            titleFontFamily: style.titleFontFamily,
            titleFontSize: style.titleFontSize,
            titleFontWeight: style.titleFontWeight,
            titleColor: style.titleColor,
            titlePosition: style.titlePosition,
            subtitleItalic: style.subtitleItalic,
          },
        }),
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || 'Failed to save thumbnail')
      }

      // Update the store with the new thumbnail URL
      if (result.imageUrl) {
        updateProjectThumbnail(result.imageUrl)
      }

      setIsSaved(true)
      toast.success('Thumbnail saved to project!')
    } catch (error) {
      console.error('Save thumbnail error:', error)
      toast.error(error instanceof Error ? error.message : 'Failed to save thumbnail')
    } finally {
      setIsGenerating(false)
    }
  }, [project, thumbnailBase64, generatedTitle, generatedSubtitle, style, updateProjectThumbnail])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader className="relative">
          <DialogTitle className="flex items-center gap-2">
            <ImageIcon className="h-5 w-5" />
            Generate Thumbnail
          </DialogTitle>
          <DialogDescription>
            Create an Instagram-style thumbnail with text layered behind the subject
          </DialogDescription>
          {isSaved && (
            <div className="absolute top-1 right-10 flex items-center gap-1 px-2 py-1 bg-green-500/10 text-green-600 text-xs font-medium rounded-full">
              <Check className="h-3 w-3" />
              Saved
            </div>
          )}
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-4">
          {/* Left Column - Options */}
          <div className="space-y-6">
            {/* Title Options */}
            <div className="space-y-4">
              <h3 className="font-semibold flex items-center gap-2">
                <Type className="h-4 w-4" />
                Title
              </h3>

              <div className="flex items-center justify-between">
                <Label htmlFor="auto-title">Auto-generate title from transcript</Label>
                <Switch
                  id="auto-title"
                  checked={useAutoTitle}
                  onCheckedChange={setUseAutoTitle}
                />
              </div>

              {useAutoTitle ? (
                <div className="space-y-2">
                  <Label>Title Style</Label>
                  <Select value={titleStyle} onValueChange={(v) => setTitleStyle(v as typeof titleStyle)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TITLE_STYLES.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {!features?.titleGeneration && (
                    <p className="text-xs text-muted-foreground">
                      Note: AI title generation requires Anthropic API key
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <Label>Main Title (ALL CAPS recommended)</Label>
                    <Input
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value.toUpperCase())}
                      placeholder="e.g., PART TIME CREATOR"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Subtitle (optional)</Label>
                    <Input
                      value={customSubtitle}
                      onChange={(e) => setCustomSubtitle(e.target.value)}
                      placeholder="e.g., how to become a"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Style Options */}
            <div className="space-y-4">
              <h3 className="font-semibold flex items-center gap-2">
                <Palette className="h-4 w-4" />
                Style
              </h3>

              <div className="space-y-2">
                <Label>Font</Label>
                <Select
                  value={style.titleFontFamily}
                  onValueChange={(v) => setStyle({ ...style, titleFontFamily: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FONT_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Title Size ({style.titleFontSize}% of width)</Label>
                <Slider
                  value={[style.titleFontSize]}
                  onValueChange={([v]) => setStyle({ ...style, titleFontSize: v })}
                  min={10}
                  max={30}
                  step={1}
                />
              </div>

              <div className="space-y-2">
                <Label>Color</Label>
                <div className="flex gap-2 flex-wrap">
                  {COLOR_PRESETS.map((color) => (
                    <button
                      key={color.value}
                      onClick={() => setStyle({ ...style, titleColor: color.value })}
                      className={`w-8 h-8 rounded-full border-2 transition-transform ${
                        style.titleColor === color.value
                          ? 'border-foreground scale-110'
                          : 'border-transparent hover:scale-105'
                      }`}
                      style={{ backgroundColor: color.value }}
                      title={color.label}
                    />
                  ))}
                  <label
                    className="w-8 h-8 rounded-full border-2 border-dashed border-muted-foreground/50 flex items-center justify-center cursor-pointer hover:border-foreground hover:scale-105 transition-all"
                    title="Custom color"
                  >
                    <Plus className="h-4 w-4 text-muted-foreground" />
                    <input
                      type="color"
                      value={style.titleColor}
                      onChange={(e) => setStyle({ ...style, titleColor: e.target.value })}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Position</Label>
                <Select
                  value={style.titlePosition}
                  onValueChange={(v) => setStyle({ ...style, titlePosition: v as 'top' | 'center' | 'bottom' })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="top">Top</SelectItem>
                    <SelectItem value="center">Center</SelectItem>
                    <SelectItem value="bottom">Bottom</SelectItem>
                  </SelectContent>
                </Select>
              </div>

            </div>
          </div>

          {/* Right Column - Preview */}
          <div className="space-y-4">
            <h3 className="font-semibold">Preview</h3>

            <div className="relative aspect-[9/16] max-h-[350px] bg-muted rounded-lg overflow-hidden border">
              {thumbnailBase64 ? (
                <img
                  src={thumbnailBase64}
                  alt="Generated thumbnail"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground">
                  <ImageIcon className="h-12 w-12" />
                </div>
              )}

              {isGenerating && (
                <div className="absolute inset-0 bg-background/80 flex flex-col items-center justify-center">
                  <Loader2 className="h-8 w-8 animate-spin mb-2" />
                  <p className="text-sm">Generating thumbnail...</p>
                  <p className="text-xs text-muted-foreground">This may take 10-30 seconds</p>
                </div>
              )}
            </div>

            {/* Generated title display */}
            {generatedTitle && (
              <div className="p-3 bg-muted rounded-lg space-y-1">
                {generatedSubtitle && (
                  <p className="text-sm text-muted-foreground italic">{generatedSubtitle}</p>
                )}
                <p className="font-bold text-lg">{generatedTitle}</p>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>

          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={handleGenerate}
              disabled={isGenerating || !project}
            >
              {isGenerating ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : thumbnailBase64 ? (
                <RefreshCw className="h-4 w-4 mr-2" />
              ) : (
                <Sparkles className="h-4 w-4 mr-2" />
              )}
              {thumbnailBase64 ? 'Regenerate' : 'Generate'}
            </Button>

            {thumbnailBase64 && (
              <>
                <Button variant="outline" onClick={handleDownload}>
                  <Download className="h-4 w-4 mr-2" />
                  Download
                </Button>

                <Button onClick={handleSaveToProject} disabled={isGenerating}>
                  Save to Project
                </Button>
              </>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
