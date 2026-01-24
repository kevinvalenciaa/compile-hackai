"use client";

import { useEffect, useState } from "react";
import { useEditorStore } from "@/shared/stores/editorStore";
import { useBrollStore } from "@/shared/stores/brollStore";
import { useStyleStore } from "@/shared/stores/styleStore";
import { EditorHeader } from "./EditorHeader";
import { MediaBrowser } from "./MediaBrowser";
import { ScriptEditor } from "./ScriptEditor";
import { Timeline } from "./Timeline";
import { Preview } from "./Preview";
import { BrollGalleryPanel } from "./BrollGalleryPanel";
import { StylePanel } from "./StylePanel";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/components/ui/tabs";
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from "@/shared/components/ui/resizable";
import { Button } from "@/shared/components/ui/button";
import { PanelRightClose, PanelRight } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import type { Project, Clip, Segment, Transcript } from "@/shared/types";

interface EditorLayoutProps {
  project: Project;
  initialClips: (Clip & { transcript: Transcript | null })[];
  initialSegments: Segment[];
}

export function EditorLayout({
  project,
  initialClips,
  initialSegments,
}: EditorLayoutProps) {
  const { initializeEditor, activeTab, setActiveTab } = useEditorStore();
  const { isPanelOpen: isBrollPanelOpen } = useBrollStore();
  const { isPanelOpen: isStylePanelOpen } = useStyleStore();
  const [isPreviewCollapsed, setIsPreviewCollapsed] = useState(false);
  const [rightPanelTab, setRightPanelTab] = useState<"preview" | "media">("preview");

  useEffect(() => {
    initializeEditor(project, initialClips, initialSegments);
  }, [project, initialClips, initialSegments, initializeEditor]);

  return (
    <div className="h-screen flex flex-col bg-background">
      <EditorHeader project={project} />

      <div className="flex-1 overflow-hidden flex">
        <ResizablePanelGroup direction="horizontal" className="flex-1">
          {/* Center Panel - Editor Tabs */}
          <ResizablePanel defaultSize={65} minSize={30}>
            <div className="h-full flex flex-col">
              <Tabs
                value={activeTab}
                onValueChange={(v) =>
                  setActiveTab(v as "script" | "timeline" | "preview")
                }
                className="h-full flex flex-col gap-0"
              >
                <div className="flex items-stretch justify-between bg-background border-b">
                  <TabsList
                    variant="line"
                    className="h-auto p-0 bg-transparent gap-0"
                  >
                    <TabsTrigger
                      value="script"
                      className="relative px-4 py-2 rounded-none border-0 bg-background shadow-none after:hidden data-[state=inactive]:text-muted-foreground"
                    >
                      Script
                    </TabsTrigger>
                    <div className="w-px bg-border self-stretch my-1.5" />
                    <TabsTrigger
                      value="timeline"
                      className="relative px-4 py-2 rounded-none border-0 bg-background shadow-none after:hidden data-[state=inactive]:text-muted-foreground"
                    >
                      Timeline
                    </TabsTrigger>
                  </TabsList>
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

                <TabsContent
                  value="script"
                  className="flex-1 m-0 overflow-hidden bg-background"
                >
                  <ScriptEditor />
                </TabsContent>

                <TabsContent
                  value="timeline"
                  className="flex-1 m-0 overflow-hidden bg-background"
                >
                  <Timeline />
                </TabsContent>
              </Tabs>
            </div>
          </ResizablePanel>

          {/* Resizable Handle */}
          {!isPreviewCollapsed && (
            <ResizableHandle className="w-1 bg-border/40 hover:bg-border transition-colors" />
          )}

          {/* Right Panel - Preview & Media Tabs */}
          <ResizablePanel 
            defaultSize={35} 
            minSize={20} 
            maxSize={50}
            collapsible
            collapsedSize={0}
            onCollapse={() => setIsPreviewCollapsed(true)}
            onExpand={() => setIsPreviewCollapsed(false)}
            className={cn(
              "transition-opacity duration-200",
              isPreviewCollapsed && "opacity-0"
            )}
          >
            <div className="h-full flex flex-col bg-background overflow-hidden">
              <div className="flex items-center justify-between border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 shrink-0">
                <div className="flex">
                  <button
                    onClick={() => setRightPanelTab("preview")}
                    className={cn(
                      "px-4 py-2 text-sm font-medium transition-colors",
                      rightPanelTab === "preview"
                        ? "text-foreground border-b-2 border-primary"
                        : "text-muted-foreground hover:text-foreground"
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
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Media
                  </button>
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
              <div className="flex-1 overflow-hidden">
                {rightPanelTab === "preview" ? (
                  <Preview />
                ) : (
                  <MediaBrowser projectId={project.id} />
                )}
              </div>
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>

        {/* B-Roll Gallery Panel - Slides in from right */}
        <div
          className={cn(
            "w-[400px] border-l bg-background transition-all duration-300 ease-in-out shrink-0",
            isBrollPanelOpen
              ? "translate-x-0 opacity-100"
              : "translate-x-full opacity-0 w-0 border-0"
          )}
        >
          {isBrollPanelOpen && <BrollGalleryPanel />}
        </div>

        {/* Style Cloning Panel - Slides in from right */}
        <div
          className={cn(
            "w-[400px] border-l bg-background transition-all duration-300 ease-in-out shrink-0",
            isStylePanelOpen
              ? "translate-x-0 opacity-100"
              : "translate-x-full opacity-0 w-0 border-0"
          )}
        >
          {isStylePanelOpen && <StylePanel />}
        </div>
      </div>
    </div>
  );
}
