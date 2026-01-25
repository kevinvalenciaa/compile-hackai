'use client'

import { useRouter } from 'next/navigation'
import { useAuthContext } from '@/providers/AuthProvider'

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
    <button
      onClick={handleClick}
      className="group inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-[14px] font-medium text-[#0a0a0b] transition-all duration-200 hover:bg-white/90"
    >
      <span>{isAuthenticated ? 'Go to Dashboard' : 'Start editing'}</span>
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="transition-transform duration-200 group-hover:translate-x-0.5"
      >
        <path d="M5 12h14M12 5l7 7-7 7" />
      </svg>
    </button>
  )
}
