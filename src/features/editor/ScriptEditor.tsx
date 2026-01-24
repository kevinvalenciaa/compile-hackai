"use client";

import { useCallback, useRef, useEffect, useState } from "react";
import { useEditorStore } from "@/shared/stores/editorStore";
import { useAIChatStore } from "@/shared/stores/aiChatStore";
import { useStyleStore } from "@/shared/stores/styleStore";
import { TranscriptEditor, type TranscriptEditorRef } from "./TranscriptEditor";
import { SelectionToolbar } from "./SelectionToolbar";
import { CaptionStylePopover } from "./CaptionStylePopover";
import { SYSTEM_CAPTION_PRESETS, getPresetById } from "./captionPresets";
import { StreamingResponse } from "./StreamingResponse";
import { InlineBrollGallery } from "./InlineBrollGallery";
import { InlineCaptionEditor } from "./InlineCaptionEditor";
import { AISuggestionPanel } from "./AISuggestionPanel";
import { Button } from "@/shared/components/ui/button";
import {
  Film,
  FileText,
  Send,
  Loader2,
  X,
  StopCircle,
  Palette,
  Sparkles,
  Trash2,
  ArrowRightLeft,
  Type,
  RotateCcw,
} from "lucide-react";
import Image from "next/image";
import { cn } from "@/shared/lib/utils";
import { toast } from "sonner";
import type { InlineAnnotation, Segment } from "@/shared/types";
import { createCaptionSegment } from "@/shared/stores/brollStore";
import type { ExtendedCaptionStyle } from "@/shared/types/style";

// Available AI agents/skills
const AGENTS = [
  {
    id: "b_roll",
    label: "@b_roll",
    description: "Search and insert B-roll footage",
    icon: Film,
  },
  {
    id: "caption",
    label: "@caption",
    description: "Generate or style captions",
  },
  {
    id: "thumbnail",
    label: "@thumbnail",
    description: "Generate video thumbnails",
  },
  {
    id: "transition",
    label: "@transition",
    description: "Add transitions between clips",
  },
  {
    id: "style",
    label: "@style",
    description: "Apply style presets (e.g., @style omgadrian)",
    icon: Palette,
  },
];

