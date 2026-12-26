'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card'
import { useAuthContext } from '@/providers/AuthProvider'
import { LoginForm } from './LoginForm'
import { SignupForm } from './SignupForm'

const DESCRIPTIONS = {
  login: 'Sign in to your account to continue',
  signup: 'Create an account to get started',
}

export function AuthPage({ mode }: { mode: keyof typeof DESCRIPTIONS }) {
  const router = useRouter()
  const { isAuthenticated } = useAuthContext()

  useEffect(() => {
    if (isAuthenticated) router.replace('/dashboard')
  }, [isAuthenticated, router])

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl font-bold">Welcome to compile.</CardTitle>
          <CardDescription>{DESCRIPTIONS[mode]}</CardDescription>
        </CardHeader>
        <CardContent>
          {mode === 'login' ? (
            <LoginForm onSwitchToSignup={() => router.push('/signup')} />
          ) : (
            <SignupForm onSwitchToLogin={() => router.push('/login')} />
          )}
        </CardContent>
      </Card>
    </main>
  )
}
