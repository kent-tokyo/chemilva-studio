// Which issued SDS a later formulation or a list change has overtaken, and what a new draft
// may take over by itself. Nothing is issued here.
import type { Assessment, Revision, SdsRecord, SdsRevision } from '@/lib/db/db'
import { changedKeys, RECORD, type CandidateKey, type Candidates } from './candidates'
import type { SdsDocument } from './model'

export interface StaleSds {
  record: SdsRecord
  latest: SdsRevision
  /** The formulation version the issued SDS was written from, and the newer issued one. */
  formulation: { from: number; to: number } | null
  /** Listed names of changes not yet marked as handled. */
  regulations: string[]
  targetRevisionId: string
}

export function staleSds(
  records: SdsRecord[],
  sdsRevisions: SdsRevision[],
  revisions: Revision[],
  assessments: Assessment[],
): StaleSds[] {
  return records.flatMap((record): StaleSds[] => {
    const latest = sdsRevisions.filter((r) => r.sdsId === record.id).sort((a, b) => b.number - a.number)[0]
    // With a draft open, the work is already under way.
    if (!latest || latest.status !== 'issued') return []
    const used = revisions.find((r) => r.id === latest.productRevisionId)
    const newest = revisions
      .filter((r) => r.itemId === record.itemId && r.status === 'issued')
      .sort((a, b) => b.number - a.number)[0]
    const formulation = used && newest && newest.number > used.number ? { from: used.number, to: newest.number } : null
    const regulations = [
      ...new Set(
        assessments
          .filter((a) => a.createdAt > (latest.issuedAt ?? ''))
          .flatMap((a) =>
            a.products
              .filter((p) => p.itemId === record.itemId && !p.done)
              .flatMap((p) => p.hits.map((h) => a.changes[h.change]!.legalName)),
          ),
      ),
    ]
    if (!formulation && regulations.length === 0) return []
    return [{ record, latest, formulation, regulations, targetRevisionId: formulation ? newest!.id : latest.productRevisionId }]
  })
}

const generated = (id: string) => id === RECORD || id.startsWith('ghs-') || id.startsWith('law-')

/**
 * The parts a draft takes from the candidates by itself are those that came from candidates
 * before and that nobody edited. Everything else that differs is left for the author.
 */
export function splitKeys(d: SdsDocument, c: Candidates, manual: string[]): { apply: CandidateKey[]; check: CandidateKey[] } {
  const fromRecord = d.composition.components.every((x) => x.references.some((r) => r.source_id === RECORD))
  const own = (key: CandidateKey) => {
    if (manual.includes(key)) return false
    if (key === 'product' || key === 'composition') return fromRecord
    const section = d.sections[Number(key.slice(8)) - 1]
    return !section?.text || (section.references.length > 0 && section.references.every((r) => generated(r.source_id)))
  }
  const changed = changedKeys(d, c)
  // A section written from a list that no longer names anything has no candidate to replace it.
  const gone = d.sections
    .filter((s) => !c.sections[s.number] && s.references.some((r) => r.source_id.startsWith('law-') || r.source_id.startsWith('ghs-')))
    .map((s) => `section:${s.number}` as const)
  return { apply: changed.filter(own), check: [...changed.filter((k) => !own(k)), ...gone] }
}
