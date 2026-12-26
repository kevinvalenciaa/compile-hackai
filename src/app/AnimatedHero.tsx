'use client'

import { motion } from 'framer-motion'
import { STUDIO_URL } from '@/config/links'
import { GetStartedButton } from './GetStartedButton'

export function AnimatedHero() {
  const headline = "Video editing at the speed of thought"
  const words = headline.split(' ')

  return (
    <div className="max-w-[800px]">
      {/* Headline with word-by-word reveal - GPU optimized */}
      <h1 className="text-[2.5rem] md:text-[3.25rem] lg:text-[3.75rem] font-bold tracking-[-0.035em] text-white leading-[1.1] max-lg:text-balance">
        {words.map((word, index) => (
          <motion.span
            key={index}
            className="inline-block mr-[0.3em]"
            style={{ willChange: 'transform, opacity' }}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.6,
              delay: index * 0.06,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            {word}
          </motion.span>
        ))}
      </h1>

      {/* Tagline */}
      <motion.p
        className="mt-5 text-[1.0625rem] md:text-[1.125rem] leading-[1.65] text-white/50 max-w-[520px]"
        style={{ willChange: 'transform, opacity' }}
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.7,
          delay: 0.5,
          ease: [0.22, 1, 0.36, 1],
        }}
      >
        <span className="block text-balance">AI-native editing for creators who move fast.</span>
        <span className="block text-balance">Scripts, cuts, and exports streamlined.</span>
      </motion.p>

      {/* CTA Buttons */}
      <motion.div
        className="mt-8 flex items-center gap-4"
        style={{ willChange: 'transform, opacity' }}
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.7,
          delay: 0.65,
          ease: [0.22, 1, 0.36, 1],
        }}
      >
        <GetStartedButton />
        <motion.a
          href={STUDIO_URL}
          className="tap-target group inline-flex items-center gap-1.5 text-[14px] text-white/50 transition-colors duration-300 hover:text-white"
          whileHover={{ x: 3 }}
          transition={{ duration: 0.2 }}
        >
          <span>Watch demo</span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="transition-transform duration-300 group-hover:translate-x-0.5"
          >
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </motion.a>
      </motion.div>
    </div>
  )
}
