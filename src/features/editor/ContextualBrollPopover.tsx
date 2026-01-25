"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useBrollStore, createBrollSegment } from "@/shared/stores/brollStore";
import { useEditorStore } from "@/shared/stores/editorStore";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";
import { toast } from "sonner";
import {
  Search,
  RefreshCw,
  Loader2,
  Film,
  AlertCircle,
  Check,
} from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";

interface ContextualBrollPopoverProps {
  initialQuery: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  insertPosition: { startMs: number; endMs: number };
  currentBrollPexelsId?: number | null;
  onComplete: (success: boolean) => void;
  trigger: React.ReactNode;
}

export function ContextualBrollPopover({
  initialQuery,
  isOpen,
  onOpenChange,
  insertPosition,
  currentBrollPexelsId,
  onComplete,
  trigger,
}: ContextualBrollPopoverProps) {
  const { videos, isLoading, error, fetchVideos } = useBrollStore();
  const { project, addSegment } = useEditorStore();

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [isInserting, setIsInserting] = useState(false);
  const [hoveredVideoId, setHoveredVideoId] = useState<number | null>(null);
  const videoRefs = useRef<Map<number, HTMLVideoElement>>(new Map());
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      // Use a small timeout to ensure popover animation is started
      setTimeout(() => {
        inputRef.current?.focus();
        if (searchQuery) fetchVideos(searchQuery, true);
      }, 50);
    }
  }, [isOpen, searchQuery, fetchVideos]);

  // Handle Search
  const handleSearch = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault();
      if (searchQuery.trim()) {
        fetchVideos(searchQuery, true);
      }
    },
    [searchQuery, fetchVideos],
  );

  // Handle Selection
  const handleSelect = useCallback(
    async (videoId: number) => {
      const video = videos.find((v) => v.id === videoId);
      if (!video || !project?.id) return;

      setIsInserting(true);

      const duration = insertPosition.endMs - insertPosition.startMs;
      const clampedDuration = Math.max(1000, Math.min(duration, 10000));

      try {
        const segment = createBrollSegment(
          video,
          project.id,
          insertPosition,
          clampedDuration,
        );
        addSegment(segment);
        toast.success(`added B-roll via ${video.photographer}`);
        onComplete(true);
        onOpenChange(false);
      } catch (err) {
        toast.error("failed to add b-roll");
        console.error(err);
      } finally {
        setIsInserting(false);
      }
    },
    [videos, project, insertPosition, addSegment, onComplete, onOpenChange],
  );

  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        className="w-[340px] p-3 shadow-xl border-border/50 backdrop-blur-md bg-card/95"
        align="center"
        sideOffset={8}
      >
        <div className="flex flex-col gap-3">
          {/* Header & Search */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                ref={inputRef}
                placeholder="Search B-roll..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                className="pl-8 h-8 text-xs bg-muted/50 border-transparent focus:bg-background focus:border-input transition-all"
              />
            </div>
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8 ml-auto"
              onClick={() => handleSearch()}
              disabled={isLoading}
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", isLoading && "animate-spin")}
              />
            </Button>
          </div>

          {/* Grid */}
          <div className="grid grid-cols-3 gap-2 max-h-[240px] overflow-y-auto pr-1">
            {isLoading && videos.length === 0 && (
              <>
                {[...Array(6)].map((_, i) => (
                  <Skeleton key={i} className="aspect-[9/16] rounded-md" />
                ))}
              </>
            )}

            {!isLoading && videos.length === 0 && (
              <div className="col-span-3 py-8 text-center text-xs text-muted-foreground">
                No videos found.
              </div>
            )}

            {videos.map((video) => (
              <button
                key={video.id}
                className={cn(
                  "relative aspect-[9/16] rounded-md overflow-hidden bg-muted group ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  "hover:ring-2 hover:ring-primary/50",
                  currentBrollPexelsId === video.id && "ring-2 ring-blue-500",
                )}
                onClick={() => handleSelect(video.id)}
                onMouseEnter={() => {
                  setHoveredVideoId(video.id);
                  const el = videoRefs.current.get(video.id);
                  if (el) {
                    el.currentTime = 0;
                    el.play().catch(() => {});
                  }
                }}
                onMouseLeave={() => {
                  setHoveredVideoId(null);
                  const el = videoRefs.current.get(video.id);
                  if (el) el.pause();
                }}
              >
                <img
                  src={video.thumbnailUrl}
                  alt={video.photographer}
                  className={cn(
                    "absolute inset-0 w-full h-full object-cover transition-opacity",
                    hoveredVideoId === video.id ? "opacity-0" : "opacity-100",
                  )}
                />
                {video.previewUrl && (
                  <video
                    ref={(el) => {
                      if (el) videoRefs.current.set(video.id, el);
                      else videoRefs.current.delete(video.id);
                    }}
                    src={video.previewUrl}
                    className={cn(
                      "absolute inset-0 w-full h-full object-cover",
                      hoveredVideoId === video.id ? "opacity-100" : "opacity-0",
                    )}
                    muted
                    loop
                    playsInline
                  />
                )}

                {/* Duration Badge */}
                <div className="absolute bottom-1 right-1 px-1 py-0.5 bg-black/60 rounded text-[9px] text-white">
                  {video.duration}s
                </div>

                {isInserting && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                    <Loader2 className="w-4 h-4 text-white animate-spin" />
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
