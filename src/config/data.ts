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

// Sample sentences for generating mock transcripts
const MOCK_SENTENCES = [
  "Hey everyone, welcome back to my channel.",
  "Today I want to share something really exciting with you.",
  "So I've been working on this project for a while now.",
  "And I think you're going to love what I've put together.",
  "Let me show you exactly how this works.",
  "First, we need to understand the basics.",
  "This is actually simpler than you might think.",
  "The key is to focus on what matters most.",
  "I've learned so much from this experience.",
  "And I hope you can take away something valuable too.",
  "Now let's dive into the details.",
  "You can see here how everything comes together.",
  "This makes a huge difference in the final result.",
  "Don't forget to like and subscribe if you found this helpful.",
  "Thanks for watching, and I'll see you in the next one!",
]

// Generate a mock transcript for any uploaded video
export function generateMockTranscript(clipId: string, durationMs: number = 10000): Transcript {
  const words: { text: string; start_ms: number; end_ms: number; confidence: number }[] = []
  
  // Calculate how many words we can fit (average ~300ms per word, ~200ms gap between words)
  const avgWordDuration = 300
  const avgGap = 150
  const wordsPerSecond = 1000 / (avgWordDuration + avgGap)
  const targetWordCount = Math.max(10, Math.floor((durationMs / 1000) * wordsPerSecond))
  
  // Generate words from sentences until we fill the duration
  let currentTime = 200 // Start 200ms in
  let sentenceIndex = 0
  
  while (words.length < targetWordCount && currentTime < durationMs - 500) {
    const sentence = MOCK_SENTENCES[sentenceIndex % MOCK_SENTENCES.length]
    const sentenceWords = sentence.replace(/[.,!?]/g, '').split(' ')
    
    for (const word of sentenceWords) {
      if (currentTime >= durationMs - 500) break
      if (words.length >= targetWordCount) break
      
      // Vary word duration based on word length
      const wordDuration = Math.min(500, Math.max(200, word.length * 50))
      
      words.push({
        text: word,
        start_ms: currentTime,
        end_ms: currentTime + wordDuration,
        confidence: 0.95 + Math.random() * 0.05, // 0.95-1.0
      })
      
      currentTime += wordDuration + avgGap + Math.random() * 100
    }
    
    // Add a pause between sentences
    currentTime += 300 + Math.random() * 200
    sentenceIndex++
  }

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

// Mock style profiles
export const MOCK_STYLE_PROFILES = [
  {
    id: 'mock-style-1',
    user_id: MOCK_USER.id,
    name: 'Cinematic Yellow',
    description: 'Bold yellow text with high-contrast look',
    thumbnail_url: null,
    source_video_url: 'https://instagram.com/reel/example1',
    caption_style: {
      fontFamily: 'Montserrat, sans-serif',
      fontSize: 48,
      fontWeight: 800,
      color: '#FFD700',
      strokeColor: '#000000',
      strokeWidth: 3,
      backgroundColor: 'transparent',
      position: 'center' as const,
      animation: 'pop' as const,
      highlightColor: '#FFFFFF',
      letterSpacing: 1,
      textTransform: 'uppercase' as const,
      shadow: {
        offsetX: 2,
        offsetY: 2,
        blur: 4,
        color: 'rgba(0,0,0,0.8)',
      },
      behindSubject: false,
    },
    color_grading: {
      lutData: null,
      brightness: 5,
      contrast: 15,
      saturation: 10,
      temperature: 3,
      dominantColors: ['#FFD700', '#1a1a1a', '#ffffff'],
    },
    pacing: {
      averageCutLengthMs: 1500,
      cutsPerMinute: 40,
      rhythmPattern: [
        { durationMs: 1000, frequency: 0.4 },
        { durationMs: 1500, frequency: 0.35 },
        { durationMs: 2500, frequency: 0.25 },
      ],
    },
    text_positioning: {
      x: 0.5,
      y: 0.5,
      avoidSubject: false,
      subjectMaskEnabled: false,
    },
    is_public: false,
    use_count: 5,
    created_at: new Date(Date.now() - 172800000).toISOString(),
    updated_at: new Date(Date.now() - 172800000).toISOString(),
  },
  {
    id: 'mock-style-2',
    user_id: MOCK_USER.id,
    name: 'Minimal White',
    description: 'Clean, minimalist white text',
    thumbnail_url: null,
    source_video_url: 'https://instagram.com/reel/example2',
    caption_style: {
      fontFamily: 'Inter, sans-serif',
      fontSize: 36,
      fontWeight: 600,
      color: '#FFFFFF',
      strokeColor: null,
      strokeWidth: 0,
      backgroundColor: 'transparent',
      position: 'bottom' as const,
      animation: 'fade' as const,
      highlightColor: '#3b82f6',
      letterSpacing: 0,
      textTransform: 'none' as const,
      shadow: {
        offsetX: 1,
        offsetY: 1,
        blur: 3,
        color: 'rgba(0,0,0,0.5)',
      },
      behindSubject: false,
    },
    color_grading: {
      lutData: null,
      brightness: 0,
      contrast: 5,
      saturation: -5,
      temperature: 0,
      dominantColors: ['#ffffff', '#888888', '#333333'],
    },
    pacing: {
      averageCutLengthMs: 3000,
      cutsPerMinute: 20,
      rhythmPattern: [
        { durationMs: 2500, frequency: 0.5 },
        { durationMs: 4000, frequency: 0.3 },
        { durationMs: 1500, frequency: 0.2 },
      ],
    },
    text_positioning: {
      x: 0.5,
      y: 0.85,
      avoidSubject: true,
      subjectMaskEnabled: false,
    },
    is_public: true,
    use_count: 12,
    created_at: new Date(Date.now() - 86400000).toISOString(),
    updated_at: new Date(Date.now() - 86400000).toISOString(),
  },
]

// Generate mock style analysis result
export function generateMockStyleAnalysis(videoUrl: string, name: string) {
  return {
    success: true,
    profile: {
      id: `analyzed-style-${Date.now()}`,
      user_id: MOCK_USER.id,
      name,
      description: `Extracted from: ${videoUrl}`,
      thumbnail_url: null,
      source_video_url: videoUrl,
      caption_style: {
        fontFamily: 'Montserrat, sans-serif',
        fontSize: 44,
        fontWeight: 700,
        color: '#FFD700',
        strokeColor: '#000000',
        strokeWidth: 2,
        backgroundColor: 'transparent',
        position: 'center' as const,
        animation: 'pop' as const,
        highlightColor: '#FFFFFF',
        letterSpacing: 1,
        textTransform: 'uppercase' as const,
        shadow: {
          offsetX: 2,
          offsetY: 2,
          blur: 4,
          color: 'rgba(0,0,0,0.7)',
        },
        behindSubject: true,
      },
      color_grading: {
        lutData: null,
        brightness: 5,
        contrast: 20,
        saturation: 15,
        temperature: 5,
        dominantColors: ['#FFD700', '#1a1a1a', '#ffffff'],
      },
      pacing: {
        averageCutLengthMs: 1000,
        cutsPerMinute: 55,
        rhythmPattern: [
          { durationMs: 800, frequency: 0.4 },
          { durationMs: 1200, frequency: 0.35 },
          { durationMs: 2000, frequency: 0.25 },
        ],
      },
      text_positioning: {
        x: 0.5,
        y: 0.5,
        avoidSubject: false,
        subjectMaskEnabled: true,
      },
      is_public: false,
      use_count: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    message: 'Style profile created successfully',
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
export const IS_MOCK_MODE = false
