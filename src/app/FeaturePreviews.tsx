import type { ReactNode } from 'react'
import Image from 'next/image'
import {
  ArrowRightLeft,
  Film,
  GripVertical,
  Send,
  Sparkles,
  Trash2,
  Type,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/shared/lib/utils'

/**
 * Still pieces of the editor, styled like the components in src/features/editor.
 * All three follow one real line from Ricky's footage.
 */

const OPENING_LINE = 'I built the tool that helped creators make $300 million and you may be wondering how.'

function PanelHeader({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b px-5 text-[13px] font-medium">
      {children}
    </div>
  )
}

function CutPause({ children }: { children: ReactNode }) {
  return (
    <span className="mx-0.5 rounded bg-muted/30 px-1 text-[0.9em] italic text-muted-foreground/60 line-through decoration-destructive/60 decoration-2">
      {children}
    </span>
  )
}

const TOOLBAR_ICONS: { icon: LucideIcon; className: string }[] = [
  { icon: Trash2, className: 'bg-destructive/15 text-destructive' },
  { icon: Film, className: 'text-blue-400' },
  { icon: ArrowRightLeft, className: 'text-purple-400' },
  { icon: Type, className: 'text-green-400' },
  { icon: Sparkles, className: 'text-amber-400' },
]

function SelectionToolbar() {
  return (
    <div className="flex gap-0.5 rounded-lg border bg-popover p-1 shadow-lg">
      {TOOLBAR_ICONS.map(({ icon: Icon, className }) => (
        <span key={className} className={cn('rounded-md p-1.5', className)}>
          <Icon className="size-3.5" />
        </span>
      ))}
    </div>
  )
}

/** Ricky 2.mov in seconds. The pauses are already cut. */
const CLIP_PARTS = [
  { seconds: 3.6, isCut: true },
  { seconds: 1, isCut: false },
  { seconds: 5.8, isCut: true },
  { seconds: 5, isCut: false },
  { seconds: 7, isCut: true },
  { seconds: 5, isCut: false },
  { seconds: 1.9, isCut: true },
]

const CUT_STRIPES =
  'repeating-linear-gradient(-45deg, transparent, transparent 4px, rgba(80, 80, 80, 0.6) 4px, rgba(80, 80, 80, 0.6) 8px)'

function TimelineClip() {
  return (
    <div className="flex h-9 overflow-hidden rounded-md bg-[#ef4444]">
      {CLIP_PARTS.map(({ seconds, isCut }, index) => (
        <div
          key={index}
          style={{ flexGrow: seconds, backgroundImage: isCut ? CUT_STRIPES : undefined }}
          className={cn(isCut && 'rounded-sm border border-neutral-500/50 bg-neutral-800/70')}
        />
      ))}
    </div>
  )
}

export function ScriptPreview() {
  return (
    <div className="flex h-full flex-col">
      <PanelHeader>Script</PanelHeader>
      <div className="flex gap-3 px-5 pt-4">
        <div className="flex flex-col items-center gap-3 pt-2.5">
          <GripVertical className="size-3.5 text-muted-foreground/40" />
          <div className="w-1 flex-1 rounded-full bg-[#ef4444]" />
        </div>
        <div>
          <div className="flex items-center gap-2 sm:gap-5">
            <p className="text-[11px] font-medium text-muted-foreground/70">Ricky 2.mov</p>
            <SelectionToolbar />
          </div>
          <p className="mt-2 text-[13px] leading-[1.75]">
            <CutPause>[3.6s]</CutPause>{' '}
            <span className="rounded-[3px] bg-amber-500/25 text-amber-50 shadow-[0_0_0_1px_rgba(251,191,36,0.4),0_0_8px_rgba(251,191,36,0.15)]">
              I built the tool,
            </span>{' '}
            <CutPause>[5.8s]</CutPause> {OPENING_LINE} <CutPause>[7.0s]</CutPause> {OPENING_LINE}{' '}
            <CutPause>[1.9s]</CutPause>
          </p>
        </div>
      </div>
      <div className="mt-auto px-5">
        <TimelineClip />
      </div>
    </div>
  )
}

export function ChatPreview() {
  return (
    <div className="flex h-full flex-col">
      <PanelHeader>
        <Sparkles className="size-3.5 text-primary" />
        AI Assistant
      </PanelHeader>
      <div className="flex flex-1 flex-col gap-3 px-5 pt-4 text-[13px] leading-relaxed">
        <p className="max-w-[85%] self-end rounded-lg bg-primary px-3 py-2 text-primary-foreground">
          I messed up the opening line twice. Keep only the last take.
        </p>
        <div className="max-w-[90%] rounded-lg border bg-muted/30 p-3">
          <p className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <Sparkles className="size-3 text-primary" />
            AI Response
          </p>
          <p className="mt-2">
            I cut 0:03.6 to 0:22.4 (18.8s), so &quot;I built the tool&quot; is now said once instead
            of 3 times.
          </p>
        </div>
      </div>
      <div className="flex gap-2 px-5">
        <span className="h-9 flex-1 truncate rounded-md border bg-input/30 px-3 text-[13px] leading-[34px] text-muted-foreground">
          Remove the silences, add captions...
        </span>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/50 text-primary-foreground">
          <Send className="size-3.5" />
        </span>
      </div>
    </div>
  )
}

const SPOKEN_WORD = 'wondering'

/** The first four presets in captionPresets.ts, with Bold applied to the video. */
const PRESETS = [
  { name: 'Clean', className: 'font-semibold' },
  { name: 'Bold', className: 'font-black ring-2 ring-primary' },
  { name: 'Highlight', className: 'font-bold' },
  { name: 'TikTok', className: 'font-extrabold' },
]

export function CaptionsPreview() {
  return (
    <div className="flex h-full flex-col">
      <PanelHeader>Preview</PanelHeader>
      <div className="flex min-h-0 flex-1 gap-5 px-5 pt-4">
        <div className="flex min-w-0 flex-1 flex-col justify-between">
          <p className="text-[13px] leading-[1.9]">
            {OPENING_LINE.split(' ').map((word, index) => (
              <span key={index}>
                <span
                  className={cn(
                    word === SPOKEN_WORD
                      ? 'mx-0.5 rounded-sm bg-primary/30 px-px font-semibold ring-2 ring-primary/40'
                      : 'border-b-2 border-green-500/80 pb-px'
                  )}
                >
                  {word}
                </span>{' '}
              </span>
            ))}
          </p>
          <div className="grid grid-cols-2 gap-2 text-[11px] text-white">
            {PRESETS.map(({ name, className }) => (
              <span
                key={name}
                className={cn('truncate rounded-md border bg-muted/30 py-2 text-center', className)}
              >
                {name}
              </span>
            ))}
          </div>
        </div>
        <div className="@container relative w-[46%] overflow-hidden rounded-lg">
          <Image
            src="/ricky-frame.webp"
            alt=""
            width={540}
            height={960}
            sizes="170px"
            className="size-full object-cover"
          />
          <span className="absolute inset-x-0 top-[48%] text-center text-[12.5cqw] font-extrabold uppercase text-white [-webkit-text-stroke:3px_black] [paint-order:stroke_fill]">
            {SPOKEN_WORD}
          </span>
        </div>
      </div>
    </div>
  )
}
