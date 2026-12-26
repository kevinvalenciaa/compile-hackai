"use client"

import { useState, useRef, useEffect, useCallback, useMemo } from "react"
import { useAIChatStore } from "@/shared/stores/aiChatStore"
import { useEditorStore } from "@/shared/stores/editorStore"
import { StreamingResponse } from "./StreamingResponse"
import { Button } from "@/shared/components/ui/button"
import { Input } from "@/shared/components/ui/input"
import { cn } from "@/shared/lib/utils"
import {
  Send,
  Sparkles,
  Image,
  Type,
  Wand2,
  Trash2,
  StopCircle,
  Zap,
  Clock,
  XCircle,
  Undo2,
  Play,
  AlertCircle,
} from "lucide-react"
import { toast } from "sonner"
import { buildVideoContext, formatTime } from "@/server/ai/videoContextBuilder"
import { resolveToolCall } from "@/server/ai/intentResolver"
import {
  describeAgentResult,
  describeCancelled,
  describeFailure,
  describeNotRun,
  describeProposal,
  describeResult,
  type EditSnapshot,
} from "@/server/ai/actionMessages"
import type { VideoContext, ActionPlan, DeleteContentInput } from "@/shared/types/ai"
import type { AgentType, EditorElement, TransitionType } from "@/shared/types"

const AGENT_CHIPS = [
  { id: "broll", label: "B-roll", icon: Image, command: "@broll" },
  { id: "caption", label: "Caption", icon: Type, command: "@caption" },
  { id: "transition", label: "Transition", icon: Wand2, command: "@transition" },
]

// Quick action suggestions for common tasks
const QUICK_ACTIONS = [
  { label: "Remove silences", prompt: "Remove all the silences at the beginning of clips" },
  { label: "Delete filler words", prompt: "Delete all the um's and uh's" },
  { label: "Add transitions", prompt: "Add a fade transition between all clips" },
]

function describeServiceError({ status, statusText }: Response): string {
  return `The AI service returned an error (${[status, statusText].filter(Boolean).join(" ")}).`
}

/**
 * Read the edit as it is right now, not as of the last render
 */
function takeEditSnapshot(): EditSnapshot {
  const { elements, clips, clipTransitions, getEditedDuration } = useEditorStore.getState()
  return { elements, clips, clipTransitions, editedDurationMs: getEditedDuration() }
}

/**
 * Resolve phrase text to actual element IDs by searching through word elements
 */
function resolvePhraseToElementIds(
  phrase: string,
  elements: EditorElement[]
): string[] {
  const normalizedPhrase = phrase.toLowerCase().trim()
  const phraseWords = normalizedPhrase.split(/\s+/)

  // Get all word elements sorted by start time
  const wordElements = elements
    .filter((el) => el.type === "word" && !el.isDeleted)
    .sort((a, b) => a.start_ms - b.start_ms)

  const matchedIds: string[] = []

  // Try to find exact phrase match (consecutive words)
  for (let i = 0; i <= wordElements.length - phraseWords.length; i++) {
    let matches = true
    for (let j = 0; j < phraseWords.length; j++) {
      if (wordElements[i + j].text.toLowerCase() !== phraseWords[j]) {
        matches = false
        break
      }
    }
    if (matches) {
      // Found a match - add all the word IDs
      for (let j = 0; j < phraseWords.length; j++) {
        matchedIds.push(wordElements[i + j].id)
      }
    }
  }

  // If no exact match found, try individual word matching
  if (matchedIds.length === 0 && phraseWords.length === 1) {
    for (const el of wordElements) {
      if (el.text.toLowerCase() === phraseWords[0]) {
        matchedIds.push(el.id)
      }
    }
  }

  return matchedIds
}

/**
 * Resolve time range to element IDs
 */
function resolveTimeRangeToElementIds(
  startMs: number,
  endMs: number,
  elements: EditorElement[]
): string[] {
  return elements
    .filter((el) => !el.isDeleted && el.start_ms >= startMs && el.end_ms <= endMs)
    .map((el) => el.id)
}

/**
 * Post-process action plan to resolve phrase/time references to actual element IDs
 */
