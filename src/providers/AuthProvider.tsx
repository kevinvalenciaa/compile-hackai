'use client'

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { createClient } from '@/database/client'
import type { User, Session, AuthError } from '@supabase/supabase-js'

interface AuthContextType {
  user: User | null
  session: Session | null
  isLoading: boolean
  isAuthenticated: boolean
  isModalOpen: boolean
  openModal: (mode?: 'login' | 'signup') => void
  closeModal: () => void
  modalMode: 'login' | 'signup'
  setModalMode: (mode: 'login' | 'signup') => void
  signIn: (email: string, password: string) => Promise<{ error: AuthError | null }>
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: AuthError | null; needsConfirmation?: boolean }>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

const PROTECTED_PATHS = ['/dashboard', '/editor']

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState<'login' | 'signup'>('login')

  const router = useRouter()
  const pathname = usePathname()
  const supabase = createClient()

  // Check if current path is protected
  const isProtectedPath = useCallback((path: string) => {
    return PROTECTED_PATHS.some(protectedPath => path.startsWith(protectedPath))
  }, [])

  // Initialize auth state
  useEffect(() => {
    const initializeAuth = async () => {
      try {
        const { data: { session: currentSession } } = await supabase.auth.getSession()
        setSession(currentSession)
        setUser(currentSession?.user ?? null)

        // If on protected path and not authenticated, open modal
        if (!currentSession && isProtectedPath(pathname)) {
          setIsModalOpen(true)
        }
      } catch (error) {
        console.error('Error initializing auth:', error)
      } finally {
        setIsLoading(false)
      }
    }

    initializeAuth()

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, newSession) => {
        setSession(newSession)
        setUser(newSession?.user ?? null)

        if (event === 'SIGNED_IN') {
          setIsModalOpen(false)
          router.refresh()
        } else if (event === 'SIGNED_OUT') {
          router.push('/')
          router.refresh()
        }
      }
    )

    return () => {
      subscription.unsubscribe()
    }
  }, [supabase, pathname, isProtectedPath, router])

  // Watch for route changes to protected paths
  useEffect(() => {
    if (!isLoading && !user && isProtectedPath(pathname)) {
      setIsModalOpen(true)
    }
  }, [pathname, user, isLoading, isProtectedPath])

  const openModal = useCallback((mode: 'login' | 'signup' = 'login') => {
    setModalMode(mode)
    setIsModalOpen(true)
  }, [])

  const closeModal = useCallback(() => {
    // Don't allow closing if on protected path and not authenticated
    if (!user && isProtectedPath(pathname)) {
      return
    }
    setIsModalOpen(false)
  }, [user, pathname, isProtectedPath])

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    return { error }
  }, [supabase])

  const signUp = useCallback(async (email: string, password: string, fullName: string): Promise<{ error: AuthError | null; needsConfirmation?: boolean }> => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
        },
      },
    })

    // Check if email confirmation is required
    // User exists but no session means email confirmation is pending
    const needsConfirmation = !error && !!data.user && !data.session

    return { error, needsConfirmation: needsConfirmation || undefined }
  }, [supabase])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
  }, [supabase])

  const value: AuthContextType = {
    user,
    session,
    isLoading,
    isAuthenticated: !!user,
    isModalOpen,
    openModal,
    closeModal,
    modalMode,
    setModalMode,
    signIn,
    signUp,
    signOut,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuthContext() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuthContext must be used within an AuthProvider')
  }
  return context
}
