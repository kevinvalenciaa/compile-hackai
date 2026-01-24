import { useAuthContext } from '@/providers/AuthProvider'

/**
 * Convenience hook for accessing authentication state and actions.
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { user, isAuthenticated, signOut, openModal } = useAuth()
 *
 *   if (!isAuthenticated) {
 *     return <button onClick={() => openModal('login')}>Sign In</button>
 *   }
 *
 *   return (
 *     <div>
 *       Welcome, {user?.email}
 *       <button onClick={signOut}>Sign Out</button>
 *     </div>
 *   )
 * }
 * ```
 */
export function useAuth() {
  return useAuthContext()
}

export { useAuthContext }
