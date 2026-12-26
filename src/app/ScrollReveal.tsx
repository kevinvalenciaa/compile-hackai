'use client'

import type { ReactNode } from 'react'
import { MotionConfig, motion } from 'framer-motion'

interface ScrollRevealProps {
  children: ReactNode
  className?: string
  delay?: number
  /** How far the content rises, in pixels. */
  distance?: number
}

/** The hero's entrance, played once when the content scrolls into view. */
export function ScrollReveal({ children, className, delay = 0, distance = 30 }: ScrollRevealProps) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        className={className}
        initial={{ opacity: 0, y: distance }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.div>
    </MotionConfig>
  )
}
