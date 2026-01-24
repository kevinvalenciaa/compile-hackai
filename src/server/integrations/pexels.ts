interface PexelsVideoFile {
  id: number
  quality: string
  file_type: string
  width: number
  height: number
  fps: number
  link: string
}

interface PexelsVideo {
  id: number
  width: number
  height: number
  duration: number
  url: string
  image: string
  video_files: PexelsVideoFile[]
  user: {
    name: string
    url: string
  }
}

interface PexelsSearchResponse {
  page: number
  per_page: number
  total_results: number
  videos: PexelsVideo[]
}

const PEXELS_API_URL = 'https://api.pexels.com/videos'

export async function searchPexelsVideos(
  query: string,
  perPage = 9,
  page = 1,
  orientation: 'portrait' | 'landscape' | 'square' = 'portrait'
): Promise<PexelsVideo[]> {
  const apiKey = process.env.PEXELS_API_KEY

  if (!apiKey) {
    console.warn('PEXELS_API_KEY not configured')
    return []
  }

  try {
    const params = new URLSearchParams({
      query,
      per_page: perPage.toString(),
      page: page.toString(),
      orientation,
      size: 'medium',
    })

    const response = await fetch(`${PEXELS_API_URL}/search?${params}`, {
      headers: {
        Authorization: apiKey,
      },
    })

    if (!response.ok) {
      console.error('Pexels API error:', response.status, response.statusText)
      return []
    }

    const data: PexelsSearchResponse = await response.json()
    return data.videos || []
  } catch (error) {
    console.error('Pexels search error:', error)
    return []
  }
}

export async function getPopularVideos(perPage = 5): Promise<PexelsVideo[]> {
  const apiKey = process.env.PEXELS_API_KEY

  if (!apiKey) {
    console.warn('PEXELS_API_KEY not configured')
    return []
  }

  try {
    const params = new URLSearchParams({
      per_page: perPage.toString(),
    })

    const response = await fetch(`${PEXELS_API_URL}/popular?${params}`, {
      headers: {
        Authorization: apiKey,
      },
    })

    if (!response.ok) {
      return []
    }

    const data: PexelsSearchResponse = await response.json()
    return data.videos || []
  } catch (error) {
    console.error('Pexels popular videos error:', error)
    return []
  }
}
