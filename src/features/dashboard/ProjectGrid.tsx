'use client'

import { useRouter } from 'next/navigation'
import type { ProjectListItem } from '@/shared/types'
import { ProjectCard } from './ProjectCard'
import { Film } from 'lucide-react'

interface ProjectGridProps {
  projects: ProjectListItem[]
}

export function ProjectGrid({ projects }: ProjectGridProps) {
  const router = useRouter()

  if (projects.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-12 text-center">
        <Film className="h-12 w-12 text-muted-foreground mb-4" />
        <h3 className="text-lg font-semibold">No projects yet</h3>
        <p className="text-sm text-muted-foreground mt-1 max-w-sm">
          Create your first project to start editing videos with AI assistance
        </p>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
      {projects.map((project) => (
        <ProjectCard
          key={project.id}
          project={project}
          onClick={() => router.push(`/editor/${project.id}`)}
        />
      ))}
    </div>
  )
}
