import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { amountError, lineError, newLine, paths, tree, type Line } from '../../src/lib/composition/model'
import { parsePaste } from '../../src/lib/composition/paste'
import { databases } from '../../src/lib/db/db'
import {
  createItem,
  createSwitchDraft,
  deleteRevision,
  DuplicateCode,
  InUse,
  InvalidLines,
  issueRevision,
  reviseItem,
  saveDraft,
} from '../../src/lib/db/formulations'

const db = databases.real
const exact = (value: string, component: Line['component']): Line => ({
  ...newLine('mass_percent'),
  component,
  amount: { type: 'exact', value },
})
const revisionOf = async (itemId: string) => (await db.revisions.where('itemId').equals(itemId).sortBy('number')).at(-1)!
const make = (code: string, kind: 'material' | 'product' = 'material') =>
  createItem('real', { projectId: 'p', kind, code, name: code, supplierId: null })

describe('amounts', () => {
  it('keeps blank, zero and undisclosed apart and refuses reversed ranges', () => {
    expect(amountError({ type: 'exact', value: '' }, 'percent')).toBeNull()
    expect(amountError({ type: 'exact', value: '0' }, 'percent')).toBeNull()
    expect(amountError({ type: 'undisclosed' }, 'percent')).toBeNull()
    expect(amountError({ type: 'range', min: '70', max: '60' }, 'percent')).toBe('reversed')
    expect(amountError({ type: 'range', min: '60', max: '' }, 'percent')).toBe('halfRange')
    expect(amountError({ type: 'exact', value: '100.000000001' }, 'percent')).toBe('tooLarge')
    expect(amountError({ type: 'exact', value: '1000000' }, 'ppm')).toBeNull()
    expect(amountError({ type: 'exact', value: '-1' }, 'percent')).toBe('notNumber')
  })

  it('reads pasted rows and reports the row that fails', () => {
    const rows = parsePaste('108-88-3\t70\nM1\t20-30\t%\tmass\tSDS p.3\nnope\t\nundisclosed\t非開示', 'mass_percent', {
      substances: new Map([['108-88-3', 's1']]),
      materials: new Map([['M1', 'r1']]),
    })
    expect(rows.map((r) => r.error)).toEqual([null, null, 'unknownComponent', null])
    expect(rows[1]!.line).toMatchObject({ component: { revisionId: 'r1' }, amount: { min: '20', max: '30' }, source: 'SDS p.3' })
    expect(rows[2]!.line.amount).toEqual({ type: 'exact', value: '' })
    expect(rows[3]!.line.amount).toEqual({ type: 'undisclosed' })
  })
})

describe('formulations', () => {
  it('rejects A → B → A and keeps the old product after a material is revised', async () => {
    await db.substances.add({ id: 'alpha', projectId: 'p', cas: '108-88-3', name: 'alpha', inputText: '', createdAt: '' })
    const a = await make('A')
    const b = await make('B')
    await expect(make('A')).rejects.toBeInstanceOf(DuplicateCode)

    const a1 = await revisionOf(a.id)
    await expect(issueRevision('real', a1.id)).rejects.toBeInstanceOf(InvalidLines)
    await saveDraft('real', a1.id, 'mass_percent', [exact('70', { kind: 'substance', substanceId: 'alpha' })], '')
    await issueRevision('real', a1.id)
    const b1 = await revisionOf(b.id)
    await saveDraft('real', b1.id, 'mass_percent', [exact('50', { kind: 'material', revisionId: a1.id })], '')
    await issueRevision('real', b1.id)

    const a2 = await reviseItem('real', a)
    const loop = exact('10', { kind: 'material', revisionId: b1.id })
    await saveDraft('real', a2, 'mass_percent', [loop], '')
    const all = new Map((await db.revisions.toArray()).map((r) => [r.id, r]))
    expect(lineError(loop, a.id, all, new Set(['alpha']))).toBe('cycle')
    await expect(issueRevision('real', a2)).rejects.toBeInstanceOf(InvalidLines)

    await saveDraft('real', a2, 'mass_percent', [exact('90', { kind: 'substance', substanceId: 'alpha' })], '')
    await issueRevision('real', a2)
    await expect(saveDraft('real', a1.id, 'mass_percent', [], '')).rejects.toThrow()
    await expect(deleteRevision('real', a1.id)).rejects.toBeInstanceOf(InUse)

    const before = await db.revisions.get(b1.id)
    await createSwitchDraft('real', b, [a1.id], a2)
    expect(await db.revisions.get(b1.id)).toEqual(before)
    const b2 = await revisionOf(b.id)
    expect(b2.status).toBe('draft')
    expect(b2.lines[0]!.component).toEqual({ kind: 'material', revisionId: a2 })

    const revisions = new Map((await db.revisions.toArray()).map((r) => [r.id, r]))
    const routes = paths(tree(before!.lines, revisions)).get('alpha')!
    expect(routes.map((route) => route.map((l) => (l.amount.type === 'exact' ? l.amount.value : '')))).toEqual([['50', '70']])
  })
})
