import { NextResponse } from 'next/server'

type CacheProfile = 'no-store' | 'short' | 'medium' | 'long' | 'static'

const cacheProfiles: Record<CacheProfile, string> = {
  // No caching - for user-specific or frequently changing data
  'no-store': 'no-store, no-cache, must-revalidate',

  // Short cache - for data that changes frequently (1 minute)
  short: 'public, max-age=60, stale-while-revalidate=30',

  // Medium cache - for data that changes occasionally (5 minutes)
  medium: 'public, max-age=300, stale-while-revalidate=60',

  // Long cache - for data that rarely changes (1 hour)
  long: 'public, max-age=3600, stale-while-revalidate=300',

  // Static cache - for immutable content (1 day)
  static: 'public, max-age=86400, immutable',
}

export function withCacheHeaders<T>(
  response: NextResponse<T>,
  profile: CacheProfile = 'no-store'
): NextResponse<T> {
  response.headers.set('Cache-Control', cacheProfiles[profile])
  return response
}

// Helper for creating cached JSON responses
export function cachedJson<T>(
  data: T,
  profile: CacheProfile = 'no-store',
  status = 200
): NextResponse<T> {
  const response = NextResponse.json(data, { status })
  return withCacheHeaders(response, profile)
}
