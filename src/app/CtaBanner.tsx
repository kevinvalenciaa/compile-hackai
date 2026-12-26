import { GetStartedButton } from './GetStartedButton'
import { ScrollReveal } from './ScrollReveal'

const HEADING_ID = 'cta-heading'

export function CtaBanner() {
  return (
    <section aria-labelledby={HEADING_ID} className="mx-auto max-w-[1200px] px-6 pt-16 md:pt-24">
      <ScrollReveal className="flex flex-col items-center rounded-2xl border border-white/[0.08] bg-background px-6 py-20 text-center md:py-24">
        {/* The word spacing matches the gaps between the hero headline's animated words */}
        <h2
          id={HEADING_ID}
          className="text-[2.5rem] md:text-[3.25rem] lg:text-[3.75rem] font-bold tracking-[-0.035em] text-white leading-[1.1] text-balance [word-spacing:0.157em]"
        >
          Ready when you are.
        </h2>
        <div className="mt-8 flex">
          <GetStartedButton label="Get Started" />
        </div>
      </ScrollReveal>
    </section>
  )
}
