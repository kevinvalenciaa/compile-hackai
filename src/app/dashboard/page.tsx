import { ProjectGrid } from '@/features/dashboard/ProjectGrid'
import { NewProjectDialog } from '@/features/dashboard/NewProjectDialog'
import { MOCK_PROJECTS, IS_MOCK_MODE } from '@/config/data'
import type { Project } from '@/shared/types'

// For real mode, import and use Supabase
// import { createClient } from '@/database/server'

export default async function DashboardPage() {
  let projects: Project[] = []

  if (IS_MOCK_MODE) {
    // Use mock data
    projects = MOCK_PROJECTS
  } else {
    // TODO: Uncomment when integrations are ready
    // const supabase = await createClient()
    // const { data, error } = await supabase
    //   .from('projects')
    //   .select('*')
    //   .order('updated_at', { ascending: false })
    // if (!error) projects = data as Project[]
  }

  return (
    <div className="h-full p-4">
      <div className="h-full bg-background rounded-2xl shadow-sm border">
        {/* Content */}
        <div className="p-8">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h2 className="text-3xl font-bold tracking-tight">Projects</h2>
              <p className="text-muted-foreground mt-1">
                Create and manage your YouTube video projects
              </p>
            </div>
            <NewProjectDialog />
          </div>

          <ProjectGrid projects={projects} />
        </div>
      </div>
    </div>
  )
}
