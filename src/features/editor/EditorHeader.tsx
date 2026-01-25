'use client'

import { useState, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useEditorStore } from '@/shared/stores/editorStore'
import { IS_MOCK_MODE } from '@/config/data'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/shared/components/ui/tooltip'
import { ArrowLeft, Save, Download, MoreHorizontal, Check, Loader2, Type, Scissors, Image, ArrowRightLeft, ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/database/client'
import { ExportModal } from './ExportModal'
import { ThumbnailModal } from './ThumbnailModal'
import { CaptionStylePopover } from './CaptionStylePopover'
import type { Project, TransitionType, ClipTransition } from '@/shared/types'
import { TRANSITION_PRESETS } from '@/shared/types'
import type { ExtendedCaptionStyle } from '@/shared/types/style'

interface EditorHeaderProps {
  project: Project
}

export function EditorHeader({ project }: EditorHeaderProps) {
  const router = useRouter()
  const {
    isSaving,
    setIsSaving,
    segments,
    annotations,
    elements,
    deletedClipIds,
    clips,
    markElementsDeleted,
    pushEditAction,
    globalCaptionStyle,
    setGlobalCaptionStyle,
    customCaptionPresets,
    saveCustomPreset,
    showCaptionSettings,
    openCaptionSettings,
    closeCaptionSettings,
    showThumbnailModal,
    openThumbnailModal,
    closeThumbnailModal,
    setClipTransition,
    clipTransitions,
  } = useEditorStore()
  const [name, setName] = useState(project.name)
  const [isEditing, setIsEditing] = useState(false)
  const [lastSaved, setLastSaved] = useState<Date | null>(null)
  const [showExportModal, setShowExportModal] = useState(false)
  const [isMounted, setIsMounted] = useState(false)

  useEffect(() => {
    setIsMounted(true)
  }, [])

  const hasSilentGaps = elements.some(
    (element) => element.type === 'silence' && !element.isDeleted
  )

  const handleAutoCut = useCallback(() => {
    const silentElementIds = elements
      .filter((element) => element.type === 'silence' && !element.isDeleted)
      .map((element) => element.id)

    if (silentElementIds.length === 0) {
      toast.info('No silent gaps to remove')
      return
    }

    pushEditAction({
      id: `edit_${Date.now()}`,
      type: 'delete',
      timestamp: Date.now(),
      elementIds: silentElementIds,
    })
    markElementsDeleted(silentElementIds)
    toast.success(
      `Auto-cut removed ${silentElementIds.length} silent ${
        silentElementIds.length === 1 ? 'gap' : 'gaps'
      }`
    )
  }, [elements, markElementsDeleted, pushEditAction])

  // Handle global caption style application
  const handleApplyGlobalStyle = useCallback(
    (style: ExtendedCaptionStyle, presetName?: string) => {
      setGlobalCaptionStyle(style)
      toast.success(
        presetName
          ? `Default caption style set to "${presetName}"`
          : 'Default caption style updated'
      )
    },
    [setGlobalCaptionStyle]
  )

  // Handle saving custom preset
  const handleSavePreset = useCallback(
    (name: string, style: ExtendedCaptionStyle) => {
      saveCustomPreset(name, style)
      toast.success(`Preset "${name}" saved`)
    },
    [saveCustomPreset]
  )

  // Check if there are cut points (more than 1 clip)
  const hasCutPoints = clips.length > 1

  // Count how many cut points have transitions
  const transitionCount = clipTransitions.size
  const cutPointCount = Math.max(0, clips.length - 1)

  // Handle auto-apply transitions to all cut points
  const handleAutoApplyTransition = useCallback(
    (type: TransitionType) => {
      if (clips.length < 2) {
        toast.info('Need at least 2 clips for transitions')
        return
      }

      const preset = TRANSITION_PRESETS.find((p) => p.type === type)
      const duration = preset?.defaultDuration || 300

      // Apply transition to all clip boundaries (all clips except the last one)
      let appliedCount = 0
      for (let i = 0; i < clips.length - 1; i++) {
        const fromClipId = clips[i].clip.id
        if (type === 'cut') {
          // Remove transition (cut means no transition)
          setClipTransition(fromClipId, null)
        } else {
          const transition: ClipTransition = { type, duration }
          setClipTransition(fromClipId, transition)
        }
        appliedCount++
      }

      if (type === 'cut') {
        toast.success(`Removed transitions from ${appliedCount} cut ${appliedCount === 1 ? 'point' : 'points'}`)
      } else {
        toast.success(`Applied ${preset?.label || type} to ${appliedCount} cut ${appliedCount === 1 ? 'point' : 'points'}`)
      }
    },
    [clips, setClipTransition]
  )

  const handleSave = async () => {
    setIsSaving(true)

    // Mock mode - just simulate save
    if (IS_MOCK_MODE) {
      await new Promise(resolve => setTimeout(resolve, 500))
      setLastSaved(new Date())
      toast.success('Project saved')
      setIsSaving(false)
      return
    }

    // Real mode - use Supabase
    const supabase = createClient()

    try {
      // Filter out caption_style annotations (now saved as segments, like B-roll)
      const nonCaptionAnnotations = annotations.filter(
        a => a.type !== 'caption_style'
      )

      // Get deleted element IDs (from auto-cut and manual deletions)
      const deletedElementIds = elements
        .filter(el => el.isDeleted)
        .map(el => el.id)

      // Save project metadata along with editor settings (non-caption annotations, caption styles, deleted elements, deleted clips)
      const editorSettings = {
        annotations: nonCaptionAnnotations,
        globalCaptionStyle,
        customCaptionPresets,
        deletedElementIds,
        deletedClipIds,
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: projectError } = await (supabase as any)
        .from('projects')
        .update({
          name,
          updated_at: new Date().toISOString(),
          settings: editorSettings,
        })
        .eq('id', project.id)

      if (projectError) throw projectError

      // Save segments (including B-roll)
      const segmentsResponse = await fetch(`/api/segments/${project.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ segments }),
      })

      if (!segmentsResponse.ok) {
        const errorData = await segmentsResponse.json()
        throw new Error(errorData.error || 'Failed to save segments')
      }

      setLastSaved(new Date())
      toast.success('Project saved')
    } catch (error) {
      console.error('Save error:', error)
      toast.error('Failed to save project')
    } finally {
      setIsSaving(false)
    }
  }

  const handleExport = () => {
    setShowExportModal(true)
  }

  return (
    <header className="h-14 border-b flex items-center justify-between px-4 bg-background">
      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => router.push('/dashboard')}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>

        {isEditing ? (
          <div className="flex items-center gap-2">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-8 w-48"
              autoFocus
              onBlur={() => setIsEditing(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setIsEditing(false)
                  handleSave()
                }
                if (e.key === 'Escape') {
                  setName(project.name)
                  setIsEditing(false)
                }
              }}
            />
          </div>
        ) : (
          <button
            onClick={() => setIsEditing(true)}
            className="text-sm font-medium hover:text-primary transition-colors"
          >
            {name}
          </button>
        )}

        {lastSaved && (
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <Check className="h-3 w-3" />
            Saved
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        {/* Caption Settings Button */}
        {isMounted ? (
          <TooltipProvider delayDuration={300}>
            <Tooltip>
              <CaptionStylePopover
                open={showCaptionSettings}
                onOpenChange={(open) => open ? openCaptionSettings() : closeCaptionSettings()}
                initialStyle={globalCaptionStyle}
                onApply={handleApplyGlobalStyle}
                onSavePreset={handleSavePreset}
                customPresets={customCaptionPresets}
                trigger={
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-2"
                    >
                      <Type className="h-4 w-4" />
                      <span className="hidden sm:inline">Captions</span>
                    </Button>
                  </TooltipTrigger>
                }
              />
              <TooltipContent side="bottom">
                <p>Default caption style (applies to all captions)</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : (
          <Button variant="outline" size="sm" className="gap-2">
            <Type className="h-4 w-4" />
            <span className="hidden sm:inline">Captions</span>
          </Button>
        )}

        <Button
          variant="outline"
          size="sm"
          onClick={handleAutoCut}
          disabled={!hasSilentGaps}
        >
          <Scissors className="h-4 w-4" />
          <span className="ml-2">Auto-cut</span>
        </Button>

        {/* Auto-Apply Transitions Dropdown */}
        {hasCutPoints && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1.5">
                <ArrowRightLeft className="h-4 w-4 text-purple-400" />
                <span className="hidden sm:inline">Transitions</span>
                {transitionCount > 0 && (
                  <span className="ml-1 text-xs bg-purple-500/20 text-purple-400 px-1.5 py-0.5 rounded-full">
                    {transitionCount}/{cutPointCount}
                  </span>
                )}
                <ChevronDown className="h-3 w-3 opacity-50" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
                Apply to all {cutPointCount} cut {cutPointCount === 1 ? 'point' : 'points'}
              </div>
              <DropdownMenuSeparator />
              {TRANSITION_PRESETS.filter(p => ['cut', 'fade', 'fadeBlack'].includes(p.type)).map((preset) => (
                <DropdownMenuItem
                  key={preset.type}
                  onClick={() => handleAutoApplyTransition(preset.type)}
                  className="gap-2"
                >
                  <ArrowRightLeft className={`h-4 w-4 ${preset.type === 'cut' ? 'text-muted-foreground' : 'text-purple-400'}`} />
                  <div className="flex flex-col">
                    <span>{preset.label}</span>
                    <span className="text-xs text-muted-foreground">{preset.description}</span>
                  </div>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <div className="px-2 py-1.5 text-xs text-muted-foreground">
                Default: {TRANSITION_PRESETS.find(p => p.type === 'fade')?.defaultDuration || 300}ms
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <Button
          variant="outline"
          size="sm"
          onClick={openThumbnailModal}
        >
          <Image className="h-4 w-4" />
          <span className="ml-2 hidden sm:inline">Thumbnail</span>
        </Button>

        <Button
          size="sm"
          onClick={handleSave}
          disabled={isSaving}
          className="bg-white text-black hover:bg-gray-100 border border-gray-200"
        >
          {isSaving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          <span className="ml-2">Save</span>
        </Button>

        <Button size="sm" onClick={handleExport}>
          <Download className="h-4 w-4" />
          <span className="ml-2">Export</span>
        </Button>

        {isMounted ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={openCaptionSettings}>
                <Type className="h-4 w-4 mr-2" />
                Caption Settings
              </DropdownMenuItem>
              <DropdownMenuItem onClick={openThumbnailModal}>
                <Image className="h-4 w-4 mr-2" />
                Generate Thumbnail
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled>Project Settings</DropdownMenuItem>
              <DropdownMenuItem disabled>Keyboard Shortcuts</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button variant="ghost" size="icon">
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        )}
      </div>

      <ExportModal open={showExportModal} onOpenChange={setShowExportModal} />
      <ThumbnailModal open={showThumbnailModal} onOpenChange={(open) => open ? openThumbnailModal() : closeThumbnailModal()} />
    </header>
  )
}
