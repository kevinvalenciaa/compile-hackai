'use client'

import { motion } from 'framer-motion'
import Image from 'next/image'

export function AnimatedImage() {
  return (
    <motion.div
      className="w-[150%] -ml-[34%] md:w-[125%] md:-ml-[20%] lg:w-full lg:ml-[8%]"
      style={{ willChange: 'transform, opacity' }}
      initial={{ opacity: 0, y: 60 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 1,
        delay: 0.4,
        ease: [0.22, 1, 0.36, 1],
      }}
    >
      <Image
        src="/mock3.webp"
        alt="Compile video editing interface"
        width={2400}
        height={1400}
        sizes="(min-width: 1024px) 3840px, (min-width: 768px) 125vw, 150vw"
        className="w-full h-auto pointer-events-none select-none"
        priority
      />
    </motion.div>
  )
}
