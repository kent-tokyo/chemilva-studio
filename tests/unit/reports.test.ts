import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createDb, databases } from '@/lib/db/db'
import { keepIssued, saveReport } from '@/lib/db/reports'
import { exportBackup, parseBackup, restoreBackup } from '@/lib/io/backup'
import { casIn } from '@/features/reports/shared'
import type { Line } from '@/lib/composition/model'
import { amountOk, contentOf, doubleCounts, emptyRow, fiscalYearOf, movedOn, routeText, rowStatus, siteActivity, walk, type StockMovement } from '@/lib/reports/model'

const line = (component: Line['component'], value: string): Line => ({
  id: crypto.randomUUID(),
  component,
  amount: { type: 'exact', value },
  unit: 'percent',
  basis: 'mass_percent',
  source: '',
})
const sub = (substanceId: string, value = '10') => line({ kind: 'substance', substanceId }, value)
const mat = (revisionId: string, value = '50') => line({ kind: 'material', revisionId }, value)
const rev = (id: string, itemId: string, lines: Line[]) => [id, { id, itemId, basis: 'mass_percent' as const, lines }] as const

const revisions = new Map([
  rev('p1', 'P', [sub('a'), mat('m1'), mat('secret')]),
  rev('m1', 'M1', [sub('a'), line({ kind: 'undisclosed', name: 'x' }, '1'), sub('b', '')]),
  rev('secret', 'S', [mat('inner')]),
  rev('inner', 'I', [sub('a')]),
])

describe('content survey', () => {
  it('lists every route and gap, and hides everything under a hidden material', () => {
    const found = walk('p1', revisions)
    const routes = found.routes.filter((r) => r.substanceId === 'a')
    expect(routes.map((r) => r.steps.map((s) => s.itemId))).toEqual([[], ['M1'], ['S', 'I']])
    expect(found.gaps).toEqual([{ itemId: 'M1', reason: 'undisclosed' }, { itemId: 'M1', reason: 'noAmount' }])
    const shown = routes.map((r) => routeText(r.steps, (i) => i, new Set(['S']), '(hidden)', 'direct'))
    expect(shown).toEqual(['direct', 'M1', '(hidden)'])
    expect(shown.join()).not.toContain('I')
  })

  it('never says a substance is absent', () => {
    const total = { min: '5', max: '6' }
    const expansion = { product: 'p', basis: 'mass_percent', substances: [{ cas: '108-88-3', total, uncertain: false, paths: [] }], unknown: null } as Parameters<typeof contentOf>[0]
    expect(contentOf(expansion, '108-88-3')).toEqual({ status: 'found', content: '5–6 %' })
    expect(contentOf(expansion, '71-43-2').status).toBe('notEntered')
    expect(contentOf({ ...expansion, unknown: { total, uncertain: true, paths: [] } }, '71-43-2').status).toBe('unknownPart')
  })

  it('reads CAS numbers from pasted text', () => {
    expect(casIn('108-88-3, 71-43-2\n１０８－８８－３ tel 03-1234-5678')).toEqual(['108-88-3', '71-43-2'])
  })
})

