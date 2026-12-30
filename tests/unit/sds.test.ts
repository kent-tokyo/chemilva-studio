import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import {
  initSync,
  sds_from_mhlw_json,
  sds_roundtrip_json,
  sds_to_mhlw_json,
  sds_validate_detailed_json,
} from '@kent-tokyo/chemilva'
import { beforeAll, describe, expect, it } from 'vitest'
import i18n from '../../src/i18n'
import { ja } from '../../src/i18n/ja'
import { createDb, databases } from '../../src/lib/db/db'
import { createSds, issueSds, reviseSds, saveSdsDraft, SdsBlocked, SdsDraftExists } from '../../src/lib/db/sds'
import { deleteRevision, InUse } from '../../src/lib/db/formulations'
import { fromMhlwSchema, sdsReportSchema, toMhlwSchema } from '../../src/lib/engine/schema'
import { exportBackup, parseBackup, restoreBackup } from '../../src/lib/io/backup'
import { applyCandidates, buildCandidates, candidateKeys, changedKeys } from '../../src/lib/sds/candidates'
import { hasBlank, statementCodes } from '../../src/lib/sds/statements'
import { leaksOf, prescribedRange, reveal, tenPercentBand, withhold } from '../../src/lib/sds/masking'
import { splitKeys, staleSds } from '../../src/lib/sds/updates'
import { concentrationOf, documentSchema, emptyDocument, targetOf } from '../../src/lib/sds/model'

beforeAll(async () => {
  await i18n.init({ lng: 'ja', resources: { ja: { translation: ja } } })
  const wasm = createRequire(import.meta.url).resolve('@kent-tokyo/chemilva/chemilva_wasm_bg.wasm')
  initSync({ module: readFileSync(wasm) })
})

const fixture = () => documentSchema.parse(JSON.parse(readFileSync('tests/fixtures/sds-synthetic.json', 'utf8')))
const report = (d: unknown) => sdsReportSchema.parse(JSON.parse(sds_validate_detailed_json(JSON.stringify(d))))
const errors = (d: unknown) => report(d).findings.filter((f) => f.level === 'error')

const line = (value: string, unit: 'percent' | 'ppm' = 'percent') => ({
  id: 'l1',
  component: { kind: 'substance' as const, substanceId: 'sub_a' },
  amount: { type: 'exact' as const, value },
  unit,
  basis: 'mass_percent' as const,
  source: '',
})

