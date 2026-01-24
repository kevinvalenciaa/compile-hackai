import { NextRequest, NextResponse } from 'next/server'
import { searchPexelsVideos } from '@/server/integrations/pexels'

export interface BrollSearchResponse {
  videos: {
    id: number
    thumbnailUrl: string
    previewUrl: string
    hdUrl: string
    duration: number
    width: number
    height: number
    photographer: string
    pexelsUrl: string
  }[]
  page: number
  hasMore: boolean
  total: number
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const query = searchParams.get('query')
    const page = parseInt(searchParams.get('page') || '1', 10)
    const perPage = parseInt(searchParams.get('perPage') || '9', 10)
    const orientation = searchParams.get('orientation') || 'portrait'

    // Validate query
    if (!query?.trim()) {
      return NextResponse.json(
        { error: 'Query parameter is required' },
        { status: 400 }
      )
    }

    // Validate pagination
    if (page < 1 || page > 100) {
      return NextResponse.json(
        { error: 'Page must be between 1 and 100' },
        { status: 400 }
      )
    }

    if (perPage < 1 || perPage > 80) {
      return NextResponse.json(
        { error: 'perPage must be between 1 and 80' },
        { status: 400 }
      )
    }

    // Search Pexels
    const videos = await searchPexelsVideos(
      query.trim(),
      perPage,
      page,
      orientation as 'portrait' | 'landscape' | 'square'
    )

    // Transform to client-friendly format
    const transformedVideos = videos.map((video) => {
      // Find video files by quality
      const sdFile = video.video_files.find((f) => f.quality === 'sd')
      const hdFile = video.video_files.find((f) => f.quality === 'hd')
      const fallbackFile = video.video_files[0]

      return {
        id: video.id,
        thumbnailUrl: video.image,
        previewUrl: sdFile?.link || fallbackFile?.link || '',
        hdUrl: hdFile?.link || fallbackFile?.link || '',
        duration: video.duration,
        width: video.width,
        height: video.height,
        photographer: video.user.name,
        pexelsUrl: video.url,
      }
    })

    const response: BrollSearchResponse = {
      videos: transformedVideos,
      page,
      hasMore: transformedVideos.length === perPage,
      total: transformedVideos.length,
    }

    return NextResponse.json(response)
  } catch (error) {
    console.error('B-roll search error:', error)
    return NextResponse.json(
      { error: 'Failed to search for B-roll footage' },
      { status: 500 }
    )
  }
}
