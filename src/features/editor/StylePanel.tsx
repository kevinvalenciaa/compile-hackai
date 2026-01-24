"use client"

import { useCallback, useEffect, useState } from "react"
import { useStyleStore, getAnalysisStageLabel } from "@/shared/stores/styleStore"
import { useEditorStore } from "@/shared/stores/editorStore"
import { StyleProfileCard } from "./StyleProfileCard"
import { Button } from "@/shared/components/ui/button"
import { Input } from "@/shared/components/ui/input"
import { Label } from "@/shared/components/ui/label"
import { ScrollArea } from "@/shared/components/ui/scroll-area"
import { Skeleton } from "@/shared/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs"
import { Progress } from "@/shared/components/ui/progress"
import { Slider } from "@/shared/components/ui/slider"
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
  Eye,
} from "lucide-react"

export function StylePanel() {
  const {
    isPanelOpen,
    activeTab,
    profiles,
    presets,
    selectedProfileId,
    isLoading,
    error,
    isAnalyzing,
    analysisProgress,
    analysisVideoUrl,
    isApplying,
    applicationOptions,
    closePanel,
    setActiveTab,
    fetchProfiles,
    selectProfile,
    hoverProfile,
    getSelectedProfile,
    setAnalysisVideoUrl,
    analyzeVideo,
    applyProfile,
    setApplicationOption,
    deleteProfile,
  } = useStyleStore()

  const { project } = useEditorStore()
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
    if (!analysisVideoUrl.trim()) {
      toast.error("Please enter a video URL")
      return
    }

    if (!styleName.trim()) {
      toast.error("Please enter a name for this style")
      return
    }

    const result = await analyzeVideo(analysisVideoUrl, styleName)

    if (result) {
      toast.success("Style profile created!")
      setAnalysisVideoUrl("")
      setStyleName("")
    }
  }, [analysisVideoUrl, styleName, analyzeVideo, setAnalysisVideoUrl])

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

    const success = await applyProfile(selectedProfile.id, project.id)

    if (success) {
      toast.success(`Applied "${selectedProfile.name}" style`)
      closePanel()
    } else {
      toast.error("Failed to apply style")
    }
  }, [getSelectedProfile, project, applyProfile, closePanel])

  const handleDelete = useCallback(
    async (id: string) => {
      const success = await deleteProfile(id)
      if (success) {
        toast.success("Style profile deleted")
      }
    },
    [deleteProfile]
  )

  if (!isPanelOpen) {
    return null
  }

  const selectedProfile = getSelectedProfile()
  const allProfiles = [...presets, ...profiles]

  return (
    <div className="h-full flex flex-col bg-background">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h3 className="font-semibold text-sm">Style Cloning</h3>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={closePanel}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "library" | "analyze" | "preview")}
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
              Analyze
            </TabsTrigger>
            <TabsTrigger value="preview" className="flex-1 gap-1">
              <Eye className="h-3.5 w-3.5" />
              Preview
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

              {/* Presets Section */}
              {presets.length > 0 && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-muted-foreground mb-3">
                    PRESETS
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    {presets.map((profile) => (
                      <StyleProfileCard
                        key={profile.id}
                        profile={profile}
                        isSelected={selectedProfileId === profile.id}
                        isPreset={true}
                        onSelect={() =>
                          selectProfile(
                            selectedProfileId === profile.id ? null : profile.id
                          )
                        }
                        onHover={(hovering) =>
                          hoverProfile(hovering ? profile.id : null)
                        }
                      />
                    ))}
                  </div>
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
              <div>
                <Label htmlFor="video-url" className="text-sm">
                  Video URL
                </Label>
                <Input
                  id="video-url"
                  type="url"
                  placeholder="https://instagram.com/reel/..."
                  value={analysisVideoUrl}
                  onChange={(e) => setAnalysisVideoUrl(e.target.value)}
                  disabled={isAnalyzing}
                  className="mt-1.5"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Enter a URL to a TikTok, Instagram Reel, or video file
                </p>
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
                disabled={isAnalyzing || !analysisVideoUrl.trim() || !styleName.trim()}
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4 mr-2" />
                    Analyze Style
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

        {/* Preview Tab */}
        <TabsContent value="preview" className="flex-1 overflow-hidden m-0">
          <ScrollArea className="h-full">
            <div className="p-4">
              {!selectedProfile ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Eye className="h-8 w-8 text-muted-foreground mb-2" />
                  <p className="text-sm text-muted-foreground">
                    Select a style to preview
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => setActiveTab("library")}
                  >
                    Browse Library
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Selected Profile Info */}
                  <div className="border rounded-lg p-4 bg-card">
                    <h4 className="font-medium">{selectedProfile.name}</h4>
                    {selectedProfile.description && (
                      <p className="text-sm text-muted-foreground mt-1">
                        {selectedProfile.description}
                      </p>
                    )}
                  </div>

                  {/* Caption Preview */}
                  <div>
                    <h4 className="text-xs font-medium text-muted-foreground mb-2">
                      CAPTION STYLE
                    </h4>
                    <div
                      className="border rounded-lg p-6 flex items-center justify-center bg-gradient-to-br from-zinc-900 to-zinc-800"
                      style={{ minHeight: 120 }}
                    >
                      <span
                        style={{
                          fontFamily:
                            selectedProfile.caption_style?.fontFamily ||
                            "Inter, sans-serif",
                          fontSize: Math.min(
                            selectedProfile.caption_style?.fontSize || 24,
                            32
                          ),
                          fontWeight: selectedProfile.caption_style?.fontWeight || 700,
                          color: selectedProfile.caption_style?.color || "#ffffff",
                          textTransform:
                            (selectedProfile.caption_style?.textTransform as
                              | "none"
                              | "uppercase"
                              | "lowercase") || "none",
                          letterSpacing:
                            selectedProfile.caption_style?.letterSpacing || 0,
                          WebkitTextStroke:
                            selectedProfile.caption_style?.strokeWidth &&
                            selectedProfile.caption_style?.strokeColor
                              ? `${selectedProfile.caption_style.strokeWidth}px ${selectedProfile.caption_style.strokeColor}`
                              : undefined,
                          textShadow: selectedProfile.caption_style?.shadow
                            ? `${selectedProfile.caption_style.shadow.offsetX}px ${selectedProfile.caption_style.shadow.offsetY}px ${selectedProfile.caption_style.shadow.blur}px ${selectedProfile.caption_style.shadow.color}`
                            : "2px 2px 4px rgba(0,0,0,0.5)",
                        }}
                      >
                        Sample Caption Text
                      </span>
                    </div>
                  </div>

                  {/* Color Palette */}
                  <div>
                    <h4 className="text-xs font-medium text-muted-foreground mb-2">
                      COLOR PALETTE
                    </h4>
                    <div className="flex gap-2">
                      {(
                        selectedProfile.color_grading?.dominantColors || [
                          "#3b82f6",
                          "#10b981",
                          "#f59e0b",
                        ]
                      ).map((color, i) => (
                        <div
                          key={i}
                          className="flex-1 h-12 rounded-lg border"
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Application Options */}
                  <div>
                    <h4 className="text-xs font-medium text-muted-foreground mb-3">
                      APPLY OPTIONS
                    </h4>
                    <div className="space-y-3">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={applicationOptions.applyCaptions}
                          onChange={(e) =>
                            setApplicationOption("applyCaptions", e.target.checked)
                          }
                          className="rounded"
                        />
                        <span className="text-sm">Apply caption style</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={applicationOptions.applyColorGrading}
                          onChange={(e) =>
                            setApplicationOption("applyColorGrading", e.target.checked)
                          }
                          className="rounded"
                        />
                        <span className="text-sm">Apply color grading</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={applicationOptions.applyTextBehindSubject}
                          onChange={(e) =>
                            setApplicationOption(
                              "applyTextBehindSubject",
                              e.target.checked
                            )
                          }
                          className="rounded"
                          disabled={!selectedProfile.caption_style?.behindSubject}
                        />
                        <span
                          className={cn(
                            "text-sm",
                            !selectedProfile.caption_style?.behindSubject &&
                              "text-muted-foreground"
                          )}
                        >
                          Text behind subject
                        </span>
                      </label>

                      {/* Intensity Slider */}
                      <div className="pt-2">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm">Color intensity</span>
                          <span className="text-sm text-muted-foreground">
                            {Math.round(applicationOptions.intensity * 100)}%
                          </span>
                        </div>
                        <Slider
                          value={[applicationOptions.intensity]}
                          onValueChange={([v]) => setApplicationOption("intensity", v)}
                          min={0}
                          max={1}
                          step={0.1}
                          disabled={!applicationOptions.applyColorGrading}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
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
