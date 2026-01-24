import { NextRequest, NextResponse } from 'next/server'
import { generateMockTranscript, IS_MOCK_MODE } from '@/lib/mock/data'

// Lazy initialization to avoid build-time errors
let openai: any = null
async function getOpenAI() {
  if (!openai) {
    const OpenAI = (await import('openai')).default
    openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    })
  }
  return openai
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { clipId } = body

    if (!clipId) {
      return NextResponse.json({ error: 'clipId is required' }, { status: 400 })
    }

    // Mock mode - return mock transcript
    if (IS_MOCK_MODE) {
      const mockTranscript = generateMockTranscript(clipId)
      return NextResponse.json({ transcript: mockTranscript })
    }

    // Real mode - use Supabase and OpenAI
    const { createClient, createServiceClient } = await import('@/lib/supabase/server')
    const supabase = await createClient()
    const serviceSupabase = await createServiceClient()

    // Verify user is authenticated
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Fetch clip
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: clip, error: clipError } = await (supabase as any)
      .from('clips')
      .select('*, projects!inner(user_id)')
      .eq('id', clipId)
      .single()

    if (clipError || !clip) {
      return NextResponse.json({ error: 'Clip not found' }, { status: 404 })
    }

    // Verify ownership
    if ((clip as { projects: { user_id: string } }).projects.user_id !== user.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Check if transcript already exists
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: existingTranscript } = await (supabase as any)
      .from('transcripts')
      .select('*')
      .eq('clip_id', clipId)
      .single()

    if (existingTranscript) {
      return NextResponse.json({ transcript: existingTranscript })
    }

    // Create pending transcript record
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: transcript, error: insertError } = await (serviceSupabase as any)
      .from('transcripts')
      .insert({
        clip_id: clipId,
        content: { words: [] },
        status: 'processing',
      })
      .select()
      .single()

    if (insertError) {
      console.error('Insert error:', insertError)
      return NextResponse.json({ error: 'Failed to create transcript' }, { status: 500 })
    }

    // Download video from storage
    const { data: videoData, error: downloadError } = await serviceSupabase.storage
      .from('videos')
      .download(clip.file_path)

    if (downloadError || !videoData) {
      // Update transcript status to failed
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (serviceSupabase as any)
        .from('transcripts')
        .update({ status: 'failed' })
        .eq('id', transcript.id)

      return NextResponse.json({ error: 'Failed to download video' }, { status: 500 })
    }

    try {
      // Convert to File for OpenAI
      const file = new File([videoData], clip.file_name, {
        type: 'video/mp4',
      })

      // Transcribe with Whisper
      const openaiClient = await getOpenAI()
      const transcription = await openaiClient.audio.transcriptions.create({
        file,
        model: 'whisper-1',
        response_format: 'verbose_json',
        timestamp_granularities: ['word'],
      })

      // Parse word-level timestamps
      const words = (transcription.words || []).map((word: any) => ({
        text: word.word,
        start_ms: Math.round((word.start || 0) * 1000),
        end_ms: Math.round((word.end || 0) * 1000),
        confidence: 1.0,
      }))

      // Update transcript with results
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: updatedTranscript, error: updateError } = await (serviceSupabase as any)
        .from('transcripts')
        .update({
          content: { words },
          full_text: transcription.text,
          language: transcription.language || 'en',
          status: 'completed',
        })
        .eq('id', transcript.id)
        .select()
        .single()

      if (updateError) {
        console.error('Update error:', updateError)
        return NextResponse.json({ error: 'Failed to update transcript' }, { status: 500 })
      }

      // Update clip duration if available
      if (transcription.duration) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (serviceSupabase as any)
          .from('clips')
          .update({ duration_ms: Math.round(transcription.duration * 1000) })
          .eq('id', clipId)
      }

      return NextResponse.json({ transcript: updatedTranscript })
    } catch (transcriptionError) {
      console.error('Transcription error:', transcriptionError)

      // Update transcript status to failed
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (serviceSupabase as any)
        .from('transcripts')
        .update({ status: 'failed' })
        .eq('id', transcript.id)

      return NextResponse.json(
        { error: 'Transcription failed', transcript },
        { status: 500 }
      )
    }
  } catch (error) {
    console.error('API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
