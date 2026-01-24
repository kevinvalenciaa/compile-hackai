import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/database/server'
import type { Segment } from '@/shared/types'

// UUID v4 validation regex
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isValidUUID(id: string): boolean {
  return UUID_REGEX.test(id)
}

// GET - Fetch all segments for a project
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await params

    if (!isValidUUID(projectId)) {
      return NextResponse.json({ error: 'Invalid project ID format' }, { status: 400 })
    }

    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verify project belongs to user
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: project } = await (supabase as any)
      .from('projects')
      .select('id')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single()

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from('segments')
      .select('*')
      .eq('project_id', projectId)
      .order('order_index', { ascending: true })

    if (error) {
      console.error('Segments fetch error:', error)
      return NextResponse.json({ error: 'Failed to fetch segments' }, { status: 500 })
    }

    return NextResponse.json({ data })
  } catch (error) {
    console.error('Segments GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST - Create a new segment
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await params

    if (!isValidUUID(projectId)) {
      return NextResponse.json({ error: 'Invalid project ID format' }, { status: 400 })
    }

    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verify project belongs to user
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: project } = await (supabase as any)
      .from('projects')
      .select('id')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single()

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    let body
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const { segment } = body as { segment: Partial<Segment> }

    if (!segment) {
      return NextResponse.json({ error: 'Segment data required' }, { status: 400 })
    }

    // Validate required fields
    if (!segment.type || !['video', 'broll', 'transition', 'caption'].includes(segment.type)) {
      return NextResponse.json({ error: 'Valid segment type required' }, { status: 400 })
    }

    if (typeof segment.start_ms !== 'number' || typeof segment.end_ms !== 'number') {
      return NextResponse.json({ error: 'start_ms and end_ms required' }, { status: 400 })
    }

    if (segment.end_ms <= segment.start_ms) {
      return NextResponse.json({ error: 'end_ms must be greater than start_ms' }, { status: 400 })
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from('segments')
      .insert({
        id: segment.id,
        project_id: projectId,
        clip_id: segment.clip_id || null,
        type: segment.type,
        start_ms: segment.start_ms,
        end_ms: segment.end_ms,
        order_index: segment.order_index || 0,
        properties: segment.properties || {},
      })
      .select()
      .single()

    if (error) {
      console.error('Segment creation error:', error)
      return NextResponse.json({ error: 'Failed to create segment' }, { status: 500 })
    }

    return NextResponse.json({ data })
  } catch (error) {
    console.error('Segments POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PUT - Bulk upsert segments (for save operation)
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await params

    if (!isValidUUID(projectId)) {
      return NextResponse.json({ error: 'Invalid project ID format' }, { status: 400 })
    }

    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verify project belongs to user
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: project } = await (supabase as any)
      .from('projects')
      .select('id')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single()

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    let body
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const { segments } = body as { segments: Segment[] }

    if (!Array.isArray(segments)) {
      return NextResponse.json({ error: 'Segments array required' }, { status: 400 })
    }

    // Validate and fix segment IDs - ensure they're valid UUIDs
    const validatedSegments = segments.map(s => ({
      ...s,
      // If ID is not a valid UUID, generate a new one
      id: isValidUUID(s.id) ? s.id : crypto.randomUUID(),
    }))

    // Get existing segment IDs for this project
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: existingSegments } = await (supabase as any)
      .from('segments')
      .select('id')
      .eq('project_id', projectId)

    const existingIds = new Set<string>((existingSegments || []).map((s: { id: string }) => s.id))
    const newIds = new Set<string>(validatedSegments.map(s => s.id))

    // Delete segments that no longer exist
    const toDelete = [...existingIds].filter((id: string) => !newIds.has(id))
    if (toDelete.length > 0) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any)
        .from('segments')
        .delete()
        .in('id', toDelete)
    }

    // Upsert all current segments
    if (validatedSegments.length > 0) {
      const segmentsToUpsert = validatedSegments.map(s => ({
        id: s.id,
        project_id: projectId,
        clip_id: s.clip_id || null,
        type: s.type,
        start_ms: s.start_ms,
        end_ms: s.end_ms,
        order_index: s.order_index || 0,
        properties: s.properties || {},
      }))

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase as any)
        .from('segments')
        .upsert(segmentsToUpsert, { onConflict: 'id' })

      if (error) {
        console.error('Segments upsert error:', error)
        return NextResponse.json({ error: 'Failed to save segments' }, { status: 500 })
      }
    }

    return NextResponse.json({ success: true, count: validatedSegments.length })
  } catch (error) {
    console.error('Segments PUT error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE - Delete a specific segment
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await params

    if (!isValidUUID(projectId)) {
      return NextResponse.json({ error: 'Invalid project ID format' }, { status: 400 })
    }

    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verify project belongs to user
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: project } = await (supabase as any)
      .from('projects')
      .select('id')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single()

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    const { searchParams } = new URL(request.url)
    const segmentId = searchParams.get('segmentId')

    if (!segmentId) {
      return NextResponse.json({ error: 'Segment ID required' }, { status: 400 })
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any)
      .from('segments')
      .delete()
      .eq('id', segmentId)
      .eq('project_id', projectId)

    if (error) {
      console.error('Segment deletion error:', error)
      return NextResponse.json({ error: 'Failed to delete segment' }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Segments DELETE error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
