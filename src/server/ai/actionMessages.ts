/**
 * Action Messages
 *
 * Words the chat's replies. Results are worked out by comparing the edit before
 * and after an action ran, so a reply never claims more than what changed.
 */

import type {
  ActionPlan,
  AddTransitionInput,
  DeleteContentInput,
  RestoreContentInput,
  TrimClipInput,
} from '@/shared/types/ai'
import type { AgentType, ClipTransition, EditorElement, TransitionType } from '@/shared/types'
import type { ToolName } from './tools'
import { formatTime } from './videoContextBuilder'

export interface EditSnapshot {
  elements: EditorElement[]
  clips: { clip: { id: string; file_name: string } }[]
  clipTransitions: ReadonlyMap<string, ClipTransition>
  editedDurationMs: number
}

const MAX_QUOTED_WORDS = 5
// Shorter runs of words repeat by chance, so they don't count as a repeated line
const REPEATED_LINE_WORDS = 4
// Trims land on whole words and pauses, so a small difference is expected
const TRIM_TOLERANCE_MS = 1000

const TRANSITION_NAMES: Partial<Record<TransitionType, string>> = {
  fade: 'fade',
  fadeBlack: 'fade through black',
  fadeWhite: 'fade through white',
  zoom: 'zoom',
  swipeLeft: 'swipe left',
  swipeRight: 'swipe right',
  swipeUp: 'swipe up',
}

// ============================================================================
// Replies
// ============================================================================

export function describeResult(
  plan: ActionPlan,
  before: EditSnapshot,
  after: EditSnapshot
): string {
  const messages = EDIT_MESSAGES[plan.toolName as EditToolName]
  return messages ? messages.result(plan, before, after) : describeNotRun(plan)
}

export function describeProposal(plan: ActionPlan, current: EditSnapshot): string {
  return `This will ${describeGoal(plan, current)}. Nothing changes until you press Apply.`
}

export function describeCancelled(plan: ActionPlan, current: EditSnapshot): string {
  return `Okay, I didn't ${describeGoal(plan, current)}. Nothing changed.`
}

export function describeFailure(
  plan: ActionPlan,
  current: EditSnapshot,
  reason: string
): string {
  return `I couldn't ${describeGoal(plan, current)}. The editor reported: ${reason}`
}

/**
 * For a plan with nothing to run: no match, or an action the chat can't do yet
 */
export function describeNotRun(plan: ActionPlan): string {
  const describe = NOT_RUN_MESSAGES[plan.toolName as ToolName]
  return describe ? describe(plan) : "I don't know how to do that yet, so nothing changed."
}

/**
 * For the "@" commands, which only prepare something for the user to finish
 */
export function describeAgentResult(
  agentType: AgentType,
  query: string,
  hasSelection: boolean
): string {
  return AGENT_MESSAGES[agentType](query, hasSelection)
}

function describeGoal(plan: ActionPlan, current: EditSnapshot): string {
  const messages = EDIT_MESSAGES[plan.toolName as EditToolName]
  return messages ? messages.goal(plan, current) : 'do that'
}

// ============================================================================
// One entry per action
// ============================================================================

interface EditMessages {
  /** What the edit sets out to do, to follow "This will" or "I couldn't" */
  goal: (plan: ActionPlan, current: EditSnapshot) => string
  /** What the edit did */
  result: (plan: ActionPlan, before: EditSnapshot, after: EditSnapshot) => string
}

type EditToolName = 'delete_content' | 'restore_content' | 'trim_clip' | 'add_transition'

