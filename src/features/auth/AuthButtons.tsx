'use client'

import { useRouter } from 'next/navigation'
import { Button } from '@/shared/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'
import { Avatar, AvatarFallback } from '@/shared/components/ui/avatar'
import { useAuthContext } from '@/providers/AuthProvider'
import { useIsHydrated } from '@/shared/hooks/useIsHydrated'
import { STUDIO_URL } from '@/config/links'
import { Loader2, LogOut, User, LayoutDashboard } from 'lucide-react'

export function AuthButtons() {
  const { user, isLoading, isAuthenticated, signOut } = useAuthContext()
  const router = useRouter()
  const isHydrated = useIsHydrated()

  if (isLoading) {
    return (
      <div className="flex items-center gap-2">
        <div className="h-9 w-16 animate-pulse rounded-xl bg-white/[0.04]" />
        <div className="h-9 w-24 animate-pulse rounded-xl bg-white/[0.04]" />
      </div>
    )
  }

  if (isAuthenticated && user) {
    const initials = user.user_metadata?.full_name
      ?.split(' ')
      .map((n: string) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || user.email?.[0]?.toUpperCase() || 'U'

    return (
      <div className="flex items-center gap-2">
        <button
          onClick={() => router.push('/dashboard')}
          className="rounded-xl px-4 py-2 text-[13px] font-medium tracking-[-0.01em] text-white/60 transition-all duration-300 hover:bg-white/[0.04] hover:text-white/90"
        >
          Dashboard
        </button>
        {isHydrated ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="relative h-9 w-9 rounded-full border border-white/[0.08] bg-white/[0.02] p-0 transition-all duration-300 hover:border-white/[0.15] hover:bg-white/[0.06]">
                <Avatar className="h-8 w-8">
                  <AvatarFallback className="bg-gradient-to-br from-white/20 to-white/5 text-[13px] font-medium text-white/90">
                    {initials}
                  </AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <div className="flex items-center gap-2 p-2">
                <Avatar className="h-8 w-8">
                  <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <div className="flex flex-col space-y-0.5">
                  <p className="text-sm font-medium">
                    {user.user_metadata?.full_name || 'User'}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {user.email}
                  </p>
                </div>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => router.push('/dashboard')}>
                <LayoutDashboard className="mr-2 h-4 w-4" />
                Dashboard
              </DropdownMenuItem>
              <DropdownMenuItem disabled>
                <User className="mr-2 h-4 w-4" />
                Profile
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => signOut()}
                className="text-destructive focus:text-destructive"
              >
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button variant="ghost" className="relative h-9 w-9 rounded-full border border-white/[0.08] bg-white/[0.02] p-0">
            <Avatar className="h-8 w-8">
              <AvatarFallback className="bg-gradient-to-br from-white/20 to-white/5 text-[13px] font-medium text-white/90">
                {initials}
              </AvatarFallback>
            </Avatar>
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="flex items-center gap-1">
      <a
        href={STUDIO_URL}
        className="tap-target cursor-default outline-offset-0 whitespace-nowrap text-center rounded-xl px-4 max-[359px]:px-1 py-2 text-[13px] font-medium tracking-[-0.01em] text-white/60 transition-all duration-300 hover:bg-white/[0.04] hover:text-white/90"
      >
        Log in
      </a>
      <a
        href={STUDIO_URL}
        className="tap-target cursor-default outline-offset-0 whitespace-nowrap text-center rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-2 text-[13px] font-medium tracking-[-0.01em] text-white/90 transition-all duration-300 hover:border-white/[0.15] hover:bg-white/[0.06]"
      >
        Get started
      </a>
    </div>
  )
}
