import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDb, type StudioDb } from '../../src/lib/db/db'
import { BackupError, digestOf, exportBackup, parseBackup, restoreBackup, sha256, type Backup } from '../../src/lib/io/backup'

let source: StudioDb
let target: StudioDb
let n = 0

const snapshot = async (db: StudioDb) => ({
  projects: await db.projects.toArray(),
  settings: await db.settings.toArray(),
  attachments: await db.attachments.toArray(),
  substances: await db.substances.toArray(),
  revisions: await db.revisions.toArray(),
})

beforeEach(async () => {
  n += 1
  source = createDb(`source-${n}`)
  target = createDb(`target-${n}`)
  const data = new TextEncoder().encode('original document').buffer
  await source.projects.add({ id: 'prj_a', name: '溶剤', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-02T00:00:00.000Z' })
  await source.settings.put({ key: 'activeProjectId', value: 'prj_a' })
  await source.attachments.add({ id: 'att_a', projectId: 'prj_a', name: 'sds.txt', mimeType: 'text/plain', size: data.byteLength, sha256: await sha256(data), data })
  await target.projects.add({ id: 'prj_keep', name: 'keep', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' })
})

const code = async (promise: Promise<unknown>) => {
  try {
    await promise
  } catch (error) {
    return (error as BackupError).code
  }
  return 'ok'
}

const exported = async () => JSON.stringify(await exportBackup(source, '0.1.0'))

async function resigned(change: (backup: Backup) => void) {
  const backup = JSON.parse(await exported()) as Backup
  change(backup)
  const { integrity, ...body } = backup
  return JSON.stringify({ ...body, integrity: { ...integrity, digest: await digestOf(body) } })
}

describe('backup', () => {
  it('restores substances with their project', async () => {
    await source.substances.add({ id: 'sub_a', projectId: 'prj_a', cas: '71-43-2', name: 'Benzene', inputText: '７１－４３－２', createdAt: '2026-12-29T00:00:00.000Z' })
    await restoreBackup(target, await parseBackup(await exported()))
    const [substance] = await target.substances.toArray()
    const restored = (await target.projects.toArray()).find((p) => p.name === '溶剤')!
    expect(substance).toMatchObject({ cas: '71-43-2', inputText: '７１－４３－２', projectId: restored.id })
    expect(substance!.id).not.toBe('sub_a')
  })

  it('reads a backup written by 0.2.0', async () => {
    const parsed = await parseBackup(readFileSync('tests/fixtures/backup-v2.json', 'utf8'))
    expect(parsed.formatVersion).toBe(16)
    await restoreBackup(target, parsed)
    expect((await target.substances.toArray()).map((x) => x.cas)).toEqual(['108-88-3'])
    expect(await target.revisions.count()).toBe(0)
  })

  it('keeps formulation links after restoring under new IDs', async () => {
    const at = '2026-12-01T00:00:00.000Z'
    const base = { projectId: 'prj_a', archived: false, createdAt: at, updatedAt: at }
    await source.substances.add({ id: 'sub_a', projectId: 'prj_a', cas: '108-88-3', name: 'Toluene', inputText: 'x', createdAt: at })
    await source.suppliers.add({ ...base, id: 'sup_a', code: 'S1', name: 'S' })
    await source.items.add({ ...base, id: 'itm_m', kind: 'material', code: 'M', name: 'M', supplierId: 'sup_a' })
    await source.items.add({ ...base, id: 'itm_p', kind: 'product', code: 'P', name: 'P', supplierId: null })
    const revision = (id: string, itemId: string, component: object) => ({
      id, itemId, projectId: 'prj_a', number: 1, status: 'issued' as const, basis: 'mass_percent' as const, note: '', createdAt: at, issuedAt: at,
      lines: [{ id: `${id}-l`, component, amount: { type: 'exact', value: '0' }, unit: 'percent', basis: 'mass_percent', source: '' }] as never,
    })
    await source.revisions.add(revision('rev_m', 'itm_m', { kind: 'substance', substanceId: 'sub_a' }))
    await source.revisions.add(revision('rev_p', 'itm_p', { kind: 'material', revisionId: 'rev_m' }))
    const backup = await exportBackup(source, '0.3.0')
    await restoreBackup(target, await parseBackup(JSON.stringify(backup)))
    const items = await target.items.toArray()
    const revisions = await target.revisions.toArray()
    const material = revisions.find((r) => r.itemId === items.find((i) => i.code === 'M')!.id)!
    const product = revisions.find((r) => r.id !== material.id)!
    expect(material.id).not.toBe('rev_m')
    expect(product.lines[0]!.component).toEqual({ kind: 'material', revisionId: material.id })
    expect(material.lines[0]!.component).toEqual({ kind: 'substance', substanceId: (await target.substances.toArray())[0]!.id })
    expect((await target.suppliers.toArray())[0]!.id).toBe(items.find((i) => i.code === 'M')!.supplierId)

    // A reference that leaves the file is refused, even with a matching digest.
    const { integrity, ...body } = backup
    body.records.revisions = body.records.revisions.filter((r) => r.id !== 'rev_m')
    body.manifest.revisions = 1
    const broken = JSON.stringify({ ...body, integrity: { ...integrity, digest: await digestOf(body) } })
    await expect(parseBackup(broken)).rejects.toMatchObject({ code: 'invalid' })
  })

  it('reads a backup written by 0.6.0', async () => {
    const parsed = await parseBackup(readFileSync('tests/fixtures/backup-v7.json', 'utf8'))
    await restoreBackup(target, parsed)
    const [received] = await target.received.toArray()
    expect((await target.attachments.get(received!.attachmentId))!.name).toBe('sds.txt')
    expect(await target.customMasters.count()).toBe(0)
  })

  it('keeps custom masters, their records and the choices on items', async () => {
    const at = '2026-12-01T00:00:00.000Z'
    const base = { projectId: 'prj_a', archived: false, createdAt: at, updatedAt: at }
    await source.items.add({ ...base, id: 'itm_p', kind: 'product', code: 'P', name: 'P', supplierId: null })
    const field = { id: 'fld_1', name: '責任者', type: 'text' as const, hidden: true }
    await source.customMasters.add({ ...base, id: 'mst_a', name: '部門', targets: ['product'], fields: [field] })
    await source.customRecords.add({ ...base, id: 'mrc_a', masterId: 'mst_a', code: 'D1', name: '開発部', values: { fld_1: '架空' } })
    await source.itemLinks.add({ projectId: 'prj_a', itemId: 'itm_p', masterId: 'mst_a', recordId: 'mrc_a' })
    await restoreBackup(target, await parseBackup(await exported()))
    const [[master], [record], [link], [item]] = await Promise.all([
      target.customMasters.toArray(), target.customRecords.toArray(), target.itemLinks.toArray(), target.items.toArray(),
    ])
    expect(master!.id).not.toBe('mst_a')
    expect(master!.fields).toEqual([field])
    expect(record).toMatchObject({ masterId: master!.id, projectId: master!.projectId, values: { fld_1: '架空' } })
    expect(link).toEqual({ projectId: master!.projectId, itemId: item!.id, masterId: master!.id, recordId: record!.id })

    expect(await code(parseBackup(await resigned((b) => { b.records.itemLinks[0]!.recordId = 'mrc_missing' })))).toBe('invalid')
    expect(await code(parseBackup(await resigned((b) => { b.records.customRecords[0]!.values = { fld_other: 'x' } })))).toBe('invalid')
  })

  it('reads a backup written by 0.8.1, and keeps trade reviews', async () => {
    await restoreBackup(target, await parseBackup(readFileSync('tests/fixtures/backup-v10.json', 'utf8')))
    expect(await target.tradeReviews.count()).toBe(0)
    const review = { id: 'trv_a', projectId: 'prj_a', kind: 'road' as const, title: 't', input: '{}', output: '{}', memo: 'm', engineVersion: '0.4.0', createdAt: '2026-12-01T00:00:00.000Z' }
    await source.tradeReviews.add(review)
    await restoreBackup(target, await parseBackup(await exported()))
    const [restored] = await target.tradeReviews.toArray()
    expect(restored).toMatchObject({ kind: 'road', memo: 'm' })
    expect(restored!.id).not.toBe('trv_a')
  })

  it('reads a backup written by 0.7.0', async () => {
    const parsed = await parseBackup(readFileSync('tests/fixtures/backup-v9.json', 'utf8'))
    await restoreBackup(target, parsed)
    expect(await target.assessments.count()).toBe(0)
  })

  it('keeps what an assessment found, with its links on the new IDs', async () => {
    const at = '2026-12-01T00:00:00.000Z'
    await source.items.add({ id: 'itm_p', projectId: 'prj_a', kind: 'product', code: 'P', name: 'P', supplierId: null, archived: false, createdAt: at, updatedAt: at })
    await source.regDatasets.add({ id: 'rds_a', projectId: 'prj_a', name: 'old', json: '[]', importedAt: at })
    await source.customerLists.add({ id: 'cst_a', projectId: 'prj_a', customer: 'A', name: 'limits', rules: [{ cas: '108-88-3', type: 'report', threshold: '', unit: '', from: '', until: '', note: '' }], importedAt: at })
    const product = { itemId: 'itm_p', code: 'P', name: 'P', kind: 'product' as const, status: 'review' as const, hits: [{ change: 0, route: '108-88-3' }], sds: [], labels: [], note: 'memo', done: true, history: [{ at, done: true, note: 'memo' }] }
    const change = { law: 'eu_reach', kind: 'added' as const, legalName: 'x', cas: ['108-88-3'], manual: false, from: '2026-01-01', until: '' }
    await source.assessments.add({ id: 'asm_a', projectId: 'prj_a', createdAt: at, previousName: 'old', currentName: 'new', previousSources: [], currentSources: [], asOf: '2026-12-01', engineVersion: '0.3.0', amendment: null, changes: [change], products: [product] })
    await restoreBackup(target, await parseBackup(await exported()))
    const [[assessment], [item], [list], [dataset]] = await Promise.all([
      target.assessments.toArray(), target.items.toArray(), target.customerLists.toArray(), target.regDatasets.toArray(),
    ])
    expect(assessment!.id).not.toBe('asm_a')
    expect(assessment!.products[0]).toEqual({ ...product, itemId: item!.id })
    expect(list).toMatchObject({ customer: 'A', projectId: item!.projectId })
    expect(dataset!.projectId).toBe(item!.projectId)
  })

  it('reads a backup written by 0.6.1', async () => {
    await restoreBackup(target, await parseBackup(readFileSync('tests/fixtures/backup-v8.json', 'utf8')))
    expect(await target.customMasters.count()).toBe(1)
    expect(await target.labels.count()).toBe(0)
  })

  it('reads a backup written by 0.5.1', async () => {
    const parsed = await parseBackup(readFileSync('tests/fixtures/backup-v6.json', 'utf8'))
    await restoreBackup(target, parsed)
    const [item] = await target.items.toArray()
    const [field] = await target.fieldDefs.toArray()
    expect(item!.custom).toEqual({ [field!.id]: 'A-1' })
    expect(await target.received.count()).toBe(0)
  })

  it('reads a backup written by 0.5.0', async () => {
    const parsed = await parseBackup(readFileSync('tests/fixtures/backup-v5.json', 'utf8'))
    await restoreBackup(target, parsed)
    expect(await target.sdsRevisions.count()).toBe(1)
    expect(await target.fieldDefs.count()).toBe(0)
  })

  it('reads a backup written by 0.4.0', async () => {
    const parsed = await parseBackup(readFileSync('tests/fixtures/backup-v4.json', 'utf8'))
    await restoreBackup(target, parsed)
    expect((await target.inputs.toArray())[0]?.complete).toBe(true)
    expect(await target.sds.count()).toBe(0)
  })

  it('reads a backup written by 0.3.0', async () => {
    const parsed = await parseBackup(readFileSync('tests/fixtures/backup-v3.json', 'utf8'))
    await restoreBackup(target, parsed)
    expect((await target.revisions.toArray()).map((r) => r.number)).toEqual([1])
    expect(await target.scenarios.count()).toBe(0)
  })

  it('reads a backup written by 0.1.0', async () => {
    const backup = await parseBackup(readFileSync('tests/fixtures/backup-v1.json', 'utf8'))
    expect(backup.records.substances).toEqual([])
    expect(await restoreBackup(target, backup)).toBe(1)
    expect((await target.projects.toArray()).map((p) => p.name).sort()).toEqual(['Made by 0.1.0', 'keep'])
    expect(await target.attachments.count()).toBe(1)
  })

  it('upgrades a database made by 0.1.0 in place', async () => {
    const name = `upgrade-${n}`
    const old = new Dexie(name)
    old.version(1).stores({ projects: 'id, name, updatedAt', settings: 'key', attachments: 'id, projectId' })
    await old.table('projects').add({ id: 'prj_old', name: 'Old', createdAt: '2026-12-29T00:00:00.000Z', updatedAt: '2026-12-29T00:00:00.000Z' })
    old.close()
    const upgraded = createDb(name)
    expect(await upgraded.projects.count()).toBe(1)
    expect(await upgraded.substances.count()).toBe(0)
  })

  it('restores records and attachments under new IDs', async () => {
    const backup = await parseBackup(await exported())
    expect(await restoreBackup(target, backup)).toBe(1)
    const projects = await target.projects.toArray()
    const restored = projects.find((p) => p.id !== 'prj_keep')!
    expect(restored.id).not.toBe('prj_a')
    expect(restored).toMatchObject({ name: '溶剤', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-02T00:00:00.000Z' })
    const [attachment] = await target.attachments.toArray()
    expect(attachment!.projectId).toBe(restored.id)
    expect(new TextDecoder().decode(attachment!.data)).toBe('original document')
    expect(await target.settings.toArray()).toEqual([])
  })

  it('rejects damaged, foreign, future and tampered files without writing', async () => {
    const before = await snapshot(target)
    const good = await exported()
    expect(await code(parseBackup(good.slice(0, -20)))).toBe('notJson')
    expect(await code(parseBackup('{"hello":1}'))).toBe('notBackup')
    expect(await code(parseBackup(JSON.stringify({ ...JSON.parse(good), formatVersion: 17 })))).toBe('futureVersion')
    expect(await code(parseBackup(good.replace('溶剤', '改変')))).toBe('integrity')
    expect(await code(parseBackup(await resigned((b) => { b.records.attachments[0]!.dataBase64 = btoa('other') })))).toBe('integrity')
    expect(await code(parseBackup(await resigned((b) => { b.records.attachments[0]!.projectId = 'prj_missing' })))).toBe('invalid')
    expect(await code(parseBackup(await resigned((b) => { b.records.projects[0]!.name = '' })))).toBe('invalid')
    expect(await snapshot(target)).toEqual(before)
  })

  it('writes nothing when storage runs out', async () => {
    const backup = await parseBackup(await exported())
    const before = await snapshot(target)
    // The projects are written first, then the attachments fail: the whole restore must roll back.
    const spy = vi.spyOn(target.attachments, 'bulkAdd').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(await code(restoreBackup(target, backup))).toBe('quota')
    spy.mockRestore()
    expect(await snapshot(target)).toEqual(before)
  })
})
