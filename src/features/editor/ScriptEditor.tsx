"use client";

import { useCallback, useRef, useEffect, useState, useMemo } from "react";
import { useEditorStore } from "@/shared/stores/editorStore";
import { TranscriptEditor, type TranscriptEditorRef } from "./TranscriptEditor";
import { SelectionToolbar } from "./SelectionToolbar";
import { SYSTEM_CAPTION_PRESETS } from "./captionPresets";
import { Button } from "@/shared/components/ui/button";
import { FileText, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { InlineAnnotation, TransitionType, ClipTransition } from "@/shared/types";
import { createCaptionSegment } from "@/shared/stores/brollStore";
import type { ExtendedCaptionStyle } from "@/shared/types/style";

type ToolbarIntent = "broll" | "caption" | "ai" | null;

export function ScriptEditor() {
  const {
    // Skipping replacement to check editorStore first.
    elements,
    segments,
    clips,
    project,
    markElementsDeleted,
    restoreElements,
    addSegment,
    removeSegment,
    addAnnotation,
    removeAnnotation,
    annotations,
    customCaptionPresets,
    setCurrentSelection,
    pendingBrollGallery,
    setPendingBrollGallery,
    setClipTransition,
    getClipTransition,
  } = useEditorStore();
  const [toolbarIntent, setToolbarIntent] = useState<ToolbarIntent>(null);

  // Editor ref
  const editorRef = useRef<TranscriptEditorRef>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Selection state
  const [selectedElementIds, setSelectedElementIds] = useState<string[]>([]);
  const [selectedText, setSelectedText] = useState("");
  const [selectionRange, setSelectionRange] = useState<{
    startMs: number;
    endMs: number;
  } | null>(null);
  const [showToolbar, setShowToolbar] = useState(false);

  // Compute context for selection (B-roll / Caption presence)
  const selectionContext = useMemo(() => {
    if (selectedElementIds.length === 0)
      return { hasBroll: false, hasCaption: false };

    const selectedElements = elements.filter((e) =>
      selectedElementIds.includes(e.id),
    );
    if (selectedElements.length === 0)
      return { hasBroll: false, hasCaption: false };

    const startMs = Math.min(...selectedElements.map((e) => e.start_ms));
    const endMs = Math.max(...selectedElements.map((e) => e.end_ms));

    // Check for B-roll overlap
    const brollSegment = segments.find(
      (s) =>
        s.type === "broll" &&
        s.properties.brollUrl &&
        !(s.end_ms <= startMs || s.start_ms >= endMs),
    );

    // Check for Caption overlap
    const captionSegment = segments.find(
      (s) =>
        s.type === "caption" &&
        s.properties.captionStyle &&
        !(s.end_ms <= startMs || s.start_ms >= endMs),
    );

    return {
      hasBroll: !!brollSegment,
      hasCaption: !!captionSegment,
      brollPexelsId: brollSegment?.properties.pexelsId || null,
      captionPresetId: captionSegment?.properties.presetName || undefined,
    };
  }, [selectedElementIds, elements, segments]);

  // Handle selection changes from TranscriptEditor
  const handleSelectionChange = useCallback(
    (elementIds: string[], text: string) => {
      setSelectedElementIds(elementIds);
      setSelectedText(text);

      // Get time range from editor
      const timeRange = editorRef.current?.getSelectedTimeRange();
      setSelectionRange(timeRange || null);

      // Update the global selection in editor store (for AI chat integration)
      if (elementIds.length > 0 && timeRange) {
        setCurrentSelection({
          elementIds,
          text,
          startMs: timeRange.startMs,
          endMs: timeRange.endMs,
        });
      } else {
        setCurrentSelection(null);
      }

      // Don't auto-show toolbar here - only show on right-click or drag selection complete
      // Hide toolbar when selection is cleared
      if (elementIds.length === 0) {
        setShowToolbar(false);
        setToolbarIntent(null);
      } else {
        // Show toolbar immediately on selection to allow access to Edit/Remove
        setShowToolbar(true);
      }
    },
    [setCurrentSelection],
  );

  // Handle right click to show toolbar
  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      // Only show toolbar on right-click if there's a selection
      if (selectedElementIds.length > 0) {
        e.preventDefault();
        setShowToolbar(true);
      }
    },
    [selectedElementIds],
  );

  // Handle drag selection complete - show toolbar when user drags to select multiple words
  const handleDragSelectComplete = useCallback((elementIds: string[]) => {
    if (elementIds.length > 1) {
      setShowToolbar(true);
    }
  }, []);

  const openToolbarIntent = useCallback(
    (intent: ToolbarIntent) => {
      if (selectedElementIds.length === 0) return;
      setShowToolbar(true);
      setToolbarIntent(intent);
    },
    [selectedElementIds.length],
  );

  // Handle delete from toolbar
  const handleDelete = useCallback(() => {
    if (selectedElementIds.length > 0) {
      useEditorStore.getState().pushEditAction({
        id: `edit_${Date.now()}`,
        type: "delete",
        timestamp: Date.now(),
        elementIds: selectedElementIds,
      });
      markElementsDeleted(selectedElementIds);
      editorRef.current?.clearSelection();
    }
  }, [selectedElementIds, markElementsDeleted]);

  // Handle restore from toolbar
  const handleRestore = useCallback(() => {
    if (selectedElementIds.length > 0) {
      useEditorStore.getState().pushEditAction({
        id: `edit_${Date.now()}`,
        type: "restore",
        timestamp: Date.now(),
        elementIds: selectedElementIds,
      });
      restoreElements(selectedElementIds);
      editorRef.current?.clearSelection();
    }
  }, [selectedElementIds, restoreElements]);

  // Handle Remove B-roll
  const handleRemoveBroll = useCallback(() => {
    if (selectedElementIds.length === 0) return;

    const selectedElements = elements.filter((e) =>
      selectedElementIds.includes(e.id),
    );
    if (selectedElements.length === 0) return;

    const startMs = Math.min(...selectedElements.map((e) => e.start_ms));
    const endMs = Math.max(...selectedElements.map((e) => e.end_ms));

    // Find overlapping B-roll segments
    const brollsToRemove = segments.filter(
      (s) =>
        s.type === "broll" &&
        s.properties.brollUrl &&
        !(s.end_ms <= startMs || s.start_ms >= endMs),
    );

    brollsToRemove.forEach((s) => removeSegment(s.id));

    if (brollsToRemove.length > 0) {
      toast.success("B-roll removed");
    }
  }, [selectedElementIds, elements, segments, removeSegment]);

  // Handle Remove Caption
  const handleRemoveCaption = useCallback(() => {
    if (selectedElementIds.length === 0) return;

    const selectedElements = elements.filter((e) =>
      selectedElementIds.includes(e.id),
    );
    if (selectedElements.length === 0) return;

    const startMs = Math.min(...selectedElements.map((e) => e.start_ms));
    const endMs = Math.max(...selectedElements.map((e) => e.end_ms));

    // Find overlapping Caption segments
    const captionsToRemove = segments.filter(
      (s) =>
        s.type === "caption" &&
        s.properties.captionStyle &&
        !(s.end_ms <= startMs || s.start_ms >= endMs),
    );

    captionsToRemove.forEach((s) => removeSegment(s.id));

    if (captionsToRemove.length > 0) {
      toast.success("Caption style removed");
    }
  }, [selectedElementIds, elements, segments, removeSegment]);

  const handleOpenBroll = useCallback(() => {
    openToolbarIntent("broll");
  }, [openToolbarIntent]);

  const handleOpenCaption = useCallback(() => {
    openToolbarIntent("caption");
  }, [openToolbarIntent]);

  // Detect if selection is at a cut point (end of a clip, before next clip)
  const transitionContext = useMemo(() => {
    if (selectedElementIds.length === 0 || clips.length < 2) {
      return { isAtCutPoint: false, fromClipId: null, currentTransition: null };
    }

    // Get all selected elements
    const selectedElements = elements.filter((e) =>
      selectedElementIds.includes(e.id)
    );
    if (selectedElements.length === 0) {
      return { isAtCutPoint: false, fromClipId: null, currentTransition: null };
    }

    // Find which clip the last selected element belongs to
    const lastElement = selectedElements[selectedElements.length - 1];
    const clipIndex = clips.findIndex((c) => c.clip.id === lastElement.clipId);

    // Check if this element is near the end of its clip (cut point)
    // A cut point is where one clip ends and another begins
    if (clipIndex >= 0 && clipIndex < clips.length - 1) {
      const clipData = clips[clipIndex];
      const clipElements = elements.filter((e) => e.clipId === clipData.clip.id && !e.isDeleted);
      
      if (clipElements.length > 0) {
        const lastClipElement = clipElements[clipElements.length - 1];
        
        // If the last selected element is within the last few elements of the clip, consider it a cut point
        const elementIndex = clipElements.findIndex((e) => e.id === lastElement.id);
        const isNearEnd = elementIndex >= clipElements.length - 3; // Within last 3 elements
        
        if (isNearEnd) {
          const fromClipId = clipData.clip.id;
          const currentTransition = getClipTransition(fromClipId);
          return {
            isAtCutPoint: true,
            fromClipId,
            currentTransition,
          };
        }
      }
    }

    // Also check if selection spans a clip boundary
    const clipIds = [...new Set(selectedElements.map((e) => e.clipId))];
    if (clipIds.length > 1) {
      // Selection spans multiple clips - use the first clip as the "from" clip
      const firstClipId = clipIds[0];
      const currentTransition = getClipTransition(firstClipId);
      return {
        isAtCutPoint: true,
        fromClipId: firstClipId,
        currentTransition,
      };
    }

    return { isAtCutPoint: false, fromClipId: null, currentTransition: null };
  }, [selectedElementIds, elements, clips, getClipTransition]);

  // Handle transition selection from picker
  const handleSelectTransition = useCallback(
    (type: TransitionType, duration: number, audioOffset?: number) => {
      // If at a cut point, use the clip transition system
      if (transitionContext.isAtCutPoint && transitionContext.fromClipId) {
        const transition: ClipTransition = {
          type,
          duration,
          audioOffset,
        };
        setClipTransition(transitionContext.fromClipId, transition);
        toast.success(`${type === 'cut' ? 'Cut' : type.charAt(0).toUpperCase() + type.slice(1)} transition applied`);
        return;
      }

      // Fallback: add as inline annotation (for mid-clip transitions)
      if (selectedElementIds.length === 0) return;
      const lastElementId = selectedElementIds[selectedElementIds.length - 1];
      const element = elements.find((e) => e.id === lastElementId);

      if (element) {
        const annotation: InlineAnnotation = {
          id: `ann_${Date.now()}`,
          type: "transition",
          position: {
            afterElementId: lastElementId,
            clipId: element.clipId,
          },
          data: {
            type: "transition",
            transitionType: type,
            duration,
          },
          createdAt: Date.now(),
        };
        addAnnotation(annotation);
        toast.success(`${type === 'cut' ? 'Cut' : type.charAt(0).toUpperCase() + type.slice(1)} transition added`);
      }
    },
    [transitionContext, selectedElementIds, elements, setClipTransition, addAnnotation]
  );

  // Handle remove transition
  const handleRemoveTransition = useCallback(() => {
    if (transitionContext.isAtCutPoint && transitionContext.fromClipId) {
      setClipTransition(transitionContext.fromClipId, null);
      toast.success("Transition removed");
      return;
    }

    // Fallback: remove annotation if exists
    if (selectedElementIds.length === 0) return;
    const lastElementId = selectedElementIds[selectedElementIds.length - 1];
    const element = elements.find((e) => e.id === lastElementId);
    
    if (element) {
      const transitionAnnotation = annotations.find(
        (a) => a.type === "transition" && a.position.clipId === element.clipId
      );
      if (transitionAnnotation) {
        removeAnnotation(transitionAnnotation.id);
        toast.success("Transition removed");
      }
    }
  }, [transitionContext, selectedElementIds, elements, annotations, setClipTransition, removeAnnotation]);

  // Handle caption style application from toolbar
  const handleApplyCaptionStyle = useCallback(
    (style: ExtendedCaptionStyle, presetName?: string) => {
      if (selectedElementIds.length === 0 || !project?.id) return;

      // Get time range from selected elements
      const selectedElements = elements.filter((e) =>
        selectedElementIds.includes(e.id),
      );
      if (selectedElements.length > 0) {
        const startMs = Math.min(...selectedElements.map((e) => e.start_ms));
        const endMs = Math.max(...selectedElements.map((e) => e.end_ms));

        // Get selected text for reference
        const text = selectedElements
          .filter((e) => e.type === "word")
          .map((e) => e.text)
          .join(" ");

        // Create caption segment (saved like B-roll)
        const segment = createCaptionSegment(
          project.id,
          startMs,
          endMs,
          style,
          presetName,
          text,
        );
        addSegment(segment);
        toast.success(
          presetName
            ? `Caption style "${presetName}" applied`
            : "Caption style applied",
        );
      }
    },
    [selectedElementIds, elements, project, addSegment],
  );

  // Handle annotation click
  const handleAnnotationClick = useCallback((annotation: InlineAnnotation) => {
    // For now, just show a toast - could open a detail panel
    toast.info(
      `${annotation.type}: ${JSON.stringify(annotation.data).slice(0, 50)}...`,
    );
  }, []);

  // Check if selection contains deleted elements
  const hasDeletedInSelection = selectedElementIds.some((id) => {
    const element = elements.find((e) => e.id === id);
    return element?.isDeleted;
  });

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMod = e.metaKey || e.ctrlKey;
      const isShift = e.shiftKey;

      // Cmd+B: Open B-roll popover for current selection
      if (isMod && e.key === "b" && selectedElementIds.length > 0) {
        e.preventDefault();
        handleOpenBroll();
      }

      // Cmd+Shift+C: Open caption popover for selection
      if (
        isMod &&
        isShift &&
        e.key.toLowerCase() === "c" &&
        selectedElementIds.length > 0
      ) {
        e.preventDefault();
        handleOpenCaption();
      }

      // Cmd+1 through Cmd+5: Quick apply preset 1-5
      if (isMod && !isShift && selectedElementIds.length > 0) {
        const presetIndex = parseInt(e.key, 10);
        if (presetIndex >= 1 && presetIndex <= 5) {
          const preset = SYSTEM_CAPTION_PRESETS[presetIndex - 1];
          if (preset) {
            e.preventDefault();
            handleApplyCaptionStyle(preset.style, preset.name);
          }
        }
      }

      // Escape: Clear selection and dismiss the toolbar
      if (e.key === "Escape") {
        editorRef.current?.clearSelection();
        setShowToolbar(false);
        setToolbarIntent(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    selectedElementIds,
    handleApplyCaptionStyle,
    handleOpenBroll,
    handleOpenCaption,
  ]);

  const hasTranscript = clips.some((c) => c.transcript !== null);
  const isProcessing = clips.some(
    (c) =>
      c.clip.transcription_status === "processing" ||
      c.clip.transcription_status === "pending",
  );
  const hasFailed = clips.some(
    (c) => c.clip.transcription_status === "failed" && !c.transcript,
  );
  const clipsWithoutTranscript = clips.filter(
    (c) => !c.transcript && c.clip.transcription_status !== "processing",
  );

  const [isRetrying, setIsRetrying] = useState(false);

  // Function to retry transcription for failed clips
  const retryAllTranscriptions = async () => {
    if (isRetrying) return;
    setIsRetrying(true);

    try {
      for (const c of clipsWithoutTranscript) {
        try {
          const response = await fetch("/api/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              clipId: c.clip.id,
              forceRetranscribe: true,
            }),
          });

          if (response.ok) {
            const data = await response.json();
            if (data.transcript) {
              useEditorStore
                .getState()
                .updateClipTranscript(c.clip.id, data.transcript);
            }
          }
        } catch (error) {
          console.error(
            "Failed to retry transcription for clip:",
            c.clip.id,
            error,
          );
        }
      }
    } finally {
      setIsRetrying(false);
    }
  };

  // No clips yet
  if (clips.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center p-8">
        <FileText className="h-16 w-16 text-muted-foreground mb-4 opacity-50" />
        <h3 className="text-lg font-semibold mb-2">No transcript yet</h3>
        <p className="text-muted-foreground text-sm max-w-md">
          Upload video clips in the Media Browser to generate transcripts. Once
          transcribed, you can edit the text here to modify your video.
        </p>
      </div>
    );
  }

  // Some clips are still processing
  if (!hasTranscript && isProcessing) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-4">
        <div className="relative">
          <div className="absolute inset-0 bg-primary/20 blur-xl rounded-full" />
          <Loader2 className="h-12 w-12 text-primary animate-spin relative z-10" />
        </div>
        <div className="space-y-2">
          <h3 className="text-lg font-semibold">Generating transcript...</h3>
          <p className="text-muted-foreground text-sm max-w-sm">
            We&apos;re analyzing your video with AI to generate a transcript.
            This usually takes about 30 seconds per minute of video.
          </p>
        </div>
      </div>
    );
  }

  // No transcripts and some have failed or need transcription
  if (!hasTranscript && (hasFailed || clipsWithoutTranscript.length > 0)) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-4">
        <FileText className="h-16 w-16 text-muted-foreground mb-4 opacity-50" />
        <h3 className="text-lg font-semibold mb-2">
          {hasFailed ? "Transcription failed" : "Transcription needed"}
        </h3>
        <p className="text-muted-foreground text-sm max-w-md mb-4">
          {hasFailed
            ? "Some clips failed to transcribe. Click below to retry."
            : "Your clips need to be transcribed. Click below to start."}
        </p>
        <Button
          onClick={retryAllTranscriptions}
          disabled={isRetrying}
          className="flex items-center gap-2"
        >
          {isRetrying ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          {isRetrying
            ? "Transcribing..."
            : hasFailed
              ? "Retry Transcription"
              : "Generate Transcripts"}
        </Button>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col relative" ref={containerRef}>
      {/* Word-based Transcript Editor */}
      <div
        className="flex-1 relative min-h-0 pb-8"
        onContextMenu={handleContextMenu}
      >
        <TranscriptEditor
          ref={editorRef}
          onSelectionChange={handleSelectionChange}
          onDragSelectComplete={handleDragSelectComplete}
          onAnnotationClick={handleAnnotationClick}
          className="h-full"
        />

        {/* Selection Toolbar - floating above selection (on right-click or multi-word selection) */}
        {showToolbar && (
          <SelectionToolbar
            selectedElementIds={selectedElementIds}
            selectedText={selectedText}
            selectionRange={
              selectionRange || editorRef.current?.getSelectedTimeRange()
            }
            hasDeletedInSelection={hasDeletedInSelection}
            containerRef={containerRef as React.RefObject<HTMLElement>}
            onDelete={handleDelete}
            onRestore={handleRestore}
            currentBrollPexelsId={selectionContext.brollPexelsId ?? null}
            onSelectTransition={handleSelectTransition}
            onRemoveTransition={handleRemoveTransition}
            currentTransition={transitionContext.currentTransition}
            hasTransitionAtCutPoint={transitionContext.isAtCutPoint && !!transitionContext.currentTransition}
            customCaptionPresets={customCaptionPresets}
            activeCaptionPresetId={selectionContext.captionPresetId}
            hasBrollInSelection={selectionContext.hasBroll}
            hasCaptionInSelection={selectionContext.hasCaption}
            onRemoveBroll={handleRemoveBroll}
            onRemoveCaption={handleRemoveCaption}
            openIntent={toolbarIntent}
            onOpenIntentHandled={() => setToolbarIntent(null)}
            pendingBrollRequest={pendingBrollGallery}
            onPendingBrollHandled={() => setPendingBrollGallery(null)}
          />
        )}
      </div>
    </div>
  );
}
