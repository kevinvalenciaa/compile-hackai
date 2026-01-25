"use client";

import {
  memo,
  useLayoutEffect,
  useState,
  useRef,
  useEffect,
  useCallback,
} from "react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import {
  Trash2,
  Film,
  ArrowRightLeft,
  Sparkles,
  Type,
  RotateCcw,
  Pencil,
  X,
} from "lucide-react";
import { ContextualBrollPopover } from "./ContextualBrollPopover";
import { ContextualCaptionPopover } from "./ContextualCaptionPopover";
import { AISuggestionPanel } from "./AISuggestionPanel";
import { TransitionPicker } from "./TransitionPicker";
import type { CaptionPreset, TransitionType, ClipTransition } from "@/shared/types";
import type { ExtendedCaptionStyle } from "@/shared/types/style";

interface SelectionToolbarProps {
  selectedElementIds: string[];
  selectedText?: string;
  selectionRange?: { startMs: number; endMs: number } | null;
  hasDeletedInSelection: boolean;
  containerRef: React.RefObject<HTMLElement>;
  onDelete: () => void;
  onRestore: () => void;
  currentBrollPexelsId?: number | null;
  customCaptionPresets?: CaptionPreset[];
  activeCaptionPresetId?: string;

  // Transition props
  onSelectTransition: (type: TransitionType, duration: number, audioOffset?: number) => void;
  onRemoveTransition?: () => void;
  currentTransition?: ClipTransition | null;
  hasTransitionAtCutPoint?: boolean;

  // New props for editing/removal
  hasBrollInSelection?: boolean;
  hasCaptionInSelection?: boolean;
  onRemoveBroll?: () => void;
  onRemoveCaption?: () => void;
  openIntent?: "broll" | "caption" | "ai" | null;
  onOpenIntentHandled?: () => void;

  // Pending B-roll request from AI (to open gallery with specific query)
  pendingBrollRequest?: { query: string; startMs: number; endMs: number } | null;
  onPendingBrollHandled?: () => void;
}

