"use client";

import { useCallback, useRef, useEffect, useState, useMemo } from "react";
import dynamic from "next/dynamic";
import { useEditorStore } from "@/shared/stores/editorStore";
import { useAIChatStore } from "@/shared/stores/aiChatStore";
import { useStyleStore } from "@/shared/stores/styleStore";
import { StreamingResponse } from "./StreamingResponse";
import { InlineBrollGallery } from "./InlineBrollGallery";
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
} from "lucide-react";
import Image from "next/image";
import { cn } from "@/shared/lib/utils";
import { toast } from "sonner";
import type * as MonacoEditor from "monaco-editor";

// Available AI agents/skills
const AGENTS = [
  { id: "b_roll", label: "@b_roll", description: "Search and insert B-roll footage", icon: Film },
  { id: "caption", label: "@caption", description: "Generate or style captions" },
  { id: "thumbnail", label: "@thumbnail", description: "Generate video thumbnails" },
  { id: "transition", label: "@transition", description: "Add transitions between clips" },
  { id: "style", label: "@style", description: "Apply style presets (e.g., @style omgadrian)", icon: Palette },
];

// Dynamic import for Monaco to avoid SSR issues
const Editor = dynamic(
  () => import("@monaco-editor/react").then((mod) => mod.default),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-full">
        <div className="text-muted-foreground">Loading editor...</div>
      </div>
    ),
  }
);

