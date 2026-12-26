import { NextRequest, NextResponse } from 'next/server'
import { IS_MOCK_MODE } from '@/config/data'
import {
  generateThumbnail,
  generateThumbnailFromVideo,
  type ThumbnailConfig,
  type ThumbnailStyle,
} from '@/server/thumbnail'

// Allow longer processing time for thumbnail generation (SAM2 + rendering)
export const maxDuration = 120

/**
 * POST /api/thumbnail/generate - Generate Instagram-style thumbnail
 *
 * Creates a thumbnail with text layered BEHIND the subject.
 *
 * Body:
 * - projectId?: string - Project ID (to fetch transcript and clips)
 * - videoUrl?: string - Direct video URL (alternative to projectId)
 * - frameBase64?: string - Direct frame image (alternative to videoUrl)
 * - title?: string - Custom title (optional, auto-generated from transcript)
 * - subtitle?: string - Optional subtitle text
 * - transcript?: string - Transcript for title generation
 * - style?: ThumbnailStyle - Styling options
 * - width?: number - Output width (default: 1080)
 * - height?: number - Output height (default: 1920)
 * - format?: 'png' | 'jpeg' | 'webp'
 * - saveToProject?: boolean - Save thumbnail to project in database
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const {
      projectId,
      videoUrl,
      frameBase64,
      title,
      subtitle,
      transcript,
      style,
      width = 1080,
      height = 1920,
      format = 'jpeg',
      quality = 85,
      saveToProject = false,
    } = body as {
      projectId?: string
      videoUrl?: string
      frameBase64?: string
      title?: string
      subtitle?: string
      transcript?: string
      style?: ThumbnailStyle
      width?: number
      height?: number
      format?: 'png' | 'jpeg' | 'webp'
      quality?: number
      saveToProject?: boolean
    }

    // Mock mode - return placeholder
    if (IS_MOCK_MODE) {
      return NextResponse.json({
        success: true,
        imageBase64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        title: title || 'MOCK THUMBNAIL',
        subtitle: subtitle || 'generated in mock mode',
        metadata: {
          width,
          height,
          format,
          maskGenerated: false,
          titleGenerated: false,
        },
      })
    }

    // Real mode - authenticate
    const { createClient, createServiceClient } = await import('@/database/server')
    const supabase = await createClient()

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Use service client for storage operations (bypasses RLS, but auth is validated above)
    const supabaseService = await createServiceClient()

    // If projectId is provided, fetch project data
    let transcriptText = transcript
    let projectVideoUrl = videoUrl
    const projectFrame = frameBase64

    if (projectId) {
      console.log(`[Thumbnail API] Loading project ${projectId}...`)

      // Fetch project
      const { data: project, error: projectError } = await supabase
        .from('projects')
        .select('id, name')
        .eq('id', projectId)
        .eq('user_id', user.id)
        .single()

      if (projectError || !project) {
        console.error('[Thumbnail API] Project not found:', projectError)
        return NextResponse.json(
          { error: 'Project not found' },
          { status: 404 }
        )
      }

      // Fetch clips separately
      const { data: clipsData, error: clipsError } = await supabase
        .from('clips')
        .select('id, file_path, duration_ms, order_index')
        .eq('project_id', projectId)
        .order('order_index', { ascending: true })

      const clips = clipsData as { id: string; file_path: string; duration_ms: number | null; order_index: number }[] | null

      if (clipsError) {
        console.error('[Thumbnail API] Failed to fetch clips:', clipsError)
      }

      console.log(`[Thumbnail API] Found ${clips?.length || 0} clips`)

      if (clips && clips.length > 0 && !projectVideoUrl && !projectFrame) {
        const firstClip = clips[0]
        console.log(`[Thumbnail API] First clip file_path: ${firstClip.file_path}`)

        // Get signed URL for video
        const { data: signedUrl, error: signedUrlError } = await supabaseService.storage
          .from('videos')
          .createSignedUrl(firstClip.file_path, 3600)

        if (signedUrlError) {
          console.error('[Thumbnail API] Failed to get signed URL:', signedUrlError)
        }

        if (signedUrl?.signedUrl) {
          projectVideoUrl = signedUrl.signedUrl
          console.log('[Thumbnail API] Got signed URL for video')
        }
      }

      // Get transcripts if not provided
      if (!transcriptText && clips && clips.length > 0) {
        const clipIds = clips.map(c => c.id)
        
        const { data: transcriptsData, error: transcriptsError } = await supabase
          .from('transcripts')
          .select('full_text, clip_id')
          .in('clip_id', clipIds)

        const transcripts = transcriptsData as { full_text: string | null; clip_id: string }[] | null

        if (transcriptsError) {
          console.error('[Thumbnail API] Failed to fetch transcripts:', transcriptsError)
        }

        if (transcripts && transcripts.length > 0) {
          transcriptText = transcripts
            .filter((t): t is { full_text: string; clip_id: string } => t.full_text !== null)
            .map(t => t.full_text)
            .join(' ')
          console.log(`[Thumbnail API] Got transcript: ${transcriptText?.slice(0, 100)}...`)
        }
      }
    }

    // If saveToProject with existing frameBase64, skip regeneration and just save
    if (saveToProject && frameBase64 && projectId) {
      console.log('[Thumbnail API] Saving existing thumbnail to project (skipping regeneration)')

      // Detect actual image format from data URL prefix (Gemini returns PNG)
      const formatMatch = frameBase64.match(/^data:image\/(\w+);base64,/)
      const actualFormat = formatMatch ? formatMatch[1] : 'png' // Default to png since Gemini returns png

      // Handle base64 that might still have the data URL prefix
      const cleanBase64 = frameBase64.replace(/^data:image\/\w+;base64,/, '')

      let thumbnailBuffer: Buffer
      try {
        thumbnailBuffer = Buffer.from(cleanBase64, 'base64')
        if (thumbnailBuffer.length === 0) {
          return NextResponse.json(
            { error: 'Invalid thumbnail data: empty buffer' },
            { status: 400 }
          )
        }
      } catch (bufferError) {
        console.error('[Thumbnail API] Failed to decode base64:', bufferError)
        return NextResponse.json(
          { error: 'Invalid thumbnail data: could not decode base64' },
          { status: 400 }
        )
      }

      const thumbnailPath = `${user.id}/thumbnails/${projectId}.${actualFormat}`

      const { error: uploadError } = await supabaseService.storage
        .from('thumbnails')
        .upload(thumbnailPath, thumbnailBuffer, {
          contentType: `image/${actualFormat}`,
          upsert: true,
        })

      if (uploadError) {
        console.error('[Thumbnail API] Failed to upload thumbnail:', uploadError)
        return NextResponse.json(
          {
            error: `Failed to save thumbnail: ${uploadError.message || 'Storage upload failed'}`,
            details: {
              storageError: uploadError.message,
              path: thumbnailPath,
              bufferSize: thumbnailBuffer.length,
            }
          },
          { status: 500 }
        )
      }

      // Get public URL
      const { data: publicUrl } = supabaseService.storage
        .from('thumbnails')
        .getPublicUrl(thumbnailPath)

      // Update project with thumbnail URL
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase.from('projects') as any)
        .update({ thumbnail_url: publicUrl.publicUrl })
        .eq('id', projectId)

      console.log(`[Thumbnail API] Saved thumbnail to project: ${publicUrl.publicUrl}`)

      return NextResponse.json({
        success: true,
        imageBase64: `data:image/${actualFormat};base64,${cleanBase64}`,
        imageUrl: publicUrl.publicUrl,
        title,
        subtitle,
        metadata: {
          width,
          height,
          format: actualFormat,
          savedToProject: true,
        },
      })
    }

    // Validate we have a source
    if (!projectVideoUrl && !projectFrame) {
      console.error('[Thumbnail API] No video source available')
      return NextResponse.json(
        {
          error: 'No video available for thumbnail generation. Please upload a video to the project first.',
          details: {
            projectId: projectId || null,
            hasVideoUrl: !!videoUrl,
            hasFrameBase64: !!frameBase64,
          }
        },
        { status: 400 }
      )
    }

    // Generate thumbnail
    const config: ThumbnailConfig = {
      title,
      subtitle,
      transcript: transcriptText,
      style,
      width,
      height,
      format,
      quality,
    }

    let result

    if (projectFrame) {
      // Use provided frame
      result = await generateThumbnail({
        ...config,
        frameBase64: projectFrame,
      })
    } else if (projectVideoUrl) {
      // Extract frame from video
      result = await generateThumbnailFromVideo(projectVideoUrl, config)
    }

    if (!result || !result.success) {
      return NextResponse.json(
        { error: result?.error || 'Thumbnail generation failed' },
        { status: 500 }
      )
    }

    // Save to project if requested
    if (saveToProject && projectId && result.imageBase64) {
      try {
        // Detect actual image format from data URL (Gemini returns PNG)
        const formatMatch = result.imageBase64.match(/^data:image\/(\w+);base64,/)
        const actualFormat = formatMatch ? formatMatch[1] : 'png'

        // Upload thumbnail to storage
        const cleanBase64 = result.imageBase64.replace(/^data:image\/\w+;base64,/, '')
        const thumbnailBuffer = Buffer.from(cleanBase64, 'base64')

        const thumbnailPath = `${user.id}/thumbnails/${projectId}.${actualFormat}`

        const { error: uploadError } = await supabaseService.storage
          .from('videos')
          .upload(thumbnailPath, thumbnailBuffer, {
            contentType: `image/${actualFormat}`,
            upsert: true,
          })

        if (uploadError) {
          console.error('[Thumbnail API] Failed to save to project:', uploadError)
        } else {
          // Get public URL
          const { data: publicUrl } = supabaseService.storage
            .from('videos')
            .getPublicUrl(thumbnailPath)

          // Update project with thumbnail URL
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (supabase.from('projects') as any)
            .update({ thumbnail_url: publicUrl.publicUrl })
            .eq('id', projectId)

          result.imageUrl = publicUrl.publicUrl
          console.log(`[Thumbnail API] Saved thumbnail to project: ${publicUrl.publicUrl}`)
        }
      } catch (saveError) {
        console.warn('[Thumbnail API] Failed to save thumbnail to project:', saveError)
      }
    }

    return NextResponse.json(result)
  } catch (error) {
    console.error('[Thumbnail API] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to generate thumbnail' },
      { status: 500 }
    )
  }
}

/**
 * GET /api/thumbnail/generate - Get thumbnail generation status
 */
export async function GET() {
  const { isReplicateConfigured } = await import('@/server/integrations/replicate')

  return NextResponse.json({
    available: true,
    features: {
      subjectSegmentation: isReplicateConfigured() || IS_MOCK_MODE,
      titleGeneration: !!process.env.ANTHROPIC_API_KEY || IS_MOCK_MODE,
    },
    defaultDimensions: {
      width: 1080,
      height: 1920,
      aspectRatio: '9:16',
    },
    supportedFormats: ['png', 'jpeg', 'webp'],
  })
}