const EDIT_MESSAGES: Record<EditToolName, EditMessages> = {
  delete_content: {
    goal: (plan, current) => {
      const targeted = current.elements.filter((el) => plan.affectedElementIds.includes(el.id))
      return `cut ${describeCut(plan, targeted)}`
    },
    result: (plan, before, after) => {
      const cut = findChanged(before, after, (el) => el.isDeleted)
      if (cut.length === 0) return 'There was nothing left to cut there, so nothing changed.'
      const flow = describeFlow(cut, before, after)
      return `I cut ${describeCut(plan, cut)}${flow ? `, so ${flow}` : ''}.`
    },
  },

  restore_content: {
    goal: () => 'bring back what was cut',
    result: (_plan, before, after) => {
      const restored = findChanged(before, after, (el) => !el.isDeleted)
      if (restored.length === 0) return 'There was nothing to bring back there, so nothing changed.'
      const addedMs = after.editedDurationMs - before.editedDurationMs
      return `I brought back ${describeParts(restored)}, so your video is ${formatSeconds(addedMs)} longer.`
    },
  },

  trim_clip: {
    goal: (plan, current) => {
      const { trimFrom, amountSeconds } = plan.toolInput as unknown as TrimClipInput
      const clip = clipName(plan.steps[0].params.clipId as string, current)
      return `trim ${formatSeconds(amountSeconds * 1000)} off the ${trimFrom} of ${clip}`
    },
    result: describeTrim,
  },

  add_transition: {
    goal: (plan, current) => {
      const { fromClipId, transitionType } = plan.steps[0].params
      return `add a ${transitionName(transitionType)} after ${clipName(fromClipId as string, current)}`
    },
    result: describeTransition,
  },
}

const CUT_DESCRIPTIONS: Record<
  DeleteContentInput['target'],
  (cut: EditorElement[], input: DeleteContentInput) => string
> = {
  silence: (cut) =>
    cut.length === 1
      ? `a ${formatSeconds(totalMs(cut))} pause`
      : `${cut.length} pauses (${formatSeconds(totalMs(cut))} of dead air)`,
  filler_words: (cut) => `${countOf(cut.length, 'filler word')} (${tallyWords(cut)})`,
  phrase: (cut, { phrase = '' }) => {
    const words = phrase.trim().split(/\s+/)
    const places = Math.floor(cut.length / words.length)
    return `${quoteStart(words)}${places > 1 ? ` in ${places} places` : ''}`
  },
  time_range: (cut, { timeRange }) =>
    `${formatTime(timeRange?.startMs ?? 0)} to ${formatTime(timeRange?.endMs ?? 0)} (${formatSeconds(totalMs(cut))})`,
  elements: describeParts,
}

const NO_CUT_REASONS: Record<
  DeleteContentInput['target'],
  (input: DeleteContentInput) => string
> = {
  silence: () => "I couldn't find a matching pause to cut",
  filler_words: () => "I couldn't find any filler words to cut",
  phrase: ({ phrase }) =>
    phrase
      ? `I couldn't find ${quoteStart(phrase.trim().split(/\s+/))} in the script`
      : "I wasn't sure which words to cut",
  time_range: ({ timeRange }) =>
    timeRange?.startMs !== undefined && timeRange.endMs !== undefined
      ? `I found nothing to cut between ${formatTime(timeRange.startMs)} and ${formatTime(timeRange.endMs)}`
      : 'I need a start and an end time to cut between',
  elements: () => "I wasn't sure which words to cut",
}

const NOT_RUN_MESSAGES: Record<ToolName, (plan: ActionPlan) => string> = {
  delete_content: (plan) => {
    const input = plan.toolInput as unknown as DeleteContentInput
    return `${NO_CUT_REASONS[input.target](input)}, so nothing changed.`
  },
  restore_content: (plan) => {
    const { target } = plan.toolInput as unknown as RestoreContentInput
    return target === 'last_deleted'
      ? "I can't tell which cut came last, so nothing changed. Ask me to bring back everything, or only the pauses."
      : "I couldn't find any cuts to bring back, so nothing changed."
  },
  trim_clip: (plan) =>
    describeMissingClip((plan.toolInput as unknown as TrimClipInput).clipReference),
  add_transition: (plan) =>
    describeMissingClip((plan.toolInput as unknown as AddTransitionInput).fromClip),
  split_clip: () =>
    "I can't split clips from chat yet, so nothing changed. Move the playhead and use Split in the timeline.",
  reorder_clips: () =>
    "I can't reorder clips from chat yet, so nothing changed. Drag them into place in the timeline.",
  add_broll: () =>
    "I can't place B-roll from chat yet, so nothing changed. Select the words to cover in the script, then choose B-roll.",
  add_caption_style: () =>
    "I can't add captions from chat yet, so nothing changed. Use Captions at the top of the editor.",
  undo_redo: () =>
    "I can't undo or redo from chat yet, so nothing changed. To reverse a cut, ask me to bring it back.",
  move_playhead: () =>
    "I can't move the playhead from chat yet, so it's where you left it. Click the timeline to jump.",
  ask_clarification: (plan) => plan.previewDescription,
}

