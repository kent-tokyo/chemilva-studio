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
    expect(await code(parseBackup(JSON.stringify({ ...JSON.parse(good), formatVersion: 3 })))).toBe('futureVersion')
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
