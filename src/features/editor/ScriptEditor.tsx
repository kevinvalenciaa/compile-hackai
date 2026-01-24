'use client'

import { useCallback, useRef, useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useEditorStore } from '@/shared/stores/editorStore'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { ScrollArea } from '@/shared/components/ui/scroll-area'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'
import { Sparkles, Type, Film, Image, Wand2, FileText, Send } from 'lucide-react'
import { Input } from '@/shared/components/ui/input'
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
  const completionProviderRef = useRef<MonacoEditor.IDisposable | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [showAgentMenu, setShowAgentMenu] = useState(false)
  const [cursorPosition, setCursorPosition] = useState<{ line: number; column: number } | null>(null)
  const [selectionPopup, setSelectionPopup] = useState<{
    show: boolean
    x: number
    y: number
    selectedText: string
  }>({ show: false, x: 0, y: 0, selectedText: '' })
  const [promptValue, setPromptValue] = useState('')

  // Find current word based on playhead position
  const currentWordIndex = originalWords.findIndex(
    w => playheadPosition >= w.start_ms && playheadPosition < w.end_ms
  )

  // Cleanup completion provider on unmount
  useEffect(() => {
    return () => {
      if (completionProviderRef.current) {
        completionProviderRef.current.dispose()
        completionProviderRef.current = null
      }
    }
  }, [])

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

      // Dispose existing completion provider before registering a new one
      if (completionProviderRef.current) {
        completionProviderRef.current.dispose()
      }

      // Add completion provider for @agents
      completionProviderRef.current = monaco.languages.registerCompletionItemProvider('plaintext', {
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

      // Handle selection changes for popup
      editor.onDidChangeCursorSelection((e) => {
        const selection = e.selection
        const model = editor.getModel()

        if (model && !selection.isEmpty()) {
          const selectedText = model.getValueInRange(selection)

          if (selectedText.trim().length > 0) {
            // Get the position of the selection start
            const startPosition = selection.getStartPosition()
            const coords = editor.getScrolledVisiblePosition(startPosition)

            if (coords && containerRef.current) {
              const containerRect = containerRef.current.getBoundingClientRect()
              const editorDomNode = editor.getDomNode()
              const editorRect = editorDomNode?.getBoundingClientRect()

              if (editorRect) {
                setSelectionPopup({
                  show: true,
                  x: coords.left + (editorRect.left - containerRect.left),
                  y: coords.top + (editorRect.top - containerRect.top) - 8,
                  selectedText: selectedText.trim(),
                })
                setPromptValue('')
              }
            }
          }
        } else {
          // Delay hiding to allow clicking on the popup
          setTimeout(() => {
            const activeElement = document.activeElement
            const popupElement = document.getElementById('selection-popup')
            if (!popupElement?.contains(activeElement)) {
              setSelectionPopup(prev => ({ ...prev, show: false }))
            }
          }, 150)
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

  const handlePromptSubmit = useCallback((prompt: string) => {
    if (!editorRef.current || !selectionPopup.selectedText) return

    const editor = editorRef.current
    const selection = editor.getSelection()

    if (selection && prompt.trim()) {
      const model = editor.getModel()
      if (model) {
        // Insert the prompt as an agent command with the selected text
        const command = `@edit[${prompt.trim()}] ${selectionPopup.selectedText}`

        editor.executeEdits('prompt-insert', [
          {
            range: selection,
            text: command,
          },
        ])
      }
    }

    setSelectionPopup(prev => ({ ...prev, show: false }))
    setPromptValue('')
  }, [selectionPopup.selectedText])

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
      {/* Editor */}
      <div className="flex-1 relative" ref={containerRef}>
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
            lineNumbers: (lineNumber) => `Clip ${lineNumber}`,
            glyphMargin: false,
            folding: false,
            lineDecorationsWidth: 10,
            lineNumbersMinChars: 9,
            renderLineHighlight: 'line',
            scrollBeyondLastLine: false,
            automaticLayout: true,
            cursorBlinking: 'smooth',
            cursorSmoothCaretAnimation: 'on',
            smoothScrolling: true,
            tabSize: 2,
          }}
        />

        {/* Selection prompt popup */}
        {selectionPopup.show && (
          <div
            id="selection-popup"
            className="absolute z-50 transform -translate-y-full"
            style={{
              left: selectionPopup.x,
              top: selectionPopup.y,
            }}
          >
            <div className="bg-popover border rounded-lg shadow-lg p-1.5 min-w-[280px]">
              <div className="flex items-center gap-1.5">
                <Input
                  autoFocus
                  placeholder="Ask AI to edit..."
                  value={promptValue}
                  onChange={(e) => setPromptValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && promptValue.trim()) {
                      handlePromptSubmit(promptValue)
                    }
                    if (e.key === 'Escape') {
                      setSelectionPopup(prev => ({ ...prev, show: false }))
                    }
                  }}
                  className="h-8 text-sm"
                />
                <Button
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  disabled={!promptValue.trim()}
                  onClick={() => handlePromptSubmit(promptValue)}
                >
                  <Send className="h-3.5 w-3.5" />
                </Button>
              </div>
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
