import { useAuthContext } from '@/providers/AuthProvider'

/**
 * Convenience hook for accessing authentication state and actions.
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { user, isAuthenticated, signOut } = useAuth()
 *
 *   if (!isAuthenticated) {
 *     return <Link href="/login">Sign In</Link>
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
