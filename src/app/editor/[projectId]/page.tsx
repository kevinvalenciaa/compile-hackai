import { notFound } from 'next/navigation'
import { EditorLayout } from '@/features/editor/EditorLayout'
import { MOCK_PROJECTS, MOCK_CLIPS, MOCK_SEGMENTS, IS_MOCK_MODE } from '@/config/data'
import type { Project, Clip, Transcript, Segment } from '@/shared/types'

interface EditorPageProps {
  params: Promise<{ projectId: string }>
}

export default async function EditorPage({ params }: EditorPageProps) {
  const { projectId } = await params

  if (IS_MOCK_MODE) {
    // Use mock data
    const project = MOCK_PROJECTS.find(p => p.id === projectId)

    // For mock mode, if project not found, use the first one or create a new one
    const mockProject: Project = project || {
      id: projectId,
      user_id: 'mock-user-123',
      name: 'New Project',
      description: 'A new video project',
      thumbnail_url: null,
      status: 'draft',
      settings: {},
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    // Use mock clips that match this project, or return empty array for new projects
    const clips = MOCK_CLIPS.filter(c => c.project_id === projectId)
    const segments = MOCK_SEGMENTS.filter(s => s.project_id === projectId)

    return (
      <EditorLayout
        project={mockProject}
        initialClips={clips}
        initialSegments={segments}
      />
    )
  }

  // Real mode - use Supabase
  // TODO: Re-enable when integrations are ready
  const { createClient } = await import('@/database/server')
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    const { redirect } = await import('next/navigation')
    return redirect('/login')
  }

  const userId = user.id

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: project, error } = await (supabase as any)
    .from('projects')
    .select(`
      *,
      clips (
        *,
        transcripts (*)
      ),
      segments (*)
    `)
    .eq('id', projectId)
    .eq('user_id', userId)
    .single()

  if (error || !project) {
    notFound()
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const clips = ((project as any).clips || []).map((clip: Clip & { transcripts?: Transcript | Transcript[] }) => {
    // Handle both array and single object cases for transcripts
    const transcriptsArray = Array.isArray(clip.transcripts) 
      ? clip.transcripts 
      : clip.transcripts 
        ? [clip.transcripts] 
        : [];
    return {
      ...clip,
      transcript: transcriptsArray[0] || null,
    };
  }).sort((a: Clip, b: Clip) => a.order_index - b.order_index)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const segments = ((project as any).segments || []).sort(
    (a: Segment, b: Segment) => a.order_index - b.order_index
  )

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const proj = project as any
  const cleanProject: Project = {
    id: proj.id,
    user_id: proj.user_id,
    name: proj.name,
    description: proj.description,
    thumbnail_url: proj.thumbnail_url,
    status: proj.status,
    settings: proj.settings,
    created_at: proj.created_at,
    updated_at: proj.updated_at,
  }

  return (
    <EditorLayout
      project={cleanProject}
      initialClips={clips}
      initialSegments={segments}
    />
  )
}
