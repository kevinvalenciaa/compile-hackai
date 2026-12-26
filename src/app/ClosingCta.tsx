import { GetStartedButton } from './GetStartedButton'
import { ScrollReveal } from './ScrollReveal'

const HEADING_ID = 'cta-heading'

export function ClosingCta() {
  return (
    <section aria-labelledby={HEADING_ID} className="px-6 pt-24 md:pt-32">
      <ScrollReveal className="flex flex-col items-center text-center">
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
