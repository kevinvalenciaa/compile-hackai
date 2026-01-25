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
  Upload,
  Link,
  FileVideo,
  Target,
  Zap,
  Settings2,
  CheckCircle2,
  XCircle,
} from "lucide-react"
import { Switch } from "@/shared/components/ui/switch"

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
    analysisFile,
    isApplying,
    applicationOptions,
    // Clone mode state
    isCloneMode,
    cloneTargetAccuracy,
    cloneEnableAutoTuning,
    cloneQuickMode,
    lastCloneValidationReport,
    closePanel,
    setActiveTab,
    fetchProfiles,
    selectProfile,
    hoverProfile,
    getSelectedProfile,
    setAnalysisVideoUrl,
    setAnalysisFile,
    analyzeVideo,
    analyzeVideoFile,
    // Clone mode actions
    setCloneMode,
    setCloneTargetAccuracy,
    setCloneEnableAutoTuning,
    setCloneQuickMode,
    cloneVideoStyle,
    cloneVideoFile,
    applyProfile,
    setApplicationOption,
    deleteProfile,
  } = useStyleStore()

  const { project, refreshSegments, setGlobalCaptionStyle, setCaptionsEnabled } = useEditorStore()
  const [styleName, setStyleName] = useState("")
  const [inputMode, setInputMode] = useState<"url" | "file">("file")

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

    if (inputMode === "url") {
      if (!analysisVideoUrl.trim()) {
        toast.error("Please enter a video URL")
        return
      }

      // Use clone mode or standard analysis based on toggle
      const result = isCloneMode
        ? await cloneVideoStyle(analysisVideoUrl, styleName)
        : await analyzeVideo(analysisVideoUrl, styleName)

      if (result) {
        toast.success(isCloneMode ? "Style cloned with pixel-perfect accuracy!" : "Style profile created!")
        setAnalysisVideoUrl("")
        setStyleName("")
      }
    } else {
      if (!analysisFile) {
        toast.error("Please select a video file")
        return
      }

      // Use clone mode or standard analysis based on toggle
      const result = isCloneMode
        ? await cloneVideoFile(analysisFile, styleName)
        : await analyzeVideoFile(analysisFile, styleName)

      if (result) {
        toast.success(isCloneMode ? "Style cloned with pixel-perfect accuracy!" : "Style profile created!")
        setAnalysisFile(null)
        setStyleName("")
      }
    }
  }, [analysisVideoUrl, analysisFile, styleName, inputMode, isCloneMode, analyzeVideo, analyzeVideoFile, cloneVideoStyle, cloneVideoFile, setAnalysisVideoUrl, setAnalysisFile])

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
  const allProfiles = [...presets, ...profiles]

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
              {/* Clone Mode Toggle */}
              <div className="border rounded-lg p-3 bg-gradient-to-r from-primary/5 to-primary/10">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Target className="h-4 w-4 text-primary" />
                    <div>
                      <p className="text-sm font-medium">Pixel-Perfect Clone</p>
                      <p className="text-xs text-muted-foreground">98%+ SSIM accuracy</p>
                    </div>
                  </div>
                  <Switch
                    checked={isCloneMode}
                    onCheckedChange={setCloneMode}
                    disabled={isAnalyzing}
                  />
                </div>

                {/* Clone Options */}
                {isCloneMode && (
                  <div className="mt-3 pt-3 border-t border-primary/20 space-y-3">
                    {/* Target Accuracy */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-medium">Target Accuracy</span>
                        <span className="text-xs text-primary font-mono">
                          {(cloneTargetAccuracy * 100).toFixed(0)}%
                        </span>
                      </div>
                      <Slider
                        value={[cloneTargetAccuracy]}
                        onValueChange={([v]) => setCloneTargetAccuracy(v)}
                        min={0.9}
                        max={1.0}
                        step={0.01}
                        disabled={isAnalyzing}
                        className="w-full"
                      />
                    </div>

                    {/* Auto-Tuning Toggle */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Settings2 className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="text-xs">Auto-Tuning</span>
                      </div>
                      <Switch
                        checked={cloneEnableAutoTuning}
                        onCheckedChange={setCloneEnableAutoTuning}
                        disabled={isAnalyzing}
                      />
                    </div>

                    {/* Quick Mode Toggle */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Zap className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="text-xs">Quick Mode</span>
                        <span className="text-xs text-muted-foreground">(faster, less accurate)</span>
                      </div>
                      <Switch
                        checked={cloneQuickMode}
                        onCheckedChange={setCloneQuickMode}
                        disabled={isAnalyzing}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Input Mode Toggle */}
              <div className="flex gap-2 p-1 bg-muted rounded-lg">
                <button
                  onClick={() => setInputMode("file")}
                  disabled={isAnalyzing}
                  className={cn(
                    "flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-sm font-medium transition-colors",
                    inputMode === "file"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload File
                </button>
                <button
                  onClick={() => setInputMode("url")}
                  disabled={isAnalyzing}
                  className={cn(
                    "flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-sm font-medium transition-colors",
                    inputMode === "url"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Link className="h-3.5 w-3.5" />
                  Video URL
                </button>
              </div>

              {/* File Upload Input */}
              {inputMode === "file" && (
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
              )}

              {/* URL Input */}
              {inputMode === "url" && (
                <div>
                  <Label htmlFor="video-url" className="text-sm">
                    Video URL
                  </Label>
                  <Input
                    id="video-url"
                    type="url"
                    placeholder="https://example.com/video.mp4"
                    value={analysisVideoUrl}
                    onChange={(e) => setAnalysisVideoUrl(e.target.value)}
                    disabled={isAnalyzing}
                    className="mt-1.5"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Enter a direct URL to a video file (MP4, MOV, WebM)
                  </p>
                </div>
              )}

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
                  (inputMode === "url" && !analysisVideoUrl.trim()) ||
                  (inputMode === "file" && !analysisFile)
                }
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    {isCloneMode ? "Cloning..." : "Analyzing..."}
                  </>
                ) : isCloneMode ? (
                  <>
                    <Target className="h-4 w-4 mr-2" />
                    Clone with Pixel Accuracy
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

                  {/* Clone Validation Report */}
                  {lastCloneValidationReport && (
                    <div className="border rounded-lg p-4 bg-gradient-to-r from-primary/5 to-primary/10">
                      <div className="flex items-center gap-2 mb-3">
                        <Target className="h-4 w-4 text-primary" />
                        <h4 className="text-sm font-medium">Clone Validation Report</h4>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        {/* SSIM Score */}
                        <div className="bg-background/50 rounded-lg p-3">
                          <p className="text-xs text-muted-foreground">Accuracy (SSIM)</p>
                          <p className={cn(
                            "text-xl font-bold mt-0.5",
                            lastCloneValidationReport.averageSSIM >= 0.98 ? "text-green-500" :
                            lastCloneValidationReport.averageSSIM >= 0.95 ? "text-yellow-500" : "text-red-500"
                          )}>
                            {(lastCloneValidationReport.averageSSIM * 100).toFixed(1)}%
                          </p>
                        </div>

                        {/* Convergence Status */}
                        <div className="bg-background/50 rounded-lg p-3">
                          <p className="text-xs text-muted-foreground">Status</p>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            {lastCloneValidationReport.converged ? (
                              <>
                                <CheckCircle2 className="h-4 w-4 text-green-500" />
                                <span className="text-sm font-medium text-green-500">Converged</span>
                              </>
                            ) : (
                              <>
                                <XCircle className="h-4 w-4 text-yellow-500" />
                                <span className="text-sm font-medium text-yellow-500">Partial</span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Tuning Iterations */}
                        <div className="bg-background/50 rounded-lg p-3">
                          <p className="text-xs text-muted-foreground">Tuning Iterations</p>
                          <p className="text-xl font-bold mt-0.5">
                            {lastCloneValidationReport.tuningIterations}
                          </p>
                        </div>

                        {/* Duration */}
                        <div className="bg-background/50 rounded-lg p-3">
                          <p className="text-xs text-muted-foreground">Duration</p>
                          <p className="text-xl font-bold mt-0.5">
                            {(lastCloneValidationReport.durationMs / 1000).toFixed(1)}s
                          </p>
                        </div>
                      </div>

                      {/* Per-Frame Results */}
                      {lastCloneValidationReport.perFrameResults.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-primary/20">
                          <p className="text-xs text-muted-foreground mb-2">
                            Per-Frame Results ({lastCloneValidationReport.perFrameResults.length} frames)
                          </p>
                          <div className="flex gap-1">
                            {lastCloneValidationReport.perFrameResults.map((result, i) => (
                              <div
                                key={i}
                                className={cn(
                                  "flex-1 h-2 rounded-full",
                                  result.passed ? "bg-green-500" : "bg-yellow-500"
                                )}
                                title={`Frame ${i + 1}: SSIM ${(result.ssim * 100).toFixed(1)}%`}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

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
