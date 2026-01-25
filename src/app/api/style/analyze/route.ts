import { NextRequest, NextResponse } from 'next/server'
import { IS_MOCK_MODE } from '@/config/data'
import { analyzeVideoStyle, validateVideoUrl } from '@/server/style/analyzer'
import type { StyleProfile, StyleAnalysisProgress } from '@/shared/types/style'

/**
 * POST /api/style/analyze - Analyze a video URL to extract style
 *
 * Body:
 * - videoUrl: URL of the reference video
 * - name: Name for the style profile
 * - save: Whether to save to database (default: true)
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { videoUrl, name, save = true } = body

    if (!videoUrl) {
      return NextResponse.json(
        { error: 'videoUrl is required' },
        { status: 400 }
      )
    }

    if (!name) {
      return NextResponse.json(
        { error: 'name is required' },
        { status: 400 }
      )
    }

    // Validate URL
    const validation = await validateVideoUrl(videoUrl)
    if (!validation.valid) {
      return NextResponse.json(
        { error: validation.error || 'Invalid video URL' },
        { status: 400 }
      )
    }

    // Mock mode - return a mock result with NEUTRAL defaults (not preset-based)
    // This ensures testing doesn't accidentally use preset styles
    if (IS_MOCK_MODE) {
      const mockProfile: StyleProfile = {
        id: `analyzed-${Date.now()}`,
        user_id: 'mock-user',
        name,
        description: `Extracted from: ${videoUrl} (MOCK MODE - Run with real APIs for actual extraction)`,
        thumbnail_url: null,
        source_video_url: videoUrl,
        caption_style: {
          fontFamily: 'Inter',
          fontSize: 32,
          fontWeight: 700,
          fontStyle: 'normal',
          color: '#ffffff',
          strokeColor: null,
          strokeWidth: 0,
          backgroundColor: 'transparent',  // IMPORTANT: No fake backgrounds
          position: 'bottom',
          textAlign: 'center',
          animation: 'none',
          highlightColor: null,
          letterSpacing: 0,
          lineHeight: 1.2,
          textTransform: 'none',
          textDecoration: 'none',
          shadow: null,
          behindSubject: false,
        },
        color_grading: {
          lutData: null,
          brightness: 0,
          contrast: 0,
          saturation: 0,
          temperature: 0,
          dominantColors: [],
        },
        pacing: {
          averageCutLengthMs: 2000,
          cutsPerMinute: 30,
          rhythmPattern: [],
        },
        text_positioning: {
          x: 0.5,
          y: 0.85,
          avoidSubject: false,
          subjectMaskEnabled: false,
        },
        is_public: false,
        use_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }

      return NextResponse.json({
        success: true,
        profile: mockProfile,
        message: 'Style analysis complete (MOCK MODE - Enable APIs for real extraction)',
      })
    }

    // Real mode - perform actual analysis
    const { createClient, createServiceClient } = await import('@/database/server')
    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    // Perform analysis
    const result = await analyzeVideoStyle(
      videoUrl,
      name,
      user.id,
      (progress: StyleAnalysisProgress) => {
        // Progress callback - could be used for SSE streaming
        console.log(`Analysis progress: ${progress.stage} - ${progress.progress}%`)
      }
    )

    if (!result.success || !result.profile) {
      return NextResponse.json(
        { error: result.error || 'Analysis failed' },
        { status: 500 }
      )
    }

    // Save to database if requested
    if (save) {
      const serviceClient = await createServiceClient()

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: savedProfile, error } = await (serviceClient as any)
        .from('style_profiles')
        .insert({
          user_id: user.id,
          name: result.profile.name,
          description: result.profile.description,
          thumbnail_url: result.profile.thumbnail_url,
          source_video_url: result.profile.source_video_url,
          caption_style: result.profile.caption_style,
          color_grading: result.profile.color_grading,
          pacing: result.profile.pacing,
          text_positioning: result.profile.text_positioning,
        })
        .select()
        .single()

      if (error) {
        console.error('Failed to save style profile:', error)
        // Return the profile anyway, just log the save failure
      } else if (savedProfile) {
        result.profile = {
          ...result.profile,
          id: savedProfile.id,
        }
      }
    }

    return NextResponse.json({
      success: true,
      profile: result.profile,
      message: 'Style analysis complete',
    })
  } catch (error) {
    console.error('Style analysis error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Analysis failed' },
      { status: 500 }
    )
  }
}
