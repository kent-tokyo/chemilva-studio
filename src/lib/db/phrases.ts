// The company's own wording for SDS sections. No published phrase set is bundled.
import { databases, newId, type Workspace } from './db'
import { tracked } from './saveState'

export async function addPhrase(workspace: Workspace, projectId: string, section: number, language: string, text: string) {
  const db = databases[workspace]
  const same = await db.phrases.where('projectId').equals(projectId).filter((p) => p.section === section && p.language === language && p.text === text).count()
  if (same) return
  await tracked(() =>
    db.phrases.add({ id: newId('phr', workspace), projectId, section, language, text, createdAt: new Date().toISOString() }),
  )
}

export async function removePhrase(workspace: Workspace, id: string) {
  await tracked(() => databases[workspace].phrases.delete(id))
}
