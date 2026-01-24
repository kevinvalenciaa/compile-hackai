import { NextRequest, NextResponse } from 'next/server'
import { IS_MOCK_MODE } from '@/config/data'
import { getAllPresets } from '@/server/style/presets'
import type { StyleProfile } from '@/shared/types/style'

/**
 * GET /api/style - List style profiles
 *
 * Query params:
 * - preset: 'true' to include presets
 * - saved: 'true' to include saved profiles (requires auth)
 */
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const includePresets = searchParams.get('presets') !== 'false'
    const includeSaved = searchParams.get('saved') !== 'false'

    const presets: StyleProfile[] = []
    const profiles: StyleProfile[] = []

    // Add presets
    if (includePresets) {
      presets.push(...getAllPresets())
    }

    // Add saved profiles from database
    if (includeSaved && !IS_MOCK_MODE) {
      const { createClient } = await import('@/database/server')
      const supabase = await createClient()

      const { data: { user } } = await supabase.auth.getUser()

      if (user) {
        const { data: savedProfiles } = await supabase
          .from('style_profiles')
          .select('*')
          .eq('user_id', user.id)
          .order('updated_at', { ascending: false })

        if (savedProfiles) {
          profiles.push(...(savedProfiles as unknown as StyleProfile[]))
        }
      }
    }

    // In mock mode, add mock saved profiles
    if (IS_MOCK_MODE && includeSaved) {
      const { MOCK_STYLE_PROFILES } = await import('@/config/data')
      profiles.push(...(MOCK_STYLE_PROFILES as unknown as StyleProfile[]))
    }

    return NextResponse.json({
      presets,
      profiles,
    })
  } catch (error) {
    console.error('Style list error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch style profiles' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/style - Create a new style profile
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { name, description, caption_style, color_grading, pacing, text_positioning } = body

    if (!name) {
      return NextResponse.json(
        { error: 'Name is required' },
        { status: 400 }
      )
    }

    // Mock mode - return a fake profile
    if (IS_MOCK_MODE) {
      const mockProfile: StyleProfile = {
        id: `mock-${Date.now()}`,
        user_id: 'mock-user',
        name,
        description: description || null,
        thumbnail_url: null,
        source_video_url: null,
        caption_style: caption_style || getAllPresets()[0].caption_style,
        color_grading: color_grading || getAllPresets()[0].color_grading,
        pacing: pacing || getAllPresets()[0].pacing,
        text_positioning: text_positioning || getAllPresets()[0].text_positioning,
        is_public: false,
        use_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }

      return NextResponse.json({ profile: mockProfile })
    }

    // Real mode - save to database
    const { createClient, createServiceClient } = await import('@/database/server')
    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const serviceClient = await createServiceClient()

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: profile, error } = await (serviceClient as any)
      .from('style_profiles')
      .insert({
        user_id: user.id,
        name,
        description,
        caption_style: caption_style || {},
        color_grading: color_grading || {},
        pacing: pacing || {},
        text_positioning: text_positioning || {},
      })
      .select()
      .single()

    if (error) {
      console.error('Style creation error:', error)
      return NextResponse.json(
        { error: 'Failed to create style profile' },
        { status: 500 }
      )
    }

    return NextResponse.json({ profile })
  } catch (error) {
    console.error('Style creation error:', error)
    return NextResponse.json(
      { error: 'Failed to create style profile' },
      { status: 500 }
    )
  }
}