export const SelectionToolbar = memo(function SelectionToolbar({
  selectedElementIds,
  selectedText = "",
  selectionRange,
  hasDeletedInSelection,
  containerRef,
  onDelete,
  onRestore,
  currentBrollPexelsId,
  customCaptionPresets,
  activeCaptionPresetId,
  onSelectTransition,
  onRemoveTransition,
  currentTransition,
  hasTransitionAtCutPoint,
  hasBrollInSelection,
  hasCaptionInSelection,
  onRemoveBroll,
  onRemoveCaption,
  openIntent,
  onOpenIntentHandled,
  pendingBrollRequest,
  onPendingBrollHandled,
}: SelectionToolbarProps) {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{
    top: number;
    left: number;
  } | null>(null);

  // Popover states
  const [isBrollOpen, setIsBrollOpen] = useState(false);
  const [isCaptionOpen, setIsCaptionOpen] = useState(false);
  const [isAIOpen, setIsAIOpen] = useState(false);
  const [isTransitionOpen, setIsTransitionOpen] = useState(false);
  const [brollQueryOverride, setBrollQueryOverride] = useState<string | null>(
    null,
  );

  const openBroll = useCallback(
    (query?: string) => {
      if (query) setBrollQueryOverride(query);
      setIsBrollOpen(true);
      setIsCaptionOpen(false);
      setIsAIOpen(false);
      setIsTransitionOpen(false);
    },
    [],
  );

  const openCaption = useCallback(() => {
    setIsCaptionOpen(true);
    setIsBrollOpen(false);
    setIsAIOpen(false);
    setIsTransitionOpen(false);
  }, []);

  const openAI = useCallback(() => {
    setIsAIOpen(true);
    setIsBrollOpen(false);
    setIsCaptionOpen(false);
    setIsTransitionOpen(false);
  }, []);

  const openTransition = useCallback(() => {
    setIsTransitionOpen(true);
    setIsBrollOpen(false);
    setIsCaptionOpen(false);
    setIsAIOpen(false);
  }, []);

  const handleBrollOpenChange = useCallback(
    (open: boolean) => {
      setIsBrollOpen(open);
      if (!open) setBrollQueryOverride(null);
      if (open) {
        setIsCaptionOpen(false);
        setIsAIOpen(false);
        setIsTransitionOpen(false);
      }
    },
    [],
  );

  const handleCaptionOpenChange = useCallback((open: boolean) => {
    setIsCaptionOpen(open);
    if (open) {
      setIsBrollOpen(false);
      setIsAIOpen(false);
      setIsTransitionOpen(false);
    }
  }, []);

  const handleAIOpenChange = useCallback((open: boolean) => {
    setIsAIOpen(open);
    if (open) {
      setIsBrollOpen(false);
      setIsCaptionOpen(false);
      setIsTransitionOpen(false);
    }
  }, []);

  const handleTransitionOpenChange = useCallback((open: boolean) => {
    setIsTransitionOpen(open);
    if (open) {
      setIsBrollOpen(false);
      setIsCaptionOpen(false);
      setIsAIOpen(false);
    }
  }, []);

  useEffect(() => {
    if (!openIntent) return;
    if (openIntent === "broll") openBroll();
    if (openIntent === "caption") openCaption();
    if (openIntent === "ai") openAI();
    onOpenIntentHandled?.();
  }, [openIntent, openBroll, openCaption, openAI, onOpenIntentHandled]);

  useEffect(() => {
    if (selectedElementIds.length > 0) return;
    setIsBrollOpen(false);
    setIsCaptionOpen(false);
    setIsAIOpen(false);
    setIsTransitionOpen(false);
    setBrollQueryOverride(null);
  }, [selectedElementIds.length]);

  // Handle transition selection from picker
  const handleTransitionSelect = useCallback(
    (type: TransitionType, duration: number, audioOffset?: number) => {
      onSelectTransition(type, duration, audioOffset);
      setIsTransitionOpen(false);
    },
    [onSelectTransition]
  );

  const handleTransitionRemove = useCallback(() => {
    onRemoveTransition?.();
    setIsTransitionOpen(false);
  }, [onRemoveTransition]);

  // Handle pending B-roll request from AI agent
  useEffect(() => {
    if (!pendingBrollRequest) return;
    // Open the B-roll gallery with the query from the AI
    openBroll(pendingBrollRequest.query);
    onPendingBrollHandled?.();
  }, [pendingBrollRequest, openBroll, onPendingBrollHandled]);

  // Calculate position based on selection using useLayoutEffect for DOM measurements
  useLayoutEffect(() => {
    const updatePosition = () => {
      if (selectedElementIds.length === 0) {
        setPosition(null);
        return;
      }

      // Find the DOM elements for the selection
      const container = containerRef.current;
      if (!container) {
        setPosition(null);
        return;
      }

      const selectedElements = selectedElementIds
        .map((id) => container.querySelector(`[data-element-id="${id}"]`))
        .filter(Boolean) as HTMLElement[];

      if (selectedElements.length === 0) {
        setPosition(null);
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
      left = Math.max(
        8,
        Math.min(left, container.clientWidth - toolbarWidth - 8),
      );
      top = Math.max(8, top);

      setPosition({ top, left });
    };

    updatePosition();
  }, [selectedElementIds, containerRef]);

  if (!position) {
    return null;
  }

  // Helper for popover completion
  const handleBrollDone = (success: boolean) => {
    if (success) setIsBrollOpen(false);
    setBrollQueryOverride(null);
  };

  const handleCaptionDone = () => {
    setIsCaptionOpen(false);
  };

  // Safe fallback range if missing
  const safeRange = selectionRange || { startMs: 0, endMs: 1000 };

  return (
    <TooltipProvider delayDuration={300}>
      <div
        ref={toolbarRef}
        className={cn(
          "absolute z-50 flex items-center gap-0.5",
          "bg-popover/95 backdrop-blur-sm border border-border",
          "rounded-lg shadow-lg px-1 py-1",
          "animate-in fade-in-0 zoom-in-95 duration-150",
          (isBrollOpen || isCaptionOpen || isAIOpen || isTransitionOpen) && "opacity-100", // prevent fading out if interacting
        )}
        style={{
          top: position.top,
          left: position.left,
        }}
        onMouseDown={(e) => e.preventDefault()} // Prevent losing selection
        onClick={(e) => e.stopPropagation()} // Prevent bubbling to editor container (which closes toolbar)
      >
        {/* Delete button (Text Content) */}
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
              Delete text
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

        {/* B-roll Controls */}
        {hasBrollInSelection ? (
          <>
            {/* Edit B-roll (Re-uses Popover but with different trigger/state potentially, or just re-opens) */}
            <ContextualBrollPopover
              isOpen={isBrollOpen}
              onOpenChange={handleBrollOpenChange}
              initialQuery={brollQueryOverride || selectedText || "video"}
              insertPosition={safeRange}
              currentBrollPexelsId={currentBrollPexelsId}
              onComplete={handleBrollDone}
              trigger={
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-blue-400 hover:text-blue-400 hover:bg-blue-400/10"
                  onClick={(e) => {
                    e.stopPropagation();
                    openBroll();
                  }}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
              }
            />

            {/* Remove B-roll */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-blue-400/70 hover:text-destructive hover:bg-destructive/10"
                  onClick={onRemoveBroll}
                >
                  <div className="relative">
                    <Film className="h-4 w-4" />
                    <div className="absolute -bottom-1 -right-1 bg-background rounded-full p-[1px]">
                      <X className="h-2 w-2" />
                    </div>
                  </div>
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">
                Remove B-roll
              </TooltipContent>
            </Tooltip>
          </>
        ) : (
          // Add B-roll
          <ContextualBrollPopover
            isOpen={isBrollOpen}
            onOpenChange={handleBrollOpenChange}
            initialQuery={brollQueryOverride || selectedText}
            insertPosition={safeRange}
            currentBrollPexelsId={null}
            onComplete={handleBrollDone}
            trigger={
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-blue-400 hover:text-blue-400 hover:bg-blue-400/10"
              >
                <Film className="h-4 w-4" />
              </Button>
            }
          />
        )}

        {/* Transition button with picker popover */}
        <Popover open={isTransitionOpen} onOpenChange={handleTransitionOpenChange}>
          <Tooltip>
            <TooltipTrigger asChild>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn(
                    "h-8 w-8",
                    hasTransitionAtCutPoint
                      ? "text-purple-400 bg-purple-400/20"
                      : "text-purple-400 hover:text-purple-400 hover:bg-purple-400/10"
                  )}
                >
                  <ArrowRightLeft className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs">
              {hasTransitionAtCutPoint ? "Edit transition" : "Add transition"}
            </TooltipContent>
          </Tooltip>
          <PopoverContent
            className="w-auto p-0 border-0 bg-transparent shadow-none"
            align="center"
            sideOffset={8}
          >
            <TransitionPicker
              currentTransition={currentTransition || null}
              onSelect={handleTransitionSelect}
              onRemove={hasTransitionAtCutPoint ? handleTransitionRemove : undefined}
              onClose={() => setIsTransitionOpen(false)}
              positionRelative={false}
            />
          </PopoverContent>
        </Popover>

        {/* Caption Controls */}
        {hasCaptionInSelection ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-green-400/70 hover:text-destructive hover:bg-destructive/10"
                onClick={onRemoveCaption}
              >
                <div className="relative">
                  <Type className="h-4 w-4" />
                  <div className="absolute -bottom-1 -right-1 bg-background rounded-full p-[1px]">
                    <X className="h-2 w-2" />
                  </div>
                </div>
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs">
              Remove Caption
            </TooltipContent>
          </Tooltip>
        ) : (
          <ContextualCaptionPopover
            isOpen={isCaptionOpen}
            onOpenChange={handleCaptionOpenChange}
            selectedText={selectedText}
            insertPosition={safeRange}
            onComplete={handleCaptionDone}
            customPresets={customCaptionPresets}
            activePresetId={activeCaptionPresetId}
            trigger={
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-green-400 hover:text-green-400 hover:bg-green-400/10"
              >
                <Type className="h-4 w-4" />
              </Button>
            }
          />
        )}

        <div className="w-px h-5 bg-border mx-0.5" />

        {/* AI suggestions button */}
        <Popover open={isAIOpen} onOpenChange={handleAIOpenChange}>
          <Tooltip>
            <TooltipTrigger asChild>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-amber-400 hover:text-amber-400 hover:bg-amber-400/10"
                >
                  <Sparkles className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs">
              AI suggestions
            </TooltipContent>
          </Tooltip>
          <PopoverContent
            className="w-[320px] p-3 shadow-xl border-border/50 backdrop-blur-md bg-card/95"
            align="center"
            sideOffset={8}
          >
            <AISuggestionPanel
              selectedElementIds={selectedElementIds}
              selectedText={selectedText}
              onClose={() => setIsAIOpen(false)}
              onBrollRequest={(query) => {
                setIsAIOpen(false);
                openBroll(query);
              }}
            />
          </PopoverContent>
        </Popover>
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
