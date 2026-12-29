import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { createDb, databases } from '../../src/lib/db/db'
import { addContainer, addLocation, move, saveWork, type MoveInput } from '../../src/lib/db/inventory'
import { balances, convert, formatQuantity, parseQuantity, total, workStatus } from '../../src/lib/inventory/model'
import { exportBackup, parseBackup, restoreBackup } from '../../src/lib/io/backup'

const db = databases.real
const at = '2026-12-01T00:00:00.000Z'
let container = ''
let shelf = ''
let yard = ''

const work = {
  title: 'Cleaning', itemId: 'itm_p', revisionId: 'rev_1', unit: 'L' as const, description: 'wipe', amount: '1', frequency: 'daily', duration: '1 h',
  ventilation: 'general', measures: 'gloves', evidence: 'SDS', reviewer: 'A', nextReviewOn: '2027-06-01', method: { name: '', version: '', result: '' },
}

beforeAll(async () => {
  await db.projects.add({ id: 'prj_a', name: 'P', createdAt: at, updatedAt: at })
  await db.items.add({ id: 'itm_p', projectId: 'prj_a', kind: 'product', code: 'P', name: 'P', supplierId: null, archived: false, createdAt: at, updatedAt: at })
  await db.revisions.add({ id: 'rev_1', projectId: 'prj_a', itemId: 'itm_p', number: 1, status: 'issued', basis: 'mass_percent', lines: [], note: '', createdAt: at, issuedAt: at })
  await addLocation('real', 'prj_a', 'Plant', 'Shelf')
  await addLocation('real', 'prj_a', 'Plant', 'Yard')
  const places = await db.locations.toArray()
  shelf = places.find((p) => p.name === 'Shelf')!.id
  yard = places.find((p) => p.name === 'Yard')!.id
  container = await addContainer('real', { projectId: 'prj_a', code: 'C-1', itemId: 'itm_p', revisionId: 'rev_1', lot: 'L1', unit: 'kg', expiresOn: '' })
})

const book = (patch: Partial<MoveInput>) =>
  move('real', { containerId: container, requestId: crypto.randomUUID(), kind: 'in', quantity: '1', unit: 'kg', from: shelf, to: shelf, note: '', ...patch })
const stock = async () => balances(await db.stockMoves.toArray())

describe('quantities', () => {
  it('are exact, and converted only within mass or volume', () => {
    expect(formatQuantity(parseQuantity('0.1')! + parseQuantity('0.2')!)).toBe('0.3')
    expect(convert(parseQuantity('500')!, 'g', 'kg')).toBe(parseQuantity('0.5'))
    expect(convert(parseQuantity('1')!, 'L', 'kg')).toBeNull()
    expect(convert(1n, 'g', 'kg')).toBeNull()
    for (const bad of ['', '-1', '1e3', '1,5', '0.0000001']) expect(parseQuantity(bad)).toBeNull()
  })
})

describe('stock movements', () => {
  it('keeps the total across a move, and books nothing that would go below zero', async () => {
    await book({ quantity: '10' })
    await book({ kind: 'move', quantity: '2500', unit: 'g', from: shelf, to: yard })
    let held = await stock()
    expect([formatQuantity(held.get(shelf)!), formatQuantity(held.get(yard)!), formatQuantity(total(held))]).toEqual(['7.5', '2.5', '10'])
    await expect(book({ kind: 'out', quantity: '3', from: yard })).rejects.toMatchObject({ code: 'short' })
    await expect(book({ kind: 'move', from: yard, to: yard })).rejects.toMatchObject({ code: 'location' })
    await expect(book({ unit: 'L' })).rejects.toMatchObject({ code: 'unit' })
    await expect(book({ quantity: '0' })).rejects.toMatchObject({ code: 'quantity' })
    held = await stock()
    expect(formatQuantity(total(held))).toBe('10')
  })

  it('books one filled form once, even when submitted twice at the same time', async () => {
    const same = { requestId: crypto.randomUUID(), quantity: '1' }
    const results = await Promise.allSettled([book(same), book(same)])
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(formatQuantity(total(await stock()))).toBe('11')
  })

  it('never lets two issues made together take more than there is', async () => {
    const results = await Promise.allSettled([book({ kind: 'out', quantity: '2', from: yard }), book({ kind: 'out', quantity: '2', from: yard })])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(formatQuantity((await stock()).get(yard)!)).toBe('0.5')
  })

  it('books the difference to a count', async () => {
    await book({ kind: 'adjust', quantity: '0', to: yard })
    expect(formatQuantity((await stock()).get(yard)!)).toBe('0')
  })

  it('refuses a second container of the same number', async () => {
    await expect(addContainer('real', { projectId: 'prj_a', code: 'C-1', itemId: 'itm_p', revisionId: 'rev_1', lot: '', unit: 'kg', expiresOn: '' })).rejects.toThrow()
  })
})

describe('work records', () => {
  it('never says safe: missing facts, no assessment, or what a person recorded', () => {
    expect(workStatus({ ...work, ventilation: 'unknown' })).toEqual({ status: 'incomplete', missing: ['ventilation'] })
    expect(workStatus(work).status).toBe('unassessed')
    expect(workStatus({ ...work, method: { name: 'CREATE-SIMPLE', version: '3.2.1', result: 'II' } }).status).toBe('recorded')
  })

  it('keeps works of one product apart, with a history of measures', async () => {
    const first = await saveWork('real', 'prj_a', null, work)
    const second = await saveWork('real', 'prj_a', null, { ...work, title: 'Filling', measures: 'hood' })
    await saveWork('real', 'prj_a', first, { ...work, measures: 'gloves, goggles' })
    expect((await db.works.get(first))!.history.map((h) => h.measures)).toEqual(['gloves', 'gloves, goggles'])
    expect((await db.works.get(second))!.history.map((h) => h.measures)).toEqual(['hood'])
  })
})

describe('backup', () => {
  it('carries stock and work to new IDs, and reads a 1.0.0 backup', async () => {
    const target = createDb('inventory-target')
    await restoreBackup(target, await parseBackup(JSON.stringify(await exportBackup(db, '1.1.0'))))
    const [copy] = await target.containers.toArray()
    expect(copy!.id).not.toBe(container)
    const moves = await target.stockMoves.toArray()
    expect(moves.every((m) => m.containerId === copy!.id)).toBe(true)
    expect(formatQuantity(total(balances(moves)))).toBe('8.5')
    expect(await target.works.count()).toBe(2)

    await restoreBackup(target, await parseBackup(readFileSync('tests/fixtures/backup-v11.json', 'utf8')))
    expect((await target.tradeReviews.toArray()).map((r) => r.memo)).toContain('from 1.0')
  })
})
