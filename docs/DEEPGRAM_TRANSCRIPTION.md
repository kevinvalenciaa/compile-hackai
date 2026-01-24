# Deepgram Transcription Setup

## Overview

Compile now uses Deepgram for video transcription - providing industry-leading accuracy with word-level timestamps for precise script-based editing.

## What Was Implemented

### 1. **Deepgram SDK Integration** (`@deepgram/sdk`)
   - Installed and configured Deepgram JavaScript SDK
   - Using Nova-2 model (latest and most accurate)
   - Enhanced tier for best quality results

### 2. **Transcription Service** (`src/server/integrations/deepgram.ts`)
   - Server-side transcription processing
   - Downloads video from Supabase Storage
   - Sends to Deepgram API for transcription
   - Returns word-level timestamps with confidence scores

### 3. **API Endpoint** (`src/app/api/transcribe/route.ts`)
   - POST endpoint that accepts `clipId`
   - Fetches clip from database
   - Downloads video file from storage
   - Transcribes using Deepgram
   - Saves transcript to database
   - Returns transcript data

### 4. **Client Integration** (`src/features/editor/MediaBrowser.tsx`)
   - Upload flow triggers transcription automatically
   - Shows progress states (uploading → transcribing → complete)
   - Updates editor store with transcript data
   - Handles errors gracefully

## Configuration

### Environment Variables (.env)
```env
DEEPGRAM_API_KEY=b70f3c2162c03e3a486be98a237933e6e5916941
```

## How It Works

1. **User uploads video** → MediaBrowser component
2. **Video stored** → Supabase Storage
3. **Clip record created** → Supabase Database
4. **API call triggered** → `/api/transcribe` with clipId
5. **Video downloaded** → From Supabase Storage
6. **Transcription** → Deepgram API processes audio
7. **Results saved** → Database + Editor Store
8. **UI updates** → Script editor shows transcript with timestamps

## Transcript Data Structure

```typescript
{
  id: "transcript-{clipId}",
  clip_id: string,
  content: {
    words: [
      {
        text: string,          // Word text
        start_ms: number,      // Start time in milliseconds
        end_ms: number,        // End time in milliseconds
        confidence: number     // Confidence score (0-1)
      }
    ]
  },
  full_text: string,          // Complete transcript
  language: "en",
  status: "completed",
  created_at: string
}
```

## Key Features

✅ **Word-level timestamps** - Precise editing down to individual words
✅ **High accuracy** - Deepgram Nova-2 model with enhanced tier
✅ **Smart formatting** - Auto punctuation and capitalization
✅ **Confidence scores** - Quality metrics for each word
✅ **Fast processing** - Typically completes in seconds
✅ **Database persistence** - Transcripts saved for reuse

## Deepgram Features Used

- **Model**: `nova-2` (latest, most accurate)
- **Tier**: `enhanced` (best quality)
- **Smart Format**: Enabled (auto punctuation/caps)
- **Language**: English (`en`)
- **Punctuation**: Enabled

## Cost Considerations

Deepgram pricing: ~$0.0043/minute

For a hackathon demo with typical short-form videos (30-60 seconds):
- 30 second video: ~$0.002 (less than 1 cent)
- 1 minute video: ~$0.004 (less than half a cent)
- 10 videos (1 min each): ~$0.04 (4 cents)

Very affordable for demonstration and testing purposes.

## Testing

To test the transcription:

1. Start dev server: `npm run dev`
2. Go to editor page for a project
3. Upload a video file (mp4, webm, mov, etc.)
4. Watch the progress: Uploading → Transcribing → Complete
5. Check the Script Editor tab to see the transcript

## Troubleshooting

### No transcription showing
- Check browser console for errors
- Verify DEEPGRAM_API_KEY is set in .env
- Check API logs: Look for "Transcription API error" in terminal

### "No speech detected" warning
- Video may have no audio track
- Audio quality may be too low
- Background noise may be too high

### Transcription takes too long
- Deepgram usually processes in seconds
- For larger files, processing time increases
- Check network connection

## Future Enhancements

Possible improvements for production:
- Add retry logic for failed transcriptions
- Support for multiple languages
- Speaker diarization (identify different speakers)
- Real-time streaming transcription
- Custom vocabulary/terminology
- Transcript editing UI with sync to video timeline
