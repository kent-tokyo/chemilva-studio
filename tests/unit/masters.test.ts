import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { databases, type CustomMaster } from '../../src/lib/db/db'
import { createItem, deleteRevision, DuplicateCode, duplicateItem, saveSupplier, updateItem } from '../../src/lib/db/formulations'
import { importMasterRecords, saveMaster, saveMasterRecord } from '../../src/lib/db/masters'
import { parseDelimited, toCsv } from '../../src/lib/io/csv'
import { readFile, toXlsx } from '../../src/lib/io/spreadsheet'
import { exportRecords, normalizeValue, planImport } from '../../src/lib/masters/model'

const db = databases.real
const field = (id: string, name: string, type: 'text' | 'number' | 'date' = 'text', hidden = false) => ({ id, name, type, hidden })
const labels = { code: ['Code', 'コード'], name: ['Name', '名称'] }

async function make(name: string, fields = [field('f_boss', '責任者'), field('f_n', '人数', 'number'), field('f_d', '設置日', 'date')]) {
  const id = await saveMaster('real', { projectId: 'p', name, targets: ['material', 'product'], fields })
  return (await db.customMasters.get(id))!
}
const records = (master: CustomMaster) => db.customRecords.where('masterId').equals(master.id).sortBy('code')

describe('values', () => {
  it('normalizes numbers and dates and refuses what is ambiguous', () => {
    expect(normalizeValue('number', '１,２３４.50')).toEqual({ value: '1234.50' })
    expect(normalizeValue('number', '−5')).toEqual({ value: '-5' })
    expect(normalizeValue('number', '1,5')).toEqual({ error: 'notNumber' })
    expect(normalizeValue('date', '2026/2/3')).toEqual({ value: '2026-02-03' })
    expect(normalizeValue('date', '2026-02-30')).toEqual({ error: 'notDate' })
    expect(normalizeValue('date', '2/3/26')).toEqual({ error: 'notDate' })
    expect(normalizeValue('date', ' ')).toEqual({ value: '' })
    expect(normalizeValue('text', 'x'.repeat(1001))).toEqual({ error: 'tooLong' })
  })
})

describe('definitions', () => {
  it('keeps values when a field is renamed or hidden, and refuses to drop or retype one', async () => {
    const master = await make('部門A')
    await saveMasterRecord('real', master, { code: 'D1', name: '開発部', values: { f_boss: '架空', f_n: '3' } })
    const [boss, count, date] = master.fields
    const input = { id: master.id, projectId: 'p', name: '部署', targets: master.targets }
    await saveMaster('real', { ...input, fields: [{ ...boss!, name: '部長' }, { ...count!, hidden: true }, date!] })
    expect((await records(master))[0]!.values).toEqual({ f_boss: '架空', f_n: '3' })
    await expect(saveMaster('real', { ...input, fields: [boss!, date!] })).rejects.toThrow()
    await expect(saveMaster('real', { ...input, fields: [{ ...boss!, type: 'number' }, count!, date!] })).rejects.toThrow()
    expect((await db.customMasters.get(master.id))!.fields[0]!.name).toBe('部長')
  })

  it('refuses a repeated master name and a repeated code in one master only', async () => {
    const a = await make('A')
    const b = await make('B')
    await expect(make('A')).rejects.toBeInstanceOf(DuplicateCode)
    await saveMasterRecord('real', a, { code: '1', name: 'x', values: {} })
    await saveMasterRecord('real', b, { code: '1', name: 'x', values: {} })
    await expect(saveMasterRecord('real', a, { code: '1', name: 'y', values: {} })).rejects.toBeInstanceOf(DuplicateCode)
  })
})

