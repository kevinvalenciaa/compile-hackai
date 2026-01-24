'use client'

import { useRouter } from 'next/navigation'
import { Button } from '@/shared/components/ui/button'
import { useAuthContext } from '@/providers/AuthProvider'
import { ArrowRight } from 'lucide-react'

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
    <Button size="lg" className="gap-2" onClick={handleClick}>
      {isAuthenticated ? 'Go to Dashboard' : 'Start editing'}
      <ArrowRight className="h-4 w-4" />
    </Button>
  )
}
