"use client";

import { memo, useCallback, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { Film, Type } from "lucide-react";
import type { EditorElement } from "@/shared/types";

export type WordState = "normal" | "selected" | "deleted" | "playing";

interface TranscriptWordProps {
  element: EditorElement;
  state: WordState;
  isInSelection: boolean;
  isCursor?: boolean;
  hasBroll?: boolean;
  isFirstInBroll?: boolean;
  isLastInBroll?: boolean;
  hasCaptionStyle?: boolean;
  isFirstInCaption?: boolean;
  isLastInCaption?: boolean;
  onClick: (elementId: string, event: React.MouseEvent) => void;
  onMouseDown: (elementId: string, event: React.MouseEvent) => void;
  onMouseEnter: (elementId: string, event: React.MouseEvent) => void;
}

// Custom comparison function to prevent re-renders when only callbacks change
function arePropsEqual(
  prevProps: TranscriptWordProps,
  nextProps: TranscriptWordProps,
): boolean {
  // Compare visual state - only re-render if these change
  return (
    prevProps.element.id === nextProps.element.id &&
    prevProps.element.text === nextProps.element.text &&
    prevProps.element.isDeleted === nextProps.element.isDeleted &&
    prevProps.element.type === nextProps.element.type &&
    prevProps.state === nextProps.state &&
    prevProps.isInSelection === nextProps.isInSelection &&
    prevProps.isCursor === nextProps.isCursor &&
    prevProps.hasBroll === nextProps.hasBroll &&
    prevProps.isFirstInBroll === nextProps.isFirstInBroll &&
    prevProps.isLastInBroll === nextProps.isLastInBroll &&
    prevProps.hasCaptionStyle === nextProps.hasCaptionStyle &&
    prevProps.isFirstInCaption === nextProps.isFirstInCaption &&
    prevProps.isLastInCaption === nextProps.isLastInCaption
  );
  // Note: We intentionally skip comparing onClick, onMouseDown, onMouseEnter
  // because they are stable enough and checking them causes unnecessary re-renders
}

export const TranscriptWord = memo(function TranscriptWord({
  element,
  state,
  isInSelection,
  isCursor = false,
  hasBroll = false,
  isFirstInBroll = false,
  isLastInBroll = false,
  hasCaptionStyle = false,
  isFirstInCaption = false,
  isLastInCaption = false,
  onClick,
  onMouseDown,
  onMouseEnter,
}: TranscriptWordProps) {
  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      onClick(element.id, e);
    },
    [element.id, onClick],
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      onMouseDown(element.id, e);
    },
    [element.id, onMouseDown],
  );

  // Optimized mouse enter - only call handler if button is pressed (drag selecting)
  const handleMouseEnter = useCallback(
    (e: React.MouseEvent) => {
      // Only fire during drag selection (primary button held)
      if (e.buttons === 1) {
        onMouseEnter(element.id, e);
      }
    },
    [element.id, onMouseEnter],
  );

  const isDeleted = element.isDeleted || state === "deleted";
  const isPlaying = state === "playing";
  const isSelected = isInSelection || state === "selected";
  const isSilence = element.type === "silence";
  const [showTooltip, setShowTooltip] = useState(false);

  const wordElement = (
    <span
      data-element-id={element.id}
      data-element-type={element.type}
      data-deleted={isDeleted}
      data-has-broll={hasBroll}
      className={cn(
        // Base styles - optimized for performance
        "relative inline cursor-text select-none",
        // Use transform for GPU acceleration, shorter transitions during drag
        "transition-[background-color,box-shadow] duration-75",
        "rounded-sm px-px -mx-px",
        // Prevent layout thrashing during selection
        "will-change-[background-color]",

        // Word type styles
        isSilence && [
          "text-muted-foreground/60 italic text-[0.9em]",
          "bg-muted/30 rounded px-1.5 py-0.5 mx-0.5",
        ],

        // Deleted state - strike-through with improved visibility and click target
        isDeleted && [
          "line-through opacity-60 text-muted-foreground",
          "decoration-destructive/60 decoration-2",
          "px-1 py-0.5 -my-0.5", // Larger click target for easier selection
          "hover:opacity-90 hover:bg-destructive/15 hover:ring-1 hover:ring-destructive/30",
          "cursor-pointer",
        ],

        // B-roll state - Visible background highlight
        hasBroll &&
          !isDeleted && [
            "bg-blue-500/30", // Background for video
            "mx-0 px-0",
            // Remove default roundedness to allow continuous flow
            "rounded-none",
          ],

        // Rounded corners for start/end of B-roll segments
        hasBroll && !isDeleted && isFirstInBroll && "rounded-l-sm",
        hasBroll && !isDeleted && isLastInBroll && "rounded-r-sm",

        // Caption style - Green Underline
        hasCaptionStyle &&
          !isDeleted && [
            "border-b-2 border-green-500/80", // Explicit underline
            "pb-[1px]", // Slight padding to separate underline from text
          ],

        // Selected state - Visual highlight only, no layout changes
        isSelected &&
          !hasBroll &&
          !isDeleted && [
            "bg-amber-500/25 text-amber-50",
            "rounded-[3px]",
            "shadow-[0_0_0_1px_rgba(251,191,36,0.4),0_0_8px_rgba(251,191,36,0.15)]",
            "relative z-10",
          ],

        // Selected + Deleted state - muted selection indicator
        isSelected &&
          isDeleted && [
            "bg-amber-500/15",
            "rounded-[3px]",
            "shadow-[0_0_0_1px_rgba(251,191,36,0.25)]",
          ],

        // Selected state WITH B-roll - Preserve video feel with selection indicator
        isSelected &&
          hasBroll &&
          !isDeleted && [
            "bg-blue-500/50",
            "text-blue-50",
            "shadow-[0_0_0_1px_rgba(59,130,246,0.5),0_0_8px_rgba(59,130,246,0.2)]",
            "relative z-10",
          ],

        // Playing/current word state
        isPlaying &&
          !isDeleted && [
            "bg-primary/30 font-semibold",
            "ring-2 ring-primary/40 ring-offset-1 ring-offset-background z-20",
          ],

        // Normal hover state (when not deleted or playing or selected)
        !isDeleted &&
          !isPlaying &&
          !isSelected &&
          !hasBroll && [
            "hover:bg-white/10 hover:rounded-[3px]",
          ],

        // B-roll specific hover (darker background to show interaction)
        hasBroll &&
          !isDeleted &&
          !isPlaying &&
          !isSelected && ["hover:bg-blue-500/25 cursor-pointer"],

        // Caption specific hover (if only caption)
        hasCaptionStyle &&
          !hasBroll &&
          !isDeleted &&
          !isPlaying &&
          !isSelected && ["hover:bg-green-500/10 cursor-pointer"],

        // Cursor word emphasis - subtle indicator without animation
        isCursor &&
          !isDeleted &&
          !isPlaying &&
          !isSelected && [
            "bg-white/10 rounded-[3px]",
            "ring-1 ring-white/20",
          ],
      )}
      onClick={handleClick}
      onMouseDown={handleMouseDown}
      onMouseEnter={(e) => {
        handleMouseEnter(e);
        if ((hasBroll || hasCaptionStyle) && !isDeleted) setShowTooltip(true);
      }}
      onMouseLeave={() => setShowTooltip(false)}
      title={
        isSilence
          ? `Silence: ${element.text} - Click to select, Delete to trim`
          : isDeleted
            ? "Deleted - Cmd+Z to restore"
            : undefined
      }
    >
      {/* Cursor indicator - subtle vertical line */}
      {isCursor && !isDeleted && !isPlaying && !isSelected && (
        <span className="absolute -right-[1px] top-[10%] h-[80%] w-[1.5px] bg-amber-400/70 rounded-full pointer-events-none z-20" />
      )}
      {element.text}
    </span>
  );

  // Wrap words with a tooltip container if they have special nodes
  if ((hasBroll || hasCaptionStyle) && !isDeleted) {
    return (
      <span className="relative inline">
        {wordElement}
        {showTooltip && (
          <span className="absolute -top-8 left-1/2 -translate-x-1/2 z-50 pointer-events-none flex gap-1 animate-in fade-in zoom-in-95 duration-100">
            {hasBroll && (
              <span className="flex items-center gap-1 px-1.5 py-0.5 bg-blue-500 text-white text-[10px] font-medium rounded shadow-sm whitespace-nowrap">
                <Film className="h-3 w-3" />
                B-roll
              </span>
            )}
            {hasCaptionStyle && (
              <span className="flex items-center gap-1 px-1.5 py-0.5 bg-green-600 text-white text-[10px] font-medium rounded shadow-sm whitespace-nowrap">
                <Type className="h-3 w-3" />
                Caption
              </span>
            )}
          </span>
        )}
      </span>
    );
  }

  return wordElement;
}, arePropsEqual);

// Separator between words (space)
// Spaces are NOT highlighted during selection - only individual words are
// This creates a cleaner "chip" selection appearance
export const WordSeparator = memo(function WordSeparator({
  isInSelection,
  hasBroll = false,
  hasCaptionStyle = false,
}: {
  isInSelection: boolean;
  hasBroll?: boolean;
  hasCaptionStyle?: boolean;
}) {
  return (
    <span
      className={cn(
        "select-none",
        // Only B-roll segments highlight spaces (continuous visual block)
        hasBroll && "bg-blue-500/30",
        hasBroll && isInSelection && "bg-blue-500/40",

        // Caption underline extends through spaces for continuity
        hasCaptionStyle && "border-b-2 border-green-500/80 pb-[1px]",
      )}
    >
      {" "}
    </span>
  );
});

// Line break between clips (kept for compatibility, but SceneBlock is preferred)
export const ClipBreak = memo(function ClipBreak({
  clipIndex,
  color,
}: {
  clipIndex: number;
  color: string;
}) {
  return (
    <div className="flex items-center gap-2 my-8 first:mt-0">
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