describe('SDS document', () => {
  it('turns entered amounts into percentages without rounding', () => {
    expect(concentrationOf(line('5000', 'ppm'))).toEqual({ min: 0.5, max: 0.5, basis: 'mass_percent' })
    expect(concentrationOf(line('0.000001', 'ppm'))).toBeNull()
    expect(concentrationOf(line(''))).toBeNull()
    expect(concentrationOf(line('100'))?.max).toBe(100)
  })

  it('is accepted by the engine as written and survives a JSON round trip', () => {
    const d = fixture()
    expect(errors(d)).toEqual([])
    const again = documentSchema.parse(JSON.parse(sds_roundtrip_json(JSON.stringify(d))))
    expect(again).toEqual(d)
  })

  it('refuses a blank draft and points each error at its place', () => {
    const found = errors(emptyDocument('x', 'ja', 'JP', '2026-12-29'))
    expect(found.map((f) => targetOf(f.path))).toEqual(expect.arrayContaining(['header', 1, 16, 3]))
  })

  it('lists what the MHLW format cannot hold, and reads its own output', () => {
    const written = toMhlwSchema.parse(JSON.parse(sds_to_mhlw_json(JSON.stringify(fixture()))))
    expect(written.not_written.map((x) => x.path)).toContain('composition.complete')
    const read = fromMhlwSchema.parse(JSON.parse(sds_from_mhlw_json(JSON.stringify(written.mhlw))))
    expect(documentSchema.parse(read.document).sections).toHaveLength(16)
  })

  it('proposes candidates with sources and leaves out what it cannot carry', () => {
    const at = '2026-12-29T00:00:00.000Z'
    const candidates = buildCandidates({
      item: { id: 'i', projectId: 'p', kind: 'product', code: 'P-1', name: 'Thinner', supplierId: null, archived: false, createdAt: at, updatedAt: at },
      revision: {
        id: 'r', projectId: 'p', itemId: 'i', number: 2, status: 'issued', basis: 'mass_percent', note: '', createdAt: at, issuedAt: at,
        lines: [line('40'), { ...line(''), id: 'l2', amount: { type: 'undisclosed' } }],
      },
      substances: new Map([['sub_a', { id: 'sub_a', projectId: 'p', cas: '108-88-3', name: 'toluene', inputText: '', createdAt: at }]]),
      completeConfirmed: true,
      recordHash: 'a'.repeat(64),
      author: 'Own company',
      today: '2026-12-29',
      ghs: [],
      regulations: [],
      t: i18n.getFixedT('ja'),
      language: 'ja',
      lawName: (law) => law,
    })
    expect(candidates.omitted).toEqual([2])
    expect(candidates.composition.complete).toBe(false)
    const d = applyCandidates(emptyDocument('x', 'ja', 'JP', '2026-12-29'), candidates, candidateKeys(candidates))
    expect(d.sections[0]?.text).toContain('Thinner')
    expect(changedKeys(d, candidates)).toEqual([])
    expect(errors(d).filter((f) => f.path.startsWith('composition') || f.path.startsWith('sources'))).toEqual([])
  })

  it('keeps an issued revision unchanged, also through later edits and backups', async () => {
    const db = databases.real
    const at = '2026-12-29T00:00:00.000Z'
    await db.projects.add({ id: 'prj_a', name: 'SDS', createdAt: at, updatedAt: at })
    await db.items.add({ id: 'itm_a', projectId: 'prj_a', kind: 'product', code: 'P', name: 'P', supplierId: null, archived: false, createdAt: at, updatedAt: at })
    await db.revisions.add({ id: 'rev_a', projectId: 'prj_a', itemId: 'itm_a', number: 1, status: 'issued', basis: 'mass_percent', lines: [], note: '', createdAt: at, issuedAt: at })
    const id = await createSds('real', { projectId: 'prj_a', itemId: 'itm_a', productRevisionId: 'rev_a', title: 'P SDS', document: fixture() })
    const first = (await db.sdsRevisions.where('sdsId').equals(id).first())!
    await expect(issueSds('real', first.id, 1)).rejects.toBeInstanceOf(SdsBlocked)
    await issueSds('real', first.id, 0)
    const issued = await db.sdsRevisions.get(first.id)

    await saveSdsDraft('real', first.id, { logo: 'data:image/png;base64,AAAA' })
    const second = await reviseSds('real', id, 'New data', '2026-12-30')
    await expect(reviseSds('real', id, 'again', '2026-12-30')).rejects.toBeInstanceOf(SdsDraftExists)
    const draft = (await db.sdsRevisions.get(second!))!
    expect(draft.document).toMatchObject({ revision: '2', supersedes: issued!.document.issued_on })
    expect(await db.sdsRevisions.get(first.id)).toEqual(issued)
    await expect(deleteRevision('real', 'rev_a')).rejects.toBeInstanceOf(InUse)

    const backup = await parseBackup(JSON.stringify(await exportBackup(db, 'test')))
    const target = createDb('sds-restore')
    await restoreBackup(target, backup)
    const restored = await target.sdsRevisions.toArray()
    expect(restored.map((r) => r.document)).toEqual(expect.arrayContaining([issued!.document, draft.document]))
  })
})

