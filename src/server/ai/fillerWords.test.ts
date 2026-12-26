import { describe, expect, it } from 'vitest'
import type { EditorElement } from '@/shared/types'
import type { DeleteContentInput } from '@/shared/types/ai'
import { resolveFillerWords } from './intentResolver'
import { CLIP, scriptOf, withCut } from './testing/script'
import { buildVideoContext } from './videoContextBuilder'

function fillerWordIds(elements: EditorElement[], phrase?: string): string[] {
  const context = buildVideoContext({
    project: { id: 'project-1', name: 'Project' },
    clips: [{ clip: CLIP, elements }],
    elements,
    segments: [],
    playheadPosition: 0,
    editHistory: [],
  })
  const input: DeleteContentInput = { target: 'filler_words', phrase }
  return resolveFillerWords(input, context).map((filler) => filler.elementId)
}

describe('finding filler words to cut', () => {
  it('finds them whatever their case or punctuation', () => {
    expect(fillerWordIds(scriptOf('Um, hello there uh… friends'))).toEqual(['word-0', 'word-3'])
  })

  it.each(['umbrella', 'likely', 'something', 'also', 'bright'])(
    'leaves "%s" alone, though it contains a filler word',
    (word) => {
      expect(fillerWordIds(scriptOf(word))).toEqual([])
    }
  )

  it('finds only the word that was asked for', () => {
    expect(fillerWordIds(scriptOf('Um, so um hello'), 'um')).toEqual(['word-0', 'word-2'])
  })

  it('skips words that are already cut', () => {
    const elements = withCut(scriptOf('um hello um'), ['word-0'])
    expect(fillerWordIds(elements)).toEqual(['word-2'])
  })
})
