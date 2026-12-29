import i18n from '@/i18n'
import { expandedLines, toCompositionInput } from '@/lib/composition/expansion'
import type { Line } from '@/lib/composition/model'
import type { Item, Revision, Substance, Workspace } from '@/lib/db/db'
import { databases } from '@/lib/db/db'
import { expand, ghsLookup, listLaws, screen } from '@/lib/engine/client'
import { sha256 } from '@/lib/io/backup'
import { buildCandidates, type Candidates, type GhsHit, type RegulationHit } from '@/lib/sds/candidates'
import type { SdsSource } from '@/lib/sds/model'

const FIELDS = ['publisher', 'title', 'url', 'download_url', 'terms_url', 'retrieved_on', 'sha256', 'attribution', 'transformation'] as const

/** The engine accepts exactly these members of a source. */
const sourceOf = (raw: object): SdsSource =>
  Object.fromEntries(FIELDS.map((f) => [f, String((raw as Record<string, unknown>)[f] ?? '')])) as SdsSource

export async function loadCandidates(input: {
  workspace: Workspace
  item: Item
  revision: Revision
  substances: Map<string, Substance>
  jurisdiction: string
  language: string
  author: string
  today: string
}): Promise<Candidates> {
  const { workspace, item, revision, substances, jurisdiction, today } = input
  const db = databases[workspace]
  // A refused expansion leaves the material rows out, and they are reported as omitted.
  let expanded: Line[] | undefined
  if (revision.lines.some((l) => l.component.kind === 'material')) {
    const revisions = await db.revisions.where('projectId').equals(item.projectId).toArray()
    const answer = await expand(
      toCompositionInput(revision, new Map(revisions.map((r) => [r.id, r])), new Map([...substances.values()].map((s) => [s.id, s.cas]))),
    )
    if (answer.ok) expanded = expandedLines(answer.expansion, new Map([...substances.values()].map((s) => [s.cas, s.id])))
  }
  const cas = [
    ...new Set(
      (expanded ?? revision.lines).flatMap((l) => (l.component.kind === 'substance' ? [substances.get(l.component.substanceId)?.cas ?? ''] : [])),
    ),
  ].filter(Boolean)

  const ghs: GhsHit[] = []
  const datasets = (await db.ghsDatasets.where('projectId').equals(item.projectId).toArray()).filter((d) => d.jurisdiction === jurisdiction)
  for (const dataset of datasets) {
    if (cas.length === 0) break
    const answer = await ghsLookup(`[${dataset.json}]`, cas, jurisdiction, today)
    if (!answer.ok) continue
    const source = sourceOf((JSON.parse(dataset.json) as { source: object }).source)
    answer.value.forEach((found, i) => {
      for (const match of found.matches) {
        ghs.push({ cas: cas[i]!, datasetId: dataset.datasetId, source, classifications: match.record.classifications })
      }
    })
  }

  const regulations: RegulationHit[] = []
  let lawLabels: Record<string, Record<string, string>> = {}
  if (jurisdiction === 'JP' && cas.length > 0) {
    const { laws, labels } = await listLaws()
    const found = await screen(cas.map((c) => ({ key: c, query: { cas: c } })), laws.filter((l) => l.startsWith('jp_')), today)
    lawLabels = { ...labels, ...found.labels }
    for (const outcome of found.outcomes) {
      if (!outcome.ok) continue
      for (const result of outcome.results) {
        const source = result.sources[0]
        if (!source) continue
        for (const match of result.matches) {
          regulations.push({ cas: outcome.key, law: result.law, legalName: match.legalName, source: sourceOf(source) })
        }
      }
    }
  }

  const evaluation = await db.inputs.get(item.id)
  const language = input.language as 'en' | 'ja' | 'zh-CN'
  return buildCandidates({
    expanded,
    item,
    revision,
    substances,
    completeConfirmed: evaluation?.complete === true,
    recordHash: await sha256(new TextEncoder().encode(JSON.stringify(revision.lines))),
    author: input.author,
    today,
    ghs,
    regulations,
    t: i18n.getFixedT(language),
    language,
    lawName: (law) => lawLabels[law]?.[language] ?? law,
  })
}