function enhanceActionPlanWithElementIds(
  plan: ActionPlan,
  elements: EditorElement[]
): ActionPlan {
  // Check if this is a delete_content action that needs element resolution
  if (plan.toolName === "delete_content" && plan.affectedElementIds.length === 0) {
    const input = plan.toolInput as unknown as DeleteContentInput

    // Resolve phrase to element IDs
    if (input.target === "phrase" && input.phrase) {
      const elementIds = resolvePhraseToElementIds(input.phrase, elements)
      if (elementIds.length > 0) {
        const description = `Delete ${elementIds.length} occurrence(s) of "${input.phrase}"`
        return {
          ...plan,
          affectedElementIds: elementIds,
          previewDescription: description,
          steps: plan.steps.map((step) => ({
            ...step,
            description,
            params: { ...step.params, elementIds },
          })),
        }
      } else {
        // No matches found - update description to reflect this
        return {
          ...plan,
          previewDescription: `Could not find "${input.phrase}" in the transcript`,
          steps: [], // Clear steps so nothing executes
        }
      }
    }

    // Resolve time range to element IDs
    if (input.target === "time_range" && input.timeRange?.startMs !== undefined && input.timeRange?.endMs !== undefined) {
      const elementIds = resolveTimeRangeToElementIds(
        input.timeRange.startMs,
        input.timeRange.endMs,
        elements
      )
      if (elementIds.length > 0) {
        const description = `Delete ${elementIds.length} elements from ${formatTime(input.timeRange.startMs)} to ${formatTime(input.timeRange.endMs)}`
        return {
          ...plan,
          affectedElementIds: elementIds,
          previewDescription: description,
          steps: plan.steps.map((step) => ({
            ...step,
            description,
            params: { ...step.params, elementIds },
          })),
        }
      } else {
        return {
          ...plan,
          previewDescription: `No content found in the specified time range`,
          steps: [],
        }
      }
    }
  }

  return plan
}