const AGENT_MESSAGES: Record<AgentType, (query: string, hasSelection: boolean) => string> = {
  broll: (query, hasSelection) =>
    hasSelection
      ? `I opened the B-roll gallery beside the words you selected. Search it for "${query}"; nothing is added until you pick a clip.`
      : `I'm ready to search B-roll for "${query}". Select the words to cover in the script and the gallery will open.`,
  caption: () =>
    "I can't add captions from chat yet, so your edit is unchanged. Use Captions at the top of the editor.",
  transition: () =>
    'That command can\'t add a transition yet, so your edit is unchanged. Ask in your own words instead, like "add a fade after the first clip".',
  thumbnail: () =>
    "I made a thumbnail but can't show or save it from chat yet. Use Thumbnail at the top of the editor instead.",
  style: () =>
    "I can't change the style from chat yet, so your edit is unchanged. Use the Clone tab instead.",
}

// ============================================================================
// Result wording
// ============================================================================

function describeCut(plan: ActionPlan, cut: EditorElement[]): string {
  const input = plan.toolInput as unknown as DeleteContentInput
  return CUT_DESCRIPTIONS[input.target](cut, input)
}

function describeTrim(plan: ActionPlan, before: EditSnapshot, after: EditSnapshot): string {
  const { trimFrom, amountSeconds } = plan.toolInput as unknown as TrimClipInput
  const clipId = plan.steps[0].params.clipId as string
  const clip = clipName(clipId, after)
  const requestedMs = amountSeconds * 1000
  const trimmedMs = before.editedDurationMs - after.editedDurationMs

  if (trimmedMs <= 0) return `The ${trimFrom} of ${clip} was already cut, so nothing changed.`
  if (Math.abs(trimmedMs - requestedMs) > TRIM_TOLERANCE_MS) {
    return `I trimmed the ${trimFrom} of ${clip}, but it took ${formatSeconds(trimmedMs)} off your video instead of ${formatSeconds(requestedMs)}. Check it before you export.`
  }

  const trimmed = `I trimmed ${formatSeconds(trimmedMs)} off the ${trimFrom} of ${clip}`
  const words = wordsInClip(clipId, after)
  if (words.length === 0) return `${trimmed}, so there are no words left in it.`
  return trimFrom === 'start'
    ? `${trimmed}, so its first words are now ${quoteFrom(words[0], after)}.`
    : `${trimmed}, so its last words are now ${quoteUpTo(words[words.length - 1], after)}.`
}

function describeTransition(
  plan: ActionPlan,
  _before: EditSnapshot,
  after: EditSnapshot
): string {
  const { fromClipId, transitionType } = plan.steps[0].params as {
    fromClipId: string
    transitionType: TransitionType
  }
  const from = clipName(fromClipId, after)
  const name = transitionName(transitionType)
  const nextClip = after.clips[after.clips.findIndex((c) => c.clip.id === fromClipId) + 1]
  if (!nextClip) {
    return `${from} is your last clip, so a ${name} after it has nothing to lead into. Try it after an earlier clip.`
  }

  const to = nextClip.clip.file_name
  const transition = after.clipTransitions.get(fromClipId)
  if (!transition) return `${from} now cuts straight to ${to}, with no transition between them.`

  const added = `I added a ${formatSeconds(transition.duration)} ${name} between ${from} and ${to}`
  const lastWord = wordsInClip(fromClipId, after).at(-1)
  const nextWord = wordsInClip(nextClip.clip.id, after)[0]
  const isContinuous = lastWord && nextWord && !hasPauseBetween(lastWord, nextWord, after)
  return isContinuous
    ? `${added}, so ${quoteUpTo(lastWord, after)} now flows into ${quoteFrom(nextWord, after)}.`
    : `${added}.`
}

