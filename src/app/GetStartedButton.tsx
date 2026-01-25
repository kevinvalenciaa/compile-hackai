'use client'

import { useRouter } from 'next/navigation'
import { useAuthContext } from '@/providers/AuthProvider'
import { motion } from 'framer-motion'

export function GetStartedButton() {
  const { isAuthenticated, openModal } = useAuthContext()
  const router = useRouter()

  const handleClick = () => {
    if (isAuthenticated) {
      router.push('/dashboard')
    } else {
      openModal('signup')
    }
  }

  return (
    <motion.button
      onClick={handleClick}
      className="group relative inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-[14px] font-medium text-[#0a0a0b] overflow-hidden"
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* Shimmer effect on hover */}
      <motion.div
        className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-black/5 to-transparent"
        initial={false}
        whileHover={{ translateX: '100%' }}
        transition={{ duration: 0.6, ease: 'easeInOut' }}
      />

      <span className="relative z-10">{isAuthenticated ? 'Go to Dashboard' : 'Start editing'}</span>
      <motion.svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="relative z-10"
        initial={{ x: 0 }}
        whileHover={{ x: 3 }}
        transition={{ duration: 0.2 }}
      >
        <path d="M5 12h14M12 5l7 7-7 7" />
      </motion.svg>
    </motion.button>
  )
}
