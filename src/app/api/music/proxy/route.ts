import { NextRequest, NextResponse } from 'next/server'

/**
 * GET /api/music/proxy - Proxy external audio files to avoid CORS issues
 *
 * Query params:
 * - url: The external audio URL to proxy
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const audioUrl = searchParams.get('url')

    if (!audioUrl) {
      return NextResponse.json(
        { error: 'Missing url parameter' },
        { status: 400 }
      )
    }

    // Validate URL - only allow certain domains for security
    const allowedDomains = [
      'files.freemusicarchive.org',
      'freemusicarchive.org',
      'archive.org',
      'cdn.pixabay.com',
      'pixabay.com',
      'www.soundhelix.com',
      'soundhelix.com',
    ]

    const url = new URL(audioUrl)
    if (!allowedDomains.some(domain => url.hostname.includes(domain))) {
      return NextResponse.json(
        { error: 'Domain not allowed' },
        { status: 403 }
      )
    }

    // Fetch the audio file
    const response = await fetch(audioUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AudioProxy/1.0)',
      },
    })

    if (!response.ok) {
      return NextResponse.json(
        { error: `Failed to fetch audio: ${response.status}` },
        { status: response.status }
      )
    }

    const contentType = response.headers.get('content-type') || 'audio/mpeg'
    const contentLength = response.headers.get('content-length')
    const audioBuffer = await response.arrayBuffer()

    // Return the audio with proper headers
    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400', // Cache for 24 hours
      'Access-Control-Allow-Origin': '*',
    }

    if (contentLength) {
      headers['Content-Length'] = contentLength
    }

    return new NextResponse(audioBuffer, { headers })
  } catch (error) {
    console.error('Audio proxy error:', error)
    return NextResponse.json(
      { error: 'Failed to proxy audio' },
      { status: 500 }
    )
  }
}
