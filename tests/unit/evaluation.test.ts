import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { classify_mixture_json, initSync, mixture_evaluate_json } from '@kent-tokyo/chemilva'
import { beforeAll, describe, expect, it } from 'vitest'
import { newLine, type Line } from '../../src/lib/composition/model'
import { databases, type Substance, type SubstanceReview } from '../../src/lib/db/db'
import { createItem, issueRevision, saveDraft } from '../../src/lib/db/formulations'
import { adoptScenario, discardScenario, DraftExists, saveScenario, startScenario } from '../../src/lib/db/scenarios'
import { classificationSchema, mixtureReportSchema } from '../../src/lib/engine/schema'
import { classifyInput, emptyInput, mixtureInput, parseGroups, type EvaluationContext } from '../../src/lib/evaluation/input'

beforeAll(() => {
  initSync({ module: readFileSync('node_modules/@kent-tokyo/chemilva/chemilva_wasm_bg.wasm') })
})

const line = (substanceId: string, value: string): Line => ({
  ...newLine('mass_percent'),
  component: { kind: 'substance', substanceId },
  amount: { type: 'exact', value },
})
const substance = (id: string, cas: string): [string, Substance] => [
  id,
  { id, projectId: 'p', cas, name: id, inputText: cas, createdAt: '' },
]
const review = (substanceId: string, category: string, groups: string[] = []): [string, SubstanceReview] => [
  substanceId,
  {
    id: substanceId,
    projectId: 'p',
    substanceId,
    groups,
    groupSource: 'SDS',
    ghs: { datasetId: 'd', recordId: 'r', classifications: { carcinogenicity: category } },
    confirmedAt: '',
  },
]
const context: EvaluationContext = {
  substances: new Map([substance('x', '108-88-3'), substance('w', '7732-18-5')]),
  reviews: new Map([review('x', '区分2', ['jp-prtr:appendix-1:300']), review('w', '区分に該当しない')]),
  input: {
    ...emptyInput('i', 'p'),
    complete: true,
    facts: Object.fromEntries([
      ['sds_business_transfer', 'yes'],
      ...['solid_nonpowder_through_handling', 'designated_substance_sealed', 'general_consumer_product', 'recycled_resource'].map(
        (key) => [key, 'no'],
      ),
    ]),
    factSource: 'check sheet',
  },
}
const candidate = (amount: string, rest: string) => ({
  basis: 'mass_percent' as const,
  lines: [line('x', amount), line('w', rest)],
})

const carcinogenicity = (amount: string, rest: string, ctx = context) => {
  const json = classify_mixture_json(JSON.stringify(classifyInput('m', candidate(amount, rest), ctx)), 'jis')
  return classificationSchema.parse(JSON.parse(json)).outcomes.find((o) => o.endpoint === 'carcinogenicity')!.verdict
}
const prtr = (amount: string, rest: string) => {
  const input = mixtureInput('m', candidate(amount, rest), context, '2026-12-27', '0'.repeat(64))
  const report = mixtureReportSchema.parse(JSON.parse(mixture_evaluate_json(JSON.stringify(input), '2026-12-27')))
  return report.assessments.find((a) => a.rule_id === 'jp-prtr:appendix-1:300')!.status
}

describe('evaluation with the real engine', () => {
  it('classifies just below, at and above the 1 % limit for carcinogens, category 2', () => {
    expect(carcinogenicity('0.999999999', '99.000000001').state).toBe('not_classified')
    expect(carcinogenicity('1', '99')).toMatchObject({ state: 'classified', category: '2' })
    expect(carcinogenicity('1.000000001', '98.999999999')).toMatchObject({ state: 'classified', category: '2' })
  })

  it('applies a PRTR product rule at the same boundary, for confirmed members only', () => {
    expect(prtr('0.999999999', '99.000000001')).toBe('not_applicable')
    expect(prtr('1', '99')).toBe('applicable')
  })

  it('stays undetermined when an ingredient has no confirmed data', () => {
    const unconfirmed = { ...context, reviews: new Map() }
    expect(carcinogenicity('50', '50', unconfirmed)).toMatchObject({ state: 'undetermined' })
  })

  it('reads ordinance numbers', () => {
    expect(parseGroups('1-300, 2-4')).toEqual(['jp-prtr:appendix-1:300', 'jp-prtr:appendix-2:4'])
    expect(parseGroups('300')).toBeNull()
  })
})

describe('comparison drafts', () => {
  it('leaves old versions as they are when a plan is adopted or discarded', async () => {
    const db = databases.real
    await db.substances.add(substance('x', '108-88-3')[1])
    const item = await createItem('real', { projectId: 'p', kind: 'product', code: 'P', name: 'P', supplierId: null })
    const first = (await db.revisions.where('itemId').equals(item.id).first())!
    await saveDraft('real', first.id, 'mass_percent', [line('x', '10')], '')
    await issueRevision('real', first.id)
    const base = (await db.revisions.get(first.id))!

    await startScenario('real', 'a', base)
    await startScenario('real', 'b', base)
    const plan = async (slot: string) => db.scenarios.where('[itemId+slot]').equals([item.id, slot]).first()
    await discardScenario('real', (await plan('b'))!.id)
    expect(await plan('b')).toBeUndefined()

    const a = (await plan('a'))!
    await saveScenario('real', a.id, 'mass_percent', [line('x', '20')])
    const adopted = (await db.revisions.get(await adoptScenario('real', item, a.id)))!
    expect(adopted).toMatchObject({ number: 2, status: 'issued' })
    expect(await db.revisions.get(first.id)).toEqual(base)
    expect(await plan('a')).toBeUndefined()

    // The old version can be taken up again and adopted as the next one.
    await startScenario('real', 'a', base)
    const restored = (await db.revisions.get(await adoptScenario('real', item, (await plan('a'))!.id)))!
    expect(restored.number).toBe(3)
    expect(restored.lines.map((l) => l.amount)).toEqual(base.lines.map((l) => l.amount))

    await db.revisions.add({ ...restored, id: 'draft', number: 4, status: 'draft', issuedAt: null })
    await startScenario('real', 'a', base)
    await expect(adoptScenario('real', item, (await plan('a'))!.id)).rejects.toBeInstanceOf(DraftExists)
  })
})
