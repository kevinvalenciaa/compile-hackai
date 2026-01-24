'use client'

import { useEffect, useState } from 'react'
import { useEditorStore } from '@/shared/stores/editorStore'
import { EditorHeader } from './EditorHeader'
import { MediaBrowser } from './MediaBrowser'
import { ScriptEditor } from './ScriptEditor'
import { Timeline } from './Timeline'
import { Preview } from './Preview'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from '@/shared/components/ui/resizable'
import { Button } from '@/shared/components/ui/button'
import { PanelLeftClose, PanelLeft } from 'lucide-react'
import type { Project, Clip, Segment, Transcript } from '@/shared/types'

interface EditorLayoutProps {
  project: Project
  initialClips: (Clip & { transcript: Transcript | null })[]
  initialSegments: Segment[]
}

export function EditorLayout({
  project,
  initialClips,
  initialSegments,
}: EditorLayoutProps) {
  const { initializeEditor, activeTab, setActiveTab } = useEditorStore()
  const [isMediaCollapsed, setIsMediaCollapsed] = useState(false)

  useEffect(() => {
    initializeEditor(project, initialClips, initialSegments)
  }, [project, initialClips, initialSegments, initializeEditor])

  return (
    <div className="h-screen flex flex-col bg-background">
      <EditorHeader project={project} />

      <div className="flex-1 overflow-hidden">
        <ResizablePanelGroup direction="horizontal">
          {/* Left Panel - Media Browser */}
          {!isMediaCollapsed && (
            <>
              <ResizablePanel defaultSize={15} minSize={10} maxSize={25}>
                <div className="h-full flex flex-col">
                  <div className="flex items-center justify-between p-2 border-b">
                    <span className="text-sm font-medium px-2">Media</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => setIsMediaCollapsed(true)}
                    >
                      <PanelLeftClose className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="flex-1 overflow-hidden">
                    <MediaBrowser projectId={project.id} />
                  </div>
                </div>
              </ResizablePanel>

              <ResizableHandle withHandle />
            </>
          )}

          {isMediaCollapsed && (
            <div className="flex items-start border-r bg-muted/30">
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 m-1"
                onClick={() => setIsMediaCollapsed(false)}
              >
                <PanelLeft className="h-4 w-4" />
              </Button>
            </div>
          )}

          {/* Center Panel - Editor Tabs */}
          <ResizablePanel defaultSize={55} minSize={40}>
            <Tabs
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as 'script' | 'timeline' | 'preview')}
              className="h-full flex flex-col gap-0"
            >
              <div className="flex items-stretch bg-background border-b">
                <TabsList variant="line" className="h-auto p-0 bg-transparent gap-0">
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
              </div>

              <TabsContent value="script" className="flex-1 m-0 overflow-hidden bg-background">
                <ScriptEditor />
              </TabsContent>

              <TabsContent value="timeline" className="flex-1 m-0 overflow-hidden bg-background">
                <Timeline />
              </TabsContent>
            </Tabs>
          </ResizablePanel>

          <ResizableHandle withHandle />

          {/* Right Panel - Preview */}
          <ResizablePanel defaultSize={30} minSize={20} maxSize={40}>
            <Preview />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </div>
  )
}
