import type { AgentContext, AgentResult } from './orchestrator'
import {
  generateThumbnailFromVideo,
  type ThumbnailStyle,
} from '@/server/thumbnail'
import { createClient } from '@/database/server'

/**
 * Thumbnail Agent
 *
 * Generates Instagram-style thumbnails with text behind subject.
 *
 * Params:
 * - text: Custom title text (optional)
 * - style: 'hook' | 'question' | 'statement' | 'how-to' (for title generation)
 * - position: 'top' | 'center' | 'bottom'
 * - color: Title color (hex)
 */
export async function thumbnailAgent(
  context: AgentContext,
  params: Record<string, string>
): Promise<AgentResult> {
  try {
    const { projectId, clips, transcript } = context
    const textOverlay = params.text || params.query || ''

    console.log('[ThumbnailAgent] Starting with projectId:', projectId)
    console.log('[ThumbnailAgent] Clips in context:', clips?.length || 0)

    // Create supabase client for database access
    const supabase = await createClient()

    // Build style from params
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const style: Record<string, any> = {}

    if (params.position) {
      style.titlePosition = params.position as 'top' | 'center' | 'bottom'
    }

    if (params.color) {
      style.titleColor = params.color
    }

    // Get transcript text if available
    let transcriptText = ''
    if (transcript && typeof transcript === 'object' && 'full_text' in transcript) {
      transcriptText = (transcript as { full_text?: string }).full_text || ''
    } else if (typeof transcript === 'string') {
      transcriptText = transcript
    }

    // Get video URL from first clip if available
    let videoUrl: string | undefined
    
    // Try to get from context first
    if (clips && clips.length > 0) {
      const firstClip = clips[0]
      if ('signedUrl' in firstClip) {
        videoUrl = (firstClip as { signedUrl?: string }).signedUrl
      } else if ('url' in firstClip) {
        videoUrl = (firstClip as { url?: string }).url
      }
    }

    // If no video URL from context, try to fetch from database
    if (!videoUrl && projectId) {
      console.log('[ThumbnailAgent] Fetching clips from database...')
      
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: dbClips, error: clipsError } = await (supabase.from('clips') as any)
        .select('id, file_path, order_index')
        .eq('project_id', projectId)
        .order('order_index', { ascending: true })
        .limit(1) as { data: Array<{ id: string; file_path: string; order_index: number }> | null; error: unknown }

      if (clipsError) {
        console.error('[ThumbnailAgent] Failed to fetch clips:', clipsError)
      }

      if (dbClips && dbClips.length > 0) {
        const firstClip = dbClips[0]
        console.log('[ThumbnailAgent] Found clip:', firstClip.file_path)

        const { data: signedUrl, error: signedUrlError } = await supabase.storage
          .from('videos')
          .createSignedUrl(firstClip.file_path, 3600)

        if (signedUrlError) {
          console.error('[ThumbnailAgent] Failed to get signed URL:', signedUrlError)
        }

        if (signedUrl?.signedUrl) {
          videoUrl = signedUrl.signedUrl
          console.log('[ThumbnailAgent] Got signed URL')
        }
      }

      // Also fetch transcript if not available
      if (!transcriptText && dbClips && dbClips.length > 0) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: transcripts } = await (supabase.from('transcripts') as any)
          .select('full_text')
          .eq('clip_id', dbClips[0].id)
          .limit(1) as { data: Array<{ full_text: string }> | null }

        if (transcripts && transcripts.length > 0 && transcripts[0].full_text) {
          transcriptText = transcripts[0].full_text
          console.log('[ThumbnailAgent] Got transcript')
        }
      }
    }

    if (!videoUrl) {
      return {
        success: false,
        error: 'No video available. Please upload a video to the project first.',
      }
    }

    console.log('[ThumbnailAgent] Generating thumbnail...')

    // Generate thumbnail
    const result = await generateThumbnailFromVideo(videoUrl, {
      title: textOverlay || undefined,
      transcript: transcriptText,
      style,
      width: 1080,
      height: 1920,
    })

    if (!result.success) {
      return {
        success: false,
        error: result.error || 'Thumbnail generation failed',
      }
    }

    console.log('[ThumbnailAgent] Thumbnail generated successfully')

    return {
      success: true,
      thumbnailUrl: result.imageUrl,
      thumbnailBase64: result.imageBase64,
      title: result.title,
      subtitle: result.subtitle,
      metadata: result.metadata,
    }
  } catch (error) {
    console.error('[ThumbnailAgent] Error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Thumbnail agent failed',
    }
  }
}
