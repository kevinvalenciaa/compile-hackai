import { describe, expect, it } from 'vitest'
import type { EditorElement } from '@/shared/types'
import type { ActionPlan } from '@/shared/types/ai'
import { describeNotRun, describeProposal, describeResult, type EditSnapshot } from './actionMessages'
import { CLIP, scriptOf, withCut } from './testing/script'

function planFor(
  toolName: string,
  toolInput: Record<string, unknown>,
  { affectedElementIds = [], params = {} }: { affectedElementIds?: string[]; params?: Record<string, unknown> } = {}
): ActionPlan {
  return {
    id: 'plan-1',
    toolName,
    toolInput,
    intent: '',
    steps: [{ type: 'delete_elements', description: '', params, execute: async () => ({ success: true }) }],
    requiresConfirmation: false,
    previewDescription: '',
    affectedElementIds,
  }
}

function snapshotOf(elements: EditorElement[]): EditSnapshot {
  const kept = elements.filter((element) => !element.isDeleted)
  return {
    elements,
    clips: [{ clip: CLIP }],
    clipTransitions: new Map(),
    editedDurationMs: kept.reduce((sum, el) => sum + (el.end_ms - el.start_ms), 0),
  }
}

/** The reply after a cut that removed `cutIds` from a script */
function replyToCut(toolInput: Record<string, unknown>, script: string, cutIds: string[]): string {
  const before = scriptOf(script)
  return describeResult(
    planFor('delete_content', toolInput),
    snapshotOf(before),
    snapshotOf(withCut(before, cutIds))
  )
}

describe('replies after a cut', () => {
  it('counts each filler word and says how the words around it now join', () => {
    expect(
      replyToCut({ target: 'filler_words' }, 'Um, hello there um friends', ['word-0', 'word-3'])
    ).toBe('I cut 2 filler words (2 "um"), so the first words are now "hello there friends".')
  })

  it('says how often a repeated line is still heard', () => {
    expect(
      replyToCut(
        { target: 'phrase', phrase: 'welcome to the show' },
        'welcome to the show welcome to the show',
        ['word-0', 'word-1', 'word-2', 'word-3']
      )
    ).toBe(
      'I cut "welcome to the show", so "welcome to the show" is now said once instead of twice.'
    )
  })

  it("doesn't claim a cut when nothing changed", () => {
    expect(replyToCut({ target: 'filler_words' }, 'hello there', [])).toBe(
      'There was nothing left to cut there, so nothing changed.'
    )
  })
})

describe('replies after a trim', () => {
  const FIVE_SECONDS_OF_WORDS = 'one two three four five six seven eight nine ten'

  function replyToTrim(amountSeconds: number, cutIds: string[]): string {
    const before = scriptOf(FIVE_SECONDS_OF_WORDS)
    return describeResult(
      planFor(
        'trim_clip',
        { clipReference: 'first', trimFrom: 'start', amountSeconds },
        { params: { clipId: CLIP.id } }
      ),
      snapshotOf(before),
      snapshotOf(withCut(before, cutIds))
    )
  }

  it('gives the trimmed time and the new first words', () => {
    expect(replyToTrim(1, ['word-0', 'word-1'])).toBe(
      'I trimmed 1s off the start of intro.mp4, so its first words are now "three four five six seven…".'
    )
  })

  it('warns when much more was trimmed than asked', () => {
    expect(replyToTrim(1, ['word-0', 'word-1', 'word-2', 'word-3', 'word-4'])).toBe(
      'I trimmed the start of intro.mp4, but it took 2.5s off your video instead of 1s. Check it before you export.'
    )
  })
})

describe('replies when nothing has run', () => {
  it('describes a proposed cut without claiming it happened', () => {
    const plan = planFor(
      'delete_content',
      { target: 'filler_words' },
      { affectedElementIds: ['word-0'] }
    )
    expect(describeProposal(plan, snapshotOf(scriptOf('um hello')))).toBe(
      'This will cut 1 filler word (1 "um"). Nothing changes until you press Apply.'
    )
  })

  it('quotes a phrase it could not find', () => {
    expect(
      describeNotRun(planFor('delete_content', { target: 'phrase', phrase: 'good evening' }))
    ).toBe(`I couldn't find "good evening" in the script, so nothing changed.`)
  })
})
