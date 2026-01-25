"use client";

import { memo, useCallback, useRef, useState } from "react";
import { GripVertical, Trash2, ArrowRightLeft, Blend, CircleDot, Square, Scissors } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import type { ClipTransition, TransitionType } from "@/shared/types";

interface SceneBlockProps {
  clipId: string;
  clipIndex: number;
  clipName: string;
  color: string;
  isDragging: boolean;
  isDropTarget: boolean;
  dropPosition: "before" | "after" | null;
  onDragStart: (clipIndex: number, e: React.PointerEvent) => void;
  onDeleteClip?: (clipId: string) => void;
  children: React.ReactNode;
  /** Transition applied after this clip (between this and next clip) */
  transition?: ClipTransition | null;
  /** Whether this is the last clip (no transition indicator needed) */
  isLastClip?: boolean;
  /** Callback when transition indicator is clicked */
  onTransitionClick?: () => void;
}

// Helper to get transition icon
function getTransitionIcon(type: TransitionType) {
  switch (type) {
    case 'fade':
      return <Blend className="h-3 w-3" />;
    case 'fadeBlack':
      return <CircleDot className="h-3 w-3" />;
    case 'fadeWhite':
      return <Square className="h-3 w-3" />;
    case 'cut':
      return <Scissors className="h-3 w-3" />;
    default:
      return <ArrowRightLeft className="h-3 w-3" />;
  }
}

// Helper to get transition label
function getTransitionLabel(type: TransitionType): string {
  switch (type) {
    case 'fade':
      return 'Cross Dissolve';
    case 'fadeBlack':
      return 'Fade to Black';
    case 'fadeWhite':
      return 'Fade to White';
    case 'cut':
      return 'Hard Cut';
    default:
      return type;
  }
}

