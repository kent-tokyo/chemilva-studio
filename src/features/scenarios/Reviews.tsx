import { nameOf } from '@/lib/names'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import type { GhsDataset, Substance, SubstanceReview } from '@/lib/db/db'
import { saveReview } from '@/lib/db/scenarios'
import { ghsLookup } from '@/lib/engine/client'
import type { GhsLookup } from '@/lib/engine/schema'
import { groupText, parseGroups } from '@/lib/evaluation/input'

/** Candidates come from the user's datasets; only what a person confirms is used. */
export function Review({
  substance,
  review,
  datasets,
  asOf,
}: {
  substance: Substance
  review: SubstanceReview | undefined
  datasets: GhsDataset[]
  asOf: string
}) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const [groups, setGroups] = useState(() => groupText(review?.groups ?? []))
  const [source, setSource] = useState(review?.groupSource ?? '')
  const [found, setFound] = useState<GhsLookup['matches'] | null>(null)
  const [problem, setProblem] = useState('')
  const [outside, setOutside] = useState(false)
  const parsed = parseGroups(groups)

  const save = (patch: Partial<SubstanceReview>) =>
    saveReview(workspace, substance, { ...patch }).catch(() => setProblem(t('formulation.failed')))

  const search = async () => {
    setProblem('')
    const matches: GhsLookup['matches'] = []
    let uncovered = false
    // One lookup per jurisdiction that the imported files declare.
    for (const jurisdiction of new Set(datasets.map((d) => d.jurisdiction))) {
      const json = `[${datasets.map((d) => d.json).join(',')}]`
      const result = await ghsLookup(json, [substance.cas], jurisdiction, asOf).catch(() => null)
      if (!result?.ok) return setProblem(result?.message ?? t('formulation.totalsFailed'))
      matches.push(...(result.value[0]?.matches ?? []))
      uncovered ||= result.value[0]?.state === 'outside_source_period'
    }
    setOutside(uncovered)
    setFound(matches)
  }

  return (
    <li className="grid gap-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2 font-medium">
        {nameOf(substance)} ({substance.cas})
        <Badge variant={review?.ghs ? 'secondary' : 'outline'}>
          {t(review?.ghs ? 'compare.ghsConfirmed' : 'compare.ghsUnconfirmed')}
        </Badge>
      </div>
      {review?.ghs && (
        <p className="text-muted-foreground break-all">
          {review.ghs.datasetId} / {review.ghs.recordId} · {review.confirmedAt.slice(0, 10)}
        </p>
      )}
      {datasets.length === 0 ? (
        <p>{t('ghs.none')}</p>
      ) : (
        <Button variant="outline" size="sm" className="justify-self-start" onClick={() => void search()}>
          {t('compare.findCandidates')}
        </Button>
      )}
      {found?.length === 0 && <p>{t(outside ? 'compare.outsidePeriod' : 'compare.noCandidates')}</p>}
      {found?.map((match) => (
        <details key={`${match.dataset_id}/${match.record.id}`} className="rounded border p-2 break-all">
          <summary className="cursor-pointer">
            {match.record.names[0]} · {match.dataset_id}
          </summary>
          <ul className="my-2 grid gap-1">
            {match.record.classifications.map((c) => (
              <li key={c.endpoint}>
                {c.endpoint}: {c.raw}
              </li>
            ))}
          </ul>
          <Button
            size="sm"
            onClick={() =>
              void save({
                ghs: {
                  datasetId: match.dataset_id,
                  recordId: match.record.id,
                  classifications: Object.fromEntries(match.record.classifications.map((c) => [c.endpoint, c.raw])),
                },
              })
            }
          >
            {t('compare.confirm')}
          </Button>
        </details>
      ))}
      <div className="flex flex-wrap items-end gap-2">
        <Field className="w-56" data-invalid={!parsed}>
          <FieldLabel htmlFor={`groups-${substance.id}`}>{t('compare.groups')}</FieldLabel>
          <Input
            id={`groups-${substance.id}`}
            placeholder="1-300"
            value={groups}
            aria-invalid={!parsed}
            onChange={(e) => setGroups(e.target.value)}
          />
          {!parsed && <FieldError>{t('compare.groupsInvalid')}</FieldError>}
        </Field>
        <Field className="w-56">
          <FieldLabel htmlFor={`source-${substance.id}`}>{t('formulation.source')}</FieldLabel>
          <Input id={`source-${substance.id}`} value={source} onChange={(e) => setSource(e.target.value)} />
        </Field>
        <Button
          variant="outline"
          disabled={!parsed || !source.trim()}
          onClick={() => void save({ groups: parsed!, groupSource: source.trim() })}
        >
          {t('compare.saveGroups')}
        </Button>
      </div>
      {review?.groupSource && (
        <p className="text-muted-foreground">
          {t('compare.groupsConfirmed', { groups: groupText(review.groups) || '—' })}
        </p>
      )}
      {problem && (
        <Alert variant="destructive">
          <AlertDescription className="break-all">{problem}</AlertDescription>
        </Alert>
      )}
    </li>
  )
}
