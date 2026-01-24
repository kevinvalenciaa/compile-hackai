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

// Sample transcript words with timing - includes good keywords for B-roll testing
const SAMPLE_TRANSCRIPT_WORDS = [
  // Intro
  { text: 'Hey', start_ms: 0, end_ms: 300, confidence: 0.99 },
  { text: 'everyone!', start_ms: 300, end_ms: 800, confidence: 0.98 },
  { text: 'Welcome', start_ms: 800, end_ms: 1300, confidence: 0.99 },
  { text: 'back', start_ms: 1300, end_ms: 1600, confidence: 0.97 },
  { text: 'to', start_ms: 1600, end_ms: 1800, confidence: 0.98 },
  { text: 'my', start_ms: 1800, end_ms: 2000, confidence: 0.99 },
  { text: 'channel.', start_ms: 2000, end_ms: 2600, confidence: 0.98 },
  // Coffee shop scene
  { text: 'So', start_ms: 2800, end_ms: 3100, confidence: 0.97 },
  { text: 'I', start_ms: 3100, end_ms: 3200, confidence: 0.99 },
  { text: 'was', start_ms: 3200, end_ms: 3500, confidence: 0.98 },
  { text: 'sitting', start_ms: 3500, end_ms: 4000, confidence: 0.97 },
  { text: 'in', start_ms: 4000, end_ms: 4200, confidence: 0.98 },
  { text: 'this', start_ms: 4200, end_ms: 4500, confidence: 0.99 },
  { text: 'coffee', start_ms: 4500, end_ms: 5000, confidence: 0.99 },
  { text: 'shop', start_ms: 5000, end_ms: 5400, confidence: 0.98 },
  { text: 'the', start_ms: 5400, end_ms: 5600, confidence: 0.97 },
  { text: 'other', start_ms: 5600, end_ms: 5900, confidence: 0.98 },
  { text: 'day,', start_ms: 5900, end_ms: 6300, confidence: 0.99 },
  // Typing on laptop
  { text: 'working', start_ms: 6500, end_ms: 7000, confidence: 0.98 },
  { text: 'on', start_ms: 7000, end_ms: 7200, confidence: 0.97 },
  { text: 'my', start_ms: 7200, end_ms: 7400, confidence: 0.98 },
  { text: 'laptop,', start_ms: 7400, end_ms: 8000, confidence: 0.99 },
  // Nature/sunset
  { text: 'and', start_ms: 8200, end_ms: 8500, confidence: 0.97 },
  { text: 'I', start_ms: 8500, end_ms: 8600, confidence: 0.99 },
  { text: 'looked', start_ms: 8600, end_ms: 9000, confidence: 0.98 },
  { text: 'outside', start_ms: 9000, end_ms: 9500, confidence: 0.97 },
  { text: 'at', start_ms: 9500, end_ms: 9700, confidence: 0.98 },
  { text: 'this', start_ms: 9700, end_ms: 10000, confidence: 0.99 },
  { text: 'beautiful', start_ms: 10000, end_ms: 10600, confidence: 0.98 },
  { text: 'sunset.', start_ms: 10600, end_ms: 11200, confidence: 0.99 },
  // City vibes
  { text: 'The', start_ms: 11400, end_ms: 11700, confidence: 0.97 },
  { text: 'city', start_ms: 11700, end_ms: 12100, confidence: 0.99 },
  { text: 'skyline', start_ms: 12100, end_ms: 12700, confidence: 0.98 },
  { text: 'was', start_ms: 12700, end_ms: 13000, confidence: 0.97 },
  { text: 'amazing.', start_ms: 13000, end_ms: 13600, confidence: 0.99 },
  // Ocean/beach
  { text: 'It', start_ms: 13800, end_ms: 14000, confidence: 0.98 },
  { text: 'reminded', start_ms: 14000, end_ms: 14500, confidence: 0.97 },
  { text: 'me', start_ms: 14500, end_ms: 14700, confidence: 0.98 },
  { text: 'of', start_ms: 14700, end_ms: 14900, confidence: 0.99 },
  { text: 'the', start_ms: 14900, end_ms: 15100, confidence: 0.97 },
  { text: 'ocean', start_ms: 15100, end_ms: 15600, confidence: 0.99 },
  { text: 'and', start_ms: 15600, end_ms: 15800, confidence: 0.98 },
  { text: 'beach', start_ms: 15800, end_ms: 16300, confidence: 0.99 },
  { text: 'vibes.', start_ms: 16300, end_ms: 16900, confidence: 0.98 },
  // Tech/coding
  { text: 'Anyway,', start_ms: 17100, end_ms: 17600, confidence: 0.97 },
  { text: 'let', start_ms: 17600, end_ms: 17800, confidence: 0.98 },
  { text: 'me', start_ms: 17800, end_ms: 18000, confidence: 0.99 },
  { text: 'show', start_ms: 18000, end_ms: 18400, confidence: 0.98 },
  { text: 'you', start_ms: 18400, end_ms: 18600, confidence: 0.97 },
  { text: 'this', start_ms: 18600, end_ms: 18900, confidence: 0.98 },
  { text: 'new', start_ms: 18900, end_ms: 19200, confidence: 0.99 },
  { text: 'technology', start_ms: 19200, end_ms: 20000, confidence: 0.98 },
  { text: 'I', start_ms: 20000, end_ms: 20100, confidence: 0.99 },
  { text: 'discovered.', start_ms: 20100, end_ms: 20800, confidence: 0.97 },
  // Food
  { text: 'But', start_ms: 21000, end_ms: 21300, confidence: 0.98 },
  { text: 'first,', start_ms: 21300, end_ms: 21700, confidence: 0.99 },
  { text: 'let', start_ms: 21700, end_ms: 21900, confidence: 0.97 },
  { text: 'me', start_ms: 21900, end_ms: 22100, confidence: 0.98 },
  { text: 'grab', start_ms: 22100, end_ms: 22500, confidence: 0.99 },
  { text: 'some', start_ms: 22500, end_ms: 22800, confidence: 0.98 },
  { text: 'food.', start_ms: 22800, end_ms: 23400, confidence: 0.99 },
  // Outro
  { text: 'Thanks', start_ms: 23600, end_ms: 24000, confidence: 0.98 },
  { text: 'for', start_ms: 24000, end_ms: 24200, confidence: 0.97 },
  { text: 'watching!', start_ms: 24200, end_ms: 24900, confidence: 0.99 },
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
// Set to true to use hardcoded sample transcript for testing
export const IS_MOCK_MODE = true