export const SceneBlock = memo(function SceneBlock({
  clipId,
  clipIndex,
  clipName,
  color,
  isDragging,
  isDropTarget,
  dropPosition,
  onDragStart,
  onDeleteClip,
  children,
  transition,
  isLastClip,
  onTransitionClick,
}: SceneBlockProps) {
  const blockRef = useRef<HTMLDivElement>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onDragStart(clipIndex, e);
    },
    [clipIndex, onDragStart]
  );

  const handleDeleteClick = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (showDeleteConfirm) {
        onDeleteClip?.(clipId);
        setShowDeleteConfirm(false);
      } else {
        setShowDeleteConfirm(true);
        // Auto-reset after 3 seconds if not confirmed
        setTimeout(() => setShowDeleteConfirm(false), 3000);
      }
    },
    [clipId, onDeleteClip, showDeleteConfirm]
  );

  return (
    <div
      ref={blockRef}
      data-clip-index={clipIndex}
      data-clip-id={clipId}
      className={cn(
        "scene-block relative transition-all duration-200 ease-out",
        isDragging && "opacity-30 scale-[0.98]"
      )}
    >
      {/* Drop indicator - before */}
      <div
        className={cn(
          "absolute -top-3 left-0 right-0 z-30 flex items-center gap-2 transition-all duration-100",
          isDropTarget && dropPosition === "before"
            ? "opacity-100 scale-100"
            : "opacity-0 scale-95 pointer-events-none"
        )}
      >
        <div className="w-2.5 h-2.5 rounded-full bg-primary shadow-[0_0_8px_rgba(var(--primary),0.5)]" />
        <div className="flex-1 h-0.5 bg-primary rounded-full shadow-[0_0_8px_rgba(var(--primary),0.3)]" />
      </div>

      {/* Scene container */}
      <div
        className={cn(
          "group relative flex gap-2 rounded-lg transition-all duration-100 p-2 -m-2",
          "border-2 border-transparent",
          isDropTarget && "border-primary/40 bg-primary/5"
        )}
      >
        {/* Drag handle - only this triggers drag */}
        <div
          onPointerDown={handlePointerDown}
          className="flex flex-col items-center pt-0.5 shrink-0 select-none touch-none"
        >
          {/* Drag handle icon */}
          <div
            className={cn(
              "p-1.5 rounded-md cursor-grab",
              "text-muted-foreground/40 transition-all duration-100",
              "hover:text-muted-foreground hover:bg-muted/50",
              "active:cursor-grabbing active:scale-90 active:bg-muted/70"
            )}
          >
            <GripVertical className="h-4 w-4" />
          </div>

          {/* Color bar */}
          <div
            className="w-1 flex-1 rounded-full mt-1.5 min-h-[24px]"
            style={{ backgroundColor: color }}
          />
        </div>

        {/* Scene header and content */}
        <div className="flex-1 min-w-0 py-1">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="text-xs text-muted-foreground/70 font-medium truncate max-w-[200px]" title={clipName}>
              {clipName}
            </span>
            <div className="flex-1" />
            {/* Delete clip button */}
            {onDeleteClip && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={handleDeleteClick}
                    onMouseLeave={() => setShowDeleteConfirm(false)}
                    className={cn(
                      "p-1 rounded transition-all duration-150",
                      "opacity-0 group-hover:opacity-100 focus:opacity-100",
                      showDeleteConfirm
                        ? "bg-destructive/20 text-destructive hover:bg-destructive/30"
                        : "text-muted-foreground/50 hover:text-destructive hover:bg-destructive/10"
                    )}
                    aria-label={showDeleteConfirm ? "Click again to confirm delete" : "Delete clip"}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" className="text-xs">
                  {showDeleteConfirm ? "Click again to confirm" : "Delete clip"}
                </TooltipContent>
              </Tooltip>
            )}
          </div>

          {/* Scene content (words) */}
          <div className="leading-relaxed text-base">{children}</div>
        </div>
      </div>

      {/* Drop indicator - after */}
      <div
        className={cn(
          "absolute -bottom-3 left-0 right-0 z-30 flex items-center gap-2 transition-all duration-100",
          isDropTarget && dropPosition === "after"
            ? "opacity-100 scale-100"
            : "opacity-0 scale-95 pointer-events-none"
        )}
      >
        <div className="w-2.5 h-2.5 rounded-full bg-primary shadow-[0_0_8px_rgba(var(--primary),0.5)]" />
        <div className="flex-1 h-0.5 bg-primary rounded-full shadow-[0_0_8px_rgba(var(--primary),0.3)]" />
      </div>

      {/* Transition indicator between this clip and next */}
      {!isLastClip && (
        <div className="relative mt-3 mb-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTransitionClick?.();
                }}
                className={cn(
                  "flex items-center justify-center gap-2 w-full py-1.5 rounded-md",
                  "text-xs font-medium transition-all duration-150",
                  "border border-dashed",
                  transition && transition.type !== 'cut'
                    ? "border-purple-400/60 bg-purple-500/10 text-purple-400 hover:bg-purple-500/20"
                    : "border-muted-foreground/20 text-muted-foreground/50 hover:border-purple-400/40 hover:text-purple-400 hover:bg-purple-500/5"
                )}
              >
                {transition && transition.type !== 'cut' ? (
                  <>
                    {getTransitionIcon(transition.type)}
                    <span>{getTransitionLabel(transition.type)}</span>
                    <span className="text-[10px] opacity-60">{transition.duration}ms</span>
                  </>
                ) : (
                  <>
                    <ArrowRightLeft className="h-3 w-3 opacity-50" />
                    <span className="opacity-60">Add transition</span>
                  </>
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" className="text-xs">
              {transition && transition.type !== 'cut'
                ? `Click to edit ${getTransitionLabel(transition.type)} transition`
                : "Click to add transition between clips"}
            </TooltipContent>
          </Tooltip>
        </div>
      )}
    </div>
  );
});

// Ghost element that follows the cursor during drag
export const DragGhost = memo(function DragGhost({
  children,
  x,
  y,
  width,
}: {
  children: React.ReactNode;
  x: number;
  y: number;
  width: number;
}) {
  return (
    <div
      className="fixed pointer-events-none z-[100] animate-in fade-in zoom-in-95 duration-150"
      style={{
        left: x,
        top: y,
        width,
        transform: "translate(-50%, -30px)",
      }}
    >
      <div
        className="bg-background/95 backdrop-blur-md border-2 border-primary rounded-lg p-3 shadow-2xl shadow-primary/20"
        style={{ transform: "rotate(1.5deg)" }}
      >
        {children}
      </div>
    </div>
  );
});