export function ScriptEditor() {
  const {
    clips,
    project,
    editedTranscript,
    setEditedTranscript,
    setPlayheadPosition,
    originalWords,
    playheadPosition,
    getTotalDuration,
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

  const editorRef = useRef<MonacoEditor.editor.IStandaloneCodeEditor | null>(
    null
  );
  const monacoRef = useRef<typeof MonacoEditor | null>(null);
  const completionProviderRef = useRef<MonacoEditor.IDisposable | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectionTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const promptInputRef = useRef<HTMLInputElement | null>(null);
  const sceneDecorationsCollection =
    useRef<MonacoEditor.editor.IEditorDecorationsCollection | null>(null);

  const [selectedText, setSelectedText] = useState("");
  const [selectionRange, setSelectionRange] = useState<{
    startMs: number;
    endMs: number;
  } | null>(null);
  const [promptValue, setPromptValue] = useState("");
  const [showAgentDropdown, setShowAgentDropdown] = useState(false);
  const [selectedAgentIndex, setSelectedAgentIndex] = useState(0);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (completionProviderRef.current) {
        completionProviderRef.current.dispose();
        completionProviderRef.current = null;
      }
      if (selectionTimeoutRef.current) {
        clearTimeout(selectionTimeoutRef.current);
      }
    };
  }, []);

  // Handle B-roll trigger - shows inline gallery instead of side panel
  const handleBrollTrigger = useCallback(
    (query: string) => {
      if (!query || !query.trim()) {
        toast.error("Please select text or enter a search query for B-roll");
        return;
      }

      const position = selectionRange || { startMs: playheadPosition, endMs: playheadPosition + 3000 };

      // Clear any existing AI response and show inline B-roll gallery
      resetStream();
      setBrollResultMessage(null);
      setBrollSearchQuery(query.trim());
      setBrollInsertPosition(position);
      setShowBrollGallery(true);
    },
    [selectionRange, playheadPosition, resetStream]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMod = e.metaKey || e.ctrlKey;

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

      // Escape: Cancel streaming or clear prompt
      if (e.key === "Escape") {
        if (isStreaming) {
          abortStream();
        } else if (promptValue) {
          setPromptValue("");
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedText, isStreaming, promptValue, abortStream, handleBrollTrigger]);

  // Get selection time range from word positions
  const getSelectionTimeRange = useCallback(
    (text: string, startOffset: number) => {
      const words = editedTranscript.split(/\s+/);
      let charCount = 0;
      let startWordIndex = -1;
      let endWordIndex = -1;

      for (let i = 0; i < words.length; i++) {
        if (startWordIndex === -1 && charCount >= startOffset) {
          startWordIndex = i;
        }
        charCount += words[i].length + 1;
        if (charCount >= startOffset + text.length) {
          endWordIndex = i;
          break;
        }
      }

      if (startWordIndex >= 0 && startWordIndex < originalWords.length) {
        const startWord = originalWords[startWordIndex];
        const endWord = originalWords[Math.min(endWordIndex, originalWords.length - 1)];
        return {
          startMs: startWord?.start_ms || 0,
          endMs: endWord?.end_ms || startWord?.end_ms || 3000,
        };
      }

      return { startMs: 0, endMs: 3000 };
    },
    [editedTranscript, originalWords]
  );

  // Handle editor mount
  const handleEditorDidMount = useCallback(
    (
      editor: MonacoEditor.editor.IStandaloneCodeEditor,
      monaco: typeof MonacoEditor
    ) => {
      editorRef.current = editor;
      monacoRef.current = monaco;

      // Configure editor theme
      monaco.editor.defineTheme("compile-dark", {
        base: "vs-dark",
        inherit: true,
        rules: [
          { token: "agent", foreground: "3b82f6", fontStyle: "bold" },
          { token: "clip-1", foreground: "ef4444" },
          { token: "clip-2", foreground: "f97316" },
          { token: "clip-3", foreground: "eab308" },
          { token: "clip-4", foreground: "22c55e" },
          { token: "clip-5", foreground: "06b6d4" },
        ],
        colors: {
          "editor.background": "#181818",
          "editor.foreground": "#d4d4d4",
          "editor.lineHighlightBackground": "#222222",
          "editor.selectionBackground": "#264f78",
        },
      });

      monaco.editor.setTheme("compile-dark");

      // Dispose existing completion provider
      if (completionProviderRef.current) {
        completionProviderRef.current.dispose();
      }

      // Add completion provider for @agents
      completionProviderRef.current =
        monaco.languages.registerCompletionItemProvider("plaintext", {
          triggerCharacters: ["@"],
          provideCompletionItems: (model, position) => {
            const word = model.getWordUntilPosition(position);
            const range = {
              startLineNumber: position.lineNumber,
              endLineNumber: position.lineNumber,
              startColumn: word.startColumn - 1,
              endColumn: word.endColumn,
            };

            const suggestions = AGENTS.map((agent) => ({
              label: agent.label,
              kind: monaco.languages.CompletionItemKind.Function,
              insertText: `${agent.label} `,
              range,
              detail: agent.description,
            }));

            return { suggestions };
          },
        });

      // Handle cursor position changes
      editor.onDidChangeCursorPosition((e) => {
        const model = editor.getModel();
        const textBeforeCursor = model?.getValueInRange({
          startLineNumber: 1,
          startColumn: 1,
          endLineNumber: e.position.lineNumber,
          endColumn: e.position.column,
        });

        if (textBeforeCursor) {
          const wordCount = textBeforeCursor
            .trim()
            .split(/\s+/)
            .filter(Boolean).length;
          if (wordCount > 0 && wordCount <= originalWords.length) {
            const word = originalWords[wordCount - 1];
            if (word) {
              setPlayheadPosition(word.start_ms);
            }
          }
        }
      });

      // Handle selection changes
      editor.onDidChangeCursorSelection(() => {
        if (selectionTimeoutRef.current) {
          clearTimeout(selectionTimeoutRef.current);
        }

        selectionTimeoutRef.current = setTimeout(() => {
          const selection = editor.getSelection();
          const model = editor.getModel();

          if (model && selection && !selection.isEmpty()) {
            const text = model.getValueInRange(selection).trim();
            if (text.length > 0) {
              setSelectedText(text);

              // Calculate time range for selection
              const startOffset = model.getOffsetAt(selection.getStartPosition());
              const timeRange = getSelectionTimeRange(text, startOffset);
              setSelectionRange(timeRange);
            } else {
              setSelectedText("");
              setSelectionRange(null);
            }
          } else {
            setSelectedText("");
            setSelectionRange(null);
          }
        }, 200);
      });

      const model = editor.getModel();
      if (model) {
        model.onDidChangeContent(() => {
          const newValue = model.getValue();
          setEditedTranscript(newValue);
        });
      }
    },
    [originalWords, setPlayheadPosition, setEditedTranscript, getSelectionTimeRange]
  );

  // Update scene decorations
  useEffect(() => {
    if (!editorRef.current || !monacoRef.current) return;

    const editor = editorRef.current;
    const model = editor.getModel();

    if (model) {
      const lineCount = model.getLineCount();
      const decorations: MonacoEditor.editor.IModelDeltaDecoration[] = [];

      for (let i = 1; i <= lineCount; i++) {
        decorations.push({
          range: new monacoRef.current!.Range(i, 1, i, 1),
          options: {
            linesDecorationsClassName: "scene-gutter-bar",
          },
        });
      }

      if (sceneDecorationsCollection.current) {
        sceneDecorationsCollection.current.set(decorations);
      } else {
        sceneDecorationsCollection.current =
          editor.createDecorationsCollection(decorations);
      }
    }
  }, [editedTranscript]);

  // Store decoration collection ref for persistent highlighting
  const playheadDecorationsRef = useRef<MonacoEditor.editor.IEditorDecorationsCollection | null>(null);

  // Sync external playhead changes to editor - highlight current word
  useEffect(() => {
    if (!editorRef.current || !monacoRef.current) return;

    const editor = editorRef.current;
    const monaco = monacoRef.current;

    // Find word at current playhead position
    const wordIndex = originalWords.findIndex(
      (w) => playheadPosition >= w.start_ms && playheadPosition < w.end_ms,
    );

    // Clear previous decorations
    if (playheadDecorationsRef.current) {
      playheadDecorationsRef.current.clear();
    }

    if (wordIndex >= 0) {
      // Calculate text position from word index
      const text = editedTranscript;
      const words = text.split(/\s+/);
      let charPosition = 0;

      for (let i = 0; i < wordIndex && i < words.length; i++) {
        charPosition += words[i].length + 1; // +1 for space
      }

      const model = editor.getModel();
      if (model) {
        const position = model.getPositionAt(charPosition);
        const wordLength = words[wordIndex]?.length || 0;

        // Create persistent decoration that stays until playhead moves
        playheadDecorationsRef.current = editor.createDecorationsCollection([
          {
            range: new monaco.Range(
              position.lineNumber,
              position.column,
              position.lineNumber,
              position.column + wordLength,
            ),
            options: {
              className: "current-word-highlight",
              inlineClassName: "current-word-inline",
              overviewRuler: {
                color: "#3b82f6",
                position: monaco.editor.OverviewRulerLane.Center,
              },
            },
          },
        ]);

        // Scroll to keep current word visible (only if playing)
        const { isPlaying } = useEditorStore.getState();
        if (isPlaying) {
          editor.revealPositionInCenter(position);
        }
      }
    }
  }, [playheadPosition, originalWords, editedTranscript]);

  // Handle style trigger - opens the style panel
  const handleStyleTrigger = useCallback(
    (query?: string) => {
      // If query contains a preset name like "omgadrian", we could pre-select it
      // For now, just open the panel
      openStylePanel("library");
    },
    [openStylePanel]
  );

  // Handle streaming chat
  const handleStreamingChat = useCallback(
    async (prompt: string) => {
      if (!project?.id) {
        toast.error("No project loaded");
        return;
      }

      // Note: streaming state is already set by handlePromptSubmit
      // Just ensure we have a fresh start for content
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
              transcriptContext: editedTranscript.slice(0, 500),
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
            // Handle agent command
            setStreaming(false);
            if (data.agentType === "b_roll") {
              // Always use selected text as the search query
              handleBrollTrigger(selectedText);
            } else if (data.agentType === "style") {
              // Open the style panel
              handleStyleTrigger(data.query);
            } else {
              setAgentExecuting(true, data.agentType);
              // Execute other agents via the agent API
              const agentResponse = await fetch(`/api/agents/${data.agentType}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  projectId: project.id,
                  params: { query: data.query },
                  selection: selectionRange,
                  transcript: selectedText,
                }),
              });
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
          // User cancelled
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
      editedTranscript,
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
    ]
  );

  // Handle prompt submit
  const handlePromptSubmit = useCallback(async () => {
    if (!promptValue.trim()) return;

    const prompt = promptValue.trim();
    setPromptValue("");

    // Clear previous state first, THEN show "Thinking..." animation
    // Order matters: resetStream sets isStreaming=false, so setStreaming must come AFTER
    clearError();
    resetStream();
    setStreaming(true);

    // Check for direct agent commands - can appear at start OR anywhere in prompt
    // Pattern 1: Prompt starts with @agent (e.g., "@b_roll ocean")
    const directAgentMatch = prompt.match(/^@(b_roll|caption|thumbnail|transition|style)\s*(.*)?$/i);
    // Pattern 2: @agent appears anywhere in prompt (e.g., "add @b_roll ocean here")
    const inlineAgentMatch = prompt.match(/@(b_roll|caption|thumbnail|transition|style)(?:\s+(\S+))?/i);

    const agentMatch = directAgentMatch || inlineAgentMatch;

    if (agentMatch) {
      const [, agentType, query] = agentMatch;
      const normalizedType = agentType.toLowerCase();

      if (normalizedType === "b_roll") {
        // Priority: 1) Selected text (highlighted), 2) Query after @b_roll
        // This makes it easy to highlight text and type @b_roll to search for it
        const searchQuery = selectedText || query?.trim();

        // If still no query, prompt the user
        if (!searchQuery) {
          setStreaming(false);
          toast.error("Please select text or add a search term (e.g., @b_roll ocean)");
          return;
        }

        // Brief delay for animation feedback before showing gallery
        await new Promise((resolve) => setTimeout(resolve, 400));
        setStreaming(false);
        handleBrollTrigger(searchQuery);
        return;
      }

      if (normalizedType === "style") {
        // Brief delay for animation feedback before opening panel
        await new Promise((resolve) => setTimeout(resolve, 400));
        setStreaming(false);
        handleStyleTrigger(query);
        return;
      }

      // For other agent types (caption, thumbnail, transition),
      // continue to streaming chat - streaming state is already true
    }

    // Use streaming chat - isStreaming is already true from above
    handleStreamingChat(prompt);
  }, [promptValue, selectedText, handleBrollTrigger, handleStyleTrigger, handleStreamingChat, setStreaming, clearError, resetStream]);

  // Handle response accept
  const handleAcceptResponse = useCallback(
    (content: string) => {
      // Check if response contains agent commands
      const brollMatch = content.match(/@b_roll\s+([^\n]+)/i);
      if (brollMatch) {
        handleBrollTrigger(brollMatch[1]);
      }
      resetStream();
    },
    [handleBrollTrigger, resetStream]
  );

  // Handle B-roll gallery completion
  const handleBrollComplete = useCallback(
    (success: boolean, message: string) => {
      setShowBrollGallery(false);
      setBrollResultMessage({ success, message });

      if (success) {
        toast.success(message);
      } else {
        toast.error(message);
      }
    },
    []
  );

  // Handle B-roll gallery cancel
  const handleBrollCancel = useCallback(() => {
    setShowBrollGallery(false);
    setBrollSearchQuery("");
    setBrollInsertPosition(null);
  }, []);

  // Clear B-roll result message
  const handleDismissBrollResult = useCallback(() => {
    setBrollResultMessage(null);
  }, []);

  const hasTranscript = clips.some((c) => c.transcript !== null);
  const isProcessing = clips.some(
    (c) =>
      c.clip.transcription_status === "processing" ||
      c.clip.transcription_status === "pending"
  );
  const hasFailed = clips.some(
    (c) => c.clip.transcription_status === "failed" && !c.transcript
  );
  const clipsWithoutTranscript = clips.filter(
    (c) => !c.transcript && c.clip.transcription_status !== "processing"
  );

  const [isRetrying, setIsRetrying] = useState(false);

  // Function to retry transcription for failed clips - runs sequentially to avoid race conditions
  const retryAllTranscriptions = async () => {
    if (isRetrying) return;
    setIsRetrying(true);
    
    try {
      for (const c of clipsWithoutTranscript) {
        try {
          const response = await fetch("/api/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ clipId: c.clip.id, forceRetranscribe: true }),
          });

          if (response.ok) {
            const data = await response.json();
            if (data.transcript) {
              useEditorStore.getState().updateClipTranscript(c.clip.id, data.transcript);
            }
          }
        } catch (error) {
          console.error("Failed to retry transcription for clip:", c.clip.id, error);
        }
      }
    } finally {
      setIsRetrying(false);
    }
  };

  const editorOptions =
    useMemo<MonacoEditor.editor.IStandaloneEditorConstructionOptions>(
      () => ({
        minimap: { enabled: false },
        fontSize: 16,
        lineHeight: 28,
        padding: { top: 16, bottom: 16 },
        wordWrap: "on",
        lineNumbers: (lineNumber) => `Scene ${lineNumber}`,
        glyphMargin: false,
        folding: false,
        lineDecorationsWidth: 24,
        lineNumbersMinChars: 12,
        renderLineHighlight: "none",
        scrollBeyondLastLine: false,
        automaticLayout: true,
        cursorBlinking: "smooth",
        cursorSmoothCaretAnimation: "on",
        smoothScrolling: true,
        tabSize: 2,
        occurrencesHighlight: "off",
        selectionHighlight: false,
        overviewRulerLanes: 0,
        overviewRulerBorder: false,
        hideCursorInOverviewRuler: true,
        scrollbar: {
          vertical: "auto",
          verticalScrollbarSize: 8,
        },
      }),
      []
    );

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
    <div className="h-full flex flex-col relative">
      {/* Editor */}
      <div className="flex-1 relative min-h-0 pb-20" ref={containerRef}>
        <Editor
          height="100%"
          defaultLanguage="plaintext"
          value={editedTranscript}
          onMount={handleEditorDidMount}
          options={editorOptions}
        />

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
        {/* Inline B-Roll Gallery - positioned above the input */}
        {showBrollGallery && brollInsertPosition && (
          <div className="mb-2 rounded-2xl border border-border/50 bg-card/95 backdrop-blur-md shadow-xl p-4 animate-[slideUp_0.2s_ease-out] max-h-[60vh] overflow-hidden">
            <InlineBrollGallery
              initialQuery={brollSearchQuery}
              insertPosition={brollInsertPosition}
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
                  : "bg-destructive/10 border-destructive/20"
              )}
            >
              <Film
                className={cn(
                  "h-4 w-4",
                  brollResultMessage.success ? "text-green-500" : "text-destructive"
                )}
              />
              <span
                className={cn(
                  "text-sm flex-1",
                  brollResultMessage.success ? "text-green-500" : "text-destructive"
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
        {!showBrollGallery && (isStreaming || streamContent || aiError) && (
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
                selectedText && "rounded-2xl pt-3"
              )}
            >
                {selectedText && (
                  <div className="flex items-start gap-2 bg-muted/50 rounded-sm px-2 py-1.5 text-xs text-muted-foreground relative group">
                    <div className="w-0.5 self-stretch bg-primary/50 rounded-full shrink-0 min-h-[12px]" />
                    <span className="italic line-clamp-2 break-words flex-1 pr-6">
                      &ldquo;{selectedText}&rdquo;
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="absolute right-1 top-1 h-5 w-5 hover:bg-background/80 rounded-full opacity-70 group-hover:opacity-100 transition-opacity"
                      onClick={() => {
                        setSelectedText("");
                        setSelectionRange(null);
                        editorRef.current?.setSelection(
                          new monacoRef.current!.Range(0, 0, 0, 0)
                        );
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
                            : "hover:bg-muted"
                        )}
                        onMouseEnter={() => setSelectedAgentIndex(index)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          const atIndex = promptValue.lastIndexOf("@");
                          const newValue = promptValue.slice(0, atIndex) + agent.label + " ";
                          setPromptValue(newValue);
                          setShowAgentDropdown(false);
                          promptInputRef.current?.focus();
                        }}
                      >
                        <span className="font-medium text-primary">{agent.label}</span>
                        <span className="text-muted-foreground">{agent.description}</span>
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
                      selectedText && "mt-0.5"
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
                        // Show dropdown if "@" is at the end or followed by partial agent name
                        if (textAfterAt === "" || AGENTS.some(a => a.id.toLowerCase().startsWith(textAfterAt.toLowerCase()))) {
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
                          setSelectedAgentIndex((prev) => (prev + 1) % AGENTS.length);
                        } else if (e.key === "ArrowUp") {
                          e.preventDefault();
                          setSelectedAgentIndex((prev) => (prev - 1 + AGENTS.length) % AGENTS.length);
                        } else if (e.key === "Enter" || e.key === "Tab") {
                          e.preventDefault();
                          const agent = AGENTS[selectedAgentIndex];
                          const atIndex = promptValue.lastIndexOf("@");
                          const newValue = promptValue.slice(0, atIndex) + agent.label + " ";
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
                      // Delay hiding to allow click on dropdown items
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
        .scene-gutter-bar {
          margin-left: 12px;
          border-left: 2px solid rgba(255, 255, 255, 0.1);
          height: 80% !important;
          top: 10% !important;
        }
        .monaco-editor .margin {
          background-color: transparent !important;
        }
        .monaco-editor .margin-view-overlays .line-numbers {
          color: #a1a1aa !important;
          text-align: left !important;
          padding-left: 16px !important;
          font-variant-numeric: tabular-nums;
        }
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
          from { opacity: 0; }
          to { opacity: 1; }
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
