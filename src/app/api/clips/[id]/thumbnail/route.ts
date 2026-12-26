import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/database/server'

// Uploads save a preview frame on the clip as a base64 data URL
const IMAGE_DATA_URL_REGEX = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/

// A clip's preview frame is written once, at upload
const CACHE_CONTROL = 'private, max-age=86400, immutable'

/**
 * GET /api/clips/[id]/thumbnail - Serve a clip's saved preview frame as an image
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Row level security limits this to the user's own clips
    const { data, error } = await supabase
      .from('clips')
      .select('thumbnail_url')
      .eq('id', id)
      .maybeSingle<{ thumbnail_url: string | null }>()

    if (error) {
      console.error('Clip thumbnail fetch error:', error)
      return NextResponse.json({ error: 'Failed to fetch thumbnail' }, { status: 500 })
    }

    const image = data?.thumbnail_url?.match(IMAGE_DATA_URL_REGEX)
    if (!image) {
      return NextResponse.json({ error: 'Thumbnail not found' }, { status: 404 })
    }

    const [, contentType, base64] = image
    return new NextResponse(Buffer.from(base64, 'base64'), {
      headers: { 'Content-Type': contentType, 'Cache-Control': CACHE_CONTROL },
    })
  } catch (error) {
    console.error('Clip thumbnail GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
