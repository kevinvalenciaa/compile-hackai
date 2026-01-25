"use client"

import { useState, useRef, useEffect, useCallback } from "react"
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
} from "lucide-react"
import { toast } from "sonner"

const AGENT_CHIPS = [
  { id: "broll", label: "B-roll", icon: Image, command: "@broll" },
  { id: "caption", label: "Caption", icon: Type, command: "@caption" },
  { id: "transition", label: "Transition", icon: Wand2, command: "@transition" },
]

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
  } = useAIChatStore()

  const { project, elements, clips } = useEditorStore()

  const [inputValue, setInputValue] = useState("")
  const inputRef = useRef<HTMLInputElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, streamContent])

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const handleAgentCommand = useCallback(
    async (agentType: string, query: string) => {
      setAgentExecuting(true, agentType)
      try {
        const response = await fetch(`/api/agents/${agentType}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query,
            projectId: project?.id,
          }),
        })

        if (!response.ok) {
          throw new Error(`Agent request failed: ${response.statusText}`)
        }

        const data = await response.json()

        // Update the last message with agent results
        updateLastMessage({
          content: `${agentType.charAt(0).toUpperCase() + agentType.slice(1)} agent completed: ${data.message || "Action executed successfully"}`,
          status: "complete",
        })

        toast.success(`${agentType} agent completed`)
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Agent execution failed"
        updateLastMessage({
          content: `Error: ${errorMessage}`,
          status: "error",
        })
        toast.error(errorMessage)
      } finally {
        setAgentExecuting(false)
      }
    },
    [project?.id, setAgentExecuting, updateLastMessage]
  )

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

      // Build context
      const transcriptContext = elements
        .filter((e) => e.type === "word" && !e.isDeleted)
        .slice(0, 50)
        .map((e) => e.text)
        .join(" ")

      const context = {
        projectName: project.name,
        totalDuration: clips.reduce(
          (sum, c) => sum + (c.clip.duration_ms || 0),
          0
        ),
        clipCount: clips.length,
        transcriptContext:
          transcriptContext.length > 200
            ? transcriptContext.slice(0, 200) + "..."
            : transcriptContext,
      }

      // Create abort controller
      const controller = new AbortController()
      setAbortController(controller)

      try {
        setStreaming(true)
        resetStream()

        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt,
            projectId: project.id,
            context,
          }),
          signal: controller.signal,
        })

        if (!response.ok) {
          throw new Error(`Chat request failed: ${response.statusText}`)
        }

        const contentType = response.headers.get("content-type")

        // Check if it's an agent command response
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

        // Handle streaming response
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
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          updateLastMessage({
            content: streamContent || "Request cancelled",
            status: "complete",
          })
        } else {
          const errorMessage =
            err instanceof Error ? err.message : "Something went wrong"
          setError(errorMessage)
          updateLastMessage({
            content: `Error: ${errorMessage}`,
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
      elements,
      clips,
      addMessage,
      setStreaming,
      resetStream,
      setAbortController,
      appendStreamContent,
      updateLastMessage,
      setError,
      handleAgentCommand,
      streamContent,
    ]
  )

  const handleChipClick = (command: string) => {
    setInputValue((prev) => {
      const trimmed = prev.trim()
      if (trimmed) {
        return `${trimmed} ${command} `
      }
      return `${command} `
    })
    inputRef.current?.focus()
  }

  const handleStop = () => {
    abortStream()
  }

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <span className="font-medium text-sm">AI Assistant</span>
        </div>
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

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground">
            <Sparkles className="h-12 w-12 mb-4 opacity-20" />
            <p className="text-sm font-medium mb-2">Ask AI to help edit your video</p>
            <p className="text-xs max-w-[240px]">
              Use @broll, @caption, or @transition to trigger specific agents, or
              ask anything about your project.
            </p>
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
                </div>
              )}
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Agent chips */}
      <div className="px-4 pb-2">
        <div className="flex gap-2 flex-wrap">
          {AGENT_CHIPS.map((chip) => (
            <button
              key={chip.id}
              onClick={() => handleChipClick(chip.command)}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-full bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground transition-colors"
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
            placeholder="Ask AI or use @broll, @caption..."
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
