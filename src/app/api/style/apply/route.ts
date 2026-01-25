import { NextRequest, NextResponse } from 'next/server'
import { IS_MOCK_MODE } from '@/config/data'
import { nanoid } from 'nanoid'
import { getAllPresets, getPreset } from '@/server/style/presets'
import type {
  StyleProfile,
  ExtendedCaptionStyle,
  StyleApplicationOptions,
} from '@/shared/types/style'
import type { CaptionStyle, Segment } from '@/shared/types'

// Allow longer processing time for style application
export const maxDuration = 60

/**
 * Convert ExtendedCaptionStyle to basic CaptionStyle
 */
function toBasicCaptionStyle(extended: ExtendedCaptionStyle): CaptionStyle {
  return {
    fontFamily: extended.fontFamily,
    fontSize: extended.fontSize,
    fontWeight:
      typeof extended.fontWeight === 'number'
        ? extended.fontWeight
        : parseInt(String(extended.fontWeight), 10) || 700,
    color: extended.color,
    backgroundColor: extended.backgroundColor,
    position: extended.position,
    animation:
      extended.animation === 'typewriter' ||
      extended.animation === 'bounce' ||
      extended.animation === 'slide'
        ? 'pop'
        : extended.animation,
    highlightColor: extended.highlightColor || undefined,
  }
}

