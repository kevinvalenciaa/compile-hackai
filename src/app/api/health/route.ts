import { NextResponse } from 'next/server'
import { createClient } from '@/database/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  const checks: Record<string, 'ok' | 'error'> = {
    server: 'ok',
    database: 'error',
    timestamp: 'ok',
  }

  // Check database connectivity
  try {
    const supabase = await createClient()
    const { error } = await supabase.from('profiles').select('id').limit(1)
    if (!error) {
      checks.database = 'ok'
    }
  } catch {
    checks.database = 'error'
  }

  const allHealthy = Object.values(checks).every((v) => v === 'ok')

  return NextResponse.json(
    {
      status: allHealthy ? 'healthy' : 'degraded',
      checks,
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || '0.1.0',
    },
    { status: allHealthy ? 200 : 503 }
  )
}
