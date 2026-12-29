import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createDb, databases } from '../../src/lib/db/db'
import { saveFieldDefs } from '../../src/lib/db/fields'
import { createItem, duplicateItem, saveSupplier } from '../../src/lib/db/formulations'
import { exportBackup, parseBackup, restoreBackup } from '../../src/lib/io/backup'
import { labelOf, nameOf } from '../../src/lib/names'

describe('custom fields and names per language', () => {
  it('falls back to the base name and to any label', () => {
    const record = { name: 'Base', names: { ja: '名称' } }
    expect(nameOf(record, 'ja')).toBe('名称')
    expect(nameOf(record, 'zh-CN')).toBe('Base')
    expect(labelOf({ ja: '保管場所' }, 'en')).toBe('保管場所')
  })

  it('keeps values with their fields through duplication, removal and restore', async () => {
    const db = databases.real
    const at = '2026-12-29T00:00:00.000Z'
    await db.projects.add({ id: 'prj_a', name: 'F', createdAt: at, updatedAt: at })
    await saveFieldDefs('real', 'prj_a', 'supplier', [
      { id: 'fld_1', labels: { en: 'Contact', ja: '担当', 'zh-CN': '' } },
      { id: 'fld_2', labels: { en: 'Old' } },
    ])
    await saveFieldDefs('real', 'prj_a', 'material', [{ id: 'fld_m', labels: { ja: '保管場所' } }])
    await saveSupplier('real', {
      projectId: 'prj_a',
      code: 'S',
      name: 'Acme',
      names: { ja: 'アクメ', 'zh-CN': ' ' },
      custom: { fld_1: 'Sato', fld_2: 'x' },
    })
    const item = await createItem('real', {
      projectId: 'prj_a',
      kind: 'material',
      code: 'M',
      name: 'M',
      supplierId: null,
      custom: { fld_m: 'A-1' },
    })
    expect((await duplicateItem('real', item, undefined, 'M2', 'M2')).custom).toEqual({ fld_m: 'A-1' })

    await saveFieldDefs('real', 'prj_a', 'supplier', [{ id: 'fld_1', labels: { en: 'Person' } }])
    const [supplier] = await db.suppliers.toArray()
    expect(supplier).toMatchObject({ names: { ja: 'アクメ' }, custom: { fld_1: 'Sato' } })
    expect(Object.keys(supplier!.custom!)).toEqual(['fld_1'])

    const target = createDb('fields-restore')
    await restoreBackup(target, await parseBackup(JSON.stringify(await exportBackup(db, 'test'))))
    const [restored] = await target.suppliers.toArray()
    const person = (await target.fieldDefs.toArray()).find((f) => f.target === 'supplier')!
    expect(person.id).not.toBe('fld_1')
    expect(restored!.custom).toEqual({ [person.id]: 'Sato' })
    expect(restored!.names).toEqual({ ja: 'アクメ' })
  })
})
