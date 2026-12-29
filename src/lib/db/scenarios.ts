import { lineError, type Basis, type Line } from '@/lib/composition/model'
import {
  databases,
  newId,
  type EvaluationInput,
  type Item,
  type Revision,
  type Scenario,
  type Substance,
  type SubstanceReview,
  type Workspace,
} from './db'
import { InvalidLines } from './formulations'
import { tracked } from './saveState'

export class DraftExists extends Error {}

/** Starts (or restarts) a comparison draft from an issued revision. */
export async function startScenario(workspace: Workspace, slot: Scenario['slot'], base: Revision) {
  const db = databases[workspace]
  await tracked(() =>
    db.transaction('rw', db.scenarios, async () => {
      await db.scenarios.where('[itemId+slot]').equals([base.itemId, slot]).delete()
      await db.scenarios.add({
        id: newId('scn', workspace),
        projectId: base.projectId,
        itemId: base.itemId,
        slot,
        baseRevisionId: base.id,
        basis: base.basis,
        lines: base.lines.map((line) => ({ ...line, id: crypto.randomUUID() })),
        updatedAt: new Date().toISOString(),
      })
    }),
  )
}

export async function saveScenario(workspace: Workspace, id: string, basis: Basis, lines: Line[]) {
  await tracked(() => databases[workspace].scenarios.update(id, { basis, lines, updatedAt: new Date().toISOString() }))
}

export async function discardScenario(workspace: Workspace, id: string) {
  await tracked(() => databases[workspace].scenarios.delete(id))
}

/** Adoption issues a new revision. Earlier revisions are untouched. */
export async function adoptScenario(workspace: Workspace, item: Item, scenarioId: string): Promise<string> {
  const db = databases[workspace]
  return tracked(() =>
    db.transaction('rw', db.scenarios, db.revisions, db.substances, db.items, async () => {
      const scenario = await db.scenarios.get(scenarioId)
      if (!scenario) throw new Error('no scenario')
      const all = await db.revisions.where('projectId').equals(item.projectId).toArray()
      const own = all.filter((r) => r.itemId === item.id)
      if (own.some((r) => r.status === 'draft')) throw new DraftExists()
      const revisions = new Map(all.map((r) => [r.id, r]))
      const substances = new Set(await db.substances.where('projectId').equals(item.projectId).primaryKeys())
      if (scenario.lines.length === 0 || scenario.lines.some((l) => lineError(l, item.id, revisions, substances))) {
        throw new InvalidLines()
      }
      const at = new Date().toISOString()
      const revision: Revision = {
        id: newId('rev', workspace),
        projectId: item.projectId,
        itemId: item.id,
        number: Math.max(...own.map((r) => r.number)) + 1,
        status: 'issued',
        basis: scenario.basis,
        lines: scenario.lines,
        note: '',
        createdAt: at,
        issuedAt: at,
      }
      await db.revisions.add(revision)
      await db.scenarios.delete(scenarioId)
      await db.items.update(item.id, { updatedAt: at })
      return revision.id
    }),
  )
}

export async function saveInput(workspace: Workspace, input: EvaluationInput) {
  await tracked(() => databases[workspace].inputs.put(input))
}

export async function saveReview(workspace: Workspace, substance: Substance, patch: Partial<SubstanceReview>) {
  const db = databases[workspace]
  await tracked(() =>
    db.transaction('rw', db.reviews, async () => {
      const current = await db.reviews.where('[projectId+substanceId]').equals([substance.projectId, substance.id]).first()
      await db.reviews.put({
        groups: [],
        groupSource: '',
        ghs: null,
        ...current,
        ...patch,
        id: current?.id ?? newId('rvw', workspace),
        projectId: substance.projectId,
        substanceId: substance.id,
        confirmedAt: new Date().toISOString(),
      })
    }),
  )
}
