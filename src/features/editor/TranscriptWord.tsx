"use client";

import { memo, useCallback } from "react";
import { cn } from "@/shared/lib/utils";
import type { EditorElement } from "@/shared/types";

export type WordState = "normal" | "selected" | "deleted" | "playing";

interface TranscriptWordProps {
  element: EditorElement;
  state: WordState;
  isInSelection: boolean;
  onClick: (elementId: string, event: React.MouseEvent) => void;
  onMouseDown: (elementId: string, event: React.MouseEvent) => void;
  onMouseEnter: (elementId: string, event: React.MouseEvent) => void;
}

export const TranscriptWord = memo(function TranscriptWord({
  element,
  state,
  isInSelection,
  onClick,
  onMouseDown,
  onMouseEnter,
}: TranscriptWordProps) {
  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      onClick(element.id, e);
    },
    [element.id, onClick]
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      onMouseDown(element.id, e);
    },
    [element.id, onMouseDown]
  );

  const handleMouseEnter = useCallback(
    (e: React.MouseEvent) => {
      onMouseEnter(element.id, e);
    },
    [element.id, onMouseEnter]
  );

  const isDeleted = element.isDeleted || state === "deleted";
  const isPlaying = state === "playing";
  const isSelected = isInSelection || state === "selected";
  const isSilence = element.type === "silence";

  return (
    <span
      data-element-id={element.id}
      data-element-type={element.type}
      data-deleted={isDeleted}
      className={cn(
        // Base styles
        "inline cursor-text select-none transition-all duration-100",
        "rounded-sm px-px -mx-px",
        
        // Word type styles
        isSilence && [
          "text-muted-foreground/60 italic text-[0.9em]",
          "bg-muted/30 rounded px-1.5 py-0.5 mx-0.5",
        ],
        
        // Deleted state - strike-through with fade
        isDeleted && [
          "line-through opacity-40 text-muted-foreground",
          "decoration-destructive/60 decoration-2",
          "hover:opacity-60",
        ],
        
        // Selected state
        isSelected && !isDeleted && [
          "bg-primary/20 text-primary-foreground",
        ],
        
        // Playing/current word state
        isPlaying && !isDeleted && [
          "bg-primary/30 font-semibold",
          "ring-2 ring-primary/40 ring-offset-1 ring-offset-background",
        ],
        
        // Normal hover state (when not deleted or playing)
        !isDeleted && !isPlaying && !isSelected && [
          "hover:bg-muted/50",
        ]
      )}
      onClick={handleClick}
      onMouseDown={handleMouseDown}
      onMouseEnter={handleMouseEnter}
      title={
        isSilence
          ? `Silence: ${element.text} - Click to select, Delete to trim`
          : isDeleted
          ? "Deleted - Cmd+Z to restore"
          : undefined
      }
    >
      {element.text}
    </span>
  );
});

// Separator between words (space)
export const WordSeparator = memo(function WordSeparator({
  isInSelection,
}: {
  isInSelection: boolean;
}) {
  return (
    <span
      className={cn(
        "select-none",
        isInSelection && "bg-primary/20"
      )}
    >
      {" "}
    </span>
  );
});

// Line break between clips
export const ClipBreak = memo(function ClipBreak({
  clipIndex,
  color,
}: {
  clipIndex: number;
  color: string;
}) {
  return (
    <div className="flex items-center gap-2 my-3 first:mt-0">
      <div
        className="w-1 h-4 rounded-full shrink-0"
        style={{ backgroundColor: color }}
      />
      <span className="text-xs text-muted-foreground font-medium">
        Scene {clipIndex + 1}
      </span>
      <div className="flex-1 h-px bg-border/50" />
    </div>
  );
});
