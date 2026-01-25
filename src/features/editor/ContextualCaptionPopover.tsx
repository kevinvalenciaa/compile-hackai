"use client";

import { useState, useCallback, useEffect } from "react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import type { ExtendedCaptionStyle } from "@/shared/types/style";
import type { CaptionPreset } from "@/shared/types";
import {
  SYSTEM_CAPTION_PRESETS,
  DEFAULT_CAPTION_STYLE,
} from "./captionPresets";
import { Check, Settings2, Palette } from "lucide-react";
import { createCaptionSegment } from "@/shared/stores/brollStore";
import { useEditorStore } from "@/shared/stores/editorStore";
import { toast } from "sonner";

interface ContextualCaptionPopoverProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  insertPosition: { startMs: number; endMs: number };
  selectedText: string;
  trigger: React.ReactNode;
  onComplete: () => void;
  customPresets?: CaptionPreset[];
  activePresetId?: string;
}

export function ContextualCaptionPopover({
  isOpen,
  onOpenChange,
  insertPosition,
  selectedText,
  trigger,
  onComplete,
  customPresets = [],
  activePresetId,
}: ContextualCaptionPopoverProps) {
  const { project, addSegment } = useEditorStore();
  const [hoveredPreset, setHoveredPreset] = useState<string | null>(null);

  const presets = [...SYSTEM_CAPTION_PRESETS, ...customPresets];

  const handleApply = useCallback(
    (preset: CaptionPreset) => {
      if (!project?.id) return;

      try {
        const segment = createCaptionSegment(
          project.id,
          insertPosition.startMs,
          insertPosition.endMs,
          preset.style,
          preset.id,
          selectedText,
        );
        addSegment(segment);
        toast.success(`applied "${preset.name}" style`);
        onComplete();
        onOpenChange(false);
      } catch (error) {
        console.error(error);
        toast.error("Failed to apply caption style");
      }
    },
    [
      project,
      insertPosition,
      selectedText,
      addSegment,
      onComplete,
      onOpenChange,
    ],
  );

  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        className="w-[280px] p-2 shadow-xl border-border/50 backdrop-blur-md bg-card/95"
        align="center"
        sideOffset={8}
      >
        <div className="flex flex-col gap-2">
          <div className="text-xs font-medium px-1 text-muted-foreground uppercase tracking-wider">
            Select Style
          </div>

          <div className="grid grid-cols-2 gap-2">
            {presets.map((preset) => (
              <button
                key={preset.id}
                className={cn(
                  "relative h-16 rounded-md border border-border bg-muted/30 hover:bg-muted hover:border-primary/50 transition-all flex items-center justify-center p-2 text-center overflow-hidden",
                  (hoveredPreset === preset.id ||
                    activePresetId === preset.id) &&
                    "ring-2 ring-primary ring-offset-1",
                )}
                onClick={() => handleApply(preset)}
                onMouseEnter={() => setHoveredPreset(preset.id)}
                onMouseLeave={() => setHoveredPreset(null)}
              >
                <span
                  className="text-sm truncate w-full"
                  style={{
                    fontFamily: preset.style.fontFamily,
                    fontWeight: preset.style.fontWeight as number,
                    color: preset.style.color,
                    textShadow: preset.style.shadow
                      ? `1px 1px 0px ${preset.style.shadow.color}`
                      : undefined,
                  }}
                >
                  {preset.name}
                </span>
              </button>
            ))}
          </div>

          <Button
            variant="ghost"
            size="sm"
            className="w-full text-xs h-7 text-muted-foreground hover:text-foreground"
          >
            <Settings2 className="w-3 h-3 mr-2" />
            Customize...
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
