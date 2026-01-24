"use client"

import { useState, useEffect, useRef } from "react"
import { Button } from "@/shared/components/ui/button"
import { cn } from "@/shared/lib/utils"
import {
  Check,
  X,
  RefreshCw,
  Copy,
  CheckCheck,
  Loader2,
  Sparkles,
} from "lucide-react"

interface StreamingResponseProps {
  content: string
  isStreaming: boolean
  error?: string | null
  onRetry?: () => void
  onAccept?: (content: string) => void
  onReject?: () => void
  className?: string
}

export function StreamingResponse({
  content,
  isStreaming,
  error,
  onRetry,
  onAccept,
  onReject,
  className,
}: StreamingResponseProps) {
  const [copied, setCopied] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)

  // Content is directly used without intermediate state
  const displayedContent = content

  // Auto-scroll to bottom as content streams
  useEffect(() => {
    if (contentRef.current && isStreaming) {
      contentRef.current.scrollTop = contentRef.current.scrollHeight
    }
  }, [displayedContent, isStreaming])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error("Failed to copy:", err)
    }
  }

  // Check if content contains agent commands
  const hasAgentCommand = /@(broll|caption|transition|thumbnail)/i.test(content)

  if (error) {
    return (
      <div
        className={cn(
          "flex items-center gap-3 p-3 bg-destructive/10 border border-destructive/20 rounded-lg",
          className
        )}
      >
        <div className="flex-1">
          <p className="text-sm text-destructive font-medium">Error</p>
          <p className="text-xs text-destructive/80">{error}</p>
        </div>
        {onRetry && (
          <Button
            variant="outline"
            size="sm"
            onClick={onRetry}
            className="shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1" />
            Retry
          </Button>
        )}
      </div>
    )
  }

  if (!content && isStreaming) {
    return (
      <div
        className={cn(
          "flex items-center gap-2 p-3 bg-muted/50 rounded-lg",
          className
        )}
      >
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span className="text-sm text-muted-foreground">Thinking...</span>
      </div>
    )
  }

  if (!content) {
    return null
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-2 p-3 bg-muted/30 border rounded-lg",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Sparkles className="h-3 w-3 text-primary" />
        <span>AI Response</span>
        {isStreaming && (
          <span className="flex items-center gap-1">
            <span className="inline-block w-1.5 h-1.5 bg-primary rounded-full animate-pulse" />
            Streaming...
          </span>
        )}
      </div>

      {/* Content */}
      <div
        ref={contentRef}
        className="text-sm leading-relaxed max-h-[200px] overflow-y-auto"
      >
        <p className="whitespace-pre-wrap">
          {displayedContent}
          {isStreaming && (
            <span className="inline-block w-0.5 h-4 bg-primary animate-pulse ml-0.5 -mb-0.5" />
          )}
        </p>
      </div>

      {/* Agent command indicator */}
      {hasAgentCommand && !isStreaming && (
        <div className="flex items-center gap-2 text-xs text-primary bg-primary/10 px-2 py-1 rounded">
          <Sparkles className="h-3 w-3" />
          <span>This response contains an agent command</span>
        </div>
      )}

      {/* Actions */}
      {!isStreaming && content && (
        <div className="flex items-center justify-between pt-2 border-t border-border/50">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleCopy}
              className="h-7 px-2 text-xs"
            >
              {copied ? (
                <>
                  <CheckCheck className="h-3 w-3 mr-1 text-green-500" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3 mr-1" />
                  Copy
                </>
              )}
            </Button>
          </div>

          <div className="flex items-center gap-1">
            {onReject && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onReject}
                className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
              >
                <X className="h-3 w-3 mr-1" />
                Dismiss
              </Button>
            )}
            {onAccept && (
              <Button
                variant="default"
                size="sm"
                onClick={() => onAccept(content)}
                className="h-7 px-2 text-xs"
              >
                <Check className="h-3 w-3 mr-1" />
                Apply
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
