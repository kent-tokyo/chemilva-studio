import { createContext, useContext } from 'react'
import type { Project, Workspace } from '@/lib/db/db'

export interface Studio {
  workspace: Workspace
  projects: Project[]
  active: Project | undefined
  createProject: () => void
  renameProject: (project: Project) => void
}

export const StudioContext = createContext<Studio | null>(null)

export function useStudio(): Studio {
  const studio = useContext(StudioContext)
  if (!studio) throw new Error('StudioContext is missing')
  return studio
}
