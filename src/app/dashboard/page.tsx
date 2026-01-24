import { ProjectGrid } from "@/features/dashboard/ProjectGrid";
import { NewProjectDialog } from "@/features/dashboard/NewProjectDialog";
import { MOCK_PROJECTS, IS_MOCK_MODE } from "@/config/data";
import { createClient } from "@/database/server";
import type { Project } from "@/shared/types";

export default async function DashboardPage() {
  let projects: Project[] = [];

  if (IS_MOCK_MODE) {
    // Use mock data
    projects = MOCK_PROJECTS;
  } else {
    // Real mode - fetch from Supabase
    const supabase = await createClient();
    
    // Get current user
    const { data: { user } } = await supabase.auth.getUser();
    
    if (user) {
      const { data, error } = await supabase
        .from('projects')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false });
      
      if (!error && data) {
        projects = data as Project[];
      }
    }
  }

  return (
    <div className="h-full w-full">
      {/* Content */}
      <div className="p-8 max-w-[1600px] mx-auto">
        <div className="flex items-center justify-between mb-10">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground">
              Projects
            </h2>
            <p className="text-muted-foreground text-sm mt-1">
              Create and manage your video projects
            </p>
          </div>
          <NewProjectDialog />
        </div>

        <ProjectGrid projects={projects} />
      </div>
    </div>
  );
}
