import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/database/server'

// UUID v4 validation regex
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// Constants for validation
const MAX_NAME_LENGTH = 100
const MAX_DESCRIPTION_LENGTH = 500
const VALID_STATUSES = ['draft', 'processing', 'ready', 'exported']

function isValidUUID(id: string): boolean {
  return UUID_REGEX.test(id)
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params

    // Validate UUID format
    if (!isValidUUID(id)) {
      return NextResponse.json({ error: 'Invalid project ID format' }, { status: 400 })
    }

    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data, error } = await supabase
      .from('projects')
      .select(`
        *,
        clips (
          *,
          transcripts (*)
        ),
        segments (*)
      `)
      .eq('id', id)
      .eq('user_id', user.id)
      .single()

    if (error) {
      // PGRST116 = row not found
      if (error.code === 'PGRST116') {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 })
      }
      console.error('Project fetch error:', error)
      return NextResponse.json({ error: 'Failed to fetch project' }, { status: 500 })
    }

    if (!data) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    return NextResponse.json({ data })
  } catch (error) {
    console.error('Project GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params

    // Validate UUID format
    if (!isValidUUID(id)) {
      return NextResponse.json({ error: 'Invalid project ID format' }, { status: 400 })
    }

    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    let body
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const { name, description, status, settings, thumbnail_url } = body

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }

    // Validate name if provided
    if (name !== undefined) {
      if (typeof name !== 'string') {
        return NextResponse.json({ error: 'Name must be a string' }, { status: 400 })
      }
      const trimmedName = name.trim()
      if (trimmedName.length === 0) {
        return NextResponse.json({ error: 'Name cannot be empty' }, { status: 400 })
      }
      if (trimmedName.length > MAX_NAME_LENGTH) {
        return NextResponse.json({ error: `Name cannot exceed ${MAX_NAME_LENGTH} characters` }, { status: 400 })
      }
      updates.name = trimmedName
    }

    // Validate description if provided
    if (description !== undefined) {
      if (description !== null && typeof description !== 'string') {
        return NextResponse.json({ error: 'Description must be a string or null' }, { status: 400 })
      }
      if (typeof description === 'string') {
        const trimmedDesc = description.trim()
        if (trimmedDesc.length > MAX_DESCRIPTION_LENGTH) {
          return NextResponse.json({ error: `Description cannot exceed ${MAX_DESCRIPTION_LENGTH} characters` }, { status: 400 })
        }
        updates.description = trimmedDesc.length > 0 ? trimmedDesc : null
      } else {
        updates.description = null
      }
    }

    // Validate status if provided
    if (status !== undefined) {
      if (!VALID_STATUSES.includes(status)) {
        return NextResponse.json({ error: `Status must be one of: ${VALID_STATUSES.join(', ')}` }, { status: 400 })
      }
      updates.status = status
    }

    // Validate settings if provided (must be an object)
    if (settings !== undefined) {
      if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) {
        return NextResponse.json({ error: 'Settings must be an object' }, { status: 400 })
      }
      updates.settings = settings
    }

    // Validate thumbnail_url if provided
    if (thumbnail_url !== undefined) {
      if (thumbnail_url !== null && typeof thumbnail_url !== 'string') {
        return NextResponse.json({ error: 'Thumbnail URL must be a string or null' }, { status: 400 })
      }
      updates.thumbnail_url = thumbnail_url
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from('projects')
      .update(updates)
      .eq('id', id)
      .eq('user_id', user.id)
      .select()
      .single()

    if (error) {
      if (error.code === 'PGRST116') {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 })
      }
      console.error('Project update error:', error)
      return NextResponse.json({ error: 'Failed to update project' }, { status: 500 })
    }

    return NextResponse.json({ data })
  } catch (error) {
    console.error('Project PATCH error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params

    // Validate UUID format
    if (!isValidUUID(id)) {
      return NextResponse.json({ error: 'Invalid project ID format' }, { status: 400 })
    }

    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verify project exists and belongs to user before deletion
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: project, error: projectError } = await (supabase as any)
      .from('projects')
      .select('id')
      .eq('id', id)
      .eq('user_id', user.id)
      .single()

    if (projectError || !project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    // Delete associated clips from storage first
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: clips } = await (supabase as any)
      .from('clips')
      .select('file_path, thumbnail_url')
      .eq('project_id', id)

    if (clips && clips.length > 0) {
      const filePaths = (clips as { file_path: string; thumbnail_url: string | null }[])
        .flatMap(c => [c.file_path, c.thumbnail_url])
        .filter(Boolean) as string[]

      if (filePaths.length > 0) {
        // Don't fail if storage deletion fails - project should still be deleted
        try {
          await supabase.storage.from('videos').remove(filePaths)
        } catch (storageError) {
          console.error('Storage deletion error (non-fatal):', storageError)
        }
      }
    }

    const { error } = await supabase
      .from('projects')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id)

    if (error) {
      console.error('Project deletion error:', error)
      return NextResponse.json({ error: 'Failed to delete project' }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Project DELETE error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
