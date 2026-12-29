import { balances, convert, formatQuantity, parseQuantity, type MoveKind, type Unit, type WorkFacts } from '@/lib/inventory/model'
import { databases, newId, type Container, type Workspace, type Work } from './db'
import { unique } from './formulations'
import { tracked } from './saveState'

const now = () => new Date().toISOString()

export async function addLocation(workspace: Workspace, projectId: string, site: string, name: string) {
  await unique(() =>
    databases[workspace].locations.add({ id: newId('loc', workspace), projectId, site: site.trim(), name: name.trim(), createdAt: now() }),
  )
}

export async function addContainer(workspace: Workspace, input: Omit<Container, 'id' | 'createdAt'>): Promise<string> {
  const id = newId('cnt', workspace)
  await unique(() => databases[workspace].containers.add({ ...input, code: input.code.trim(), lot: input.lot.trim(), id, createdAt: now() }))
  return id
}

export class StockError extends Error {
  readonly code: 'quantity' | 'unit' | 'location' | 'short' | 'repeated'
  constructor(code: StockError['code']) {
    super(code)
    this.code = code
  }
}

export interface MoveInput {
  containerId: string
  /** The same for a repeated submit of one form, so it is booked once. */
  requestId: string
  kind: MoveKind
  quantity: string
  unit: Unit
  from: string
  to: string
  note: string
  /** The day it happened; blank means today. */
  on?: string
}

/** Books one movement. Reading the stock and writing happen in one transaction. */
export async function move(workspace: Workspace, input: MoveInput) {
  const db = databases[workspace]
  const entered = parseQuantity(input.quantity)
  // A stocktake may find nothing; every other movement moves something.
  if (entered === null || (entered === 0n && input.kind !== 'adjust')) throw new StockError('quantity')
  const from = input.kind === 'out' || input.kind === 'move' ? input.from : null
  const to = input.kind === 'out' ? null : input.to
  if ((from !== null && !from) || (to !== null && !to) || from === to) throw new StockError('location')
  await tracked(() =>
    db.transaction('rw', db.containers, db.locations, db.stockMoves, async () => {
      const container = await db.containers.get(input.containerId)
      if (!container) throw new StockError('location')
      for (const id of [from, to]) {
        if (id && (await db.locations.get(id))?.projectId !== container.projectId) throw new StockError('location')
      }
      let value = convert(entered, input.unit, container.unit)
      if (value === null) throw new StockError('unit')
      const earlier = await db.stockMoves.where('containerId').equals(container.id).toArray()
      if (earlier.some((m) => m.requestId === input.requestId)) throw new StockError('repeated')
      const at = balances(earlier)
      if (from && (at.get(from) ?? 0n) < value) throw new StockError('short')
      // A stocktake books the difference to what was counted.
      if (input.kind === 'adjust') value -= at.get(to!) ?? 0n
      await db.stockMoves.add({
        id: newId('mov', workspace),
        projectId: container.projectId,
        containerId: container.id,
        requestId: input.requestId,
        kind: input.kind,
        quantity: formatQuantity(value),
        from,
        to,
        note: input.note.trim(),
        at: now(),
        ...(input.on ? { on: input.on } : {}),
      })
    }),
  )
}

export type WorkInput = WorkFacts & { title: string; itemId: string; revisionId: string; unit: Unit }

/** Saves a work record; a change of the measures is added to its history. */
export async function saveWork(workspace: Workspace, projectId: string, id: string | null, input: WorkInput): Promise<string> {
  const db = databases[workspace]
  const key = id ?? newId('wrk', workspace)
  await tracked(() =>
    db.transaction('rw', db.works, async () => {
      const old: Work | undefined = id ? await db.works.get(id) : undefined
      if (id && !old) throw new Error('work not found')
      const at = now()
      const history = old?.history ?? []
      const changed = input.measures.trim() !== (old?.measures ?? '').trim()
      await db.works.put({
        ...input,
        title: input.title.trim(),
        id: key,
        projectId,
        history: changed ? [...history, { at, measures: input.measures.trim(), reviewer: input.reviewer.trim() }] : history,
        createdAt: old?.createdAt ?? at,
        updatedAt: at,
      })
    }),
  )
  return key
}
