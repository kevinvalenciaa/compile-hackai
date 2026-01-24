'use client'

import { useCallback } from 'react'
import { usePathname } from 'next/navigation'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { useAuthContext } from '@/providers/AuthProvider'
import { LoginForm } from './LoginForm'
import { SignupForm } from './SignupForm'

const PROTECTED_PATHS = ['/dashboard', '/editor']

export function AuthModal() {
  const {
    isModalOpen,
    closeModal,
    modalMode,
    setModalMode,
    user,
  } = useAuthContext()

  const pathname = usePathname()

  // Check if user is on a protected path and must authenticate
  const isOnProtectedPath = PROTECTED_PATHS.some(path => pathname.startsWith(path))
  const mustAuthenticate = isOnProtectedPath && !user

  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (!open && !mustAuthenticate) {
        closeModal()
      }
    },
    [closeModal, mustAuthenticate]
  )

  const switchToLogin = useCallback(() => {
    setModalMode('login')
  }, [setModalMode])

  const switchToSignup = useCallback(() => {
    setModalMode('signup')
  }, [setModalMode])

  return (
    <Dialog open={isModalOpen} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={!mustAuthenticate}
        className="sm:max-w-md"
        onPointerDownOutside={(e) => {
          // Prevent closing on outside click if must authenticate
          if (mustAuthenticate) {
            e.preventDefault()
          }
        }}
        onEscapeKeyDown={(e) => {
          // Prevent closing on escape if must authenticate
          if (mustAuthenticate) {
            e.preventDefault()
          }
        }}
      >
        <DialogHeader className="text-center">
          <DialogTitle className="text-2xl font-bold">
            Welcome to compile.
          </DialogTitle>
          <DialogDescription>
            {modalMode === 'login'
              ? 'Sign in to your account to continue'
              : 'Create an account to get started'}
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={modalMode}
          onValueChange={(value) => setModalMode(value as 'login' | 'signup')}
          className="mt-2"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="login">Sign In</TabsTrigger>
            <TabsTrigger value="signup">Sign Up</TabsTrigger>
          </TabsList>

          <TabsContent value="login" className="mt-4">
            <LoginForm onSwitchToSignup={switchToSignup} />
          </TabsContent>

          <TabsContent value="signup" className="mt-4">
            <SignupForm onSwitchToLogin={switchToLogin} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
