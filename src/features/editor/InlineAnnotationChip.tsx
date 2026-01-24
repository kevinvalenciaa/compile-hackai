"use client";

import { memo } from "react";
import { cn } from "@/shared/lib/utils";
import {
  Film,
  Sparkles,
  ArrowRightLeft,
  Type,
  X,
  Check,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import type { InlineAnnotation, CaptionStyleAnnotationData } from "@/shared/types";
import type { ExtendedCaptionStyle } from "@/shared/types/style";

// Helper to generate a short summary of a caption style
function getStyleSummary(style: ExtendedCaptionStyle): string {
  const parts: string[] = [];
  
  // Font size indicator
  if (style.fontSize >= 32) parts.push("Large");
  else if (style.fontSize <= 18) parts.push("Small");
  
  // Font weight indicator
  if (typeof style.fontWeight === "number" && style.fontWeight >= 700) {
    parts.push("Bold");
  }
  
  // Animation indicator
  if (style.animation && style.animation !== "none") {
    parts.push(style.animation.charAt(0).toUpperCase() + style.animation.slice(1));
  }
  
  return parts.length > 0 ? parts.join(" ") : "Custom";
}

interface InlineAnnotationChipProps {
  annotation: InlineAnnotation;
  onClick?: () => void;
  onRemove?: () => void;
  onAccept?: () => void;
  onReject?: () => void;
}

export const InlineAnnotationChip = memo(function InlineAnnotationChip({
  annotation,
  onClick,
  onRemove,
  onAccept,
  onReject,
}: InlineAnnotationChipProps) {
  const { type, data } = annotation;

  // Get icon and label based on annotation type
  const getChipContent = () => {
    switch (type) {
      case "broll":
        if (data.type === "broll") {
          return {
            icon: Film,
            label: data.query || "B-roll",
            color: "bg-blue-500/20 text-blue-400 border-blue-500/30",
            hoverColor: "hover:bg-blue-500/30",
          };
        }
        break;
      case "transition":
        if (data.type === "transition") {
          return {
            icon: ArrowRightLeft,
            label: data.transitionType,
            color: "bg-purple-500/20 text-purple-400 border-purple-500/30",
            hoverColor: "hover:bg-purple-500/30",
          };
        }
        break;
      case "caption_style":
        if (data.type === "caption_style") {
          const captionData = data as CaptionStyleAnnotationData;
          const style = captionData.style as ExtendedCaptionStyle;
          // Show preset name if available, otherwise show a style summary
          const label = captionData.presetName || getStyleSummary(style);
          return {
            icon: Type,
            label,
            color: "bg-green-500/20 text-green-400 border-green-500/30",
            hoverColor: "hover:bg-green-500/30",
            stylePreview: style,
          };
        }
        break;
      case "ai_suggestion":
        if (data.type === "ai_suggestion") {
          return {
            icon: Sparkles,
            label: data.description,
            color: "bg-amber-500/20 text-amber-400 border-amber-500/30",
            hoverColor: "hover:bg-amber-500/30",
            isPending: data.status === "pending",
          };
        }
        break;
    }

    return {
      icon: Film,
      label: type,
      color: "bg-muted text-muted-foreground border-border",
      hoverColor: "hover:bg-muted/80",
    };
  };

  const { icon: Icon, label, color, hoverColor, isPending, stylePreview } = getChipContent() as {
    icon: typeof Film;
    label: string;
    color: string;
    hoverColor: string;
    isPending?: boolean;
    stylePreview?: ExtendedCaptionStyle;
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 mx-1 px-2 py-0.5",
        "text-xs font-medium rounded-full border",
        "cursor-pointer transition-colors select-none",
        "align-middle",
        color,
        hoverColor
      )}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick?.();
        }
      }}
    >
      {/* Style color preview badge for caption styles */}
      {stylePreview ? (
        <span
          className="w-3 h-3 rounded-sm shrink-0 border border-white/20"
          style={{
            backgroundColor: stylePreview.highlightColor || stylePreview.color,
          }}
        />
      ) : (
        <Icon className="w-3 h-3 shrink-0" />
      )}
      <span className="max-w-[120px] truncate">{label}</span>
      
      {/* Action buttons for AI suggestions */}
      {isPending && (onAccept || onReject) && (
        <span className="flex items-center gap-0.5 ml-1 -mr-1">
          {onAccept && (
            <Button
              variant="ghost"
              size="icon"
              className="h-4 w-4 rounded-full hover:bg-green-500/30"
              onClick={(e) => {
                e.stopPropagation();
                onAccept();
              }}
            >
              <Check className="w-2.5 h-2.5 text-green-400" />
            </Button>
          )}
          {onReject && (
            <Button
              variant="ghost"
              size="icon"
              className="h-4 w-4 rounded-full hover:bg-red-500/30"
              onClick={(e) => {
                e.stopPropagation();
                onReject();
              }}
            >
              <X className="w-2.5 h-2.5 text-red-400" />
            </Button>
          )}
        </span>
      )}
      
      {/* Remove button for non-pending annotations */}
      {!isPending && onRemove && (
        <Button
          variant="ghost"
          size="icon"
          className="h-4 w-4 rounded-full -mr-1 hover:bg-destructive/30"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          <X className="w-2.5 h-2.5" />
        </Button>
      )}
    </span>
  );
});

// Smaller inline marker for quick visual indication
export const InlineAnnotationMarker = memo(function InlineAnnotationMarker({
  type,
  onClick,
}: {
  type: InlineAnnotation["type"];
  onClick?: () => void;
}) {
  const icons = {
    broll: Film,
    transition: ArrowRightLeft,
    caption_style: Type,
    ai_suggestion: Sparkles,
  };

  const colors = {
    broll: "text-blue-400",
    transition: "text-purple-400",
    caption_style: "text-green-400",
    ai_suggestion: "text-amber-400",
  };

  const Icon = icons[type];

  return (
    <span
      className={cn(
        "inline-flex items-center justify-center",
        "w-4 h-4 mx-0.5 rounded-full",
        "bg-muted/50 cursor-pointer",
        "hover:bg-muted transition-colors",
        colors[type]
      )}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      role="button"
      tabIndex={0}
    >
      <Icon className="w-2.5 h-2.5" />
    </span>
  );
});
