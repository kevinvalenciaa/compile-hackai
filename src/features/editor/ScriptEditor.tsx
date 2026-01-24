"use client";

import { useCallback, useRef, useEffect, useState, useMemo } from "react";
import dynamic from "next/dynamic";
import { useEditorStore } from "@/shared/stores/editorStore";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import {
  Sparkles,
  Type,
  Film,
  Image,
  Wand2,
  FileText,
  Send,
  Loader2,
} from "lucide-react";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";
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
  },
);

interface AgentOption {
  id: string;
  label: string;
  icon: React.ReactNode;
  description: string;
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
    editedTranscript,
    setEditedTranscript,
    setPlayheadPosition,
    originalWords,
    playheadPosition,
  } = useEditorStore();

  const editorRef = useRef<MonacoEditor.editor.IStandaloneCodeEditor | null>(
    null,
  );
  const monacoRef = useRef<typeof MonacoEditor | null>(null);
  const completionProviderRef = useRef<MonacoEditor.IDisposable | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectionTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const sceneDecorationsCollection =
    useRef<MonacoEditor.editor.IEditorDecorationsCollection | null>(null);
  const [showAgentMenu, setShowAgentMenu] = useState(false);
  const [cursorPosition, setCursorPosition] = useState<{
    line: number;
    column: number;
  } | null>(null);
  const [selectedText, setSelectedText] = useState("");
  const [promptValue, setPromptValue] = useState("");

  // Find current word based on playhead position
  const currentWordIndex = originalWords.findIndex(
    (w) => playheadPosition >= w.start_ms && playheadPosition < w.end_ms,
  );

  // Cleanup completion provider on unmount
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

  // Handle editor mount
  const handleEditorDidMount = useCallback(
    (
      editor: MonacoEditor.editor.IStandaloneCodeEditor,
      monaco: typeof MonacoEditor,
    ) => {
      editorRef.current = editor;
      monacoRef.current = monaco;

      // Configure editor theme for dark mode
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

      // Dispose existing completion provider before registering a new one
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
        setCursorPosition({
          line: e.position.lineNumber,
          column: e.position.column,
        });

        // Map cursor position to video timestamp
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

      // Handle selection changes for context
      editor.onDidChangeCursorSelection((e) => {
        if (selectionTimeoutRef.current) {
          clearTimeout(selectionTimeoutRef.current);
        }

        selectionTimeoutRef.current = setTimeout(() => {
          const selections = editor.getSelections();
          const model = editor.getModel();

          if (model && selections) {
            const texts = selections
              .map((s) => model.getValueInRange(s).trim())
              .filter((t) => t.length > 0);
            setSelectedText(texts.join(" ... "));
          }
        }, 200); // 200ms debounce
      });

      const model = editor.getModel();
      if (model) {
        // Listen for changes
        model.onDidChangeContent(() => {
          const newValue = model.getValue();
          setEditedTranscript(newValue);
        });
      }
    },
    [originalWords, setPlayheadPosition, setEditedTranscript],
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

  const handlePromptSubmit = useCallback(() => {
    if (!editorRef.current || !promptValue.trim()) return;

    const editor = editorRef.current;
    const selections = editor.getSelections();
    const prompt = promptValue.trim();
    const model = editor.getModel();

    if (model && selections) {
      const textSelections = selections.filter((s) => !s.isEmpty());

      if (textSelections.length > 0) {
        // Handle multiple selections
        const edits = textSelections.map((selection) => {
          const text = model.getValueInRange(selection).trim();
          const command = `@edit[${prompt}] ${text}`;
          return {
            range: selection,
            text: command,
          };
        });

        editor.executeEdits("prompt-insert", edits);
      } else {
        // Insert at cursor position if no selection
        const position = editor.getPosition();
        if (position) {
          const command = `@edit[${prompt}] `;
          editor.executeEdits("prompt-insert", [
            {
              range: new monacoRef.current!.Range(
                position.lineNumber,
                position.column,
                position.lineNumber,
                position.column,
              ),
              text: command,
            },
          ]);
        }
      }
    }

    setPromptValue("");
    setSelectedText("");
    // Clear selection in editor
    editor.setSelection(new monacoRef.current!.Range(0, 0, 0, 0));
  }, [promptValue]);

  const handleAgentClick = (agentId: string) => {
    if (!editorRef.current) return;

    const editor = editorRef.current;
    const selection = editor.getSelection();

    if (selection) {
      const model = editor.getModel();
      if (model) {
        const selectedText = model.getValueInRange(selection);
        const agentCommand = `@${agentId} ${selectedText}`;

        // Replace selection with agent command
        editor.executeEdits("agent-insert", [
          {
            range: selection,
            text: agentCommand,
          },
        ]);
      }
    } else {
      // Insert at cursor
      editor.trigger("keyboard", "type", { text: `@${agentId} ` });
    }

    setShowAgentMenu(false);
  };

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
        renderLineHighlight: "line",
        scrollBeyondLastLine: false,
        automaticLayout: true,
        cursorBlinking: "smooth",
        cursorSmoothCaretAnimation: "on",
        smoothScrolling: true,
        tabSize: 2,
      }),
      [],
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
      <div className="p-4 border-t bg-card">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <div
              className={cn(
                "flex flex-col gap-1 rounded-md border border-input bg-transparent px-3 py-2 shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px]",
                selectedText && "pt-2",
              )}
            >
              {selectedText && (
                <div className="flex items-start gap-2 bg-muted/50 rounded-sm px-2 py-1.5 text-xs text-muted-foreground relative group">
                  <div className="w-0.5 self-stretch bg-primary/50 rounded-full shrink-0 min-h-[12px]" />
                  <span className="italic line-clamp-3 break-words flex-1 pr-6">
                    "{selectedText}"
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute right-1 top-1 h-5 w-5 hover:bg-background/80 rounded-full opacity-70 group-hover:opacity-100 transition-opacity"
                    onClick={() => {
                      setSelectedText("");
                      editorRef.current?.setSelection(
                        new monacoRef.current!.Range(0, 0, 0, 0),
                      );
                    }}
                  >
                    <div className="h-3 w-3 i-lucide-x text-muted-foreground" />
                    <span className="sr-only">Clear selection</span>
                  </Button>
                </div>
              )}
              <div className="flex items-center gap-2">
                <Sparkles
                  className={cn(
                    "h-4 w-4 text-muted-foreground shrink-0",
                    selectedText && "mt-0.5",
                  )}
                />
                <input
                  placeholder={
                    selectedText
                      ? "Ask AI to edit this selection..."
                      : "Ask AI to generate or edit..."
                  }
                  value={promptValue}
                  onChange={(e) => setPromptValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handlePromptSubmit();
                    }
                  }}
                  className="flex-1 bg-transparent border-0 p-0 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-0 h-9"
                />
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 shrink-0 -mr-1"
                  disabled={!promptValue.trim()}
                  onClick={handlePromptSubmit}
                >
                  <Send className="h-3.5 w-3.5 text-primary" />
                </Button>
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
        /* Custom gutter styling */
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
          color: #a1a1aa !important; /* zinc-400 */
          text-align: left !important;
          padding-left: 16px !important;
          font-variant-numeric: tabular-nums;
        }
      `}</style>
    </div>
  );
}