function describeMissingClip(reference: string): string {
  return `I couldn't find "${reference}" in this project, so nothing changed.`
}

/** "3 words and 1 pause" */
function describeParts(elements: EditorElement[]): string {
  const words = elements.filter((el) => el.type === 'word').length
  const pauses = elements.length - words
  return [words && countOf(words, 'word'), pauses && countOf(pauses, 'pause')]
    .filter(Boolean)
    .join(' and ')
}

// ============================================================================
// What a cut means for the words around it
// ============================================================================

interface CutPoint {
  cut: EditorElement[]
  previousWord?: EditorElement
  nextWord?: EditorElement
}

/**
 * Describe the biggest cut by the words it affects, or null if they read the same
 */
function describeFlow(
  cut: EditorElement[],
  before: EditSnapshot,
  after: EditSnapshot
): string | null {
  const [biggest] = findCutPoints(cut, after)
    .filter(
      (point) =>
        hasWords(point.cut) || !hasPauseBetween(point.previousWord, point.nextWord, after)
    )
    .sort((a, b) => totalMs(b.cut) - totalMs(a.cut))

  if (!biggest) return null
  return describeRepeatedLine(biggest.cut, before, after) ?? describeJoin(biggest, after)
}

function describeJoin({ cut, previousWord, nextWord }: CutPoint, after: EditSnapshot) {
  const isPauseOnly = !hasWords(cut)
  if (previousWord && nextWord) {
    const verb = isPauseOnly ? 'runs straight into' : 'leads into'
    return `${quoteUpTo(previousWord, after)} now ${verb} ${quoteFrom(nextWord, after)}`
  }
  if (nextWord) {
    const opening = quoteFrom(nextWord, after)
    return isPauseOnly ? `your video now opens with ${opening}` : `the first words are now ${opening}`
  }
  if (previousWord) {
    const ending = quoteUpTo(previousWord, after)
    return isPauseOnly ? `your video now ends on ${ending}` : `the last words are now ${ending}`
  }
  return isPauseOnly ? null : 'there are no words left in the script'
}

/**
 * When the cut words are also said elsewhere, say how often the line is heard now
 */
function describeRepeatedLine(
  cut: EditorElement[],
  before: EditSnapshot,
  after: EditSnapshot
): string | null {
  const line = cut.filter((el) => el.type === 'word').slice(0, REPEATED_LINE_WORDS)
  if (line.length < REPEATED_LINE_WORDS) return null

  const timesAfter = countLine(line, after)
  if (timesAfter === 0) return null
  return `${quote(line.map((el) => el.text))} is now said ${formatTimes(timesAfter)} instead of ${formatTimes(countLine(line, before))}`
}

function countLine(line: EditorElement[], snapshot: EditSnapshot): number {
  const target = line.map(plainWord)
  const spoken = keptWords(snapshot).map(plainWord)
  return spoken.filter((_, start) => target.every((word, i) => spoken[start + i] === word)).length
}

/** Group cut elements by the kept words on either side of them */
function findCutPoints(cut: EditorElement[], after: EditSnapshot): CutPoint[] {
  const cutIds = new Set(cut.map((el) => el.id))
  const points: CutPoint[] = []
  let current: CutPoint = { cut: [] }

  for (const element of inOrder(after.elements)) {
    if (cutIds.has(element.id)) {
      current.cut.push(element)
    } else if (element.type === 'word' && !element.isDeleted) {
      points.push({ ...current, nextWord: element })
      current = { cut: [], previousWord: element }
    }
  }

  return [...points, current].filter((point) => point.cut.length > 0)
}

// ============================================================================
// Reading the script
// ============================================================================

function findChanged(
  before: EditSnapshot,
  after: EditSnapshot,
  isChanged: (element: EditorElement) => boolean
): EditorElement[] {
  const wasDeleted = new Map(before.elements.map((el) => [el.id, el.isDeleted]))
  return after.elements.filter((el) => wasDeleted.get(el.id) !== el.isDeleted && isChanged(el))
}

