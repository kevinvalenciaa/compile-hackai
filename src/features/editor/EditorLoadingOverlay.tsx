'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/shared/lib/utils'

// Matches the overlay's duration-300 class
const FADE_OUT_MS = 300

interface EditorLoadingOverlayProps {
  isReady: boolean
  minDisplayMs?: number
  maxDisplayMs?: number
}

export function EditorLoadingOverlay({
  isReady,
  minDisplayMs = 500,
  maxDisplayMs = 3000
}: EditorLoadingOverlayProps) {
  const [showOverlay, setShowOverlay] = useState(true)
  const [hasMetMinTime, setHasMetMinTime] = useState(false)
  const [isExiting, setIsExiting] = useState(false)

  // Once the fade starts it always finishes, even if isReady changes back
  if (isReady && hasMetMinTime && !isExiting) setIsExiting(true)

  // Track minimum display time
  useEffect(() => {
    const timer = setTimeout(() => {
      setHasMetMinTime(true)
    }, minDisplayMs)
    return () => clearTimeout(timer)
  }, [minDisplayMs])

  // Fallback: force exit after max display time
  useEffect(() => {
    const timer = setTimeout(() => setIsExiting(true), maxDisplayMs)
    return () => clearTimeout(timer)
  }, [maxDisplayMs])

  // Remove the overlay once it has faded out
  useEffect(() => {
    if (!isExiting) return
    const timer = setTimeout(() => setShowOverlay(false), FADE_OUT_MS)
    return () => clearTimeout(timer)
  }, [isExiting])

  if (!showOverlay) return null

  return (
    <div
      className={cn(
        "absolute inset-0 z-50 flex flex-col items-center justify-center",
        "bg-background/95 backdrop-blur-sm transition-opacity duration-300",
        isExiting ? "opacity-0 pointer-events-none" : "opacity-100"
      )}
    >
      <div className="flex flex-col items-center gap-4">
        <div className="relative">
          <div className="absolute inset-0 bg-primary/20 blur-xl rounded-full" />
          <Loader2 className="h-10 w-10 text-primary animate-spin relative z-10" />
        </div>
        <div className="text-center space-y-1">
          <p className="text-sm font-medium text-foreground">
            Preparing your editor...
          </p>
          <p className="text-xs text-muted-foreground">
            Setting up your workspace
          </p>
        </div>
      </div>
    </div>
  )
}
