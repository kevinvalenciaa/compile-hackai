import { NextRequest, NextResponse } from 'next/server'
import type { MusicTrack } from '@/shared/types'

// Local music library - files stored in /public/music/
const LOCAL_TRACKS: MusicTrack[] = [
  {
    id: 'local-01',
    title: 'Blade Runner 2049',
    artist: 'Cinematic',
    duration: 60000, // 1:00
    thumbnailUrl: '',
    previewUrl: '/music/blade-runner-2049.mp3',
    fullUrl: '/music/blade-runner-2049.mp3',
    source: 'trending',
    platform: 'instagram',
    trendingRank: 1,
    usageCount: 2500000,
  },
  {
    id: 'local-02',
    title: 'Dark Red',
    artist: 'Moody Vibes',
    duration: 60000, // 1:00
    thumbnailUrl: '',
    previewUrl: '/music/dark-red.mp3',
    fullUrl: '/music/dark-red.mp3',
    source: 'trending',
    platform: 'tiktok',
    trendingRank: 2,
    usageCount: 1800000,
  },
  {
    id: 'local-03',
    title: 'Mysterious and Sad',
    artist: 'Ambient',
    duration: 354000, // 5:54
    thumbnailUrl: '',
    previewUrl: '/music/mysterious-and-sad.mp3',
    fullUrl: '/music/mysterious-and-sad.mp3',
    source: 'trending',
    platform: 'instagram',
    trendingRank: 3,
    usageCount: 1200000,
  },
  {
    id: 'local-04',
    title: 'Dragonfly',
    artist: 'Dana & Alden',
    duration: 40000, // 0:40
    thumbnailUrl: '',
    previewUrl: '/music/dragonfly.mp3',
    fullUrl: '/music/dragonfly.mp3',
    source: 'trending',
    platform: 'tiktok',
    trendingRank: 4,
    usageCount: 950000,
  },
  {
    id: 'local-05',
    title: 'Viral Beat',
    artist: 'Trending',
    duration: 57000, // 0:57
    thumbnailUrl: '',
    previewUrl: '/music/viral-beat-2.mp3',
    fullUrl: '/music/viral-beat-2.mp3',
    source: 'trending',
    platform: 'tiktok',
    trendingRank: 5,
    usageCount: 820000,
  },
  {
    id: 'local-06',
    title: 'Quick Drop',
    artist: 'Trending',
    duration: 29000, // 0:29
    thumbnailUrl: '',
    previewUrl: '/music/viral-beat-1.mp3',
    fullUrl: '/music/viral-beat-1.mp3',
    source: 'trending',
    platform: 'tiktok',
    trendingRank: 6,
    usageCount: 680000,
  },
  {
    id: 'local-07',
    title: 'Feeling Blue',
    artist: 'Chill',
    duration: 10000, // 0:10
    thumbnailUrl: '',
    previewUrl: '/music/feeling-blue.mp3',
    fullUrl: '/music/feeling-blue.mp3',
    source: 'trending',
    platform: 'instagram',
    trendingRank: 7,
    usageCount: 450000,
  },
]

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search')?.toLowerCase()
    const page = parseInt(searchParams.get('page') || '1', 10)
    const limit = parseInt(searchParams.get('limit') || '20', 10)

    let tracks = [...LOCAL_TRACKS]

    // Filter by search query if provided
    if (search) {
      tracks = tracks.filter(
        (track) =>
          track.title.toLowerCase().includes(search) ||
          track.artist.toLowerCase().includes(search)
      )
    }

    // Sort by trending rank
    tracks.sort((a, b) => (a.trendingRank || 999) - (b.trendingRank || 999))

    // Paginate
    const startIndex = (page - 1) * limit
    const paginatedTracks = tracks.slice(startIndex, startIndex + limit)
    const hasMore = startIndex + limit < tracks.length

    return NextResponse.json({
      tracks: paginatedTracks,
      page,
      hasMore,
      total: tracks.length,
    })
  } catch (error) {
    console.error('Error fetching trending sounds:', error)
    return NextResponse.json(
      { error: 'Failed to fetch trending sounds' },
      { status: 500 }
    )
  }
}
