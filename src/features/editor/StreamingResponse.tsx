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
  const [hasShownThinking, setHasShownThinking] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)

  // Track when thinking state first appears for smooth transition
  useEffect(() => {
    if (isStreaming && !content) {
      setHasShownThinking(true)
    }
    if (!isStreaming && !content) {
      setHasShownThinking(false)
    }
  }, [isStreaming, content])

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
          "flex items-center gap-3 p-3 bg-destructive/10 border border-destructive/20 rounded-lg animate-[popIn_0.3s_cubic-bezier(0.34,1.56,0.64,1)]",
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
            className="shrink-0 transition-all duration-150 hover:scale-[1.02]"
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
          "flex items-center gap-4 p-4 bg-gradient-to-r from-primary/5 via-primary/10 to-primary/5 border border-primary/20 rounded-xl shadow-lg animate-[thinkingPop_0.4s_cubic-bezier(0.175,0.885,0.32,1.275)]",
          className
        )}
      >
        {/* Animated loader with glow effect */}
        <div className="relative animate-[loaderBounce_0.5s_cubic-bezier(0.34,1.56,0.64,1)]">
          <div className="absolute -inset-2 bg-primary/20 rounded-full blur-xl animate-[glowPulse_2s_ease-in-out_infinite]" />
          <div className="absolute -inset-1 bg-primary/30 rounded-full blur-md animate-[glowPulse_2s_ease-in-out_infinite_0.5s]" />
          <div className="relative w-10 h-10 rounded-full bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center border border-primary/30">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          </div>
        </div>

        {/* Text content with staggered animation */}
        <div className="flex flex-col gap-1 animate-[slideInRight_0.4s_cubic-bezier(0.25,0.46,0.45,0.94)_0.1s_both]">
          <span className="text-sm font-semibold text-foreground flex items-center gap-2">
            Thinking
            <span className="inline-flex gap-0.5">
              <span className="w-1 h-1 bg-foreground rounded-full animate-[dotBounce_1.4s_ease-in-out_infinite]" style={{ animationDelay: "0s" }} />
              <span className="w-1 h-1 bg-foreground rounded-full animate-[dotBounce_1.4s_ease-in-out_infinite]" style={{ animationDelay: "0.2s" }} />
              <span className="w-1 h-1 bg-foreground rounded-full animate-[dotBounce_1.4s_ease-in-out_infinite]" style={{ animationDelay: "0.4s" }} />
            </span>
          </span>
          <span className="text-xs text-muted-foreground animate-[fadeInUp_0.3s_ease-out_0.2s_both]">
            Processing your request
          </span>
        </div>

        {/* Animated progress indicator */}
        <div className="ml-auto flex items-center gap-2 animate-[slideInRight_0.4s_cubic-bezier(0.25,0.46,0.45,0.94)_0.2s_both]">
          <div className="flex gap-1.5">
            <span className="w-2.5 h-2.5 bg-primary rounded-full animate-[pulseDot_1.4s_ease-in-out_infinite]" style={{ animationDelay: "0s" }} />
            <span className="w-2.5 h-2.5 bg-primary/70 rounded-full animate-[pulseDot_1.4s_ease-in-out_infinite]" style={{ animationDelay: "0.15s" }} />
            <span className="w-2.5 h-2.5 bg-primary/40 rounded-full animate-[pulseDot_1.4s_ease-in-out_infinite]" style={{ animationDelay: "0.3s" }} />
          </div>
        </div>
      </div>
    )
  }

  if (!content) {
    return null
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-2 p-3 bg-muted/30 border rounded-lg transition-all duration-200",
        hasShownThinking ? "animate-[morphIn_0.3s_ease-out]" : "animate-[popIn_0.3s_cubic-bezier(0.34,1.56,0.64,1)]",
        isStreaming && "border-primary/30 shadow-[0_0_15px_-3px_rgba(var(--primary),0.15)]",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <div className={cn("transition-transform duration-300", isStreaming && "animate-pulse")}>
          <Sparkles className="h-3 w-3 text-primary" />
        </div>
        <span>AI Response</span>
        {isStreaming && (
          <span className="flex items-center gap-1.5 text-primary/80 animate-[fadeIn_0.2s_ease-out]">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
            </span>
            Generating...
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
            <span className="inline-block w-0.5 h-4 bg-primary ml-0.5 -mb-0.5 animate-[cursor-blink_1s_ease-in-out_infinite]" />
          )}
        </p>
      </div>

      {/* Agent command indicator */}
      {hasAgentCommand && !isStreaming && (
        <div className="flex items-center gap-2 text-xs text-primary bg-primary/10 px-2 py-1.5 rounded animate-[slideUp_0.2s_ease-out]">
          <Sparkles className="h-3 w-3 animate-pulse" />
          <span>This response contains an agent command</span>
        </div>
      )}

      {/* Actions */}
      {!isStreaming && content && (
        <div className="flex items-center justify-between pt-2 border-t border-border/50 animate-[slideUp_0.2s_ease-out]">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleCopy}
              className="h-7 px-2 text-xs transition-all duration-150"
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
                className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive transition-colors duration-150"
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
                className="h-7 px-2 text-xs transition-all duration-150 hover:scale-[1.02]"
              >
                <Check className="h-3 w-3 mr-1" />
                Apply
              </Button>
            )}
          </div>
        </div>
      )}

      <style jsx global>{`
        @keyframes cursor-blink {
          0%, 50% { opacity: 1; }
          51%, 100% { opacity: 0; }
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
        @keyframes fadeInUp {
          from {
            opacity: 0;
            transform: translateY(4px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes popIn {
          0% {
            opacity: 0;
            transform: translateY(12px) scale(0.95);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        @keyframes thinkingPop {
          0% {
            opacity: 0;
            transform: translateY(16px) scale(0.9);
          }
          50% {
            transform: translateY(-2px) scale(1.02);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        @keyframes morphIn {
          0% {
            opacity: 0.8;
            transform: scale(0.98);
          }
          100% {
            opacity: 1;
            transform: scale(1);
          }
        }
        @keyframes scaleIn {
          0% {
            opacity: 0;
            transform: scale(0.5);
          }
          100% {
            opacity: 1;
            transform: scale(1);
          }
        }
        @keyframes loaderBounce {
          0% {
            opacity: 0;
            transform: scale(0.3) rotate(-180deg);
          }
          50% {
            transform: scale(1.1) rotate(10deg);
          }
          100% {
            opacity: 1;
            transform: scale(1) rotate(0deg);
          }
        }
        @keyframes slideInRight {
          0% {
            opacity: 0;
            transform: translateX(-12px);
          }
          100% {
            opacity: 1;
            transform: translateX(0);
          }
        }
        @keyframes slideRight {
          0% {
            opacity: 0;
            transform: translateX(-8px);
          }
          100% {
            opacity: 1;
            transform: translateX(0);
          }
        }
        @keyframes glowPulse {
          0%, 100% {
            opacity: 0.2;
            transform: scale(1);
          }
          50% {
            opacity: 0.5;
            transform: scale(1.3);
          }
        }
        @keyframes glow {
          0%, 100% {
            opacity: 0.3;
            transform: scale(1);
          }
          50% {
            opacity: 0.6;
            transform: scale(1.2);
          }
        }
        @keyframes pulseDot {
          0%, 100% {
            opacity: 0.3;
            transform: scale(0.8);
          }
          50% {
            opacity: 1;
            transform: scale(1.2);
          }
        }
        @keyframes dotBounce {
          0%, 80%, 100% {
            transform: translateY(0);
          }
          40% {
            transform: translateY(-3px);
          }
        }
        @keyframes pulse-dot {
          0%, 100% {
            opacity: 0.4;
            transform: scale(0.8);
          }
          50% {
            opacity: 1;
            transform: scale(1);
          }
        }
        @keyframes bounce {
          0%, 100% {
            transform: translateY(-25%);
            animation-timing-function: cubic-bezier(0.8, 0, 1, 1);
          }
          50% {
            transform: translateY(0);
            animation-timing-function: cubic-bezier(0, 0, 0.2, 1);
          }
        }
      `}</style>
    </div>
  )
}
