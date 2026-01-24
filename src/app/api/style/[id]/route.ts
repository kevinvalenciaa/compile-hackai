import { NextRequest, NextResponse } from 'next/server'
import { IS_MOCK_MODE } from '@/config/data'
import { getPreset, getAllPresets } from '@/server/style/presets'
import type { StyleProfile } from '@/shared/types/style'

/**
 * GET /api/style/[id] - Get a single style profile
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params

    // Check if it's a preset
    if (id.startsWith('preset-')) {
      const presetName = id.replace('preset-', '')
      const preset = getPreset(presetName)

      if (preset) {
        return NextResponse.json({ profile: preset })
      }
    }

    // Also check by name for presets
    const preset = getPreset(id)
    if (preset) {
      return NextResponse.json({ profile: preset })
    }

    // Mock mode - return mock profile
    if (IS_MOCK_MODE) {
      const mockProfile: StyleProfile = {
        ...getAllPresets()[0],
        id,
        name: 'Mock Profile',
      }
      return NextResponse.json({ profile: mockProfile })
    }

    // Real mode - fetch from database
    const { createClient } = await import('@/database/server')
    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: profile, error } = await (supabase as any)
      .from('style_profiles')
      .select('*')
      .eq('id', id)
      .single()

    if (error || !profile) {
      return NextResponse.json(
        { error: 'Style profile not found' },
        { status: 404 }
      )
    }

    // Check ownership or public access
    if ((profile as any).user_id !== user.id && !(profile as any).is_public) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      )
    }

    return NextResponse.json({ profile })
  } catch (error) {
    console.error('Style fetch error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch style profile' },
      { status: 500 }
    )
  }
}

/**
 * PUT /api/style/[id] - Update a style profile
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await request.json()

    // Cannot update presets
    if (id.startsWith('preset-')) {
      return NextResponse.json(
        { error: 'Cannot modify preset styles' },
        { status: 400 }
      )
    }

    // Mock mode
    if (IS_MOCK_MODE) {
      return NextResponse.json({
        profile: {
          ...getAllPresets()[0],
          id,
          ...body,
          updated_at: new Date().toISOString(),
        },
      })
    }

    // Real mode
    const { createClient, createServiceClient } = await import('@/database/server')
    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    // Verify ownership
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: existing } = await (supabase as any)
      .from('style_profiles')
      .select('user_id')
      .eq('id', id)
      .single()

    if (!existing || (existing as any).user_id !== user.id) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      )
    }

    const serviceClient = await createServiceClient()

    // Update allowed fields
    const updateData: Record<string, unknown> = {}
    const allowedFields = [
      'name',
      'description',
      'thumbnail_url',
      'caption_style',
      'color_grading',
      'pacing',
      'text_positioning',
      'is_public',
    ]

    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        updateData[field] = body[field]
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: profile, error } = await (serviceClient as any)
      .from('style_profiles')
      .update(updateData)
      .eq('id', id)
      .select()
      .single()

    if (error) {
      return NextResponse.json(
        { error: 'Failed to update style profile' },
        { status: 500 }
      )
    }

    return NextResponse.json({ profile })
  } catch (error) {
    console.error('Style update error:', error)
    return NextResponse.json(
      { error: 'Failed to update style profile' },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/style/[id] - Delete a style profile
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params

    // Cannot delete presets
    if (id.startsWith('preset-')) {
      return NextResponse.json(
        { error: 'Cannot delete preset styles' },
        { status: 400 }
      )
    }

    // Mock mode
    if (IS_MOCK_MODE) {
      return NextResponse.json({ success: true })
    }

    // Real mode
    const { createClient, createServiceClient } = await import('@/database/server')
    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    // Verify ownership
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: existing } = await (supabase as any)
      .from('style_profiles')
      .select('user_id')
      .eq('id', id)
      .single()

    if (!existing || (existing as any).user_id !== user.id) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      )
    }

    const serviceClient = await createServiceClient()

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (serviceClient as any)
      .from('style_profiles')
      .delete()
      .eq('id', id)

    if (error) {
      return NextResponse.json(
        { error: 'Failed to delete style profile' },
        { status: 500 }
      )
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Style delete error:', error)
    return NextResponse.json(
      { error: 'Failed to delete style profile' },
      { status: 500 }
    )
  }
}
