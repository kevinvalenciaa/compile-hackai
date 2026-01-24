"use client";

import { memo, useCallback, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { Film } from "lucide-react";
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

  const handleMouseEnter = useCallback(
    (e: React.MouseEvent) => {
      onMouseEnter(element.id, e);
    },
    [element.id, onMouseEnter],
  );

  const isDeleted = element.isDeleted || state === "deleted";
  const isPlaying = state === "playing";
  const isSelected = isInSelection || state === "selected";
  const isSilence = element.type === "silence";
  const [showBrollTooltip, setShowBrollTooltip] = useState(false);

  const wordElement = (
    <span
      data-element-id={element.id}
      data-element-type={element.type}
      data-deleted={isDeleted}
      data-has-broll={hasBroll}
      className={cn(
        // Base styles
        "relative inline cursor-text select-none transition-all duration-100",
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

        // B-roll state - blue highlight (seamless across words)
        // Wins background priority
        hasBroll &&
          !isDeleted && [
            "rounded-none",
            "border-t border-blue-500/50", // Always blue top
            // If caption exists, use Green bottom border (solid bar), no underline
            hasCaptionStyle
              ? "border-b-2 border-b-green-500"
              : "border-b border-blue-500/50",
            "mx-0 px-0",
          ],
        // First word in B-roll
        hasBroll &&
          !isDeleted &&
          isFirstInBroll && ["border-l border-blue-500/50 rounded-l"],
        // Last word in B-roll
        hasBroll &&
          !isDeleted &&
          isLastInBroll && ["border-r border-blue-500/50 rounded-r"],

        // Caption style (only if NO B-roll) - Green highlight (Reverting to highlight for consistency or just Text Change? User liked 'elegant'. Let's do Green Text + Border Bottom for consistency with Overlap)
        // Actually, user said 'underlines look a little off'. Let's use Border Bottom for standalone captions too, to match overlap.
        hasCaptionStyle &&
          !hasBroll &&
          !isDeleted && [
            "text-green-500",
            "border-b-2 border-green-500/50", // Use border instead of underline for smoothness
            "mx-0 px-0",
          ],

        // Selected state
        isSelected && ["bg-primary/40 text-white"],

        // Playing/current word state
        isPlaying &&
          !isDeleted && [
            "bg-primary/30 font-semibold",
            "ring-2 ring-primary/40 ring-offset-1 ring-offset-background",
          ],

        // Normal hover state (when not deleted or playing)
        !isDeleted &&
          !isPlaying &&
          !isSelected &&
          !hasBroll &&
          !hasCaptionStyle && ["hover:bg-muted/50"],
      )}
      onClick={handleClick}
      onMouseDown={handleMouseDown}
      onMouseEnter={(e) => {
        handleMouseEnter(e);
        if (hasBroll && !isDeleted) setShowBrollTooltip(true);
      }}
      onMouseLeave={() => setShowBrollTooltip(false)}
      title={
        isSilence
          ? `Silence: ${element.text} - Click to select, Delete to trim`
          : isDeleted
            ? "Deleted - Cmd+Z to restore"
            : undefined
      }
    >
      {isCursor && !isDeleted && !isPlaying && !isSelected && (
        <span className="absolute -left-[1px] top-[15%] h-[70%] w-[2px] bg-primary animate-pulse rounded-full pointer-events-none" />
      )}
      {element.text}
    </span>
  );

  // Wrap B-roll words with a tooltip container
  if (hasBroll && !isDeleted) {
    return (
      <span className="relative inline">
        {wordElement}
        {showBrollTooltip && (
          <span className="absolute -top-7 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
            <span className="flex items-center gap-1 px-2 py-1 bg-blue-500 text-white text-xs font-medium rounded shadow-lg whitespace-nowrap">
              <Film className="h-3 w-3" />
              B-roll
            </span>
          </span>
        )}
      </span>
    );
  }

  return wordElement;
});

// Separator between words (space)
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
        isInSelection && "bg-primary/20",
        hasBroll && [
          "shadow-none border-t border-blue-500/50",
          hasCaptionStyle
            ? "border-b-2 border-b-green-500"
            : "border-b border-blue-500/50",
        ],
        hasCaptionStyle && !hasBroll && "border-b-2 border-green-500/50", // Match standalone caption style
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
