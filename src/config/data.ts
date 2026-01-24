// Mock data for testing the product flow without integrations

import type { Project, Clip, Transcript, Segment } from '@/shared/types'

export const MOCK_USER = {
  id: 'mock-user-123',
  email: 'demo@compile.ai',
  full_name: 'Demo User',
}

export const MOCK_PROJECTS: Project[] = [
  {
    id: 'project-1',
    user_id: MOCK_USER.id,
    name: 'My First Video',
    description: 'A demo project to test the editor',
    thumbnail_url: null,
    status: 'draft',
    settings: {},
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'project-2',
    user_id: MOCK_USER.id,
    name: 'Product Demo',
    description: 'Showcasing the new features',
    thumbnail_url: null,
    status: 'draft',
    settings: {},
    created_at: new Date(Date.now() - 86400000).toISOString(),
    updated_at: new Date(Date.now() - 86400000).toISOString(),
  },
]

// Sample transcript words with timing
const SAMPLE_TRANSCRIPT_WORDS = [
  { text: 'Hello', start_ms: 0, end_ms: 500, confidence: 0.99 },
  { text: 'and', start_ms: 500, end_ms: 700, confidence: 0.98 },
  { text: 'welcome', start_ms: 700, end_ms: 1200, confidence: 0.99 },
  { text: 'to', start_ms: 1200, end_ms: 1400, confidence: 0.97 },
  { text: 'this', start_ms: 1400, end_ms: 1700, confidence: 0.98 },
  { text: 'demo', start_ms: 1700, end_ms: 2200, confidence: 0.99 },
  { text: 'of', start_ms: 2200, end_ms: 2400, confidence: 0.96 },
  { text: 'our', start_ms: 2400, end_ms: 2700, confidence: 0.98 },
  { text: 'amazing', start_ms: 2700, end_ms: 3300, confidence: 0.97 },
  { text: 'video', start_ms: 3300, end_ms: 3800, confidence: 0.99 },
  { text: 'editing', start_ms: 3800, end_ms: 4400, confidence: 0.98 },
  { text: 'platform.', start_ms: 4400, end_ms: 5000, confidence: 0.99 },
  { text: 'Today', start_ms: 5200, end_ms: 5700, confidence: 0.98 },
  { text: 'we', start_ms: 5700, end_ms: 5900, confidence: 0.97 },
  { text: 'will', start_ms: 5900, end_ms: 6200, confidence: 0.98 },
  { text: 'show', start_ms: 6200, end_ms: 6600, confidence: 0.99 },
  { text: 'you', start_ms: 6600, end_ms: 6900, confidence: 0.97 },
  { text: 'how', start_ms: 6900, end_ms: 7200, confidence: 0.98 },
  { text: 'to', start_ms: 7200, end_ms: 7400, confidence: 0.96 },
  { text: 'edit', start_ms: 7400, end_ms: 7800, confidence: 0.99 },
  { text: 'videos', start_ms: 7800, end_ms: 8300, confidence: 0.98 },
  { text: 'using', start_ms: 8300, end_ms: 8700, confidence: 0.97 },
  { text: 'AI.', start_ms: 8700, end_ms: 9200, confidence: 0.99 },
]

export const MOCK_TRANSCRIPT: Transcript = {
  id: 'transcript-1',
  clip_id: 'clip-1',
  content: { words: SAMPLE_TRANSCRIPT_WORDS },
  full_text: SAMPLE_TRANSCRIPT_WORDS.map(w => w.text).join(' '),
  language: 'en',
  status: 'completed',
  created_at: new Date().toISOString(),
}

export const MOCK_CLIPS: (Clip & { transcript: Transcript | null })[] = [
  {
    id: 'clip-1',
    project_id: 'project-1',
    file_path: 'demo/sample-video.mp4',
    file_name: 'sample-video.mp4',
    file_size: 10485760, // 10MB
    duration_ms: 15000, // 15 seconds
    width: 1080,
    height: 1920,
    thumbnail_url: null,
    order_index: 0,
    transcript_path: null,
    transcription_status: 'completed',
    created_at: new Date().toISOString(),
    transcript: MOCK_TRANSCRIPT,
  },
]

export const MOCK_SEGMENTS: Segment[] = []

// Generate a mock transcript for any uploaded video
export function generateMockTranscript(clipId: string): Transcript {
  const words = [
    { text: 'This', start_ms: 0, end_ms: 300, confidence: 0.99 },
    { text: 'is', start_ms: 300, end_ms: 500, confidence: 0.98 },
    { text: 'a', start_ms: 500, end_ms: 600, confidence: 0.97 },
    { text: 'sample', start_ms: 600, end_ms: 1100, confidence: 0.99 },
    { text: 'transcript', start_ms: 1100, end_ms: 1800, confidence: 0.98 },
    { text: 'for', start_ms: 1800, end_ms: 2100, confidence: 0.97 },
    { text: 'your', start_ms: 2100, end_ms: 2400, confidence: 0.98 },
    { text: 'uploaded', start_ms: 2400, end_ms: 3000, confidence: 0.99 },
    { text: 'video.', start_ms: 3000, end_ms: 3500, confidence: 0.98 },
    { text: 'Edit', start_ms: 3700, end_ms: 4100, confidence: 0.99 },
    { text: 'the', start_ms: 4100, end_ms: 4300, confidence: 0.97 },
    { text: 'text', start_ms: 4300, end_ms: 4700, confidence: 0.98 },
    { text: 'to', start_ms: 4700, end_ms: 4900, confidence: 0.96 },
    { text: 'change', start_ms: 4900, end_ms: 5400, confidence: 0.99 },
    { text: 'the', start_ms: 5400, end_ms: 5600, confidence: 0.97 },
    { text: 'video!', start_ms: 5600, end_ms: 6200, confidence: 0.99 },
  ]

  return {
    id: `transcript-${clipId}`,
    clip_id: clipId,
    content: { words },
    full_text: words.map(w => w.text).join(' '),
    language: 'en',
    status: 'completed',
    created_at: new Date().toISOString(),
  }
}

// Mock caption generation
export function generateMockCaptions(transcript: Transcript, style: string) {
  return {
    success: true,
    segments: (transcript.content?.words || []).map((word, index) => ({
      id: `caption-${index}`,
      type: 'caption',
      clip_id: transcript.clip_id,
      start_ms: word.start_ms,
      end_ms: word.end_ms,
      order_index: index,
      properties: {
        text: word.text,
        style,
      },
    })),
    message: `Generated ${transcript.content?.words?.length || 0} captions with ${style} style`,
  }
}

// Mock B-roll search results
export function generateMockBrollResults(query: string) {
  return {
    success: true,
    segments: [
      {
        id: 'broll-1',
        type: 'broll',
        start_ms: 0,
        end_ms: 3000,
        order_index: 0,
        properties: {
          query,
          source: 'pexels',
          url: 'https://example.com/broll-1.mp4',
          thumbnail: 'https://via.placeholder.com/320x180?text=B-Roll+1',
        },
      },
    ],
    message: `Found B-roll footage for "${query}"`,
  }
}

// Flag to check if we're in mock mode
// Set to false to enable real Supabase authentication
export const IS_MOCK_MODE = false