describe('SDS overtaken by a change', () => {
  const sds = (status: 'draft' | 'issued') => ({ id: 'v', sdsId: 's', number: 1, status, productRevisionId: 'r1', issuedAt: '2026-01-02' })
  const revision = (id: string, number: number, status = 'issued') => ({ id, itemId: 'P', number, status })
  const assessment = (createdAt: string, done = false) => ({
    createdAt,
    changes: [{ legalName: 'Toluene entry' }],
    products: [{ itemId: 'P', done, hits: [{ change: 0, route: '' }] }],
  })
  const run = (latest: unknown, revisions: unknown[], assessments: unknown[] = []) =>
    staleSds([{ id: 's', itemId: 'P' }] as never, [latest] as never, revisions as never, assessments as never)

  it('lists a newer issued formulation and an open list change, and nothing else', () => {
    const one = [revision('r1', 1)]
    expect(run(sds('issued'), one)).toEqual([])
    expect(run(sds('issued'), [...one, revision('r2', 2, 'draft')])).toEqual([])
    expect(run(sds('issued'), [...one, revision('r2', 2)])[0]).toMatchObject({ formulation: { from: 1, to: 2 }, targetRevisionId: 'r2' })
    expect(run(sds('draft'), [...one, revision('r2', 2)])).toEqual([])
    expect(run(sds('issued'), one, [assessment('2026-02-01')])[0]).toMatchObject({ regulations: ['Toluene entry'], targetRevisionId: 'r1' })
    // Compared before the SDS was issued, or already handled.
    expect(run(sds('issued'), one, [assessment('2026-01-01'), assessment('2026-02-01', true)])).toEqual([])
  })

  it('takes over only what was generated and not edited', () => {
    const d = fixture()
    const candidates = {
      product: { id: 'other', name: 'other' },
      composition: { complete: false, components: [] },
      omitted: [],
      sources: {},
      sections: { 1: { text: 'new', references: [] } },
    }
    expect(splitKeys(d, candidates, []).apply).toEqual([])
    d.composition.components = []
    d.sections[0] = { number: 1, state: 'not_available', text: '', references: [] }
    expect(splitKeys(d, candidates, ['product'])).toMatchObject({ apply: ['composition', 'section:1'], check: ['product'] })
  })
})

describe('a component notified under a substitute name', () => {
  it('widens the content to steps of ten', () => {
    expect([[12, 18], [5, 5], [20, 20], [0, 100], [100, 100]].map(([a, b]) => tenPercentBand(a!, b!))).toEqual([
      { min: 10, max: 20 },
      { min: 0, max: 10 },
      { min: 20, max: 30 },
      { min: 0, max: 100 },
      { min: 90, max: 100 },
    ])
  })

  it('hides the identity, keeps the record, is accepted by the engine and finds what still tells', () => {
    const d = fixture()
    const c = d.composition.components[0]!
    d.jurisdiction = 'JP'
    const made = withhold(d, c.id, 'Alkyl benzene', '2026-12-29T00:00:00Z')!
    expect(made.document.composition.components[0]).toMatchObject({ name: 'Alkyl benzene', cas: null })
    expect(made.record).toMatchObject({ cas: c.cas, name: c.name })
    expect(errors(made.document)).toEqual([])
    made.document.sections[14] = { number: 15, state: 'reported', text: `CAS ${c.cas} is listed`, references: [] }
    expect(leaksOf(made.document, [made.record])).toContain(c.cas)
    expect(reveal(made.document, made.record).composition.components[0]).toEqual(c)
    expect(withhold({ ...d, jurisdiction: 'EU' }, c.id, 'x', '')).toBeNull()
  })
})

describe('the ranges 29 CFR 1910.1200(i) prescribes', () => {
  it('takes the narrowest, combines two of (A) to (G), and otherwise offers none', () => {
    const range = (a: number, b: number) => {
      const found = prescribedRange(a, b)
      return found && [found.min, found.max]
    }
    expect(range(0.6, 0.9)).toEqual([0.1, 1])
    expect(range(12, 18)).toEqual([10, 30])
    expect(range(4, 6)).toEqual([3, 7])
    expect(range(2, 6)).toEqual([1, 7])
    expect(range(0.2, 1.2)).toEqual([0.1, 1.5])
    expect(range(8, 20)).toEqual([7, 30])
    expect(range(90, 100)).toEqual([80, 100])
    expect(range(20, 45)).toBeNull()
    expect(range(0.05, 0.05)).toBeNull()
  })
})

describe('statement codes', () => {
  it('are read as written, and published blanks are noticed', () => {
    expect(statementCodes('h225, P303 + P361 + P353\nH225 EUH066')).toEqual(['H225', 'P303+P361+P353', 'EUH066'])
    expect(hasBlank('内容物/容器を…に廃棄すること。')).toBe(true)
    expect(hasBlank('Rinse skin with water [or shower].')).toBe(true)
    expect(hasBlank('Highly flammable liquid and vapour.')).toBe(false)
  })
})
