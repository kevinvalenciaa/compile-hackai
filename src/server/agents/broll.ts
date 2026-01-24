import type { Segment } from '@/shared/types'
import type { AgentContext, AgentResult } from './orchestrator'
import { nanoid } from 'nanoid'
import { searchPexelsVideos } from '@/server/integrations/pexels'

export async function brollAgent(
  context: AgentContext,
  params: Record<string, string>
): Promise<AgentResult> {
  try {
    const query = params.query || params.description || context.selection?.text || ''

    if (!query) {
      return {
        success: false,
        error: 'No search query provided for B-roll',
      }
    }

    // Search for B-roll footage
    const videos = await searchPexelsVideos(query, 3)

    if (!videos || videos.length === 0) {
      return {
        success: false,
        error: `No B-roll footage found for: ${query}`,
      }
    }

    // Pick the first (most relevant) video
    const selectedVideo = videos[0]

    // Find the best quality file (prefer HD)
    const videoFile = selectedVideo.video_files.find(
      (f: { quality: string }) => f.quality === 'hd'
    ) || selectedVideo.video_files[0]

    if (!videoFile) {
      return {
        success: false,
        error: 'No suitable video file found',
      }
    }

    // Calculate timing
    const startMs = context.selection?.startMs || 0
    const endMs = context.selection?.endMs || startMs + 3000 // Default 3 second B-roll

    // Create B-roll segment
    const segment: Segment = {
      id: nanoid(),
      project_id: context.projectId,
      clip_id: null,
      type: 'broll',
      start_ms: startMs,
      end_ms: endMs,
      order_index: 0,
      properties: {
        brollUrl: videoFile.link,
        brollSource: 'pexels',
      },
      created_at: new Date().toISOString(),
    }

    return {
      success: true,
      segments: [segment],
    }
  } catch (error) {
    console.error('B-roll agent error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'B-roll agent failed',
    }
  }
}
