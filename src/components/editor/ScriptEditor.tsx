'use client'

import { useCallback, useRef, useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useEditorStore } from '@/stores/editorStore'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Sparkles, Type, Film, Image, Wand2, FileText } from 'lucide-react'
import type * as MonacoEditor from 'monaco-editor'

// Dynamic import for Monaco to avoid SSR issues
const Editor = dynamic(() => import('@monaco-editor/react').then(mod => mod.default), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full">
      <div className="text-muted-foreground">Loading editor...</div>
    </div>
  ),
})

interface AgentOption {
  id: string
  label: string
  icon: React.ReactNode
  description: string
}

const AGENTS: AgentOption[] = [
  { id: 'caption', label: '@caption', icon: <Type className="h-4 w-4" />, description: 'Generate styled captions' },
  { id: 'broll', label: '@broll', icon: <Film className="h-4 w-4" />, description: 'Add B-roll footage' },
  { id: 'thumbnail', label: '@thumbnail', icon: <Image className="h-4 w-4" />, description: 'Generate thumbnail' },
  { id: 'transition', label: '@transition', icon: <Wand2 className="h-4 w-4" />, description: 'Add transitions' },
]

export function ScriptEditor() {
  const {
    clips,
    editedTranscript,
    setEditedTranscript,
    setPlayheadPosition,
    originalWords,
    playheadPosition,
  } = useEditorStore()

  const editorRef = useRef<MonacoEditor.editor.IStandaloneCodeEditor | null>(null)
  const monacoRef = useRef<typeof MonacoEditor | null>(null)
  const [showAgentMenu, setShowAgentMenu] = useState(false)
  const [cursorPosition, setCursorPosition] = useState<{ line: number; column: number } | null>(null)

  // Find current word based on playhead position
  const currentWordIndex = originalWords.findIndex(
    w => playheadPosition >= w.start_ms && playheadPosition < w.end_ms
  )

  // Handle editor mount
  const handleEditorDidMount = useCallback(
    (editor: MonacoEditor.editor.IStandaloneCodeEditor, monaco: typeof MonacoEditor) => {
      editorRef.current = editor
      monacoRef.current = monaco

      // Configure editor theme for dark mode
      monaco.editor.defineTheme('compile-dark', {
        base: 'vs-dark',
        inherit: true,
        rules: [
          { token: 'agent', foreground: '3b82f6', fontStyle: 'bold' },
          { token: 'clip-1', foreground: 'ef4444' },
          { token: 'clip-2', foreground: 'f97316' },
          { token: 'clip-3', foreground: 'eab308' },
          { token: 'clip-4', foreground: '22c55e' },
          { token: 'clip-5', foreground: '06b6d4' },
        ],
        colors: {
          'editor.background': '#0a0a0a',
          'editor.foreground': '#fafafa',
          'editor.lineHighlightBackground': '#1a1a1a',
          'editor.selectionBackground': '#3b82f640',
        },
      })

      monaco.editor.setTheme('compile-dark')

      // Add completion provider for @agents
      monaco.languages.registerCompletionItemProvider('plaintext', {
        triggerCharacters: ['@'],
        provideCompletionItems: (model, position) => {
          const word = model.getWordUntilPosition(position)
          const range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn - 1,
            endColumn: word.endColumn,
          }

          const suggestions = AGENTS.map(agent => ({
            label: agent.label,
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: `${agent.label} `,
            range,
            detail: agent.description,
          }))

          return { suggestions }
        },
      })

      // Handle cursor position changes
      editor.onDidChangeCursorPosition((e) => {
        setCursorPosition({
          line: e.position.lineNumber,
          column: e.position.column,
        })

        // Map cursor position to video timestamp
        const textBeforeCursor = model?.getValueInRange({
          startLineNumber: 1,
          startColumn: 1,
          endLineNumber: e.position.lineNumber,
          endColumn: e.position.column,
        })

        if (textBeforeCursor) {
          const wordCount = textBeforeCursor.trim().split(/\s+/).filter(Boolean).length
          if (wordCount > 0 && wordCount <= originalWords.length) {
            const word = originalWords[wordCount - 1]
            if (word) {
              setPlayheadPosition(word.start_ms)
            }
          }
        }
      })

      const model = editor.getModel()
      if (model) {
        // Listen for changes
        model.onDidChangeContent(() => {
          const newValue = model.getValue()
          setEditedTranscript(newValue)
        })
      }
    },
    [originalWords, setPlayheadPosition, setEditedTranscript]
  )

  // Sync external playhead changes to editor
  useEffect(() => {
    if (!editorRef.current || !monacoRef.current) return

    const editor = editorRef.current
    const monaco = monacoRef.current

    // Find word at current playhead position
    const wordIndex = originalWords.findIndex(
      w => playheadPosition >= w.start_ms && playheadPosition < w.end_ms
    )

    if (wordIndex >= 0) {
      // Calculate text position from word index
      const text = editedTranscript
      const words = text.split(/\s+/)
      let charPosition = 0

      for (let i = 0; i < wordIndex && i < words.length; i++) {
        charPosition += words[i].length + 1 // +1 for space
      }

      const model = editor.getModel()
      if (model) {
        const position = model.getPositionAt(charPosition)

        // Clear existing decorations and add new highlight
        const decorations = editor.createDecorationsCollection([
          {
            range: new monaco.Range(
              position.lineNumber,
              position.column,
              position.lineNumber,
              position.column + (words[wordIndex]?.length || 0)
            ),
            options: {
              className: 'current-word-highlight',
              inlineClassName: 'current-word-inline',
            },
          },
        ])

        // Clear after short delay
        setTimeout(() => decorations.clear(), 100)
      }
    }
  }, [playheadPosition, originalWords, editedTranscript])

  const handleAgentClick = (agentId: string) => {
    if (!editorRef.current) return

    const editor = editorRef.current
    const selection = editor.getSelection()

    if (selection) {
      const model = editor.getModel()
      if (model) {
        const selectedText = model.getValueInRange(selection)
        const agentCommand = `@${agentId} ${selectedText}`

        // Replace selection with agent command
        editor.executeEdits('agent-insert', [
          {
            range: selection,
            text: agentCommand,
          },
        ])
      }
    } else {
      // Insert at cursor
      editor.trigger('keyboard', 'type', { text: `@${agentId} ` })
    }

    setShowAgentMenu(false)
  }

  const hasTranscript = clips.some(c => c.transcript !== null)

  if (!hasTranscript) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center p-8">
        <FileText className="h-16 w-16 text-muted-foreground mb-4 opacity-50" />
        <h3 className="text-lg font-semibold mb-2">No transcript yet</h3>
        <p className="text-muted-foreground text-sm max-w-md">
          Upload video clips in the Media Browser to generate transcripts.
          Once transcribed, you can edit the text here to modify your video.
        </p>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-4 py-2 border-b">
        <DropdownMenu open={showAgentMenu} onOpenChange={setShowAgentMenu}>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-2">
              <Sparkles className="h-4 w-4" />
              AI Agents
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {AGENTS.map((agent) => (
              <DropdownMenuItem
                key={agent.id}
                onClick={() => handleAgentClick(agent.id)}
                className="gap-2"
              >
                {agent.icon}
                <span className="font-mono text-sm">{agent.label}</span>
                <span className="text-muted-foreground text-xs ml-2">
                  {agent.description}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="flex-1" />

        {/* Clip legend */}
        <div className="flex items-center gap-2">
          {clips.map((clipData, index) => (
            <Badge
              key={clipData.clip.id}
              variant="outline"
              className="text-xs"
              style={{ borderColor: clipData.color, color: clipData.color }}
            >
              Clip {index + 1}
            </Badge>
          ))}
        </div>
      </div>

      {/* Editor */}
      <div className="flex-1 relative">
        <Editor
          height="100%"
          defaultLanguage="plaintext"
          value={editedTranscript}
          onMount={handleEditorDidMount}
          options={{
            minimap: { enabled: false },
            fontSize: 16,
            lineHeight: 28,
            padding: { top: 16, bottom: 16 },
            wordWrap: 'on',
            lineNumbers: 'off',
            glyphMargin: false,
            folding: false,
            lineDecorationsWidth: 0,
            lineNumbersMinChars: 0,
            renderLineHighlight: 'none',
            scrollBeyondLastLine: false,
            automaticLayout: true,
            cursorBlinking: 'smooth',
            cursorSmoothCaretAnimation: 'on',
            smoothScrolling: true,
            tabSize: 2,
          }}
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

      <style jsx global>{`
        .current-word-highlight {
          background-color: rgba(59, 130, 246, 0.3);
          border-radius: 2px;
        }
        .current-word-inline {
          font-weight: bold;
        }
      `}</style>
    </div>
  )
}
