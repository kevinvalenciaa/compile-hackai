"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useEditorStore } from "@/shared/stores/editorStore";
import { EditorHeader } from "./EditorHeader";
import { EditorLoadingOverlay } from "./EditorLoadingOverlay";
import { MediaBrowser } from "./MediaBrowser";
import { ScriptEditor } from "./ScriptEditor";
import { Preview } from "./Preview";
import { Timeline } from "./Timeline";
import { AIChatPanel } from "./AIChatPanel";
import { StylePanel } from "./StylePanel";
import { useStyleStore } from "@/shared/stores/styleStore";
// import { MusicPanel } from "./music/MusicPanel"; // TODO: Music functionality not working
import { Button } from "@/shared/components/ui/button";
import { PanelRightClose, PanelRight, ChevronDown, ChevronUp, Sparkles, Wand2 } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import type { Project, Clip, Segment, Transcript } from "@/shared/types";

interface EditorLayoutProps {
  project: Project;
  initialClips: (Clip & { transcript: Transcript | null })[];
  initialSegments: Segment[];
}

const MIN_PANEL_WIDTH = 280;
const MAX_PANEL_WIDTH = 600;
const DEFAULT_PANEL_WIDTH = 400;
const MIN_TIMELINE_HEIGHT = 100;
const MAX_TIMELINE_HEIGHT = 500;
const DEFAULT_TIMELINE_HEIGHT = 200;
const TIMELINE_COLLAPSED_HEIGHT = 36;