describe('PRTR records', () => {
  const containers = [
    { id: 'c1', code: 'C1', revisionId: 'p1', unit: 'kg' as const },
    { id: 'c2', code: 'C2', revisionId: 'p1', unit: 'g' as const },
  ]
  const siteOf = (location: string | null) => (location === null ? null : location.startsWith('a') ? 'A' : 'B')
  const move = (containerId: string, kind: StockMovement['kind'], quantity: string, on: string, from: string | null, to: string | null): StockMovement => ({
    id: crypto.randomUUID(),
    containerId,
    kind,
    quantity,
    from,
    to,
    on,
    at: '2027-01-01T00:00:00.000Z',
  })

  it('splits years at 1 April in Japan', () => {
    expect([fiscalYearOf('2026-03-31'), fiscalYearOf('2026-04-01')]).toEqual([2025, 2026])
    expect(movedOn({ ...move('c1', 'out', '1', '', 'a1', null), at: '2026-03-31T15:00:00.000Z' })).toBe('2026-04-01')
  })

  it('counts issues of one site and year, and never a transfer', () => {
    const moves = [
      move('c1', 'in', '100', '2026-05-01', null, 'a1'),
      move('c1', 'out', '1.5', '2026-05-02', 'a1', null),
      move('c2', 'out', '0.000001', '2026-05-03', 'a1', null),
      move('c1', 'out', '9', '2026-03-31', 'a1', null),
      move('c1', 'move', '20', '2026-06-01', 'a1', 'b1'),
      move('c1', 'move', '5', '2026-06-02', 'a1', 'a2'),
      move('c1', 'out', '3', '2026-06-03', 'b1', null),
      move('c1', 'adjust', '-1', '2026-06-04', null, 'a1'),
    ]
    const at = siteActivity(moves, containers, siteOf, 'A', 2026)
    expect(at.issued.map((i) => [i.quantity, i.unit, i.moves.length])).toEqual([['1.500000001', 'kg', 2]])
    expect(at.transfers.map((t) => t.move.quantity)).toEqual(['20'])
    expect(siteActivity(moves, containers, siteOf, 'B', 2026).issued[0]!.quantity).toBe('3')
  })

  it('warns when an issued version holds another issued one', () => {
    expect(doubleCounts(['p1', 'm1'], revisions)).toEqual([{ outer: 'p1', inner: 'm1' }])
  })

  it('keeps blanks undetermined and asks for a factor with its source', () => {
    expect(rowStatus(emptyRow('x'))).toBe('incomplete')
    const full = { ...emptyRow('x'), handled: '10', handledHow: 'sheet', air: '0', water: '0', soil: '0', landfill: '0', sewer: '0', offsite: '1', method: 'factor' }
    expect(rowStatus(full)).toBe('factorMissing')
    expect(rowStatus({ ...full, factor: '0.1', factorSource: 'manual' })).toBe('recorded')
    expect([amountOk(''), amountOk('0'), amountOk('-1'), amountOk('about 2')]).toEqual([true, true, false, false])
  })
})

describe('backup', () => {
  it('carries surveys and PRTR records, with links to the new IDs', async () => {
    const at = '2026-12-01T00:00:00.000Z'
    const db = databases.real
    await db.projects.add({ id: 'prj_a', name: 'P', createdAt: at, updatedAt: at })
    await db.items.add({ id: 'itm_p', projectId: 'prj_a', kind: 'product', code: 'P', name: 'P', supplierId: null, archived: false, createdAt: at, updatedAt: at })
    await db.revisions.add({ id: 'rev_1', projectId: 'prj_a', itemId: 'itm_p', number: 1, status: 'issued', basis: 'mass_percent', lines: [], note: '', createdAt: at, issuedAt: at })
    const survey = await saveReport('real', null, { projectId: 'prj_a', kind: 'survey', title: 'S', customer: 'C', dueOn: '', revisionIds: ['rev_1'], substances: '108-88-3', columns: ['cas'], hidden: ['itm_p'], issued: [] })
    await keepIssued('real', survey, 'sent')
    await saveReport('real', null, { projectId: 'prj_a', kind: 'prtr', title: 'T', site: 'A', year: 2026, rows: [emptyRow('108-88-3')] })
    const backup = await parseBackup(JSON.stringify(await exportBackup(db, 'test')))
    const other = createDb('restore-reports')
    await restoreBackup(other, backup)
    const restored = await other.reports.toArray()
    const copy = restored.find((r) => r.kind === 'survey')!
    expect(copy.kind === 'survey' && [copy.revisionIds, copy.hidden, copy.issued[0]!.csv]).toEqual([[(await other.revisions.toArray())[0]!.id], [(await other.items.toArray())[0]!.id], 'sent'])
    expect(restored).toHaveLength(2)
  })
})
