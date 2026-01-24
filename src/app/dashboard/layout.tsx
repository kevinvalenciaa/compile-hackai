import { redirect } from 'next/navigation'
import { DashboardHeader } from '@/components/dashboard/DashboardHeader'
import { IS_MOCK_MODE, MOCK_USER } from '@/lib/mock/data'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  if (IS_MOCK_MODE) {
    // Use mock user data
    return (
      <div className="min-h-screen bg-background">
        <DashboardHeader user={MOCK_USER} />
        <main className="container mx-auto py-6 px-4">
          {children}
        </main>
      </div>
    )
  }

  // Real mode - use Supabase
  const { createClient } = await import('@/lib/supabase/server')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  return (
    <div className="min-h-screen bg-background">
      <DashboardHeader user={user} />
      <main className="container mx-auto py-6 px-4">
        {children}
      </main>
    </div>
  )
}
