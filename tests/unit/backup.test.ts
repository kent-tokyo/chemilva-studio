import 'fake-indexeddb/auto'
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
    expect(await code(parseBackup(JSON.stringify({ ...JSON.parse(good), formatVersion: 2 })))).toBe('futureVersion')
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
