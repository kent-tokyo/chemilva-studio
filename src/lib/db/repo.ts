import { compact, type CustomValues, type Names } from '@/lib/names'
import { defaultLanguage, isLanguage, type Language } from '@/i18n'
import { databases, newId, type Project, type Workspace } from './db'
import { tracked } from './saveState'

export async function getLanguage(): Promise<Language> {
  const value = (await databases.real.settings.get('language'))?.value
  return isLanguage(value) ? value : defaultLanguage
}

export async function setLanguage(language: Language) {
  await tracked(() => databases.real.settings.put({ key: 'language', value: language }), { records: false })
}

export async function getWorkspace(): Promise<Workspace> {
  return (await databases.real.settings.get('workspace'))?.value === 'demo' ? 'demo' : 'real'
}

export async function setWorkspace(workspace: Workspace) {
  await tracked(() => databases.real.settings.put({ key: 'workspace', value: workspace }), { records: false })
}

export async function createProject(workspace: Workspace, name: string): Promise<Project> {
  const now = new Date().toISOString()
  const project: Project = { id: newId('prj', workspace), name: name.trim(), createdAt: now, updatedAt: now }
  const db = databases[workspace]
  await tracked(() =>
    db.transaction('rw', db.projects, db.settings, async () => {
      await db.projects.add(project)
      await db.settings.put({ key: 'activeProjectId', value: project.id })
    }),
  )
  return project
}

export async function renameProject(workspace: Workspace, id: string, name: string) {
  await tracked(async () => {
    const changed = await databases[workspace].projects.update(id, {
      name: name.trim(),
      updatedAt: new Date().toISOString(),
    })
    if (!changed) throw new Error('project not found')
  })
}

export async function acknowledgeBackupNotice() {
  await tracked(() => databases.real.settings.put({ key: 'backupNotice', value: 'seen' }), { records: false })
}

export async function selectProject(workspace: Workspace, id: string) {
  await tracked(() => databases[workspace].settings.put({ key: 'activeProjectId', value: id }), { records: false })
}

export class DuplicateSubstance extends Error {}

export async function registerSubstance(
  workspace: Workspace,
  input: { projectId: string; cas: string; name: string; inputText: string },
) {
  const db = databases[workspace]
  try {
    await tracked(() =>
      db.substances.add({
        ...input,
        name: input.name.trim(),
        id: newId('sub', workspace),
        createdAt: new Date().toISOString(),
      }),
    )
  } catch (error) {
    if ((error as Error).name === 'ConstraintError') throw new DuplicateSubstance()
    throw error
  }
}

export async function updateSubstance(
  workspace: Workspace,
  id: string,
  values: { name: string; names?: Names; custom?: CustomValues },
) {
  await tracked(() =>
    databases[workspace].substances.update(id, {
      name: values.name.trim(),
      names: compact(values.names),
      custom: compact(values.custom),
    }),
  )
}

export async function openSample(name: string) {
  if ((await databases.demo.projects.count()) === 0) await createProject('demo', name)
  await setWorkspace('demo')
}
