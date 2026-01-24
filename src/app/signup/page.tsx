'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuthContext } from '@/providers/AuthProvider'
import { Loader2 } from 'lucide-react'

export default function SignupPage() {
  const router = useRouter()
  const { openModal, isAuthenticated, isLoading } = useAuthContext()

  useEffect(() => {
    if (isLoading) return

    if (isAuthenticated) {
      router.replace('/dashboard')
    } else {
      openModal('signup')
      router.replace('/')
    }
  }, [isAuthenticated, isLoading, openModal, router])

  return (
    <div className="flex min-h-screen items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
    </div>
  )
}
