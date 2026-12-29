import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import i18n from '@/i18n'
import { databases, type Workspace } from '@/lib/db/db'
import { reviseSds, saveSdsDraft } from '@/lib/db/sds'
import { applyCandidates, type CandidateKey } from '@/lib/sds/candidates'
import { splitKeys, staleSds, type StaleSds } from '@/lib/sds/updates'
import { today } from './download'
import { loadCandidates } from './loadCandidates'

async function draftFor(workspace: Workspace, author: string, stale: StaleSds) {
  const db = databases[workspace]
  const { record, latest } = stale
  const d = latest.document
  const t = i18n.getFixedT(d.language)
  const [item, revision, substances] = await Promise.all([
    db.items.get(record.itemId),
    db.revisions.get(stale.targetRevisionId),
    db.substances.where('projectId').equals(record.projectId).toArray(),
  ])
  if (!item || !revision) throw new Error('missing product')
  const candidates = await loadCandidates({
    workspace,
    item,
    revision,
    substances: new Map(substances.map((s) => [s.id, s])),
    jurisdiction: d.jurisdiction,
    language: d.language,
    author: d.supplier.name || author,
    today: today(),
  })
  const { apply, check } = splitKeys(d, candidates, latest.manual)
  const name = (key: CandidateKey) =>
    key === 'product' || key === 'composition' ? t(`sds.key_${key}`) : `${key.slice(8)}. ${t(`sdsDoc.section${key.slice(8)}` as 'sdsDoc.section1')}`
  const reason = [
    stale.formulation && t('sds.reasonFormulation', { code: item.code, ...stale.formulation }),
    stale.regulations.length > 0 && t('sds.reasonRegulation', { names: stale.regulations.join(', ') }),
    apply.length > 0 && t('sds.reasonApplied', { parts: apply.map(name).join(', ') }),
    check.length > 0 && t('sds.reasonCheck', { parts: check.map(name).join(', ') }),
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 1000)
  const id = await reviseSds(workspace, record.id, reason, today())
  if (id) {
    await saveSdsDraft(workspace, id, {
      document: applyCandidates((await db.sdsRevisions.get(id))!.document, candidates, apply),
      productRevisionId: revision.id,
    })
  }
}

/** Issued SDS that have been overtaken. Drafts are made together; each is issued by hand. */
export function Updates() {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const [excluded, setExcluded] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ made: number; failed: string[] } | null>(null)
  const stale = useLiveQuery(async () => {
    const db = databases[workspace]
    const projectId = active?.id ?? ''
    const [records, sdsRevisions, revisions, assessments] = await Promise.all([
      db.sds.where({ projectId }).toArray(),
      db.sdsRevisions.where({ projectId }).toArray(),
      db.revisions.where({ projectId }).toArray(),
      db.assessments.where({ projectId }).toArray(),
    ])
    return staleSds(records, sdsRevisions, revisions, assessments)
  }, [workspace, active?.id])

  if (!active || !stale || (stale.length === 0 && !done)) return null
  const chosen = stale.filter((s) => !excluded.includes(s.record.id))

  const make = async () => {
    setBusy(true)
    setDone(null)
    const failed: string[] = []
    // One at a time: a failure leaves the others' drafts in place.
    for (const s of chosen) {
      try {
        await draftFor(workspace, active.name, s)
      } catch {
        failed.push(s.record.title)
      }
    }
    setDone({ made: chosen.length - failed.length, failed })
    setBusy(false)
  }

  return (
    <section className="grid gap-2 rounded-lg border p-3 text-sm" aria-label={t('sds.updates')}>
      <h2 className="text-base font-semibold">
        {t('sds.updates')} ({stale.length})
      </h2>
      <p className="text-muted-foreground">{t('sds.updatesHelp')}</p>
      <ul className="grid gap-2">
        {stale.map((s) => (
          <li key={s.record.id} className="flex flex-wrap items-center gap-2">
            <Label className="flex items-center gap-2 font-normal">
              <Checkbox
                checked={!excluded.includes(s.record.id)}
                onCheckedChange={(on) => setExcluded((x) => (on ? x.filter((i) => i !== s.record.id) : [...x, s.record.id]))}
              />
              <span className="break-all">{s.record.title}</span>
            </Label>
            <Link className="underline" to={`/sds/${s.record.id}/edit`}>
              v{s.latest.number}
            </Link>
            <span className="text-muted-foreground">
              {[
                s.formulation && t('sds.formulationChanged', s.formulation),
                s.regulations.length > 0 && t('sds.reasonRegulation', { names: s.regulations.join(', ') }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </li>
        ))}
      </ul>
      {done && <p role="status">{t('sds.draftsMade', { count: done.made })}</p>}
      {done && done.failed.length > 0 && (
        <Alert variant="destructive">
          <AlertDescription>{t('sds.draftsFailed', { names: done.failed.join(', ') })}</AlertDescription>
        </Alert>
      )}
      <Button className="justify-self-start" disabled={busy || chosen.length === 0} onClick={() => void make()}>
        {t('sds.makeDrafts', { count: chosen.length })}
      </Button>
    </section>
  )
}
