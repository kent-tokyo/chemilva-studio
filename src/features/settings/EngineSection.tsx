import { CircleCheck, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import type { Language } from '@/i18n'
import { engineVersion, lookup } from '@/lib/engine/client'
import { engineCheck, matchesExpected, type LabelMap, type Lookup } from '@/lib/engine/schema'

type State = { kind: 'idle' } | { kind: 'loading' } | { kind: 'failed' } | { kind: 'done'; result: Lookup; labels: LabelMap }

export function EngineSection() {
  const { t, i18n } = useTranslation()
  const [state, setState] = useState<State>({ kind: 'idle' })
  const language = i18n.language as Language

  const run = async () => {
    setState({ kind: 'loading' })
    try {
      const { query, jurisdiction, asOf } = engineCheck
      setState({ kind: 'done', ...(await lookup(query, jurisdiction, asOf)) })
    } catch {
      setState({ kind: 'failed' })
    }
  }

  return (
    <section className="grid gap-3" aria-labelledby="engine-title">
      <h2 id="engine-title" className="text-base font-semibold">
        {t('settings.engine')}
      </h2>
      <p className="text-muted-foreground text-sm">{t('settings.engineHelp')}</p>
      <Button
        variant="outline"
        className="justify-self-start"
        disabled={state.kind === 'loading'}
        onClick={() => void run()}
      >
        {state.kind === 'loading' && <Spinner />}
        {t(state.kind === 'loading' ? 'settings.running' : 'settings.run')}
      </Button>
      <div aria-live="polite" className="grid gap-3">
        {state.kind === 'failed' && (
          <Alert variant="destructive">
            <AlertDescription className="grid gap-2">
              {t('settings.engineFailed')}
              <Button variant="outline" size="sm" className="justify-self-start" onClick={() => void run()}>
                {t('common.retry')}
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {state.kind === 'done' && (
          <>
            <Badge variant={matchesExpected(state.result) ? 'secondary' : 'destructive'}>
              {matchesExpected(state.result) ? <CircleCheck aria-hidden /> : <TriangleAlert aria-hidden />}
              {t(matchesExpected(state.result) ? 'settings.match' : 'settings.mismatch')}
            </Badge>
            <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[12rem_1fr]">
              <dt className="text-muted-foreground">{t('engine.substance')}</dt>
              <dd>{state.result.matches.map((m) => `${m.name} (${m.cas})`).join(', ')}</dd>
              <dt className="text-muted-foreground">{t('engine.status')}</dt>
              <dd>{state.labels[state.result.status]?.[language]}</dd>
              <dt className="text-muted-foreground">{t('engine.reasons')}</dt>
              <dd>{state.result.reasons.map((r) => state.labels[r]?.[language]).join(' / ')}</dd>
              <dt className="text-muted-foreground">{t('engine.basisDate')}</dt>
              <dd className="tabular-nums">{state.result.as_of}</dd>
              <dt className="text-muted-foreground">{t('engine.version')}</dt>
              <dd>{engineVersion}</dd>
              <dt className="text-muted-foreground">{t('engine.dataset')}</dt>
              <dd className="break-all">{state.result.snapshot_id}</dd>
              <dt className="text-muted-foreground">{t('engine.sources')}</dt>
              <dd>
                {state.result.sources.map((source) => (
                  <p key={source.title}>
                    {source.publisher}, {source.title} ({t('engine.retrieved', { date: source.retrieved_on })}){' '}
                    <span className="text-muted-foreground break-all">{source.url}</span>
                  </p>
                ))}
              </dd>
            </dl>
            <p className="text-muted-foreground text-sm">{t('engine.notice')}</p>
          </>
        )}
      </div>
    </section>
  )
}
