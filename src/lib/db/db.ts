import Dexie, { type EntityTable } from 'dexie'

export type Workspace = 'real' | 'demo'

export interface Project {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface Setting {
  key: string
  value: string
}

export interface Attachment {
  id: string
  projectId: string
  name: string
  mimeType: string
  size: number
  sha256: string
  data: ArrayBuffer
}

export interface Substance {
  id: string
  projectId: string
  cas: string
  name: string
  /** What the user typed, kept as entered. */
  inputText: string
  createdAt: string
}

export type StudioDb = Dexie & {
  substances: EntityTable<Substance, 'id'>
  projects: EntityTable<Project, 'id'>
  settings: EntityTable<Setting, 'key'>
  attachments: EntityTable<Attachment, 'id'>
}

export function createDb(name: string): StudioDb {
  const db = new Dexie(name) as StudioDb
  // A new table or index needs a new version() here and a place in the backup format.
  db.version(1).stores({ projects: 'id, name, updatedAt', settings: 'key', attachments: 'id, projectId' })
  db.version(2).stores({ substances: 'id, projectId, &[projectId+cas]' })
  return db
}

/** Real and sample data live in separate databases and use separate ID prefixes. */
export const databases: Record<Workspace, StudioDb> = {
  real: createDb('chemilva-studio'),
  demo: createDb('chemilva-studio-demo'),
}

export function newId(kind: 'prj' | 'att' | 'sub', workspace: Workspace = 'real'): string {
  return `${workspace === 'demo' ? 'demo_' : ''}${kind}_${crypto.randomUUID()}`
}
