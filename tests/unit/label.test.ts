import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { databases } from '@/lib/db/db'
import { createItem, reviseItem } from '@/lib/db/formulations'
import { createLabel, saveTemplate } from '@/lib/db/labels'
import { createProject } from '@/lib/db/repo'
import { createSds } from '@/lib/db/sds'
import { exportBackup, parseBackup, restoreBackup } from '@/lib/io/backup'
import { contentOf, sourceValue, valueOf, warningsOf, wrap, type Measure } from '@/lib/label/content'
import { align, defaultElements, impose, papers } from '@/lib/label/model'
import { documentSchema } from '@/lib/sds/model'

const document = documentSchema.parse(JSON.parse(readFileSync('tests/fixtures/sds-synthetic.json', 'utf8')))
// A square for each CJK character, half a square for the rest.
const measure: Measure = (text, size) => [...text].reduce((w, c) => w + (c.charCodeAt(0) > 0x2e7f ? size : size / 2), 0)

describe('label content', () => {
  it('takes what the product record says, and nothing else', () => {
    const content = contentOf(document)
    expect(content.pictograms).toEqual(['GHS02'])
    expect(content.signal).toBe('危険 / 警告')
    expect(content.hazard).toContain('H225')
    expect(contentOf({ ...document, ghs: [] })).toMatchObject({ signal: '', pictograms: [], hazard: '' })
  })

  it('puts no composition into codes', () => {
    const qr = defaultElements(papers[1]).find((e) => e.kind === 'qr')!
    const value = sourceValue(qr, contentOf(document), document)
    for (const c of document.composition.components) expect(value).not.toContain(c.cas ?? c.name)
  })

  it('wraps long Japanese text within the width', () => {
    const lines = wrap('あ'.repeat(95) + '\nshort words stay whole', 30, 3, measure)
    expect(lines.every((l) => measure(l, 3) <= 30)).toBe(true)
    expect(lines.join('').replace(/\s/g, '')).toBe('あ'.repeat(95) + 'shortwordsstaywhole')
    expect(lines).not.toContain('wh')
  })
})

describe('label layout', () => {
  it.each(papers)('starts on $id with nothing to report', (paper) => {
    expect(warningsOf(defaultElements(paper), paper, document, measure)).toEqual([])
  })

  it('reports cut text, off-paper parts, differences and missing parts', () => {
    const paper = papers[1]
    const elements = defaultElements(paper)
      .filter((e) => e.kind !== 'signal')
      .map((e) =>
        e.kind === 'hazard' ? { ...e, text: 'あ'.repeat(2000) } : e.kind === 'company' ? { ...e, x: 90 } : e,
      )
    const codes = warningsOf(elements, paper, document, measure).map((w) => `${w.code}:${w.element}`)
    expect(codes).toEqual(expect.arrayContaining(['cut:hazard', 'differs:hazard', 'outside:company', 'missing:signal']))
    expect(valueOf(elements.find((e) => e.kind === 'hazard')!, contentOf(document), document)).toHaveLength(2000)
  })

  it('aligns to the paper unless locked', () => {
    const [element] = defaultElements(papers[1])
    expect(align(element!, papers[1], 'right').x).toBe(100 - element!.w)
    expect(align({ ...element!, locked: true }, papers[1], 'right').x).toBe(element!.x)
  })

  it('places copies on A4 from the start position', () => {
    const laid = impose({ w: 100, h: 70 }, { marginX: 5, marginY: 8, pitchX: 100, pitchY: 70, start: 8, count: 3 })
    expect([laid.columns, laid.rows]).toEqual([2, 4])
    expect(laid.pages).toEqual([[{ x: 105, y: 218 }], [{ x: 5, y: 8 }, { x: 105, y: 8 }]])
    expect(impose({ w: 100, h: 70 }, { marginX: 20, marginY: 8, pitchX: 90, pitchY: 70, start: 1, count: 1 }).pages).toEqual([])
  })
})

describe('labels in a backup', () => {
  const db = databases.real

  it('keeps each label on its own SDS version', async () => {
    const project = await createProject('real', 'P')
    const product = await createItem('real', { projectId: project.id, kind: 'product', code: 'P-1', name: 'P', supplierId: null, custom: {} })
    const productRevisionId = await reviseItem('real', product)
    await createSds('real', { projectId: project.id, productRevisionId, itemId: product.id, title: 'S', document })
    const [revision] = await db.sdsRevisions.toArray()
    const id = await createLabel('real', { projectId: project.id, sdsRevisionId: revision!.id, name: 'L', paper: { w: 100, h: 70 } })
    await saveTemplate('real', (await db.labels.get(id))!, 'T')

    await restoreBackup(databases.demo, await parseBackup(JSON.stringify(await exportBackup(db, '0.7.0'))))
    const [restored] = await databases.demo.labels.toArray()
    const bound = await databases.demo.sdsRevisions.get(restored!.sdsRevisionId)
    expect(bound!.document.product).toEqual(document.product)
    expect(restored!.elements).toEqual((await db.labels.get(id))!.elements)
    expect(await databases.demo.labelTemplates.count()).toBe(1)
  })
})
