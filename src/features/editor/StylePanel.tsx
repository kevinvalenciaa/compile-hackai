"use client"

import { useCallback, useEffect, useState } from "react"
import { useStyleStore, getAnalysisStageLabel, type CloneValidationReport } from "@/shared/stores/styleStore"
import { useEditorStore } from "@/shared/stores/editorStore"
import { StyleProfileCard } from "./StyleProfileCard"
import { Button } from "@/shared/components/ui/button"
import { Input } from "@/shared/components/ui/input"
import { Label } from "@/shared/components/ui/label"
import { ScrollArea } from "@/shared/components/ui/scroll-area"
import { Skeleton } from "@/shared/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs"
import { Progress } from "@/shared/components/ui/progress"
import { toast } from "sonner"
import { cn } from "@/shared/lib/utils"
import {
  X,
  Sparkles,
  Library,
  Search,
  Loader2,
  AlertCircle,
  Wand2,
  Check,
  Type,
  Palette as PaletteIcon,
  Layers,
  Upload,
  FileVideo,
  Target,
} from "lucide-react"

export function StylePanel() {
  const {
    isPanelOpen,
    activeTab,
    profiles,
    selectedProfileId,
    isLoading,
    error,
    isAnalyzing,
    analysisProgress,
    analysisFile,
    isApplying,
    closePanel,
    setActiveTab,
    fetchProfiles,
    selectProfile,
    hoverProfile,
    getSelectedProfile,
    setAnalysisFile,
    cloneVideoFile,
    applyProfile,
    deleteProfile,
  } = useStyleStore()

  const { project, refreshSegments, setGlobalCaptionStyle, setCaptionsEnabled } = useEditorStore()
  const [styleName, setStyleName] = useState("")

  // Focus handling for analyze tab
  useEffect(() => {
    if (isPanelOpen && activeTab === "analyze") {
      // Could focus the URL input here
    }
  }, [isPanelOpen, activeTab])

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isPanelOpen) return

      if (e.key === "Escape") {
        closePanel()
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isPanelOpen, closePanel])

  const handleAnalyze = useCallback(async () => {
    if (!styleName.trim()) {
      toast.error("Please enter a name for this style")
      return
    }

    if (!analysisFile) {
      toast.error("Please select a video file")
      return
    }

    const result = await cloneVideoFile(analysisFile, styleName)

    if (result) {
      toast.success("Style cloned successfully!")
      setAnalysisFile(null)
      setStyleName("")
    }
  }, [analysisFile, styleName, cloneVideoFile, setAnalysisFile])

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setAnalysisFile(file)
    }
  }, [setAnalysisFile])

  const handleApply = useCallback(async () => {
    const selectedProfile = getSelectedProfile()

    if (!selectedProfile) {
      toast.error("Please select a style first")
      return
    }

    if (!project?.id) {
      toast.error("No project loaded")
      return
    }

    const result = await applyProfile(selectedProfile.id, project.id)

    if (result) {
      // Refresh segments to show the newly created caption segments
      await refreshSegments(project.id)

      // Update global caption style with the applied style
      if (result.appliedStyle?.extendedCaptionStyle) {
        setGlobalCaptionStyle(result.appliedStyle.extendedCaptionStyle)
      }

      // Enable captions so they're visible
      setCaptionsEnabled(true)

      const segmentCount = result.segmentsCreated || 0
      toast.success(`Applied "${selectedProfile.name}" style to ${segmentCount} words`)
      closePanel()
    } else {
      toast.error("Failed to apply style")
    }
  }, [getSelectedProfile, project, applyProfile, closePanel, refreshSegments, setGlobalCaptionStyle, setCaptionsEnabled])

  const handleDelete = useCallback(
    async (id: string) => {
      const success = await deleteProfile(id)
      if (success) {
        toast.success("Style profile deleted")
      }
    },
    [deleteProfile]
  )

  // Panel is now rendered as a tab, so always show when component is mounted
  // Ensure panel state is synced when mounted
  useEffect(() => {
    if (!isPanelOpen) {
      // Auto-open when component mounts (tab selected)
      useStyleStore.getState().openPanel(activeTab)
    }
  }, [])

  const selectedProfile = getSelectedProfile()
  const allProfiles = profiles

  return (
    <div className="h-full flex flex-col bg-background">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h3 className="font-semibold text-sm">Style Cloning</h3>
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "library" | "analyze")}
        className="flex-1 flex flex-col overflow-hidden"
      >
        <div className="px-4 py-2 border-b">
          <TabsList className="w-full">
            <TabsTrigger value="library" className="flex-1 gap-1">
              <Library className="h-3.5 w-3.5" />
              Library
            </TabsTrigger>
            <TabsTrigger value="analyze" className="flex-1 gap-1">
              <Search className="h-3.5 w-3.5" />
              Clone
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Library Tab */}
        <TabsContent value="library" className="flex-1 overflow-hidden m-0">
          <ScrollArea className="h-full">
            <div className="p-4">
              {/* Loading State */}
              {isLoading && allProfiles.length === 0 && (
                <div className="grid grid-cols-2 gap-3">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="aspect-[4/3] rounded-lg" />
                  ))}
                </div>
              )}

              {/* Error State */}
              {error && (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <AlertCircle className="h-8 w-8 text-destructive mb-2" />
                  <p className="text-sm text-destructive font-medium">
                    Failed to load styles
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">{error}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => fetchProfiles()}
                  >
                    Try Again
                  </Button>
                </div>
              )}

              {/* Empty State */}
              {!isLoading && !error && allProfiles.length === 0 && (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Sparkles className="h-8 w-8 text-muted-foreground mb-2" />
                  <p className="text-sm text-muted-foreground">No styles yet</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Analyze a reference video to create your first style
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => setActiveTab("analyze")}
                  >
                    <Wand2 className="h-3.5 w-3.5 mr-1" />
                    Analyze Video
                  </Button>
                </div>
              )}

              {/* User Profiles Section */}
              {profiles.length > 0 && (
                <div>
                  <h4 className="text-xs font-medium text-muted-foreground mb-3">
                    YOUR STYLES
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    {profiles.map((profile) => (
                      <StyleProfileCard
                        key={profile.id}
                        profile={profile}
                        isSelected={selectedProfileId === profile.id}
                        isPreset={false}
                        onSelect={() =>
                          selectProfile(
                            selectedProfileId === profile.id ? null : profile.id
                          )
                        }
                        onHover={(hovering) =>
                          hoverProfile(hovering ? profile.id : null)
                        }
                        onDelete={() => handleDelete(profile.id)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </ScrollArea>
        </TabsContent>

        {/* Analyze Tab */}
        <TabsContent value="analyze" className="flex-1 overflow-hidden m-0">
          <ScrollArea className="h-full">
            <div className="p-4 space-y-4">
              {/* File Upload Input */}
              <div>
                  <Label className="text-sm">Video File</Label>
                  <div className="mt-1.5">
                    <label
                      htmlFor="video-file"
                      className={cn(
                        "flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-lg cursor-pointer transition-colors",
                        analysisFile
                          ? "border-primary bg-primary/5"
                          : "border-muted-foreground/25 hover:border-muted-foreground/50 bg-muted/30",
                        isAnalyzing && "pointer-events-none opacity-50"
                      )}
                    >
                      {analysisFile ? (
                        <div className="flex flex-col items-center gap-2 text-center px-4">
                          <FileVideo className="h-8 w-8 text-primary" />
                          <div>
                            <p className="text-sm font-medium truncate max-w-[200px]">
                              {analysisFile.name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {(analysisFile.size / (1024 * 1024)).toFixed(1)} MB
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-2 text-center">
                          <Upload className="h-8 w-8 text-muted-foreground" />
                          <div>
                            <p className="text-sm font-medium">
                              Click to upload or drag and drop
                            </p>
                            <p className="text-xs text-muted-foreground">
                              MP4, MOV, WebM up to 100MB
                            </p>
                          </div>
                        </div>
                      )}
                      <input
                        id="video-file"
                        type="file"
                        accept="video/mp4,video/quicktime,video/webm,video/x-msvideo,video/x-matroska,.mp4,.mov,.webm,.avi,.mkv,.m4v"
                        onChange={handleFileSelect}
                        disabled={isAnalyzing}
                        className="hidden"
                      />
                    </label>
                    {analysisFile && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mt-2 w-full"
                        onClick={() => setAnalysisFile(null)}
                        disabled={isAnalyzing}
                      >
                        <X className="h-3.5 w-3.5 mr-1" />
                        Remove file
                      </Button>
                    )}
                  </div>
              </div>

              <div>
                <Label htmlFor="style-name" className="text-sm">
                  Style Name
                </Label>
                <Input
                  id="style-name"
                  type="text"
                  placeholder="e.g., My Brand Style"
                  value={styleName}
                  onChange={(e) => setStyleName(e.target.value)}
                  disabled={isAnalyzing}
                  className="mt-1.5"
                />
              </div>

              {/* Analysis Progress */}
              {isAnalyzing && analysisProgress && (
                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">
                      {getAnalysisStageLabel(analysisProgress.stage)}
                    </span>
                    <span className="font-medium">{analysisProgress.progress}%</span>
                  </div>
                  <Progress value={analysisProgress.progress} className="h-2" />
                </div>
              )}

              <Button
                className="w-full"
                onClick={handleAnalyze}
                disabled={
                  isAnalyzing ||
                  !styleName.trim() ||
                  !analysisFile
                }
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Cloning...
                  </>
                ) : (
                  <>
                    <Target className="h-4 w-4 mr-2" />
                    Clone
                  </>
                )}
              </Button>

              {/* What gets extracted */}
              <div className="border rounded-lg p-3 space-y-2 bg-muted/30">
                <h4 className="text-xs font-medium">What we extract:</h4>
                <ul className="text-xs text-muted-foreground space-y-1">
                  <li className="flex items-center gap-2">
                    <Type className="h-3 w-3" />
                    Caption style (font, size, color, animation)
                  </li>
                  <li className="flex items-center gap-2">
                    <PaletteIcon className="h-3 w-3" />
                    Color grading (brightness, contrast, temperature)
                  </li>
                  <li className="flex items-center gap-2">
                    <Layers className="h-3 w-3" />
                    Pacing (cuts per minute, rhythm pattern)
                  </li>
                </ul>
              </div>
            </div>
          </ScrollArea>
        </TabsContent>

      </Tabs>

      {/* Apply Button */}
      {selectedProfile && (
        <div className="px-4 py-3 border-t">
          <Button
            className="w-full"
            onClick={handleApply}
            disabled={isApplying || !selectedProfileId}
          >
            {isApplying ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Applying...
              </>
            ) : (
              <>
                <Check className="h-4 w-4 mr-2" />
                Apply &ldquo;{selectedProfile.name}&rdquo;
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  )
}