function inOrder(elements: EditorElement[]): EditorElement[] {
  return [...elements].sort((a, b) => a.start_ms - b.start_ms)
}

function keptWords(snapshot: EditSnapshot): EditorElement[] {
  return inOrder(snapshot.elements.filter((el) => el.type === 'word' && !el.isDeleted))
}

function wordsInClip(clipId: string, snapshot: EditSnapshot): EditorElement[] {
  return keptWords(snapshot).filter((el) => el.clipId === clipId)
}

function hasWords(elements: EditorElement[]): boolean {
  return elements.some((el) => el.type === 'word')
}

function hasPauseBetween(
  previousWord: EditorElement | undefined,
  nextWord: EditorElement | undefined,
  snapshot: EditSnapshot
): boolean {
  const fromMs = previousWord?.end_ms ?? -Infinity
  const toMs = nextWord?.start_ms ?? Infinity
  return snapshot.elements.some(
    (el) =>
      el.type === 'silence' && !el.isDeleted && el.start_ms >= fromMs && el.end_ms <= toMs
  )
}

function totalMs(elements: EditorElement[]): number {
  return elements.reduce((sum, el) => sum + (el.end_ms - el.start_ms), 0)
}

function clipName(clipId: string, snapshot: EditSnapshot): string {
  return snapshot.clips.find((c) => c.clip.id === clipId)?.clip.file_name ?? 'the clip'
}

function transitionName(type: unknown): string {
  return TRANSITION_NAMES[type as TransitionType] ?? 'transition'
}

// ============================================================================
// Quotes and numbers
// ============================================================================

/** Quote what's said from a word to the end of its sentence, shortened */
function quoteFrom(word: EditorElement, snapshot: EditSnapshot): string {
  const words = wordsInClip(word.clipId, snapshot)
  const rest = words.slice(words.findIndex((el) => el.id === word.id)).map((el) => el.text)
  const lastInSentence = rest.findIndex(endsSentence)
  return quoteStart(lastInSentence === -1 ? rest : rest.slice(0, lastInSentence + 1))
}

/** Quote what's said from the start of a sentence up to a word, shortened */
function quoteUpTo(word: EditorElement, snapshot: EditSnapshot): string {
  const words = wordsInClip(word.clipId, snapshot)
  const spoken = words.slice(0, words.findIndex((el) => el.id === word.id) + 1).map((el) => el.text)
  const previousSentenceEnd = spoken.slice(0, -1).findLastIndex(endsSentence)
  const sentence = spoken.slice(previousSentenceEnd + 1)
  const isShortened = sentence.length > MAX_QUOTED_WORDS
  return quote(sentence.slice(-MAX_QUOTED_WORDS), { before: isShortened })
}

function quoteStart(words: string[]): string {
  return quote(words.slice(0, MAX_QUOTED_WORDS), { after: words.length > MAX_QUOTED_WORDS })
}

function quote(words: string[], ellipsis: { before?: boolean; after?: boolean } = {}): string {
  const text = words.join(' ').replace(/[.,;:]+$/, '')
  return `"${ellipsis.before ? '…' : ''}${text}${ellipsis.after ? '…' : ''}"`
}

function endsSentence(word: string): boolean {
  return /[.!?]$/.test(word)
}

function plainWord(element: EditorElement): string {
  return element.text.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '')
}

/** '2 "um", 1 "like"' */
function tallyWords(elements: EditorElement[]): string {
  const counts = new Map<string, number>()
  for (const word of elements.map(plainWord)) counts.set(word, (counts.get(word) ?? 0) + 1)
  return [...counts].map(([word, count]) => `${count} "${word}"`).join(', ')
}

function countOf(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

function formatTimes(count: number): string {
  return { 1: 'once', 2: 'twice' }[count] ?? `${count} times`
}

function formatSeconds(ms: number): string {
  return `${Number((ms / 1000).toFixed(1))}s`
}
