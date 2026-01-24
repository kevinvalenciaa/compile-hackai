"use client";

import { useCallback, useRef, useEffect, useState, useMemo } from "react";
import dynamic from "next/dynamic";
import { useEditorStore } from "@/shared/stores/editorStore";
import { useAIChatStore } from "@/shared/stores/aiChatStore";
import { StreamingResponse } from "./StreamingResponse";
import { InlineBrollGallery } from "./InlineBrollGallery";
import { Button } from "@/shared/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import {
  Sparkles,
  Type,
  Film,
  Image,
  Wand2,
  FileText,
  Send,
  Loader2,
  X,
  StopCircle,
} from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { toast } from "sonner";
import type * as MonacoEditor from "monaco-editor";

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

interface AgentOption {
  id: string;
  label: string;
  icon: React.ReactNode;
  description: string;
  shortcut?: string;
}

const AGENTS: AgentOption[] = [
  {
    id: "caption",
    label: "@caption",
    icon: <Type className="h-4 w-4" />,
    description: "Generate styled captions",
  },
  {
    id: "broll",
    label: "@broll",
    icon: <Film className="h-4 w-4" />,
    description: "Add B-roll footage",
    shortcut: "⌘B",
  },
  {
    id: "thumbnail",
    label: "@thumbnail",
    icon: <Image className="h-4 w-4" />,
    description: "Generate thumbnail",
  },
  {
    id: "transition",
    label: "@transition",
    icon: <Wand2 className="h-4 w-4" />,
    description: "Add transitions",
  },
];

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

  // Find current word based on playhead position
  const currentWordIndex = originalWords.findIndex(
    (w) => playheadPosition >= w.start_ms && playheadPosition < w.end_ms
  );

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
      if (!query.trim()) {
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
          "editor.background": "#0a0a0a",
          "editor.foreground": "#fafafa",
          "editor.lineHighlightBackground": "#1a1a1a",
          "editor.selectionBackground": "#3b82f640",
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

  // Sync playhead to editor
  useEffect(() => {
    if (!editorRef.current || !monacoRef.current) return;

    const editor = editorRef.current;
    const monaco = monacoRef.current;

    const wordIndex = originalWords.findIndex(
      (w) => playheadPosition >= w.start_ms && playheadPosition < w.end_ms
    );

    if (wordIndex >= 0) {
      const text = editedTranscript;
      const words = text.split(/\s+/);
      let charPosition = 0;

      for (let i = 0; i < wordIndex && i < words.length; i++) {
        charPosition += words[i].length + 1;
      }

      const model = editor.getModel();
      if (model) {
        const position = model.getPositionAt(charPosition);
        const decorations = editor.createDecorationsCollection([
          {
            range: new monaco.Range(
              position.lineNumber,
              position.column,
              position.lineNumber,
              position.column + (words[wordIndex]?.length || 0)
            ),
            options: {
              className: "current-word-highlight",
              inlineClassName: "current-word-inline",
            },
          },
        ]);

        setTimeout(() => decorations.clear(), 100);
      }
    }
  }, [playheadPosition, originalWords, editedTranscript]);

  // Handle streaming chat
  const handleStreamingChat = useCallback(
    async (prompt: string) => {
      if (!project?.id) {
        toast.error("No project loaded");
        return;
      }

      setStreaming(true);
      clearError();
      resetStream();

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
            if (data.agentType === "broll") {
              // Always use selected text as the search query
              handleBrollTrigger(selectedText);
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
      setAgentExecuting,
    ]
  );

  // Handle prompt submit
  const handlePromptSubmit = useCallback(() => {
    if (!promptValue.trim()) return;

    const prompt = promptValue.trim();
    setPromptValue("");

    // Check for direct agent commands
    const agentMatch = prompt.match(/^@(broll|caption|thumbnail|transition)\s*(.*)?$/i);
    if (agentMatch) {
      const [, agentType] = agentMatch;
      if (agentType.toLowerCase() === "broll") {
        // Always use the selected text as the search query for @broll
        handleBrollTrigger(selectedText);
        return;
      }
    }

    // Otherwise, use streaming chat
    handleStreamingChat(prompt);
  }, [promptValue, selectedText, handleBrollTrigger, handleStreamingChat]);

  // Handle agent chip click
  const handleAgentChipClick = useCallback(
    (agentId: string) => {
      if (agentId === "broll") {
        handleBrollTrigger(selectedText);
      } else {
        setPromptValue(`@${agentId} `);
        promptInputRef.current?.focus();
      }
    },
    [selectedText, handleBrollTrigger]
  );

  // Handle response accept
  const handleAcceptResponse = useCallback(
    (content: string) => {
      // Check if response contains agent commands
      const brollMatch = content.match(/@broll\s+([^\n]+)/i);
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
        renderLineHighlight: "line",
        scrollBeyondLastLine: false,
        automaticLayout: true,
        cursorBlinking: "smooth",
        cursorSmoothCaretAnimation: "on",
        smoothScrolling: true,
        tabSize: 2,
      }),
      []
    );

  if (!hasTranscript) {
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

  return (
    <div className="h-full flex flex-col">
      {/* Editor */}
      <div className="flex-1 relative min-h-0" ref={containerRef}>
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

        {/* Current word indicator */}
        {currentWordIndex >= 0 && (
          <div className="absolute bottom-4 right-4 bg-card border rounded-lg px-3 py-1.5 shadow-lg">
            <span className="text-xs text-muted-foreground">
              Word {currentWordIndex + 1} of {originalWords.length}
            </span>
          </div>
        )}
      </div>

      {/* AI Command Bar */}
      <div className="border-t bg-card">
        {/* Inline B-Roll Gallery */}
        {showBrollGallery && brollInsertPosition && (
          <div className="px-4 pt-3">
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
          <div className="px-4 pt-3">
            <div
              className={cn(
                "flex items-center gap-3 p-3 rounded-lg border",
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
          <div className="px-4 pt-3">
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

        <div className="p-4">
          {/* Agent Chips */}
          {selectedText && (
            <div className="flex items-center gap-2 mb-3">
              <span className="text-xs text-muted-foreground">Quick actions:</span>
              <TooltipProvider>
                {AGENTS.map((agent) => (
                  <Tooltip key={agent.id}>
                    <TooltipTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs gap-1.5"
                        onClick={() => handleAgentChipClick(agent.id)}
                      >
                        {agent.icon}
                        {agent.label}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>{agent.description}</p>
                      {agent.shortcut && (
                        <p className="text-xs text-muted-foreground mt-1">
                          {agent.shortcut}
                        </p>
                      )}
                    </TooltipContent>
                  </Tooltip>
                ))}
              </TooltipProvider>
            </div>
          )}

          {/* Input */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <div
                className={cn(
                  "flex flex-col gap-1 rounded-md border border-input bg-transparent px-3 py-2 shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px]",
                  selectedText && "pt-2"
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
                <div className="flex items-center gap-2">
                  <Sparkles
                    className={cn(
                      "h-4 w-4 text-muted-foreground shrink-0",
                      selectedText && "mt-0.5"
                    )}
                  />
                  <input
                    ref={promptInputRef}
                    placeholder={
                      selectedText
                        ? "Ask AI about this selection or type @broll, @caption..."
                        : "Ask AI to help edit your video (⌘K to focus)"
                    }
                    value={promptValue}
                    onChange={(e) => setPromptValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handlePromptSubmit();
                      }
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
      </div>

      <style jsx global>{`
        .current-word-highlight {
          background-color: rgba(59, 130, 246, 0.3);
          border-radius: 2px;
        }
        .current-word-inline {
          font-weight: bold;
        }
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
      `}</style>
    </div>
  );
}
