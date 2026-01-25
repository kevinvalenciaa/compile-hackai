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
  Sparkles,
  X,
} from "lucide-react";

interface InsertPosition {
  startMs: number;
  endMs: number;
}

interface InlineBrollGalleryProps {
  initialQuery: string;
  insertPosition: InsertPosition;
  currentBrollPexelsId?: number | null;
  onComplete: (success: boolean, message: string) => void;
  onCancel: () => void;
}

export function InlineBrollGallery({
  initialQuery,
  insertPosition,
  currentBrollPexelsId,
  onComplete,
  onCancel,
}: InlineBrollGalleryProps) {
  const { videos, isLoading, error, hasMore, fetchVideos, loadMore } =
    useBrollStore();

  const { project, addSegment } = useEditorStore();

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [selectedVideoId, setSelectedVideoId] = useState<number | null>(null);
  const [hoveredVideoId, setHoveredVideoId] = useState<number | null>(null);
  const [isInserting, setIsInserting] = useState(false);
  const hoverTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const videoRefs = useRef<Map<number, HTMLVideoElement>>(new Map());
  const videoLoadedRef = useRef<Set<number>>(new Set());
  const isMountedRef = useRef(true);

  // Fetch videos on mount
  useEffect(() => {
    if (initialQuery) {
      fetchVideos(initialQuery, true);
    }
  }, [initialQuery, fetchVideos]);

  // Handle hover preview and cleanup
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current);
      }
      // Pause all videos on unmount to prevent AbortError
      videoRefs.current.forEach((video) => {
        video.pause();
      });
    };
  }, []);

  const handleMouseEnter = useCallback((videoId: number) => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
    }

    // Instant hover for better UX
    hoverTimeoutRef.current = setTimeout(() => {
      if (!isMountedRef.current) return;

      setHoveredVideoId(videoId);
      const videoEl = videoRefs.current.get(videoId);
      if (videoEl && videoEl.src) {
        // Reset to beginning and play
        videoEl.currentTime = 0;
        // Check if video is ready to play
        if (videoEl.readyState >= 2) {
          videoEl.play().catch(() => {
            // Silently ignore - AbortError is expected when user moves mouse quickly
          });
        } else {
          // Wait for video to be ready, then play
          const handleCanPlay = () => {
            videoEl.removeEventListener("canplay", handleCanPlay);
            if (isMountedRef.current) {
              videoEl.play().catch(() => {});
            }
          };
          videoEl.addEventListener("canplay", handleCanPlay);
          videoEl.load(); // Force load
        }
      }
    }, 100); // Reduced delay for faster response
  }, []);

  const handleMouseLeave = useCallback((videoId: number) => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
    }

    setHoveredVideoId(null);
    const videoEl = videoRefs.current.get(videoId);
    if (videoEl) {
      videoEl.pause();
      videoEl.currentTime = 0;
    }
  }, []);

  const handleSearch = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (searchQuery.trim()) {
        fetchVideos(searchQuery, true);
      }
    },
    [searchQuery, fetchVideos],
  );

  const handleSelectAndInsert = useCallback(
    async (videoId: number) => {
      const video = videos.find((v) => v.id === videoId);

      if (!video) {
        toast.error("Video not found");
        onComplete(false, "Video not found");
        return;
      }

      if (!project?.id) {
        toast.error("No project loaded - please refresh the page");
        onComplete(false, "No project loaded");
        return;
      }

      setSelectedVideoId(videoId);
      setIsInserting(true);

      // Calculate duration based on selection range
      const duration = insertPosition.endMs - insertPosition.startMs;
      const clampedDuration = Math.max(1000, Math.min(duration, 10000)); // 1-10 seconds

      try {
        // Create and add the segment
        const segment = createBrollSegment(
          video,
          project.id,
          insertPosition,
          clampedDuration,
        );

        addSegment(segment);

        // Small delay for visual feedback
        await new Promise((resolve) => setTimeout(resolve, 300));

        onComplete(
          true,
          `Added "${video.photographer}" B-roll (${(clampedDuration / 1000).toFixed(1)}s) at ${(insertPosition.startMs / 1000).toFixed(1)}s`,
        );
      } catch (err) {
        console.error("Failed to insert B-roll:", err);
        toast.error("Failed to insert B-roll");
        onComplete(false, "Failed to insert B-roll");
      } finally {
        setIsInserting(false);
      }
    },
    [videos, project, insertPosition, addSegment, onComplete],
  );

  const selectedVideo = videos.find((v) => v.id === selectedVideoId);

  return (
    <div className="flex flex-col gap-3 bg-transparent rounded-lg max-h-full">
      {/* Header */}
      <div className="flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Film className="h-3.5 w-3.5 text-primary" />
          <span className="font-medium text-foreground">
            {currentBrollPexelsId ? "Change B-Roll" : "Select B-Roll"}
          </span>
          <span className="text-primary">
            • {(insertPosition.startMs / 1000).toFixed(1)}s
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            Searching: &ldquo;{searchQuery}&rdquo;
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 -mr-1"
            onClick={onCancel}
            title="Close B-roll gallery"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Search */}
      <form onSubmit={handleSearch} className="flex gap-2 shrink-0">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search B-roll..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 h-9 text-sm"
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          size="sm"
          className="h-9 px-3"
          disabled={isLoading}
        >
          <RefreshCw
            className={cn("h-3.5 w-3.5", isLoading && "animate-spin")}
          />
        </Button>
      </form>

      {/* Loading State */}
      {isLoading && videos.length === 0 && (
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[9/16] rounded-md" />
          ))}
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="flex items-center gap-2 p-2 bg-destructive/10 rounded-md text-xs text-destructive">
          <AlertCircle className="h-3.5 w-3.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && videos.length === 0 && (
        <div className="flex flex-col items-center py-4 text-center">
          <Film className="h-6 w-6 text-muted-foreground mb-1" />
          <p className="text-xs text-muted-foreground">
            No videos found for &ldquo;{searchQuery}&rdquo;
          </p>
        </div>
      )}

      {/* Video Grid */}
      {videos.length > 0 && (
        <div
          className="grid grid-cols-4 gap-2.5 max-h-[280px] overflow-y-auto overflow-x-hidden pr-1 pb-1"
          style={{ gridAutoRows: "min-content" }}
        >
          {videos.map((video, index) => {
            const isSelected = selectedVideoId === video.id;
            const isHovered = hoveredVideoId === video.id;
            const isCurrent = currentBrollPexelsId === video.id;

            return (
              <button
                key={video.id}
                type="button"
                className={cn(
                  "relative isolate aspect-[9/16] rounded-lg overflow-hidden bg-muted transition-all duration-200",
                  "hover:ring-2 hover:ring-primary hover:shadow-lg hover:z-10",
                  isSelected && "ring-2 ring-primary z-10",
                  isCurrent && !isSelected && "ring-2 ring-blue-500 z-10",
                  isInserting && isSelected && "opacity-50",
                )}
                style={{
                  animationDelay: `${index * 30}ms`,
                  contain: "layout paint",
                }}
                onClick={() => handleSelectAndInsert(video.id)}
                onMouseEnter={() => handleMouseEnter(video.id)}
                onMouseLeave={() => handleMouseLeave(video.id)}
                disabled={isInserting}
              >
                {/* Thumbnail - absolutely positioned to not affect layout */}
                <img
                  src={video.thumbnailUrl}
                  alt={`By ${video.photographer}`}
                  className={cn(
                    "absolute inset-0 w-full h-full object-cover transition-opacity duration-200",
                    isHovered && "opacity-0",
                  )}
                  loading="lazy"
                />

                {/* Video Preview on Hover */}
                {video.previewUrl && (
                  <video
                    ref={(el) => {
                      if (el) videoRefs.current.set(video.id, el);
                      else videoRefs.current.delete(video.id);
                    }}
                    src={video.previewUrl}
                    className={cn(
                      "absolute inset-0 w-full h-full object-cover transition-opacity duration-200 pointer-events-none",
                      isHovered ? "opacity-100 visible" : "opacity-0 invisible",
                    )}
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    onLoadedData={() => {
                      videoLoadedRef.current.add(video.id);
                    }}
                    onError={(e) => {
                      console.debug("Video load error for", video.id, e);
                    }}
                  />
                )}

                {/* Photographer Badge */}
                <div className="absolute top-1 left-1 px-1.5 py-0.5 bg-black/60 backdrop-blur-sm rounded text-[9px] text-white/90 truncate max-w-[80%]">
                  {video.photographer}
                </div>

                {/* Current Badge */}
                {isCurrent && (
                  <div className="absolute top-1 right-1 px-1.5 py-0.5 bg-blue-500 rounded text-[9px] text-white font-medium">
                    Current
                  </div>
                )}

                {/* Duration Badge */}
                <div className="absolute bottom-1 right-1 px-1.5 py-0.5 bg-black/60 backdrop-blur-sm rounded text-[10px] text-white font-medium">
                  {video.duration}s
                </div>

                {/* Hover Play Indicator */}
                {isHovered && !isSelected && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-8 h-8 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center">
                      <div className="w-0 h-0 border-t-[6px] border-t-transparent border-l-[10px] border-l-white border-b-[6px] border-b-transparent ml-1" />
                    </div>
                  </div>
                )}

                {/* Selected/Inserting Overlay */}
                {isSelected && isInserting && (
                  <div className="absolute inset-0 bg-primary/30 backdrop-blur-[2px] flex items-center justify-center">
                    <Loader2 className="h-6 w-6 text-white animate-spin" />
                  </div>
                )}

                {isSelected && !isInserting && (
                  <div className="absolute inset-0 bg-primary/30 backdrop-blur-[2px] flex items-center justify-center">
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
                      <Check className="h-4 w-4 text-primary-foreground" />
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Load More */}
      {hasMore && videos.length > 0 && !isLoading && (
        <Button
          variant="ghost"
          size="sm"
          onClick={loadMore}
          className="text-xs h-7"
        >
          Load More
        </Button>
      )}
    </div>
  );
}
