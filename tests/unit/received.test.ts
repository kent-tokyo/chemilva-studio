import 'fake-indexeddb/auto'
import { strToU8, zipSync } from 'fflate'
import * as XLSX from 'xlsx'
import { beforeEach, describe, expect, it } from 'vitest'
import { databases } from '@/lib/db/db'
import { createItem } from '@/lib/db/formulations'
import { adopt, confirmRows, deleteReceived, registerReceived, SameContent, saveRows } from '@/lib/db/received'
import { createProject } from '@/lib/db/repo'
import { exportBackup, parseBackup, restoreBackup } from '@/lib/io/backup'
import { extractLines, findComponents, findProductName, MAX_FILE_BYTES } from '@/lib/received/extract'
import { comparisonDocument, rowError, type Row } from '@/lib/received/model'
import { docx, pdf } from '../helpers/office'

const db = databases.real

const row = (cas: string, min: string, max: string, name = cas): Row => ({
  id: crypto.randomUUID(),
  name,
  cas,
  min,
  max,
  basis: 'mass_percent',
  location: 'p.1',
})

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('reading received files', () => {
  it('gives Word paragraphs and table rows their places', async () => {
    const lines = await extractLines(docx(['Product name: Cleaner A'], [['Toluene', '108-88-3', '10-20%']]), 'docx')
    expect(findProductName(lines)).toEqual({ name: 'Cleaner A', location: 'para 1' })
    expect(findComponents(lines)).toEqual([
      { name: 'Toluene', cas: '108-88-3', min: '10', max: '20', location: 'table 1 row 1', written: '10-20%', unsure: false, line: 1 },
    ])
  })

  it('gives Excel rows the cell they start at', async () => {
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Name', 'CAS', 'wt%'], ['Ethanol', '64-17-5', '5']]), 'List')
    const data = new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer)
    expect(findComponents(await extractLines(data, 'xlsx'))).toEqual([
      { name: 'Ethanol', cas: '64-17-5', min: '5', max: '5', location: 'List!A2', written: '5', unsure: false, line: 1 },
    ])
  })

  it('reads PDF text with its page, and nothing from a page without text', async () => {
    const found = findComponents(await extractLines(pdf(['Toluene 108-88-3 10 - 20 %']), 'pdf'))
    expect(found).toMatchObject([{ cas: '108-88-3', min: '10', max: '20', location: 'p.1' }])
    const [line] = await extractLines(pdf(['Toluene']), 'pdf')
    expect(line!.area!.page).toBe(1)
    const [left, top, right, bottom] = line!.area!.box
    expect(left).toBeGreaterThan(0)
    expect(right).toBeGreaterThan(left)
    expect(bottom).toBeGreaterThan(top)
    expect(bottom).toBeLessThan(0.5)
    expect(await extractLines(pdf([]), 'pdf')).toEqual([])
  })

  it('rejects broken, oversized and over-expanding files', async () => {
    for (const kind of ['pdf', 'docx', 'xlsx'] as const) {
      await expect(extractLines(strToU8('not a document'), kind)).rejects.toMatchObject({ code: 'broken' })
    }
    await expect(extractLines(new Uint8Array(MAX_FILE_BYTES + 1), 'pdf')).rejects.toMatchObject({ code: 'tooLarge' })
    const bomb = zipSync({ 'word/document.xml': new Uint8Array(51 * 1024 * 1024) })
    await expect(extractLines(bomb, 'docx')).rejects.toMatchObject({ code: 'expandsTooMuch' })
  })

  it.each([
    ['Toluene\t108-88-3\t1-5%', '1', '5'],
    ['Toluene\t108-88-3\t1%未満', '0', '1'],
    ['Toluene\t108-88-3\t<1%', '0', '1'],
    ['Toluene\t108-88-3\t≦1 %', '0', '1'],
    ['Toluene 108-88-3 1%以上', '1', '100'],
    ['Toluene\t108-88-3\t1%以上5%未満', '1', '5'],
    ['Toluene\t108-88-3\t≧1, <5 %', '1', '5'],
    ['Toluene\t108-88-3\t500 ppm', '0.05', '0.05'],
    ['Toluene\t108-88-3\t50ppm', '0.005', '0.005'],
    ['Toluene\t108-88-3\t10～20 wt%', '10', '20'],
    ['Toluene\t108-88-3\t1.0wt%', '1', '1'],
    ['Toluene\t108-88-3\t203-625-9\t10-20', '10', '20'],
    ['Toluene\t108-88-3\t3-2\t10-20%', '10', '20'],
    ['Toluene\t108-88-3\t1-300\t5%', '5', '5'],
    ['C12-14 alcohol 68439-50-9 3%', '3', '3'],
  ])('reads the amount in %s', (text, min, max) => {
    const [found] = findComponents([{ location: 'p.1', text }])
    expect(found).toMatchObject({ min, max, unsure: false })
  })

  it('leaves to a person what it cannot decide', () => {
    expect(findComponents([{ location: 'p.1', text: 'Toluene\t108-88-3\t10\t20' }])).toMatchObject([{ min: '', max: '', unsure: true }])
    expect(findComponents([{ location: 'p.1', text: '108-88-3 64-17-5 10%' }])).toMatchObject([
      { cas: '108-88-3', min: '', unsure: true },
      { cas: '64-17-5', min: '', unsure: true },
    ])
  })

  it.each([
    'Toluene\t108-88-3\tAsp. Tox. 1',
    'Toluene\t108-88-3\t01-2119471310-51',
    'Toluene\t108-88-3\t2-(8)-319',
    'Toluene\t108-88-3\tC ≥ 3%',
  ])('takes no amount from %s', (text) => {
    expect(findComponents([{ location: 'p.1', text }])).toMatchObject([{ min: '', max: '' }])
  })

  it('reads decimal commas, gazette numbers and a range split over two lines', () => {
    const read = (...texts: string[]) => findComponents(texts.map((text) => ({ location: 'p.1', text })))[0]
    expect(read('Toluene\t108-88-3\t1 - 2,9 %')).toMatchObject({ min: '1', max: '2.9', unsure: false })
    expect(read('化審法', 'ブタン\t106-97-8\t10%\t2-4')).toMatchObject({ min: '10', max: '10', unsure: false })
    expect(read('10% ~\tCarbon black\t1333-86-4', '15%\tEC: 215-609-9')).toMatchObject({ min: '10', max: '15', unsure: false })
    expect(read('10% ~\tCarbon black\t1333-86-4')).toMatchObject({ min: '', unsure: true })
    expect(read('Toluene\t108-88-3\t1≧')).toMatchObject({ min: '', unsure: true })
  })

  it('leaves a number outside the composition section to a person', () => {
    const found = findComponents(
      ['3. Composition/information on ingredients', 'Toluene\t108-88-3\t10%', '4. First aid measures', 'Xylene\t1330-20-7\t20.00'].map(
        (text) => ({ location: 'p.1', text }),
      ),
    )
    expect(found).toMatchObject([
      { min: '10', unsure: false },
      { min: '', max: '', unsure: true },
    ])
  })

  it('does not take a line with a wrong check digit', () => {
    expect(findComponents([{ location: 'p.1', text: 'Toluene 108-88-4 10%' }])).toEqual([])
  })
})