/**
 * POST /api/style/apply - Apply a style profile to a project
 *
 * Body:
 * - projectId: ID of the project to apply style to
 * - profileId: ID of the style profile (or preset name)
 * - options: StyleApplicationOptions
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { projectId, profileId, options = {} } = body as {
      projectId: string
      profileId: string
      options?: Partial<StyleApplicationOptions>
    }

    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 })
    }

    if (!profileId) {
      return NextResponse.json({ error: 'profileId is required' }, { status: 400 })
    }

    const applicationOptions: StyleApplicationOptions = {
      applyCaptions: options.applyCaptions ?? true,
      applyColorGrading: options.applyColorGrading ?? true,
      applyPacing: options.applyPacing ?? false,
      applyTextBehindSubject: options.applyTextBehindSubject ?? true,
      intensity: options.intensity ?? 1.0,
    }

    // Mock mode
    if (IS_MOCK_MODE) {
      const preset = getPreset('mrbeast') || getAllPresets()[0]
      return NextResponse.json({
        success: true,
        message: 'Style applied (mock mode)',
        segmentsCreated: 0,
        appliedStyle: {
          captionStyle: toBasicCaptionStyle(preset.caption_style),
          extendedCaptionStyle: preset.caption_style,
          colorGrading: preset.color_grading,
        },
      })
    }

    // Real mode - authenticate and fetch data
    const { createClient, createServiceClient } = await import('@/database/server')
    const supabase = await createClient()

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verify project ownership
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('id, settings')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single()

    if (projectError || !project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    // Type assertion for project settings
    const projectWithSettings = project as { id: string; settings: Record<string, unknown> | null }

    // Get the style profile
    let styleProfile: StyleProfile | null = null

    // First check if it's a preset name
    const preset = getPreset(profileId)
    if (preset) {
      styleProfile = preset
    } else {
      // Try to fetch from database
      const serviceClient = await createServiceClient()
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: dbProfile } = await (serviceClient as any)
        .from('style_profiles')
        .select('*')
        .eq('id', profileId)
        .single()

      if (dbProfile) {
        styleProfile = {
          id: dbProfile.id,
          user_id: dbProfile.user_id,
          name: dbProfile.name,
          description: dbProfile.description,
          thumbnail_url: dbProfile.thumbnail_url,
          source_video_url: dbProfile.source_video_url,
          caption_style: dbProfile.caption_style,
          color_grading: dbProfile.color_grading,
          pacing: dbProfile.pacing,
          text_positioning: dbProfile.text_positioning,
          is_public: dbProfile.is_public,
          use_count: dbProfile.use_count,
          created_at: dbProfile.created_at,
          updated_at: dbProfile.updated_at,
        }
      }
    }

    if (!styleProfile) {
      return NextResponse.json(
        { error: `Style profile not found: ${profileId}` },
        { status: 404 }
      )
    }

    const serviceClient = await createServiceClient()

    // Fetch all clips for the project with their transcripts
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: clips, error: clipsError } = await (serviceClient as any)
      .from('clips')
      .select('id, file_path, file_name, duration_ms, order_index')
      .eq('project_id', projectId)
      .order('order_index', { ascending: true })

    if (clipsError) {
      console.error('Error fetching clips:', clipsError)
      return NextResponse.json({ error: 'Failed to fetch clips' }, { status: 500 })
    }

    // Fetch transcripts for all clips
    const clipIds = (clips || []).map((c: { id: string }) => c.id)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: transcripts } = await (serviceClient as any)
      .from('transcripts')
      .select('id, clip_id, content')
      .in('clip_id', clipIds)

    // Create a map of clip_id to transcript
    const transcriptMap = new Map<string, { words: Array<{ text: string; start_ms: number; end_ms: number }> }>()
    for (const transcript of transcripts || []) {
      if (transcript.content?.words) {
        transcriptMap.set(transcript.clip_id, { words: transcript.content.words })
      }
    }

    // Calculate cumulative time offsets for each clip
    const clipOffsets = new Map<string, number>()
    let cumulativeOffset = 0
    for (const clip of clips || []) {
      clipOffsets.set(clip.id, cumulativeOffset)
      cumulativeOffset += clip.duration_ms || 0
    }

    // Delete existing caption segments for this project (to replace with new style)
    if (applicationOptions.applyCaptions) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (serviceClient as any)
        .from('segments')
        .delete()
        .eq('project_id', projectId)
        .eq('type', 'caption')
    }

    // Create caption segments for each word in each transcript
    const segments: Segment[] = []
    const captionStyle = toBasicCaptionStyle(styleProfile.caption_style)

    if (applicationOptions.applyCaptions) {
      let orderIndex = 0

      for (const clip of clips || []) {
        const transcript = transcriptMap.get(clip.id)
        if (!transcript?.words) continue

        const clipOffset = clipOffsets.get(clip.id) || 0

        for (const word of transcript.words) {
          segments.push({
            id: nanoid(),
            project_id: projectId,
            clip_id: clip.id,
            type: 'caption',
            start_ms: word.start_ms + clipOffset,
            end_ms: word.end_ms + clipOffset,
            order_index: orderIndex++,
            properties: {
              text: word.text,
              style: captionStyle,
              captionStyle: styleProfile.caption_style,
              styleProfileId: styleProfile.id,
              behindSubjectMask:
                applicationOptions.applyTextBehindSubject &&
                styleProfile.caption_style.behindSubject,
            },
            created_at: new Date().toISOString(),
          })
        }
      }

      // Insert all segments
      if (segments.length > 0) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { error: insertError } = await (serviceClient as any)
          .from('segments')
          .insert(
            segments.map((s) => ({
              project_id: s.project_id,
              clip_id: s.clip_id,
              type: s.type,
              start_ms: s.start_ms,
              end_ms: s.end_ms,
              order_index: s.order_index,
              properties: s.properties,
            }))
          )

        if (insertError) {
          console.error('Error inserting segments:', insertError)
          return NextResponse.json(
            { error: 'Failed to create caption segments' },
            { status: 500 }
          )
        }
      }
    }

    // Update project settings with color grading and title overlay if applicable
    const newSettings: Record<string, unknown> = {
      ...(projectWithSettings.settings || {}),
      appliedStyleId: styleProfile.id,
      captionStyle: styleProfile.caption_style,
      textStyleType: styleProfile.text_style_type || 'word_by_word',
    }

    // Add color grading if enabled
    if (applicationOptions.applyColorGrading) {
      newSettings.colorGrading = {
        enabled: true, // Mark as enabled for ExportModal to detect
        ...styleProfile.color_grading,
        // Map lutData to lutCubeData for export compatibility
        lutCubeData: styleProfile.color_grading?.lutData || null,
        intensity: applicationOptions.intensity,
      }
    }

    // Add title overlay if present (for layered thematic text styles)
    if (styleProfile.title_overlay && styleProfile.text_style_type === 'title_overlay') {
      newSettings.titleOverlay = styleProfile.title_overlay
    } else {
      // Clear any existing title overlay if switching to word-by-word
      newSettings.titleOverlay = null
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (serviceClient as any)
      .from('projects')
      .update({ settings: newSettings })
      .eq('id', projectId)

    // Update use_count for the profile (if it's from database, not a preset)
    if (!preset && styleProfile.id) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (serviceClient as any)
        .from('style_profiles')
        .update({ use_count: (styleProfile.use_count || 0) + 1 })
        .eq('id', styleProfile.id)
    }

    const isTitleOverlay = styleProfile.text_style_type === 'title_overlay'

    return NextResponse.json({
      success: true,
      message: isTitleOverlay
        ? `Applied "${styleProfile.name}" title overlay style`
        : `Applied "${styleProfile.name}" style to ${segments.length} words`,
      segmentsCreated: segments.length,
      appliedStyle: {
        captionStyle,
        extendedCaptionStyle: styleProfile.caption_style,
        colorGrading: applicationOptions.applyColorGrading
          ? styleProfile.color_grading
          : null,
        pacing: applicationOptions.applyPacing ? styleProfile.pacing : null,
        titleOverlay: styleProfile.title_overlay || null,
        textStyleType: styleProfile.text_style_type || 'word_by_word',
      },
      profileId: styleProfile.id,
      profileName: styleProfile.name,
    })
  } catch (error) {
    console.error('Style apply error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to apply style' },
      { status: 500 }
    )
  }
}
