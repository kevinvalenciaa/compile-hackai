import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/database/server'

/**
 * GET /api/projects/[id]/segments - Get all segments for a project
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params

    if (!projectId) {
      return NextResponse.json({ error: 'Project ID is required' }, { status: 400 })
    }

    const supabase = await createClient()

    // Check authentication
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verify project ownership
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('id')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single()

    if (projectError || !project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    // Fetch segments using service client
    const serviceClient = await createServiceClient()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: segments, error: segmentsError } = await (serviceClient as any)
      .from('segments')
      .select('*')
      .eq('project_id', projectId)
      .order('order_index', { ascending: true })

    if (segmentsError) {
      console.error('Error fetching segments:', segmentsError)
      return NextResponse.json({ error: 'Failed to fetch segments' }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      segments: segments || [],
    })
  } catch (error) {
    console.error('Segments API error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch segments' },
      { status: 500 }
    )
  }
}
