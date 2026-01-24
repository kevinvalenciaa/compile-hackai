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
    const transformedVideos = videos
      .filter((video) => video.video_files && video.video_files.length > 0)
      .map((video) => {
        // Find video files by quality - prefer SD for preview (faster loading)
        const sdFile = video.video_files.find((f) => f.quality === 'sd')
        const hdFile = video.video_files.find((f) => f.quality === 'hd')
        // Fallback: get the smallest file for preview
        const sortedBySize = [...video.video_files].sort((a, b) => (a.width * a.height) - (b.width * b.height))
        const smallestFile = sortedBySize[0]
        const largestFile = sortedBySize[sortedBySize.length - 1]

        const previewUrl = sdFile?.link || smallestFile?.link || ''
        const hdUrl = hdFile?.link || largestFile?.link || previewUrl

        return {
          id: video.id,
          thumbnailUrl: video.image,
          previewUrl,
          hdUrl,
          duration: video.duration,
          width: video.width,
          height: video.height,
          photographer: video.user.name,
          pexelsUrl: video.url,
        }
      })
      .filter((video) => video.previewUrl) // Only include videos with valid preview URLs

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
