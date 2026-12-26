import { ProjectGrid } from "@/features/dashboard/ProjectGrid";
import { NewProjectDialog } from "@/features/dashboard/NewProjectDialog";
import { MOCK_PROJECTS, IS_MOCK_MODE } from "@/config/data";
import { createClient } from "@/database/server";
import type { Project, ProjectListItem } from "@/shared/types";

export default async function DashboardPage() {
  let projects: ProjectListItem[] = [];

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
        .select('*, clips(id)')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        // Embed only the first clip that has a saved preview frame
        .neq('clips.thumbnail_url', '')
        .order('order_index', { referencedTable: 'clips' })
        .limit(1, { referencedTable: 'clips' });
      
      if (!error && data) {
        projects = (data as (Project & { clips: { id: string }[] })[]).map(
          ({ clips, ...project }) => ({ ...project, previewClipId: clips[0]?.id })
        );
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
