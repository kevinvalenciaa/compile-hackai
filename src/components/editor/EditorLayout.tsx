'use client'

import { useEffect } from 'react'
import { useEditorStore } from '@/stores/editorStore'
import { EditorHeader } from './EditorHeader'
import { MediaBrowser } from './MediaBrowser'
import { ScriptEditor } from './ScriptEditor'
import { Timeline } from './Timeline'
import { Preview } from './Preview'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from '@/components/ui/resizable'
import type { Project, Clip, Segment, Transcript } from '@/types'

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

  useEffect(() => {
    initializeEditor(project, initialClips, initialSegments)
  }, [project, initialClips, initialSegments, initializeEditor])

  return (
    <div className="h-screen flex flex-col bg-background">
      <EditorHeader project={project} />

      <div className="flex-1 overflow-hidden">
        <ResizablePanelGroup direction="horizontal" className="h-full">
          {/* Left Panel - Media Browser */}
          <ResizablePanel defaultSize={18} minSize={15} maxSize={30}>
            <div className="h-full overflow-hidden" style={{ minWidth: '200px' }}>
              <MediaBrowser projectId={project.id} />
            </div>
          </ResizablePanel>

          <ResizableHandle withHandle />

          {/* Center Panel - Editor Tabs */}
          <ResizablePanel defaultSize={52} minSize={30}>
            <Tabs
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as 'script' | 'timeline' | 'preview')}
              className="h-full flex flex-col"
            >
              <div className="border-b px-4">
                <TabsList className="h-12">
                  <TabsTrigger value="script">Script</TabsTrigger>
                  <TabsTrigger value="timeline">Timeline</TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="script" className="flex-1 m-0 overflow-hidden">
                <ScriptEditor />
              </TabsContent>

              <TabsContent value="timeline" className="flex-1 m-0 overflow-hidden">
                <Timeline />
              </TabsContent>
            </Tabs>
          </ResizablePanel>

          <ResizableHandle withHandle />

          {/* Right Panel - Preview */}
          <ResizablePanel defaultSize={30} minSize={20} maxSize={45}>
            <div className="h-full overflow-hidden" style={{ minWidth: '280px' }}>
              <Preview />
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </div>
  )
}