describe('confirmed rows', () => {
  it('names what is wrong with a row', () => {
    expect(rowError(row('', '', '', ''))).toBe('noName')
    expect(rowError(row('108-88-4', '', ''))).toBe('cas')
    expect(rowError(row('108-88-3', '10', ''))).toBe('halfRange')
    expect(rowError(row('108-88-3', '20', '10'))).toBe('reversed')
    expect(rowError(row('108-88-3', '', ''))).toBeNull()
  })

  it('leaves rows without a disclosed amount out of the engine comparison', () => {
    const made = comparisonDocument([row('108-88-3', '', ''), row('64-17-5', '1', '2')], 'A', 'A-1')
    expect(made.skipped).toEqual(['108-88-3'])
    expect(made.document.composition.components.map((c) => c.id)).toEqual(['64-17-5'])
  })
})

describe('registering and adopting', () => {
  const file = (name: string, text: string) => ({ name, type: 'application/pdf', data: strToU8(text).slice().buffer })
  const register = async (projectId: string, upload: ReturnType<typeof file>) =>
    registerReceived(
      'real',
      { projectId, kind: 'sds', supplierId: null, productCode: 'S-1', productName: 'A', issuedOn: '', receivedOn: '2026-01-01', reviewBy: '', lines: [] },
      upload,
    )

  it('knows content by its bytes, not its name', async () => {
    const project = await createProject('real', 'P')
    await register(project.id, file('a.pdf', 'one'))
    await expect(register(project.id, file('renamed.pdf', 'one'))).rejects.toThrow(SameContent)
    await register(project.id, file('a.pdf', 'two'))
    expect(await db.received.count()).toBe(2)
  })

  it('changes nothing before confirmation, keeps issued versions, and restores with originals', async () => {
    const project = await createProject('real', 'P')
    const material = await createItem('real', {
      projectId: project.id,
      kind: 'material',
      code: 'M-1',
      name: 'Solvent',
      supplierId: null,
      custom: {},
    })
    const id = await register(project.id, file('v1.pdf', 'one'))
    await saveRows('real', id, [row('108-88-3', '10', '20'), row('', '', '', 'Trade secret')])
    let doc = (await db.received.get(id))!
    const operations = doc.rows.map((r) => ({ key: r.cas || `name:${r.name}`, kind: 'add' as const, row: r }))
    await expect(adopt('real', doc, { item: material }, operations, 'v1')).rejects.toThrow()
    expect(await db.substances.count()).toBe(0)

    await confirmRows('real', id)
    doc = (await db.received.get(id))!
    const first = await adopt('real', doc, { item: material }, operations, 'v1')
    const draft = (await db.revisions.get(first.revisionId))!
    expect(draft.lines.map((l) => l.amount)).toEqual([{ type: 'range', min: '10', max: '20' }, { type: 'undisclosed' }])
    await db.revisions.update(draft.id, { status: 'issued', issuedAt: new Date().toISOString() })

    const next = await register(project.id, file('v2.pdf', 'two'))
    await saveRows('real', next, [row('108-88-3', '15', '25')])
    await confirmRows('real', next)
    const changed = (await db.received.get(next))!
    const second = await adopt(
      'real',
      changed,
      { item: material },
      [{ key: '108-88-3', kind: 'change', row: changed.rows[0] }],
      'v2',
    )
    expect(second.revisionId).not.toBe(first.revisionId)
    expect((await db.revisions.get(second.revisionId))!.lines.map((l) => l.amount)).toEqual([
      { type: 'range', min: '15', max: '25' },
      { type: 'undisclosed' },
    ])
    expect((await db.revisions.get(first.revisionId))!.lines[0]!.amount).toEqual({ type: 'range', min: '10', max: '20' })

    const parsed = await parseBackup(JSON.stringify(await exportBackup(db, '0.6.0')))
    await restoreBackup(databases.demo, parsed)
    const restored = await databases.demo.received.toArray()
    expect(restored).toHaveLength(2)
    for (const r of restored) {
      const original = await databases.demo.attachments.get(r.attachmentId)
      expect(new TextDecoder().decode(original!.data)).toMatch(/one|two/)
      expect(await databases.demo.items.get(r.materialId!)).toBeTruthy()
      expect(await databases.demo.revisions.get(r.adoptedRevisionId!)).toBeTruthy()
    }

    await deleteReceived('real', id)
    expect(await db.attachments.count()).toBe(1)
  })
})
