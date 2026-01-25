import { NextRequest, NextResponse } from 'next/server'
import type { MusicTrack } from '@/shared/types'

// Allow up to 50MB file uploads
export const maxDuration = 120 // 2 minute timeout
export const dynamic = 'force-dynamic'

/**
 * POST /api/music/upload - Upload a custom audio file
 *
 * Body (FormData):
 * - file: The audio file (MP3, WAV, M4A, AAC)
 */
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const file = formData.get('file') as File | null

    if (!file) {
      return NextResponse.json(
        { error: 'No file uploaded' },
        { status: 400 }
      )
    }

    // Validate file type
    const allowedTypes = [
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/x-wav',
      'audio/aac',
      'audio/m4a',
      'audio/mp4',
      'audio/x-m4a',
    ]

    const isValidType = allowedTypes.includes(file.type) ||
      file.name.match(/\.(mp3|wav|m4a|aac)$/i)

    if (!isValidType) {
      return NextResponse.json(
        { error: 'Invalid file type. Please upload MP3, WAV, or M4A files.' },
        { status: 400 }
      )
    }

    // Check file size (limit to 50MB)
    const maxSize = 50 * 1024 * 1024 // 50MB
    if (file.size > maxSize) {
      return NextResponse.json(
        { error: 'File too large. Maximum size is 50MB.' },
        { status: 400 }
      )
    }

    // Get auth if available
    const { createClient } = await import('@/database/server')
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    // Generate a unique filename
    const fileExt = file.name.split('.').pop() || 'mp3'
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`
    const filePath = user ? `music/${user.id}/${fileName}` : `music/anonymous/${fileName}`

    // Upload to Supabase storage
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from('uploads')
      .upload(filePath, file, {
        contentType: file.type || 'audio/mpeg',
        upsert: false,
      })

    if (uploadError) {
      console.error('Failed to upload music file:', uploadError)
      return NextResponse.json(
        { error: 'Failed to upload file' },
        { status: 500 }
      )
    }

    // Get public URL
    const { data: urlData } = supabase.storage
      .from('uploads')
      .getPublicUrl(filePath)

    const publicUrl = urlData.publicUrl

    // Extract basic metadata from filename
    const baseName = file.name.replace(/\.[^.]+$/, '')

    // Create the track object
    // Note: In a production app, you'd want to extract actual audio duration
    // using a library like music-metadata or ffprobe
    const track: MusicTrack = {
      id: `upload-${Date.now()}`,
      title: baseName,
      artist: 'Custom Upload',
      duration: 60000, // Default to 60s - would extract actual duration in production
      thumbnailUrl: '',
      previewUrl: publicUrl,
      fullUrl: publicUrl,
      source: 'upload',
    }

    return NextResponse.json({
      success: true,
      track,
      message: 'Music uploaded successfully',
    })
  } catch (error) {
    console.error('Music upload error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Upload failed' },
      { status: 500 }
    )
  }
}
