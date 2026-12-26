import type { ReactNode } from 'react'
import { CaptionsPreview, ChatPreview, ScriptPreview } from './FeaturePreviews'
import { ScrollReveal } from './ScrollReveal'

interface Feature {
  title: string
  description: string
  preview: ReactNode
}

const FEATURES: Feature[] = [
  {
    title: 'Cut by deleting words',
    description: 'Take a line out of the transcript and it’s gone from the video.',
    preview: <ScriptPreview />,
  },
  {
    title: 'Or just ask',
    description: 'Tell the AI to keep only the last take and it makes the cuts.',
    preview: <ChatPreview />,
  },
  {
    title: 'Captions timed to every word',
    description: 'Start from a preset, then make it your own.',
    preview: <CaptionsPreview />,
  },
]

const CARD_STAGGER_SECONDS = 0.1

export function FeatureCards() {
  return (
    <section
      aria-label="Features"
      className="mx-auto grid max-w-[1200px] gap-5 px-6 pt-16 md:pt-24 lg:grid-cols-3"
    >
      {FEATURES.map(({ title, description, preview }, index) => (
        <ScrollReveal
          key={title}
          delay={index * CARD_STAGGER_SECONDS}
          className="flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-background md:max-lg:flex-row md:max-lg:items-center"
        >
          <div
            aria-hidden="true"
            className="h-[320px] select-none overflow-hidden md:max-lg:h-[340px] md:max-lg:w-[368px] md:max-lg:shrink-0 md:max-lg:border-r md:max-lg:pb-5"
          >
            {preview}
          </div>
          <div className="px-5 pt-6 pb-7">
            <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-white">{title}</h2>
            <p className="mt-2 text-[15px] leading-[1.65] text-white/50">{description}</p>
          </div>
        </ScrollReveal>
      ))}
    </section>
  )
}
