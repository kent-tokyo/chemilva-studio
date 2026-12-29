import { defaultElements, type LabelElement, type Paper } from '@/lib/label/model'
import { databases, newId, type LabelRecord, type Workspace } from './db'
import { tracked } from './saveState'

const now = () => new Date().toISOString()

export async function createLabel(
  workspace: Workspace,
  input: { projectId: string; sdsRevisionId: string; name: string; paper: Paper; elements?: LabelElement[]; logo?: string },
): Promise<string> {
  const at = now()
  const label: LabelRecord = {
    id: newId('lbl', workspace),
    projectId: input.projectId,
    sdsRevisionId: input.sdsRevisionId,
    name: input.name,
    paper: input.paper,
    elements: input.elements ?? defaultElements(input.paper),
    logo: input.logo ?? '',
    createdAt: at,
    updatedAt: at,
  }
  await tracked(() => databases[workspace].labels.add(label))
  return label.id
}

export async function saveLabel(
  workspace: Workspace,
  id: string,
  patch: Partial<Pick<LabelRecord, 'elements' | 'name' | 'paper' | 'logo'>>,
) {
  await tracked(() => databases[workspace].labels.update(id, { ...patch, updatedAt: now() }))
}

export async function deleteLabel(workspace: Workspace, id: string) {
  await tracked(() => databases[workspace].labels.delete(id))
}

export async function saveTemplate(workspace: Workspace, label: Pick<LabelRecord, 'projectId' | 'paper' | 'elements'>, name: string) {
  await tracked(() =>
    databases[workspace].labelTemplates.add({
      id: newId('tpl', workspace),
      projectId: label.projectId,
      name,
      paper: label.paper,
      // What was typed belongs to that label's product, so a template keeps the layout only.
      elements: label.elements.map((e) => (e.kind === 'text' ? e : { ...e, text: null })),
    }),
  )
}
