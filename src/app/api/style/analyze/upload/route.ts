import { NextRequest, NextResponse } from 'next/server'
import { IS_MOCK_MODE } from '@/config/data'
import { analyzeVideoStyleFromBlob } from '@/server/style/analyzer'
import { getAllPresets } from '@/server/style/presets'
import type { StyleProfile, StyleAnalysisProgress } from '@/shared/types/style'

// Allow up to 100MB file uploads
export const maxDuration = 300 // 5 minute timeout for processing
export const dynamic = 'force-dynamic'

/**
 * POST /api/style/analyze/upload - Analyze an uploaded video file to extract style
 *
 * Body (FormData):
 * - file: The video file (MP4, MOV, etc.)
 * - name: Name for the style profile
 * - save: Whether to save to database (default: true)
 */
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const file = formData.get('file') as File | null
    const name = formData.get('name') as string | null
    const saveStr = formData.get('save') as string | null
    const save = saveStr !== 'false'

    if (!file) {
      return NextResponse.json(
        { error: 'No file uploaded' },
        { status: 400 }
      )
    }

    if (!name) {
      return NextResponse.json(
        { error: 'name is required' },
        { status: 400 }
      )
    }

    // Validate file type
    const allowedTypes = [
      'video/mp4',
      'video/quicktime',
      'video/webm',
      'video/x-msvideo',
      'video/x-matroska',
      'video/x-m4v',
    ]

    if (!allowedTypes.includes(file.type) && !file.name.match(/\.(mp4|mov|webm|avi|mkv|m4v)$/i)) {
      return NextResponse.json(
        { error: 'Invalid file type. Please upload a video file (MP4, MOV, WebM, AVI, MKV, M4V)' },
        { status: 400 }
      )
    }

    // Check file size (limit to 100MB for now)
    const maxSize = 100 * 1024 * 1024 // 100MB
    if (file.size > maxSize) {
      return NextResponse.json(
        { error: 'File too large. Maximum size is 100MB' },
        { status: 400 }
      )
    }

    // Mock mode - return a preset-based mock result
    if (IS_MOCK_MODE) {
      const preset = getAllPresets()[0]
      const mockProfile: StyleProfile = {
        ...preset,
        id: `analyzed-${Date.now()}`,
        user_id: 'mock-user',
        name,
        description: `Extracted from uploaded file: ${file.name}`,
        source_video_url: null,
        is_public: false,
        use_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }

      return NextResponse.json({
        success: true,
        profile: mockProfile,
        message: 'Style analysis complete (mock mode)',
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

    // Convert File to Blob for analysis
    const arrayBuffer = await file.arrayBuffer()
    const blob = new Blob([arrayBuffer], { type: file.type })

    // Perform analysis
    const result = await analyzeVideoStyleFromBlob(
      blob,
      name,
      user.id,
      file.name,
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
