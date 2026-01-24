"use client";

import { memo, useEffect, useState, useRef, useCallback } from "react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import {
  Trash2,
  Film,
  ArrowRightLeft,
  Sparkles,
  Type,
  RotateCcw,
} from "lucide-react";
import { CaptionStylePopover } from "./CaptionStylePopover";
import type { ExtendedCaptionStyle } from "@/shared/types/style";

interface SelectionToolbarProps {
  selectedElementIds: string[];
  selectedText: string;
  hasDeletedInSelection: boolean;
  containerRef: React.RefObject<HTMLElement>;
  onDelete: () => void;
  onRestore: () => void;
  onAddBroll: () => void;
  onAddTransition: () => void;
  onRequestAI: () => void;
  onApplyCaptionStyle: (style: ExtendedCaptionStyle, presetName?: string) => void;
  onSavePreset?: (name: string, style: ExtendedCaptionStyle) => void;
  customPresets?: { id: string; name: string; style: ExtendedCaptionStyle; isSystem: boolean }[];
}

export const SelectionToolbar = memo(function SelectionToolbar({
  selectedElementIds,
  selectedText,
  hasDeletedInSelection,
  containerRef,
  onDelete,
  onRestore,
  onAddBroll,
  onAddTransition,
  onRequestAI,
  onApplyCaptionStyle,
  onSavePreset,
  customPresets = [],
}: SelectionToolbarProps) {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [captionPopoverOpen, setCaptionPopoverOpen] = useState(false);

  // Handle caption style application
  const handleApplyCaptionStyle = useCallback(
    (style: ExtendedCaptionStyle, presetName?: string) => {
      onApplyCaptionStyle(style, presetName);
      setCaptionPopoverOpen(false);
    },
    [onApplyCaptionStyle]
  );

  // Calculate position based on selection
  useEffect(() => {
    if (selectedElementIds.length === 0) {
      setIsVisible(false);
      return;
    }

    // Find the DOM elements for the selection
    const container = containerRef.current;
    if (!container) return;

    const selectedElements = selectedElementIds
      .map((id) => container.querySelector(`[data-element-id="${id}"]`))
      .filter(Boolean) as HTMLElement[];

    if (selectedElements.length === 0) {
      setIsVisible(false);
      return;
    }

    // Get bounding rect of the selection
    const rects = selectedElements.map((el) => el.getBoundingClientRect());
    const containerRect = container.getBoundingClientRect();

    // Find the topmost and leftmost/rightmost points
    const minTop = Math.min(...rects.map((r) => r.top));
    const minLeft = Math.min(...rects.map((r) => r.left));
    const maxRight = Math.max(...rects.map((r) => r.right));

    // Position toolbar above the selection, centered
    const centerX = (minLeft + maxRight) / 2;
    const toolbarWidth = toolbarRef.current?.offsetWidth || 200;

    // Adjust for container scroll
    const scrollTop = container.scrollTop;
    const scrollLeft = container.scrollLeft;

    let left = centerX - containerRect.left + scrollLeft - toolbarWidth / 2;
    let top = minTop - containerRect.top + scrollTop - 48; // 48px above selection

    // Clamp to container bounds
    left = Math.max(8, Math.min(left, container.clientWidth - toolbarWidth - 8));
    top = Math.max(8, top);

    setPosition({ top, left });
    setIsVisible(true);
  }, [selectedElementIds, containerRef]);

  if (!isVisible || !position) {
    return null;
  }

  return (
    <TooltipProvider delayDuration={300}>
      <div
        ref={toolbarRef}
        className={cn(
          "absolute z-50 flex items-center gap-0.5",
          "bg-popover/95 backdrop-blur-sm border border-border",
          "rounded-lg shadow-lg px-1 py-1",
          "animate-in fade-in-0 zoom-in-95 duration-150"
        )}
        style={{
          top: position.top,
          left: position.left,
        }}
        onMouseDown={(e) => e.preventDefault()} // Prevent losing selection
      >
        {/* Delete button */}
        {!hasDeletedInSelection && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                onClick={onDelete}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs">
              Delete selection
              <span className="ml-2 text-muted-foreground">⌫</span>
            </TooltipContent>
          </Tooltip>
        )}

        {/* Restore button (for deleted content) */}
        {hasDeletedInSelection && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-green-500 hover:text-green-500 hover:bg-green-500/10"
                onClick={onRestore}
              >
                <RotateCcw className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs">
              Restore deleted content
            </TooltipContent>
          </Tooltip>
        )}

        <div className="w-px h-5 bg-border mx-0.5" />

        {/* B-roll button */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-blue-400 hover:text-blue-400 hover:bg-blue-400/10"
              onClick={onAddBroll}
            >
              <Film className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs">
            Add B-roll footage
            <span className="ml-2 text-muted-foreground">⌘B</span>
          </TooltipContent>
        </Tooltip>

        {/* Transition button */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-purple-400 hover:text-purple-400 hover:bg-purple-400/10"
              onClick={onAddTransition}
            >
              <ArrowRightLeft className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs">
            Add transition
          </TooltipContent>
        </Tooltip>

        {/* Caption style button with popover */}
        <CaptionStylePopover
          open={captionPopoverOpen}
          onOpenChange={setCaptionPopoverOpen}
          onApply={handleApplyCaptionStyle}
          onSavePreset={onSavePreset}
          customPresets={customPresets}
          selectedText={selectedText}
          trigger={
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-green-400 hover:text-green-400 hover:bg-green-400/10"
                >
                  <Type className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">
                Caption style
                <span className="ml-2 text-muted-foreground">⌘⇧C</span>
              </TooltipContent>
            </Tooltip>
          }
        />

        <div className="w-px h-5 bg-border mx-0.5" />

        {/* AI suggestions button */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-amber-400 hover:text-amber-400 hover:bg-amber-400/10"
              onClick={onRequestAI}
            >
              <Sparkles className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs">
            AI suggestions
          </TooltipContent>
        </Tooltip>
      </div>
    </TooltipProvider>
  );
});

// Compact version for inline use
export const InlineToolbar = memo(function InlineToolbar({
  onDelete,
  onAddBroll,
  onRequestAI,
}: {
  onDelete: () => void;
  onAddBroll: () => void;
  onRequestAI: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-0.5 mx-1 align-middle">
      <button
        className="p-1 rounded hover:bg-destructive/10 text-destructive/70 hover:text-destructive transition-colors"
        onClick={onDelete}
        title="Delete"
      >
        <Trash2 className="h-3 w-3" />
      </button>
      <button
        className="p-1 rounded hover:bg-blue-400/10 text-blue-400/70 hover:text-blue-400 transition-colors"
        onClick={onAddBroll}
        title="Add B-roll"
      >
        <Film className="h-3 w-3" />
      </button>
      <button
        className="p-1 rounded hover:bg-amber-400/10 text-amber-400/70 hover:text-amber-400 transition-colors"
        onClick={onRequestAI}
        title="AI suggestions"
      >
        <Sparkles className="h-3 w-3" />
      </button>
    </span>
  );
});