export function EditorLayout({
  project,
  initialClips,
  initialSegments,
}: EditorLayoutProps) {
  const { initializeEditor, isInitialized, isVideoReady, clips } = useEditorStore();
  const isEditorReady = isInitialized && (clips.length === 0 || isVideoReady);
  const [isPreviewCollapsed, setIsPreviewCollapsed] = useState(false);
  const [rightPanelTab, setRightPanelTab] = useState<"preview" | "media" | "ai" | "clone">(
    "preview",
  );
  const { openPanel: openStylePanel } = useStyleStore();
  const [panelWidth, setPanelWidth] = useState(DEFAULT_PANEL_WIDTH);
  const [isTimelineCollapsed, setIsTimelineCollapsed] = useState(false);
  const [timelineHeight, setTimelineHeight] = useState(DEFAULT_TIMELINE_HEIGHT);

  const isResizing = useRef(false);
  const isResizingTimeline = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const mainContentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    initializeEditor(project, initialClips, initialSegments);
  }, [project, initialClips, initialSegments, initializeEditor]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizing.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  const handleTimelineResizeMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizingTimeline.current = true;
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      // Handle right panel (width) resizing
      if (isResizing.current && containerRef.current) {
        const containerRect = containerRef.current.getBoundingClientRect();
        const newWidth = containerRect.right - e.clientX;
        const clampedWidth = Math.min(
          Math.max(newWidth, MIN_PANEL_WIDTH),
          MAX_PANEL_WIDTH,
        );
        setPanelWidth(clampedWidth);
      }

      // Handle timeline (height) resizing
      if (isResizingTimeline.current && mainContentRef.current) {
        const mainRect = mainContentRef.current.getBoundingClientRect();
        const newHeight = mainRect.bottom - e.clientY;
        const clampedHeight = Math.min(
          Math.max(newHeight, MIN_TIMELINE_HEIGHT),
          MAX_TIMELINE_HEIGHT,
        );
        setTimelineHeight(clampedHeight);
      }
    };

    const handleMouseUp = () => {
      isResizing.current = false;
      isResizingTimeline.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  return (
    <div className="h-screen flex flex-col bg-background relative">
      <EditorLoadingOverlay isReady={isEditorReady} />
      <EditorHeader project={project} />

      <div ref={mainContentRef} className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* Main content area */}
        <div ref={containerRef} className="flex-1 overflow-hidden flex min-h-0">
        {/* Center Panel - Script Editor */}
        <div className="flex-1 min-w-0 h-full flex flex-col">
          <div className="flex items-stretch justify-between bg-background border-b">
            <div className="px-4 py-2 text-sm font-medium">Script</div>
            {isPreviewCollapsed && (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 mr-2 text-muted-foreground hover:text-foreground"
                onClick={() => setIsPreviewCollapsed(false)}
                title="Show Preview Panel"
              >
                <PanelRight className="h-4 w-4" />
              </Button>
            )}
          </div>
          <div className="flex-1 min-h-0 overflow-hidden bg-background">
            <ScriptEditor />
          </div>
        </div>

        {/* Right Panel - Preview & Media Tabs (Sliding) */}
        <div
          className={cn(
            "shrink-0 flex transition-all duration-300 ease-in-out",
            isPreviewCollapsed ? "w-0" : "",
          )}
          style={{ width: isPreviewCollapsed ? 0 : panelWidth }}
        >
          {/* Resize Handle */}
          <div
            onMouseDown={handleMouseDown}
            className={cn(
              "w-1 bg-border/40 hover:bg-border cursor-col-resize transition-colors shrink-0",
              isPreviewCollapsed && "hidden",
            )}
          />

          {/* Panel Content */}
          <div
            className={cn(
              "flex-1 h-full flex flex-col bg-background overflow-hidden transition-transform duration-300 ease-in-out",
              isPreviewCollapsed ? "translate-x-full" : "translate-x-0",
            )}
          >
            <div className="flex items-center justify-between border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 shrink-0">
              <div className="flex">
                <button
                  onClick={() => setRightPanelTab("preview")}
                  className={cn(
                    "px-4 py-2 text-sm font-medium transition-colors",
                    rightPanelTab === "preview"
                      ? "text-foreground border-b-2 border-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Preview
                </button>
                <button
                  onClick={() => setRightPanelTab("media")}
                  className={cn(
                    "px-4 py-2 text-sm font-medium transition-colors",
                    rightPanelTab === "media"
                      ? "text-foreground border-b-2 border-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Media
                </button>
                <button
                  onClick={() => setRightPanelTab("ai")}
                  className={cn(
                    "px-4 py-2 text-sm font-medium transition-colors flex items-center gap-1.5",
                    rightPanelTab === "ai"
                      ? "text-foreground border-b-2 border-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  AI
                </button>
                <button
                  onClick={() => {
                    setRightPanelTab("clone");
                    openStylePanel("library");
                  }}
                  className={cn(
                    "px-4 py-2 text-sm font-medium transition-colors flex items-center gap-1.5",
                    rightPanelTab === "clone"
                      ? "text-foreground border-b-2 border-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Clone
                </button>
                {/* TODO: Music functionality not working
                <button
                  onClick={() => setRightPanelTab("music")}
                  className={cn(
                    "px-4 py-2 text-sm font-medium transition-colors",
                    rightPanelTab === "music"
                      ? "text-foreground border-b-2 border-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Music
                </button>
                */}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 mr-2 text-muted-foreground hover:text-foreground"
                onClick={() => setIsPreviewCollapsed(true)}
              >
                <PanelRightClose className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="flex-1 overflow-hidden flex flex-col">
              {rightPanelTab === "preview" && <Preview />}
              {rightPanelTab === "media" && <MediaBrowser projectId={project.id} />}
              {rightPanelTab === "ai" && <AIChatPanel />}
              {rightPanelTab === "clone" && <StylePanel />}
              {/* {rightPanelTab === "music" && <MusicPanel />} */}
            </div>
          </div>
        </div>

        </div>

        {/* Timeline panel */}
        <div
          className="shrink-0 bg-background flex flex-col"
          style={{
            height: isTimelineCollapsed ? TIMELINE_COLLAPSED_HEIGHT : timelineHeight
          }}
        >
          {/* Resize handle (only when not collapsed) */}
          {!isTimelineCollapsed && (
            <div
              onMouseDown={handleTimelineResizeMouseDown}
              className="h-1 bg-border/40 hover:bg-primary/50 cursor-row-resize transition-colors shrink-0"
            />
          )}

          {/* Timeline header */}
          <div className="h-9 px-4 flex items-center justify-between border-b bg-muted/30 shrink-0">
            <span className="text-sm font-medium">Timeline</span>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={() => setIsTimelineCollapsed(!isTimelineCollapsed)}
            >
              {isTimelineCollapsed ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </Button>
          </div>

          {/* Timeline content */}
          {!isTimelineCollapsed && (
            <div className="flex-1 min-h-0 overflow-hidden">
              <Timeline />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