describe('choices on items', () => {
  it('are saved, copied, kept for masters not in the form, cleared, and removed with the item', async () => {
    const [a, b] = [await make('LinkA'), await make('LinkB')]
    for (const master of [a, b]) await saveMasterRecord('real', master, { code: '1', name: 'x', values: {} })
    const [ra, rb] = [(await records(a))[0]!.id, (await records(b))[0]!.id]
    const links = async (itemId: string) =>
      Object.fromEntries((await db.itemLinks.where('itemId').equals(itemId).toArray()).map((l) => [l.masterId, l.recordId]))
    const values = { code: 'LP', name: 'P', supplierId: null }
    const item = await createItem('real', { ...values, projectId: 'p', kind: 'product' }, undefined, { [a.id]: ra, [b.id]: rb })
    const copy = await duplicateItem('real', item, undefined, 'LP2', 'P', { links: { [a.id]: ra } })
    expect(await links(copy.id)).toEqual({ [a.id]: ra })
    await updateItem('real', item.id, { ...values, links: { [a.id]: null } })
    expect(await links(item.id)).toEqual({ [b.id]: rb })
    // A refused save must not change the choices either.
    await expect(updateItem('real', item.id, { ...values, code: 'LP2', links: { [b.id]: null } })).rejects.toBeInstanceOf(DuplicateCode)
    expect(await links(item.id)).toEqual({ [b.id]: rb })
    await deleteRevision('real', (await db.revisions.where('itemId').equals(item.id).first())!.id)
    expect(await links(item.id)).toEqual({})
  })
})

it('reports a repeated code when a supplier is edited, not only when it is added', async () => {
  const supplier = { projectId: 'p', name: 's' }
  await saveSupplier('real', { ...supplier, code: 'S1' })
  await saveSupplier('real', { ...supplier, code: 'S2' })
  const second = (await db.suppliers.where('projectId').equals('p').toArray()).find((s) => s.code === 'S2')!
  await expect(saveSupplier('real', { ...supplier, id: second.id, code: 'S1' })).rejects.toBeInstanceOf(DuplicateCode)
})

describe('import', () => {
  it('reads back its own CSV and Excel export unchanged', async () => {
    const master = await make('Round trip')
    await saveMasterRecord('real', master, { code: '001', name: '=1+1', values: { f_boss: 'a "b", c', f_n: '-5', f_d: '2026-01-02' } })
    const stored = await records(master)
    const table = exportRecords(master, stored, { code: 'コード', name: '名称' })
    const expected = [{ code: '001', name: '=1+1', values: { f_boss: 'a "b", c', f_n: '-5', f_d: '2026-01-02' } }]
    const csv = planImport({ rows: parseDelimited(toCsv(table), ','), firstRow: 1 }, master, stored, labels)
    expect(csv).toEqual({ records: expected, added: 0, updated: 1, errors: [] })
    const [sheet] = await readFile(new File([await toXlsx(table)], 'a.xlsx'))
    expect(planImport(sheet!, master, stored, labels).records).toEqual(expected)
  })

  it('adds new codes, updates known ones and leaves fields without a column alone', async () => {
    const master = await make('Upsert')
    await saveMasterRecord('real', master, { code: '1', name: 'old', values: { f_boss: 'keep', f_n: '1' } })
    const rows = [['name', ' CODE ', '人数'], ['new', '1', ''], ['', '', ''], ['two', '2', '7']]
    const plan = planImport({ rows, firstRow: 1 }, master, await records(master), labels)
    expect(plan).toMatchObject({ added: 1, updated: 1, errors: [] })
    await importMasterRecords('real', master, plan.records)
    expect((await records(master)).map((r) => [r.code, r.name, r.values])).toEqual([
      ['1', 'new', { f_boss: 'keep', f_n: '' }],
      ['2', 'two', { f_n: '7' }],
    ])
  })

  it('names the row and column of every problem', async () => {
    const master = await make('Problems', [field('f_n', '人数', 'number'), field('f_h', '旧項目', 'text', true)])
    const at = (rows: string[][]) => planImport({ rows, firstRow: 1 }, master, [], labels).errors
    expect(at([['Code', '旧項目', 'Code']]).map((e) => e.code)).toEqual(['unknownColumn', 'duplicateColumn', 'missingColumn'])
    expect(at([['Code', 'Name', '人数'], ['1', 'a', 'x'], ['1', '', '2'], ['', 'c', '']])).toEqual([
      { row: 2, column: '人数', code: 'notNumber' },
      { row: 3, column: 'Name', code: 'nameRequired' },
      { row: 3, column: 'Code', code: 'duplicateCode' },
      { row: 4, column: 'Code', code: 'codeRequired' },
    ])
  })
})