export function ScriptEditor() {
  const {
    clips,
    project,
    elements,
    markElementsDeleted,
    restoreElements,
    addSegment,
    updateSegment,
    addAnnotation,
    playheadPosition,
    getTotalDuration,
    customCaptionPresets,
    saveCustomPreset,
  } = useEditorStore();

  const {
    isStreaming,
    streamContent,
    error: aiError,
    isAgentExecuting,
    executingAgentType,
    setStreaming,
    appendStreamContent,
    resetStream,
    setError,
    clearError,
    setAbortController,
    abortStream,
    setAgentExecuting,
  } = useAIChatStore();

  const { openPanel: openStylePanel } = useStyleStore();

  // Editor ref
  const editorRef = useRef<TranscriptEditorRef>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const promptInputRef = useRef<HTMLInputElement>(null);

  // Selection state
  const [selectedElementIds, setSelectedElementIds] = useState<string[]>([]);
  const [selectedText, setSelectedText] = useState("");
  const [selectionRange, setSelectionRange] = useState<{
    startMs: number;
    endMs: number;
  } | null>(null);
  const [showToolbar, setShowToolbar] = useState(false);

  // B-roll inline gallery state
  const [showBrollGallery, setShowBrollGallery] = useState(false);
  const [brollSearchQuery, setBrollSearchQuery] = useState("");
  const [brollInsertPosition, setBrollInsertPosition] = useState<{
    startMs: number;
    endMs: number;
  } | null>(null);
  const [brollResultMessage, setBrollResultMessage] = useState<{
    success: boolean;
    message: string;
  } | null>(null);
  const [currentBrollPexelsId, setCurrentBrollPexelsId] = useState<
    number | null
  >(null);

  // Command bar state
  const [promptValue, setPromptValue] = useState("");
  const [showAgentDropdown, setShowAgentDropdown] = useState(false);
  const [selectedAgentIndex, setSelectedAgentIndex] = useState(0);

  // AI suggestion panel state
  const [showAISuggestions, setShowAISuggestions] = useState(false);

  // Caption style popover state (for keyboard shortcut)
  const [showCaptionPopover, setShowCaptionPopover] = useState(false);

  // Inline caption editor state
  const [showCaptionEditor, setShowCaptionEditor] = useState(false);
  const [captionEditPosition, setCaptionEditPosition] = useState<{
    startMs: number;
    endMs: number;
  } | null>(null);
  const [editingCaptionSegment, setEditingCaptionSegment] =
    useState<Segment | null>(null);

  // Handle selection changes from TranscriptEditor
  const handleSelectionChange = useCallback(
    (elementIds: string[], text: string) => {
      setSelectedElementIds(elementIds);
      setSelectedText(text);

      // Get time range from editor
      const timeRange = editorRef.current?.getSelectedTimeRange();
      setSelectionRange(timeRange || null);

      // Don't auto-show toolbar here - only show on right-click or drag selection complete
      // Hide toolbar when selection is cleared
      if (elementIds.length === 0) {
        setShowToolbar(false);
      }
    },
    [],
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

  // Hide toolbar when clicking outside
  const handleContainerClick = useCallback(() => {
    setShowToolbar(false);
  }, []);

  // Handle drag selection complete - show toolbar when user drags to select multiple words
  const handleDragSelectComplete = useCallback((elementIds: string[]) => {
    if (elementIds.length > 1) {
      setShowToolbar(true);
    }
  }, []);

  // Handle B-roll trigger - shows inline gallery
  const handleBrollTrigger = useCallback(
    (query: string) => {
      if (!query || !query.trim()) {
        toast.error("Please select text or enter a search query for B-roll");
        return;
      }

      const position = selectionRange || {
        startMs: playheadPosition,
        endMs: playheadPosition + 3000,
      };

      // Clear any existing AI response and show inline B-roll gallery
      resetStream();
      setBrollResultMessage(null);
      setBrollSearchQuery(query.trim());
      setBrollInsertPosition(position);

      // Mutual Exclusivity: Close other panels
      setShowCaptionEditor(false);
      setShowAISuggestions(false);
      setShowCaptionPopover(false);

      setShowBrollGallery(true);
    },
    [selectionRange, playheadPosition, resetStream],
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

  // Handle add B-roll from toolbar
  const handleAddBroll = useCallback(() => {
    handleBrollTrigger(selectedText || "background");
  }, [selectedText, handleBrollTrigger]);

  // Handle click on existing B-roll in transcript - opens gallery with current selection
  const handleBrollClick = useCallback(
    (segment: Segment, text: string) => {
      // Open the B-roll gallery with the segment's position and highlight the current video
      const position = { startMs: segment.start_ms, endMs: segment.end_ms };

      // Clear any existing AI response and show inline B-roll gallery
      // Clear any existing AI response and show inline B-roll gallery
      resetStream();
      setBrollResultMessage(null);
      // Mutual Exclusivity: Close other panels
      setShowCaptionEditor(false);
      setShowAISuggestions(false);
      setShowCaptionPopover(false);

      // Use the highlighted text as the search query
      setBrollSearchQuery(text || "video");
      setBrollInsertPosition(position);
      setCurrentBrollPexelsId(segment.properties.pexelsId || null);
      setShowBrollGallery(true);
    },
    [resetStream],
  );

  // Handle click on existing caption style in transcript - opens caption editor
  const handleCaptionClick = useCallback(
    (segment: Segment, text: string) => {
      // Get position from the segment's time range (like B-roll)
      const position = { startMs: segment.start_ms, endMs: segment.end_ms };

      // Close other panels and open caption editor
      resetStream();
      setShowBrollGallery(false);
      setBrollResultMessage(null);
      setShowAISuggestions(false);
      setShowCaptionPopover(false);

      // Store the segment being edited so we can update it
      setEditingCaptionSegment(segment);
      setCaptionEditPosition(position);
      setShowCaptionEditor(true);
    },
    [resetStream],
  );

  // Handle caption trigger - opens inline caption editor for selected segment
  const handleCaptionTrigger = useCallback(() => {
    if (selectedElementIds.length === 0) return;

    // Close other panels
    resetStream();
    setShowBrollGallery(false);
    setBrollResultMessage(null);
    setShowAISuggestions(false);
    setShowCaptionPopover(false);

    // Clear editing segment since this is creating a new caption style
    setEditingCaptionSegment(null);

    // Get time range for selected elements
    const position =
      selectionRange || editorRef.current?.getSelectedTimeRange();
    if (position) {
      setCaptionEditPosition(position);
      setShowCaptionEditor(true);
    }
  }, [resetStream, selectedElementIds, selectionRange]);

  // Handle caption editor completion
  const handleCaptionComplete = useCallback(
    (
      success: boolean,
      message: string,
      style: ExtendedCaptionStyle,
      presetName?: string,
    ) => {
      setShowCaptionEditor(false);
      setCaptionEditPosition(null);
      const editingSegment = editingCaptionSegment;
      setEditingCaptionSegment(null);

      if (success && project?.id) {
        // Look up preset name for toast messages (presetName is actually the preset ID)
        const preset = presetName
          ? getPresetById(presetName, customCaptionPresets)
          : undefined;
        const displayName = preset?.name;

        // If editing an existing segment, update it
        if (editingSegment) {
          updateSegment(editingSegment.id, {
            properties: {
              ...editingSegment.properties,
              captionStyle: style,
              presetName: presetName,
            },
          });
          toast.success(
            displayName
              ? `Caption style updated to "${displayName}"`
              : "Caption style updated",
          );
        } else if (selectedElementIds.length > 0) {
          // Creating a new caption segment
          // Get time range from selected elements
          const selectedElements = elements.filter((e) =>
            selectedElementIds.includes(e.id),
          );
          if (selectedElements.length > 0) {
            const startMs = Math.min(
              ...selectedElements.map((e) => e.start_ms),
            );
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
              displayName
                ? `Caption style "${displayName}" applied`
                : "Caption style applied",
            );
          }
        }
      }
    },
    [
      selectedElementIds,
      elements,
      project,
      addSegment,
      updateSegment,
      editingCaptionSegment,
    ],
  );

  // Handle caption editor cancel
  const handleCaptionCancel = useCallback(() => {
    setShowCaptionEditor(false);
    setCaptionEditPosition(null);
    setEditingCaptionSegment(null);
  }, []);

  // Handle add transition from toolbar
  const handleAddTransition = useCallback(() => {
    if (selectedElementIds.length === 0) return;

    // Get the last selected element to insert transition after it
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
          transitionType: "fade",
          duration: 500,
        },
        createdAt: Date.now(),
      };
      addAnnotation(annotation);
      toast.success("Transition added");
    }
  }, [selectedElementIds, elements, addAnnotation]);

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

  // Handle saving custom preset
  const handleSavePreset = useCallback(
    (name: string, style: ExtendedCaptionStyle) => {
      saveCustomPreset(name, style);
      toast.success(`Preset "${name}" saved`);
    },
    [saveCustomPreset],
  );

  // Handle AI suggestions from toolbar
  const handleRequestAI = useCallback(() => {
    if (selectedElementIds.length > 0) {
      // Mutual Exclusivity: Close other panels
      setShowBrollGallery(false);
      setShowCaptionEditor(false);
      setShowCaptionPopover(false);
      setBrollResultMessage(null);

      setShowAISuggestions(true);
    }
  }, [selectedElementIds]);

  // Close AI suggestions panel
  const handleCloseAISuggestions = useCallback(() => {
    setShowAISuggestions(false);
  }, []);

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

      // Cmd+K: Focus prompt input
      if (isMod && e.key === "k") {
        e.preventDefault();
        promptInputRef.current?.focus();
      }

      // Cmd+B: Open B-roll search with current selection
      if (isMod && e.key === "b" && selectedText) {
        e.preventDefault();
        handleBrollTrigger(selectedText);
      }

      // Cmd+Shift+C: Open inline caption editor for selection
      if (
        isMod &&
        isShift &&
        e.key.toLowerCase() === "c" &&
        selectedElementIds.length > 0
      ) {
        e.preventDefault();
        handleCaptionTrigger();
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

      // Escape: Cancel streaming, close caption editor/popover, or clear prompt
      if (e.key === "Escape") {
        if (showCaptionEditor) {
          handleCaptionCancel();
        } else if (showCaptionPopover) {
          setShowCaptionPopover(false);
        } else if (isStreaming) {
          abortStream();
        } else if (promptValue) {
          setPromptValue("");
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    selectedText,
    selectedElementIds,
    isStreaming,
    promptValue,
    showCaptionPopover,
    showCaptionEditor,
    abortStream,
    handleBrollTrigger,
    handleApplyCaptionStyle,
    handleCaptionTrigger,
    handleCaptionCancel,
  ]);

  // Handle style trigger - opens the style panel
  const handleStyleTrigger = useCallback(
    (query?: string) => {
      openStylePanel("library");
    },
    [openStylePanel],
  );

  // Handle streaming chat
  const handleStreamingChat = useCallback(
    async (prompt: string) => {
      if (!project?.id) {
        toast.error("No project loaded");
        return;
      }

      clearError();

      const controller = new AbortController();
      setAbortController(controller);

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt,
            projectId: project.id,
            selectedText: selectedText || undefined,
            context: {
              projectName: project.name,
              totalDuration: getTotalDuration(),
              clipCount: clips.length,
              transcriptContext:
                selectedText ||
                elements
                  .slice(0, 50)
                  .map((e) => e.text)
                  .join(" "),
            },
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || "Chat request failed");
        }

        // Check if this is an agent command response
        const contentType = response.headers.get("content-type");
        if (contentType?.includes("application/json")) {
          const data = await response.json();
          if (data.type === "agent_command") {
            setStreaming(false);
            if (data.agentType === "b_roll") {
              handleBrollTrigger(selectedText);
            } else if (data.agentType === "style") {
              handleStyleTrigger(data.query);
            } else {
              setAgentExecuting(true, data.agentType);
              const agentResponse = await fetch(
                `/api/agents/${data.agentType}`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    projectId: project.id,
                    params: { query: data.query },
                    selection: selectionRange,
                    transcript: selectedText,
                  }),
                },
              );
              const agentResult = await agentResponse.json();
              setAgentExecuting(false);

              if (agentResult.success) {
                toast.success(`${data.agentType} applied successfully`);
              } else {
                toast.error(agentResult.error || `${data.agentType} failed`);
              }
            }
            return;
          }
        }

        // Handle streaming response
        const reader = response.body?.getReader();
        const decoder = new TextDecoder();

        if (!reader) {
          throw new Error("No response body");
        }

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value);
          const lines = chunk.split("\n\n").filter(Boolean);

          for (const line of lines) {
            if (line.startsWith("data: ")) {
              try {
                const data = JSON.parse(line.slice(6));
                if (data.type === "content") {
                  appendStreamContent(data.text);
                } else if (data.type === "error") {
                  throw new Error(data.error);
                }
              } catch {
                // Ignore parse errors for incomplete chunks
              }
            }
          }
        }

        setStreaming(false);
      } catch (error) {
        if ((error as Error).name === "AbortError") {
          resetStream();
        } else {
          setError((error as Error).message || "Chat failed");
        }
        setStreaming(false);
      }
    },
    [
      project,
      selectedText,
      selectionRange,
      elements,
      clips,
      getTotalDuration,
      setStreaming,
      clearError,
      resetStream,
      setAbortController,
      appendStreamContent,
      setError,
      handleBrollTrigger,
      handleStyleTrigger,
      setAgentExecuting,
    ],
  );

  // Handle prompt submit
  const handlePromptSubmit = useCallback(async () => {
    if (!promptValue.trim()) return;

    const prompt = promptValue.trim();
    setPromptValue("");

    clearError();
    resetStream();
    setStreaming(true);

    // Check for direct agent commands
    const directAgentMatch = prompt.match(
      /^@(b_roll|caption|thumbnail|transition|style)\s*(.*)?$/i,
    );
    const inlineAgentMatch = prompt.match(
      /@(b_roll|caption|thumbnail|transition|style)(?:\s+(\S+))?/i,
    );
    const agentMatch = directAgentMatch || inlineAgentMatch;

    if (agentMatch) {
      const [, agentType, query] = agentMatch;
      const normalizedType = agentType.toLowerCase();

      if (normalizedType === "b_roll") {
        const searchQuery = selectedText || query?.trim();

        if (!searchQuery) {
          setStreaming(false);
          toast.error(
            "Please select text or add a search term (e.g., @b_roll ocean)",
          );
          return;
        }

        await new Promise((resolve) => setTimeout(resolve, 400));
        setStreaming(false);
        handleBrollTrigger(searchQuery);
        return;
      }

      if (normalizedType === "style") {
        await new Promise((resolve) => setTimeout(resolve, 400));
        setStreaming(false);
        handleStyleTrigger(query);
        return;
      }
    }

    handleStreamingChat(prompt);
  }, [
    promptValue,
    selectedText,
    handleBrollTrigger,
    handleStyleTrigger,
    handleStreamingChat,
    setStreaming,
    clearError,
    resetStream,
  ]);

  // Handle response accept
  const handleAcceptResponse = useCallback(
    (content: string) => {
      const brollMatch = content.match(/@b_roll\s+([^\n]+)/i);
      if (brollMatch) {
        handleBrollTrigger(brollMatch[1]);
      }
      resetStream();
    },
    [handleBrollTrigger, resetStream],
  );

  // Handle B-roll gallery completion
  const handleBrollComplete = useCallback(
    (success: boolean, message: string) => {
      setShowBrollGallery(false);
      setCurrentBrollPexelsId(null);
      setBrollResultMessage({ success, message });

      if (success) {
        toast.success(message);
      } else {
        toast.error(message);
      }
    },
    [],
  );

  // Handle B-roll gallery cancel
  const handleBrollCancel = useCallback(() => {
    setShowBrollGallery(false);
    setBrollSearchQuery("");
    setBrollInsertPosition(null);
    setCurrentBrollPexelsId(null);
  }, []);

  // Clear B-roll result message
  const handleDismissBrollResult = useCallback(() => {
    setBrollResultMessage(null);
  }, []);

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
      {/* Static Editor Toolbar */}
      <div className="flex items-center gap-1 p-2 border-b bg-background/95 backdrop-blur z-10 sticky top-0">
        <div className="flex items-center gap-1 mr-2">
          <Button
            variant="ghost"
            size="sm"
            className={cn(
              "h-8 gap-2 px-2",
              selectedElementIds.length === 0 &&
                "opacity-50 pointer-events-none",
            )}
            onClick={handleAddBroll}
            disabled={selectedElementIds.length === 0}
            title="Add B-roll (Cmd+B)"
          >
            <Film className="h-4 w-4 text-blue-500" />
            <span className="text-xs font-medium">B-roll</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className={cn(
              "h-8 gap-2 px-2",
              selectedElementIds.length === 0 &&
                "opacity-50 pointer-events-none",
            )}
            onClick={handleCaptionTrigger}
            disabled={selectedElementIds.length === 0}
            title="Add Caption Style (Cmd+Shift+C)"
          >
            <Type className="h-4 w-4 text-green-500" />
            <span className="text-xs font-medium">Caption</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className={cn(
              "h-8 gap-2 px-2",
              selectedElementIds.length === 0 &&
                "opacity-50 pointer-events-none",
            )}
            onClick={handleAddTransition}
            disabled={selectedElementIds.length === 0}
            title="Add Transition"
          >
            <ArrowRightLeft className="h-4 w-4 text-purple-500" />
            <span className="text-xs font-medium">Transition</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className={cn(
              "h-8 gap-2 px-2",
              selectedElementIds.length === 0 &&
                "opacity-50 pointer-events-none",
            )}
            onClick={handleRequestAI}
            disabled={selectedElementIds.length === 0}
            title="AI Suggestions"
          >
            <Sparkles className="h-4 w-4 text-amber-500" />
            <span className="text-xs font-medium">AI</span>
          </Button>
        </div>

        <div className="h-4 w-px bg-border mx-1" />

        <div className="flex items-center gap-1 ml-auto">
          {/* Restore button (for deleted content) */}
          {hasDeletedInSelection && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-2 px-2 text-green-500 hover:text-green-600 hover:bg-green-500/10"
              onClick={handleRestore}
              title="Restore deleted content"
            >
              <RotateCcw className="h-4 w-4" />
              <span className="text-xs">Restore</span>
            </Button>
          )}

          {/* Delete button */}
          {!hasDeletedInSelection && (
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                "h-8 gap-2 px-2 text-destructive hover:text-destructive hover:bg-destructive/10",
                selectedElementIds.length === 0 &&
                  "opacity-50 pointer-events-none",
              )}
              onClick={handleDelete}
              disabled={selectedElementIds.length === 0}
              title="Delete selection"
            >
              <Trash2 className="h-4 w-4" />
              <span className="text-xs">Delete</span>
            </Button>
          )}
        </div>
      </div>

      {/* Word-based Transcript Editor */}
      <div
        className="flex-1 relative min-h-0 pb-20"
        onContextMenu={handleContextMenu}
        onClick={handleContainerClick}
      >
        <TranscriptEditor
          ref={editorRef}
          onSelectionChange={handleSelectionChange}
          onDragSelectComplete={handleDragSelectComplete}
          onAnnotationClick={handleAnnotationClick}
          onBrollClick={handleBrollClick}
          onCaptionClick={handleCaptionClick}
          className="h-full"
        />

        {/* Selection Toolbar - floating above selection (on right-click or multi-word selection) */}

        {/* Agent executing overlay */}
        {isAgentExecuting && (
          <div className="absolute inset-0 bg-background/80 flex items-center justify-center z-10">
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <span className="text-sm text-muted-foreground">
                Processing @{executingAgentType}...
              </span>
            </div>
          </div>
        )}
      </div>

      {/* AI Command Bar - Floating Bubble */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-2xl z-20 flex flex-col items-stretch">
        {/* AI Suggestions Panel - positioned above the input */}
        {showAISuggestions && selectedElementIds.length > 0 && (
          <div className="mb-2 rounded-2xl border border-border/50 bg-card/95 backdrop-blur-md shadow-xl p-4 animate-[slideUp_0.2s_ease-out] max-h-[60vh] overflow-y-auto">
            <AISuggestionPanel
              selectedElementIds={selectedElementIds}
              selectedText={selectedText}
              onClose={handleCloseAISuggestions}
              onBrollRequest={(query) => {
                handleCloseAISuggestions();
                handleBrollTrigger(query);
              }}
            />
          </div>
        )}

        {/* Inline Caption Editor - positioned above the input */}
        {showCaptionEditor && captionEditPosition && !showAISuggestions && (
          <div className="mb-2 rounded-2xl border border-border/50 bg-card/95 backdrop-blur-md shadow-xl p-4 animate-[slideUp_0.2s_ease-out] max-h-[60vh] overflow-hidden">
            <InlineCaptionEditor
              selectedText={selectedText}
              insertPosition={captionEditPosition}
              onComplete={handleCaptionComplete}
              onCancel={handleCaptionCancel}
              customPresets={customCaptionPresets}
              onSavePreset={handleSavePreset}
              initialStyle={editingCaptionSegment?.properties.captionStyle}
              initialPresetName={editingCaptionSegment?.properties.presetName}
            />
          </div>
        )}

        {/* Inline B-Roll Gallery - positioned above the input */}
        {showBrollGallery &&
          brollInsertPosition &&
          !showAISuggestions &&
          !showCaptionEditor && (
            <div className="mb-2 rounded-2xl border border-border/50 bg-card/95 backdrop-blur-md shadow-xl p-4 animate-[slideUp_0.2s_ease-out] max-h-[60vh] overflow-hidden">
              <InlineBrollGallery
                initialQuery={brollSearchQuery}
                insertPosition={brollInsertPosition}
                currentBrollPexelsId={currentBrollPexelsId}
                onComplete={handleBrollComplete}
                onCancel={handleBrollCancel}
              />
            </div>
          )}

        {/* B-Roll Result Message */}
        {brollResultMessage && !showBrollGallery && (
          <div className="mb-2">
            <div
              className={cn(
                "flex items-center gap-3 p-3 rounded-2xl border shadow-lg backdrop-blur-sm",
                brollResultMessage.success
                  ? "bg-green-500/10 border-green-500/20"
                  : "bg-destructive/10 border-destructive/20",
              )}
            >
              <Film
                className={cn(
                  "h-4 w-4",
                  brollResultMessage.success
                    ? "text-green-500"
                    : "text-destructive",
                )}
              />
              <span
                className={cn(
                  "text-sm flex-1",
                  brollResultMessage.success
                    ? "text-green-500"
                    : "text-destructive",
                )}
              >
                {brollResultMessage.message}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={handleDismissBrollResult}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}

        {/* Streaming Response */}
        {!showBrollGallery &&
          !showCaptionEditor &&
          (isStreaming || streamContent || aiError) && (
            <div className="mb-2 rounded-2xl border border-border/50 bg-card/95 backdrop-blur-sm shadow-lg p-3 animate-[slideUp_0.2s_ease-out]">
              <StreamingResponse
                content={streamContent}
                isStreaming={isStreaming}
                error={aiError}
                onRetry={() => handlePromptSubmit()}
                onAccept={handleAcceptResponse}
                onReject={resetStream}
              />
            </div>
          )}

        {/* Input Bubble */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <div
              className={cn(
                "relative flex flex-col gap-1 rounded-full border border-border/50 bg-card/95 backdrop-blur-sm px-4 py-2 shadow-lg transition-[color,box-shadow] focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px]",
                selectedText && "rounded-2xl pt-3",
              )}
            >
              {selectedText && (
                <div className="flex items-start gap-2 bg-muted/50 rounded-sm px-2 py-1.5 text-xs text-muted-foreground relative group">
                  <div className="w-0.5 self-stretch bg-primary/50 rounded-full shrink-0 min-h-[12px]" />
                  <span className="italic line-clamp-2 wrap-break-word flex-1 pr-6">
                    &ldquo;{selectedText}&rdquo;
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute right-1 top-1 h-5 w-5 hover:bg-background/80 rounded-full opacity-70 group-hover:opacity-100 transition-opacity"
                    onClick={() => {
                      editorRef.current?.clearSelection();
                    }}
                  >
                    <X className="h-3 w-3 text-muted-foreground" />
                    <span className="sr-only">Clear selection</span>
                  </Button>
                </div>
              )}

              {/* Agent Dropdown */}
              {showAgentDropdown && (
                <div className="absolute bottom-full left-0 right-0 mb-1 bg-popover border border-border rounded-lg shadow-lg overflow-hidden z-50">
                  {AGENTS.map((agent, index) => (
                    <button
                      key={agent.id}
                      className={cn(
                        "w-full flex items-center gap-3 px-3 py-2 text-left text-sm transition-colors",
                        index === selectedAgentIndex
                          ? "bg-accent text-accent-foreground"
                          : "hover:bg-muted",
                      )}
                      onMouseEnter={() => setSelectedAgentIndex(index)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        const atIndex = promptValue.lastIndexOf("@");
                        const newValue =
                          promptValue.slice(0, atIndex) + agent.label + " ";
                        setPromptValue(newValue);
                        setShowAgentDropdown(false);
                        promptInputRef.current?.focus();
                      }}
                    >
                      <span className="font-medium text-primary">
                        {agent.label}
                      </span>
                      <span className="text-muted-foreground">
                        {agent.description}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                <Image
                  src="/compile-logo-white.svg"
                  alt="Compile"
                  width={16}
                  height={16}
                  className={cn(
                    "shrink-0 opacity-70",
                    selectedText && "mt-0.5",
                  )}
                />
                <input
                  ref={promptInputRef}
                  placeholder={
                    selectedText
                      ? "Ask AI about this selection or type @b_roll, @caption..."
                      : "Ask AI to help edit your video (⌘K to focus)"
                  }
                  value={promptValue}
                  onChange={(e) => {
                    const value = e.target.value;
                    setPromptValue(value);

                    // Check if user just typed "@" or is typing an agent mention
                    const atIndex = value.lastIndexOf("@");
                    if (atIndex !== -1) {
                      const textAfterAt = value.slice(atIndex + 1);
                      if (
                        textAfterAt === "" ||
                        AGENTS.some((a) =>
                          a.id
                            .toLowerCase()
                            .startsWith(textAfterAt.toLowerCase()),
                        )
                      ) {
                        setShowAgentDropdown(true);
                        setSelectedAgentIndex(0);
                      } else {
                        setShowAgentDropdown(false);
                      }
                    } else {
                      setShowAgentDropdown(false);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (showAgentDropdown) {
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setSelectedAgentIndex(
                          (prev) => (prev + 1) % AGENTS.length,
                        );
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setSelectedAgentIndex(
                          (prev) => (prev - 1 + AGENTS.length) % AGENTS.length,
                        );
                      } else if (e.key === "Enter" || e.key === "Tab") {
                        e.preventDefault();
                        const agent = AGENTS[selectedAgentIndex];
                        const atIndex = promptValue.lastIndexOf("@");
                        const newValue =
                          promptValue.slice(0, atIndex) + agent.label + " ";
                        setPromptValue(newValue);
                        setShowAgentDropdown(false);
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        setShowAgentDropdown(false);
                      }
                    } else if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handlePromptSubmit();
                    }
                  }}
                  onBlur={() => {
                    setTimeout(() => setShowAgentDropdown(false), 150);
                  }}
                  disabled={isStreaming}
                  className="flex-1 bg-transparent border-0 p-0 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-0 h-9 disabled:opacity-50"
                />
                {isStreaming ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 shrink-0 -mr-1"
                    onClick={abortStream}
                  >
                    <StopCircle className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                ) : (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 shrink-0 -mr-1"
                    disabled={!promptValue.trim()}
                    onClick={handlePromptSubmit}
                  >
                    <Send className="h-3.5 w-3.5 text-primary" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <style jsx global>{`
        @keyframes slideUp {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes fadeIn {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }
        @keyframes slideDown {
          from {
            opacity: 0;
            transform: translateY(-4px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
}
