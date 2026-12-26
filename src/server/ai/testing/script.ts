import type { EditorElement } from '@/shared/types'

const WORD_MS = 500

export const CLIP = { id: 'clip-1', file_name: 'intro.mp4', duration_ms: 60_000 }

/** Transcript words said back to back in one clip, with ids "word-0", "word-1"… */
export function scriptOf(text: string): EditorElement[] {
  return text.split(' ').map((word, index) => ({
    id: `word-${index}`,
    type: 'word',
    text: word,
    start_ms: index * WORD_MS,
    end_ms: (index + 1) * WORD_MS,
    clipId: CLIP.id,
    clipIndex: 0,
    isDeleted: false,
  }))
}

/** The same script with some elements cut */
export function withCut(elements: EditorElement[], cutIds: string[]): EditorElement[] {
  return elements.map((element) =>
    cutIds.includes(element.id) ? { ...element, isDeleted: true } : element
  )
}
