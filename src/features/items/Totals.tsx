import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { toCompositionInput } from '@/lib/composition/expansion'
import { lineError } from '@/lib/composition/model'
import type { Revision } from '@/lib/db/db'
import { engineVersion, expand, type ExpandOutcome } from '@/lib/engine/client'
import type { Expansion } from '@/lib/engine/schema'
import type { Formulations } from './useFormulations'

const range = ({ min, max }: { min: string; max: string }) => (min === max ? `${min} %` : `${min}–${max} %`)

/** Per-substance totals, as the engine returns them. */
export function Totals({ revision, data }: { revision: Revision; data: Formulations }) {
  const { t } = useTranslation()
  const [attempt, setAttempt] = useState(0)
  const [answer, setAnswer] = useState<{ key: string; outcome: ExpandOutcome | null } | null>(null)
  const substanceIds = new Set(data.substances.keys())
  const broken = revision.lines.some((l) => lineError(l, revision.itemId, data.revisions, substanceIds))
  const input = useMemo(
    () =>
      toCompositionInput(revision, data.revisions, new Map([...data.substances.values()].map((s) => [s.id, s.cas]))),
    [revision, data],
  )
  const key = broken || revision.lines.length === 0 ? '' : `${attempt}:${JSON.stringify(input)}`

  useEffect(() => {
    if (!key) return
    let current = true
    expand(JSON.parse(key.slice(key.indexOf(':') + 1))).then(
      (outcome) => current && setAnswer({ key, outcome }),
      () => current && setAnswer({ key, outcome: null }),
    )
    return () => {
      current = false
    }
  }, [key])

  if (!key) return <p className="text-muted-foreground">{t('formulation.totalsNeedRows')}</p>
  if (answer?.key !== key) return <Spinner aria-label={t('common.loading')} />
  const { outcome } = answer
  if (!outcome?.ok) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="grid gap-2">
          {t(outcome ? 'formulation.totalsRefused' : 'formulation.totalsFailed')}
          {outcome && <span className="break-all">{outcome.message}</span>}
          <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setAttempt((n) => n + 1)}>
            {t('common.retry')}
          </Button>
        </AlertDescription>
      </Alert>
    )
  }
  return <Result expansion={outcome.expansion} data={data} />
}

function Result({ expansion, data }: { expansion: Expansion; data: Formulations }) {
  const { t } = useTranslation()
  const names = new Map([...data.substances.values()].map((s) => [s.cas, s.name]))
  const rows = [
    ...expansion.substances.map((s) => ({ key: s.cas, label: `${names.get(s.cas) ?? ''} (${s.cas})`, share: s })),
    ...(expansion.unknown ? [{ key: '', label: t('formulation.unknownPart'), share: expansion.unknown }] : []),
  ]
  return (
    <div className="grid gap-2">
      <div className="min-w-0 rounded-lg border">
        <Table data-testid="totals">
          <TableHeader>
            <TableRow>
              <TableHead>{t('formulation.component')}</TableHead>
              <TableHead className="text-right">{t('formulation.total')}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.key}>
                <TableCell className="whitespace-normal">{row.label}</TableCell>
                <TableCell className="text-right tabular-nums">{range(row.share.total)}</TableCell>
                <TableCell>
                  {row.share.uncertain && <Badge variant="outline">{t('formulation.uncertain')}</Badge>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {expansion.unknown && <p className="text-muted-foreground">{t('formulation.unknownNote')}</p>}
      <p className="text-muted-foreground">
        {t('formulation.totalsFrom', { basis: t(`formulation.${expansion.basis}`), version: engineVersion })}
      </p>
    </div>
  )
}