export function AIChatPanel() {
  const {
    messages,
    isStreaming,
    streamContent,
    error,
    addMessage,
    updateLastMessage,
    setStreaming,
    appendStreamContent,
    resetStream,
    setError,
    setAbortController,
    abortStream,
    clearMessages,
    setAgentExecuting,
    // Orchestrator state
    useOrchestrator,
    videoContext,
    pendingAction,
    aiActionHistory,
    showActionPreview,
    setVideoContext,
    setPendingAction,
    updatePendingActionStatus,
    addActionToHistory,
    setShowActionPreview,
    confirmPendingAction,
    rejectPendingAction,
    // Selection-to-chat integration
    inputPrefill,
    clearInputPrefill,
  } = useAIChatStore()

  const {
    project,
    elements,
    clips,
    segments,
    playheadPosition,
    editHistory,
    markElementsDeleted,
    restoreElements,
    setClipTransition,
    trimClip,
    undo,
    currentSelection,
    setPendingBrollGallery,
  } = useEditorStore()

  const [inputValue, setInputValue] = useState("")
  const inputRef = useRef<HTMLInputElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // Build video context from editor state
  const currentVideoContext = useMemo((): VideoContext | null => {
    if (!project) return null

    const editorState = {
      project: { id: project.id, name: project.name },
      clips: clips.map((c) => ({
        clip: {
          id: c.clip.id,
          file_name: c.clip.file_name,
          duration_ms: c.clip.duration_ms,
        },
        elements: c.elements,
      })),
      elements,
      segments,
      playheadPosition,
      editHistory,
      selectionContext: currentSelection
        ? {
            text: currentSelection.text,
            startMs: currentSelection.startMs,
            endMs: currentSelection.endMs,
            elementIds: currentSelection.elementIds,
          }
        : null,
    }

    return buildVideoContext(editorState)
  }, [project, clips, elements, segments, playheadPosition, editHistory, currentSelection])

  // Update video context in store when it changes
  useEffect(() => {
    setVideoContext(currentVideoContext)
  }, [currentVideoContext, setVideoContext])

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, streamContent])

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  // Handle selection-to-chat prefill (ChatGPT-style agent invocation from selection toolbar)
  useEffect(() => {
    if (inputPrefill) {
      // Build the prefilled input with agent command
      const agentPrefix = inputPrefill.agent ? `@${inputPrefill.agent} ` : ""
      const prefillText = `${agentPrefix}${inputPrefill.text}`.trim()

      setInputValue(prefillText)
      clearInputPrefill()

      // Focus and select the input for easy editing
      setTimeout(() => {
        inputRef.current?.focus()
        inputRef.current?.select()
      }, 0)
    }
  }, [inputPrefill, clearInputPrefill])

  // Execute action when confirmed
  const executeAction = useCallback(
    async (plan: ActionPlan) => {
      updatePendingActionStatus("executing")
      const before = takeEditSnapshot()

      try {
        // Execute based on action type
        for (const step of plan.steps) {
          switch (step.type) {
            case "delete_elements": {
              const elementIds = step.params.elementIds as string[]
              if (elementIds && elementIds.length > 0) {
                markElementsDeleted(elementIds)
              }
              break
            }
            case "restore_elements": {
              const elementIds = step.params.elementIds as string[]
              if (elementIds && elementIds.length > 0) {
                restoreElements(elementIds)
              }
              break
            }
            case "add_transition": {
              const fromClipId = step.params.fromClipId as string
              const transitionType = step.params.transitionType as string
              const durationMs = (step.params.durationMs as number) || 500
              if (fromClipId) {
                setClipTransition(fromClipId, {
                  type: transitionType as TransitionType,
                  duration: durationMs,
                })
              }
              break
            }
            case "trim_clip": {
              const clipId = step.params.clipId as string
              const trimFrom = step.params.trimFrom as 'start' | 'end'
              const amountMs = step.params.amountMs as number

              // Find the clip to get its duration
              const clipData = clips.find(c => c.clip.id === clipId)
              if (clipData) {
                const clipDuration = clipData.clip.duration_ms || 0
                const newInMs = trimFrom === 'start' ? amountMs : 0
                const newOutMs = trimFrom === 'end' ? clipDuration - amountMs : clipDuration
                trimClip(clipId, newInMs, newOutMs)
              }
              break
            }
            case "undo": {
              undo()
              break
            }
            case "redo": {
              // redo() - if available
              break
            }
            // Other action types handled by legacy agents or UI
            default:
              break
          }
        }

        // Record success
        addActionToHistory({
          id: `history_${Date.now()}`,
          timestamp: Date.now(),
          plan,
          result: {
            planId: plan.id,
            success: true,
            description: plan.previewDescription,
            affectedElementIds: plan.affectedElementIds,
            canUndo: true,
          },
        })

        // Update message with result
        updateLastMessage({
          content: describeResult(plan, before, takeEditSnapshot()),
          status: "complete",
        })

        setPendingAction(null)
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Action failed"
        updateLastMessage({
          content: describeFailure(plan, before, errorMessage),
          status: "error",
        })
        toast.error(errorMessage)
        setPendingAction(null)
      }
    },
    [
      updatePendingActionStatus,
      markElementsDeleted,
      restoreElements,
      setClipTransition,
      trimClip,
      clips,
      undo,
      addActionToHistory,
      updateLastMessage,
      setPendingAction,
    ]
  )

  // Handle action confirmation
  const handleConfirmAction = useCallback(() => {
    if (!pendingAction) return
    confirmPendingAction()
    executeAction(pendingAction.plan)
  }, [pendingAction, confirmPendingAction, executeAction])

  // Handle action rejection
  const handleRejectAction = useCallback(() => {
    if (!pendingAction) return
    updateLastMessage({ content: describeCancelled(pendingAction.plan, takeEditSnapshot()) })
    rejectPendingAction()
    toast.info("Action cancelled")
  }, [pendingAction, updateLastMessage, rejectPendingAction])

  // Handle legacy agent commands
  const handleAgentCommand = useCallback(
    async (agentType: string, query: string) => {
      setAgentExecuting(true, agentType)
      try {
        // Build selection context for the agent
        const selection = currentSelection
          ? {
              text: currentSelection.text,
              startMs: currentSelection.startMs,
              endMs: currentSelection.endMs,
              elementIds: currentSelection.elementIds,
            }
          : null

        const response = await fetch(`/api/agents/${agentType}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId: project?.id,
            selection,
            params: {
              query: query || currentSelection?.text,
            },
          }),
        })

        if (!response.ok) {
          throw new Error(`Agent request failed: ${response.statusText}`)
        }

        const data = await response.json()
        if (!data.success) {
          throw new Error(data.error || "The command failed")
        }

        // Handle B-roll gallery action
        if (data.action === "open_gallery" && data.insertPosition) {
          setPendingBrollGallery({
            query: data.searchQuery || query || currentSelection?.text || "",
            startMs: data.insertPosition.startMs,
            endMs: data.insertPosition.endMs,
          })
        }
        updateLastMessage({
          content: describeAgentResult(
            agentType as AgentType,
            data.searchQuery || query,
            Boolean(currentSelection)
          ),
          status: "complete",
        })
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Agent execution failed"
        updateLastMessage({
          content: `I couldn't do that, so your edit is unchanged. ${errorMessage}`,
          status: "error",
        })
        toast.error(errorMessage)
      } finally {
        setAgentExecuting(false)
      }
    },
    [project?.id, currentSelection, setAgentExecuting, updateLastMessage, setPendingBrollGallery]
  )

  // Handle submit with orchestrator mode
  const handleSubmit = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault()

      const prompt = inputValue.trim()
      if (!prompt || isStreaming) return

      if (!project?.id) {
        toast.error("No project loaded")
        return
      }

      // Add user message
      addMessage({ role: "user", content: prompt, status: "complete" })
      setInputValue("")

      // Add pending assistant message
      addMessage({ role: "assistant", content: "", status: "pending" })

      // Create abort controller
      const controller = new AbortController()
      setAbortController(controller)

      try {
        setStreaming(true)
        resetStream()

        // Use orchestrator mode if enabled and we have video context
        if (useOrchestrator && currentVideoContext) {
          const response = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              prompt,
              projectId: project.id,
              useOrchestrator: true,
              videoContext: currentVideoContext,
            }),
            signal: controller.signal,
          })

          if (!response.ok) {
            throw new Error(describeServiceError(response))
          }

          const data = await response.json()

          // Handle different response types
          if (data.type === "tool_call") {
            // Resolve the tool call into an action plan
            let plan = resolveToolCall(
              data.toolName,
              data.toolInput,
              currentVideoContext
            )

            // Enhance plan with resolved element IDs (for phrase/time range deletions)
            plan = enhanceActionPlanWithElementIds(plan, elements)

            // Handle clarification requests
            if (data.toolName === "ask_clarification") {
              updateLastMessage({
                content: data.toolInput.question,
                status: "complete",
              })
              return
            }

            // Check if we have actionable steps
            if (plan.steps.length > 0 && plan.affectedElementIds.length > 0) {
              setPendingAction({
                plan,
                status: plan.requiresConfirmation ? "preview" : "pending",
                previewElements: plan.affectedElementIds,
              })

              // Auto-execute if no confirmation needed
              if (plan.requiresConfirmation) {
                updateLastMessage({
                  content: describeProposal(plan, takeEditSnapshot()),
                  status: "complete",
                })
              } else {
                await executeAction(plan)
              }
            } else {
              // No elements found or nothing to do
              updateLastMessage({
                content: describeNotRun(plan),
                status: "complete",
              })
            }
          } else if (data.type === "text") {
            // Regular text response
            updateLastMessage({
              content: data.content,
              status: "complete",
            })
          } else if (data.type === "agent_command") {
            // Legacy agent command
            updateLastMessage({
              content: `Executing @${data.agentType} agent...`,
              status: "streaming",
            })
            await handleAgentCommand(data.agentType, data.query)
          } else if (data.type === "error") {
            throw new Error(data.error)
          }
        } else {
          // Legacy streaming mode
          await handleLegacyStreaming(prompt, controller)
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          updateLastMessage({
            content: streamContent || "I stopped before making any changes.",
            status: "complete",
          })
        } else {
          const errorMessage =
            err instanceof Error ? err.message : "Something went wrong"
          setError(errorMessage)
          updateLastMessage({
            content: `I couldn't make that edit, so nothing changed. ${errorMessage}`,
            status: "error",
          })
        }
      } finally {
        setStreaming(false)
        setAbortController(null)
      }
    },
    [
      inputValue,
      isStreaming,
      project,
      useOrchestrator,
      currentVideoContext,
      addMessage,
      setAbortController,
      setStreaming,
      resetStream,
      updateLastMessage,
      setPendingAction,
      executeAction,
      handleAgentCommand,
      streamContent,
      setError,
    ]
  )

  // Legacy streaming handler
  const handleLegacyStreaming = async (
    prompt: string,
    controller: AbortController
  ) => {
    const transcriptContext = elements
      .filter((e) => e.type === "word" && !e.isDeleted)
      .slice(0, 50)
      .map((e) => e.text)
      .join(" ")

    const context = {
      projectName: project?.name,
      totalDuration: clips.reduce((sum, c) => sum + (c.clip.duration_ms || 0), 0),
      clipCount: clips.length,
      transcriptContext:
        transcriptContext.length > 200
          ? transcriptContext.slice(0, 200) + "..."
          : transcriptContext,
    }

    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        projectId: project?.id,
        context,
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new Error(describeServiceError(response))
    }

    const contentType = response.headers.get("content-type")

    if (contentType?.includes("application/json")) {
      const data = await response.json()
      if (data.type === "agent_command") {
        updateLastMessage({
          content: `Executing @${data.agentType} agent...`,
          status: "streaming",
        })
        await handleAgentCommand(data.agentType, data.query)
        return
      }
    }

    const reader = response.body?.getReader()
    if (!reader) throw new Error("No response body")

    const decoder = new TextDecoder()
    let fullContent = ""

    updateLastMessage({ status: "streaming" })

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      const chunk = decoder.decode(value, { stream: true })
      const lines = chunk.split("\n")

      for (const line of lines) {
        if (line.startsWith("data: ")) {
          try {
            const data = JSON.parse(line.slice(6))
            if (data.type === "content") {
              fullContent += data.text
              appendStreamContent(data.text)
              updateLastMessage({ content: fullContent })
            } else if (data.type === "done") {
              updateLastMessage({ status: "complete" })
            } else if (data.type === "error") {
              throw new Error(data.error)
            }
          } catch {
            // Skip invalid JSON lines
          }
        }
      }
    }

    // Check for agent commands in response
    const agentMatch = fullContent.match(
      /@(caption|broll|thumbnail|transition)(?:\s+(.+))?/i
    )
    if (agentMatch) {
      const agentType = agentMatch[1].toLowerCase()
      const agentQuery = agentMatch[2]?.trim() || ""
      await handleAgentCommand(agentType, agentQuery)
    }
  }

  const handleChipClick = (command: string) => {
    // Just add the command - selection context is passed implicitly
    setInputValue((prev) => {
      const trimmed = prev.trim()
      if (trimmed) {
        return `${trimmed} ${command} `
      }
      return `${command} `
    })
    inputRef.current?.focus()
  }

  const handleQuickAction = (prompt: string) => {
    setInputValue(prompt)
    inputRef.current?.focus()
  }

  const handleStop = () => {
    abortStream()
  }

  const handleUndoLastAction = () => {
    undo()
    toast.success("Undid last action")
  }

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <span className="font-medium text-sm">AI Assistant</span>
          {useOrchestrator && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary">
              <Zap className="h-2.5 w-2.5 inline mr-0.5" />
              Pro
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {aiActionHistory.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleUndoLastAction}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <Undo2 className="h-3 w-3 mr-1" />
              Undo
            </Button>
          )}
          {messages.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearMessages}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="h-3 w-3 mr-1" />
              Clear
            </Button>
          )}
        </div>
      </div>

      {/* Context bar */}
      {currentVideoContext && (
        <div className="px-4 py-2 text-[10px] text-muted-foreground bg-muted/30 border-b flex items-center gap-3">
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {formatTime(currentVideoContext.playhead.positionMs)}
          </span>
          <span>{currentVideoContext.clips.length} clips</span>
          <span>
            {currentVideoContext.silences.filter((s) => !s.isDeleted).length} silences
          </span>
          <span>
            {currentVideoContext.fillerWords.filter((f) => !f.isDeleted).length} filler words
          </span>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground">
            <Sparkles className="h-12 w-12 mb-4 opacity-20" />
            <p className="text-sm font-medium mb-2">Ask AI to help edit your video</p>
            <p className="text-xs max-w-[240px] mb-4">
              Try natural language commands like &quot;remove the silences&quot; or &quot;add a fade transition&quot;
            </p>

            {/* Quick actions */}
            <div className="flex flex-wrap gap-2 justify-center max-w-[280px]">
              {QUICK_ACTIONS.map((action) => (
                <button
                  key={action.label}
                  onClick={() => handleQuickAction(action.prompt)}
                  className="text-[10px] px-2 py-1 rounded bg-muted hover:bg-muted/80 transition-colors"
                >
                  {action.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={cn(
                "flex",
                msg.role === "user" ? "justify-end" : "justify-start"
              )}
            >
              {msg.role === "user" ? (
                <div className="max-w-[85%] px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm">
                  {msg.content}
                </div>
              ) : (
                <div className="max-w-[85%] w-full">
                  <StreamingResponse
                    content={msg.content}
                    isStreaming={msg.status === "streaming" || msg.status === "pending"}
                    error={msg.status === "error" ? msg.content : null}
                  />

                  {/* Action card */}
                  {pendingAction &&
                    pendingAction.status === "preview" &&
                    msg.id === messages[messages.length - 1]?.id && (
                      <div className="mt-3 p-3 rounded-lg bg-primary/5 border border-primary/20">
                        <div className="flex items-start gap-2 mb-2">
                          <AlertCircle className="h-4 w-4 text-primary mt-0.5" />
                          <div>
                            <p className="text-xs font-medium text-primary">
                              Confirm action
                            </p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {pendingAction.plan.previewDescription}
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            onClick={handleConfirmAction}
                            className="h-7 text-xs"
                          >
                            <Play className="h-3 w-3 mr-1" />
                            Apply
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={handleRejectAction}
                            className="h-7 text-xs"
                          >
                            <XCircle className="h-3 w-3 mr-1" />
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                </div>
              )}
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Selection context indicator */}
      {currentSelection && (
        <div className="px-4 pb-2">
          <div className="text-[10px] text-muted-foreground bg-muted/50 rounded-md px-2 py-1.5 border border-border/50">
            <span className="font-medium text-foreground/70">Selected:</span>{" "}
            <span className="text-foreground/90">
              &quot;{currentSelection.text.length > 50
                ? currentSelection.text.slice(0, 50) + "..."
                : currentSelection.text}&quot;
            </span>
            <span className="ml-2 text-muted-foreground">
              ({formatTime(currentSelection.startMs)} - {formatTime(currentSelection.endMs)})
            </span>
          </div>
        </div>
      )}

      {/* Agent chips */}
      <div className="px-4 pb-2">
        <div className="flex gap-2 flex-wrap">
          {AGENT_CHIPS.map((chip) => (
            <button
              key={chip.id}
              onClick={() => handleChipClick(chip.command)}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-full transition-colors ${
                currentSelection
                  ? "bg-primary/10 hover:bg-primary/20 text-primary border border-primary/20"
                  : "bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground"
              }`}
            >
              <chip.icon className="h-3 w-3" />
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="p-4 pt-2 border-t">
        <div className="flex gap-2">
          <Input
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Remove the silences, add captions..."
            className="flex-1"
            disabled={isStreaming}
          />
          {isStreaming ? (
            <Button
              type="button"
              variant="destructive"
              size="icon"
              onClick={handleStop}
            >
              <StopCircle className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              disabled={!inputValue.trim()}
            >
              <Send className="h-4 w-4" />
            </Button>
          )}
        </div>
      </form>
    </div>
  )
}
