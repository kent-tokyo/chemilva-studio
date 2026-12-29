import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useFormulations } from '@/features/items/useFormulations'
import { Choice, Text } from '@/features/sds/fields'
import { tradeCall } from '@/lib/engine/client'
import {
  compositionKinds,
  suggestionSchema,
  tariffLookupSchema,
  tariffSearchSchema,
  type Basis,
  type Suggestion,
  type TariffLookup,
  type TariffSearch,
} from '@/lib/trade/schema'
import { Keep, SavedList } from './Saved'
import { BasisNote, useCode } from './views'

type Direction = 'import' | 'export'
interface Candidate {
  code: string
  name: string
  name_en?: string | null
}

const today = () => new Date().toLocaleDateString('sv-SE')

export function TradePage() {
  const { t } = useTranslation()
  const { active } = useStudio()
  const [direction, setDirection] = useState<Direction>('import')
  const [asOf, setAsOf] = useState(today)
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <h1 className="text-xl font-semibold">{t('nav.trade')}</h1>
      <Alert>
        <AlertDescription>{t('trade.tradeScope')}</AlertDescription>
      </Alert>
      <div className="grid max-w-xl gap-3 sm:grid-cols-2">
        <Choice
          id="direction"
          label={t('trade.direction')}
          value={direction}
          onChange={(v) => setDirection(v as Direction)}
          options={[
            ['import', t('trade.import')],
            ['export', t('trade.export')],
          ]}
        />
        <Text id="trade-date" type="date" label={t('trade.asOf')} value={asOf} onChange={setAsOf} />
      </div>
      {/* Another table or date starts afresh, so nothing of the earlier one stays. */}
      <Workbench key={`${direction} ${asOf} ${active?.id ?? ''}`} direction={direction} asOf={asOf} />
      <SavedList kinds={['hs']} />
    </div>
  )
}

function Workbench({ direction, asOf }: { direction: Direction; asOf: string }) {
  const { t } = useTranslation()
  const code = useCode()
  const data = useFormulations()
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<TariffSearch | null>(null)
  const [shown, setShown] = useState<TariffLookup | null>(null)
  const [compared, setCompared] = useState<Candidate[]>([])
  const [adopted, setAdopted] = useState('')
  const [basis, setBasis] = useState<Basis | null>(null)
  const [substance, setSubstance] = useState('none')
  const [name, setName] = useState('')
  const [cas, setCas] = useState('')
  const [composition, setComposition] = useState('unknown')
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  const ask = async <T,>(op: 'search' | 'lookup' | 'suggest', value: string, parse: (raw: unknown) => T): Promise<T | null> => {
    setProblem('')
    setBusy(true)
    try {
      const answer = await tradeCall({ type: 'hs', direction, op, value, asOf })
      if (!answer.ok) throw new Error(answer.message)
      return parse(answer.value)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
      return null
    } finally {
      setBusy(false)
    }
  }

  const lookup = async (value: string) => {
    const result = await ask('lookup', value, (raw) => tariffLookupSchema.parse(raw))
    if (result) {
      setShown(result)
      setBasis(result.basis)
    }
  }

  const search = async () => {
    setFound(null)
    setShown(null)
    if (/^\d[\d.]*$/.test(query.trim())) return lookup(query.trim())
    const result = await ask('search', query.trim(), (raw) => tariffSearchSchema.parse(raw))
    if (result) {
      setFound(result)
      setBasis(result.basis)
    }
  }

  const suggest = async () => {
    setSuggestion(null)
    const product = {
      name: name.trim() || undefined,
      cas: cas.trim() || undefined,
      composition: composition === 'unknown' ? undefined : { kind: composition },
      direction,
      as_of: asOf,
    }
    const result = await ask('suggest', JSON.stringify(product), (raw) => suggestionSchema.parse(raw))
    if (result) {
      setSuggestion(result)
      setBasis(result.basis)
    }
  }

  const add = (c: Candidate) => setCompared((list) => (list.some((x) => x.code === c.code) ? list : [...list, c]))
  const substances = [...(data?.substances.values() ?? [])]
  const chosen = compared.find((c) => c.code === adopted)

  const rows = (entries: Candidate[], label: string) => (
    <ul className="grid gap-1" aria-label={label}>
      {entries.map((entry) => (
        <li key={entry.code} className="flex flex-wrap items-center gap-2">
          <Button variant="link" className="h-auto p-0" onClick={() => void lookup(entry.code)}>
            {entry.code}
          </Button>
          <span>
            {entry.name}
            {entry.name_en && <span className="text-muted-foreground"> / {entry.name_en}</span>}
          </span>
          <Button variant="outline" size="sm" onClick={() => add(entry)} aria-label={t('trade.compareCode', { code: entry.code })}>
            {t('trade.compareAdd')}
          </Button>
        </li>
      ))}
    </ul>
  )

  return (
    <div className="grid min-w-0 gap-4">
      {problem && (
        <Alert variant="destructive">
          <AlertDescription className="break-all">{problem}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <form
          className="grid content-start gap-3 rounded-lg border p-3"
          aria-label={t('trade.searchTitle')}
          onSubmit={(e) => {
            e.preventDefault()
            if (query.trim()) void search()
          }}
        >
          <h2 className="text-base font-semibold">{t('trade.searchTitle')}</h2>
          <Text id="tariff-query" label={t('trade.query')} value={query} onChange={setQuery} />
          <Button type="submit" className="justify-self-start" disabled={!query.trim() || busy}>
            {t('trade.search')}
          </Button>
        </form>
        <form
          className="grid content-start gap-3 rounded-lg border p-3"
          aria-label={t('trade.suggestTitle')}
          onSubmit={(e) => {
            e.preventDefault()
            void suggest()
          }}
        >
          <h2 className="text-base font-semibold">{t('trade.suggestTitle')}</h2>
          {substances.length > 0 && (
            <Choice
              id="suggest-substance"
              label={t('trade.fromSubstance')}
              value={substance}
              onChange={(id) => {
                setSubstance(id)
                const s = data?.substances.get(id)
                if (s) {
                  setName(s.name)
                  setCas(s.cas)
                }
              }}
              options={[['none', t('trade.none')], ...substances.map((s): [string, string] => [s.id, `${s.name} (${s.cas})`])]}
            />
          )}
          <Text id="suggest-name" label={t('trade.productName')} value={name} onChange={setName} />
          <Text id="suggest-cas" label="CAS" value={cas} onChange={setCas} />
          <Choice
            id="composition"
            label={t('trade.composition')}
            value={composition}
            onChange={setComposition}
            options={[['unknown', t('trade.unknown')], ...compositionKinds.map((k): [string, string] => [k, t(`trade.compositionKind.${k}`)])]}
          />
          <Button type="submit" className="justify-self-start" disabled={(!name.trim() && !cas.trim()) || busy}>
            {t('trade.suggest')}
          </Button>
        </form>
      </div>
      {busy && <Spinner aria-label={t('common.loading')} />}

      {suggestion && (
        <section className="grid gap-2" aria-label={t('trade.candidates')}>
          <h2 className="text-base font-semibold">{t('trade.candidates')}</h2>
          <p>{code('status', suggestion.status)}</p>
          {suggestion.missing_information.length > 0 && (
            <p>
              {t('trade.missing')}: {suggestion.missing_information.map((m) => code('fact', m)).join(', ')}
            </p>
          )}
          {suggestion.notes.map((n, i) => (
            <p key={i} className="text-muted-foreground">
              {n.detail}
            </p>
          ))}
          {rows(suggestion.candidates, t('trade.candidates'))}
          {suggestion.candidates.map((c) => (
            <p key={c.code} className="text-muted-foreground text-xs">
              {c.code}: {c.evidence.map((e) => e.detail).join(' / ')}
            </p>
          ))}
        </section>
      )}

      {found && (
        <section className="grid gap-2" aria-label={t('trade.results')}>
          <h2 className="text-base font-semibold">{t('trade.results')}</h2>
          {found.state !== 'found' && <p>{code('state', found.state)}</p>}
          {found.total > found.matches.length && <p>{t('trade.truncated', { shown: found.matches.length, total: found.total })}</p>}
          {rows(found.matches, t('trade.results'))}
        </section>
      )}

      {shown && (
        <section className="grid gap-2 rounded-lg border p-3" aria-label={t('trade.hierarchy')}>
          <h2 className="text-base font-semibold">
            {t('trade.hierarchy')}: {shown.code}
          </h2>
          {shown.state !== 'found' && <p>{code('state', shown.state)}</p>}
          {rows([...shown.ancestors, ...(shown.entry ? [shown.entry] : [])], t('trade.path'))}
          {shown.children.length > 0 && (
            <>
              <h3 className="font-medium">{t('trade.below')}</h3>
              {rows(shown.children, t('trade.below'))}
            </>
          )}
        </section>
      )}

      {compared.length > 0 && basis && (
        <section className="grid gap-3" aria-label={t('trade.comparison')}>
          <h2 className="text-base font-semibold">{t('trade.comparison')}</h2>
          <div className="min-w-0 rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('trade.code')}</TableHead>
                  <TableHead>{t('trade.description')}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {compared.map((c) => (
                  <TableRow key={c.code}>
                    <TableCell className="tabular-nums">{c.code}</TableCell>
                    <TableCell className="whitespace-normal">
                      {c.name}
                      {c.name_en && <div className="text-muted-foreground">{c.name_en}</div>}
                    </TableCell>
                    <TableCell>
                      <Button variant="ghost" size="sm" onClick={() => setCompared((list) => list.filter((x) => x !== c))}>
                        {t('trade.remove')}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Choice
            id="adopted"
            label={t('trade.adopt')}
            value={chosen ? adopted : ''}
            onChange={setAdopted}
            options={compared.map((c) => [c.code, `${c.code} ${c.name}`])}
          />
          <Keep
            kind="hs"
            memoRequired
            disabled={!chosen}
            title={chosen ? `${chosen.code} ${chosen.name}` : ''}
            input={{ direction, asOf, name, cas, composition }}
            output={{
              adopted: { code: chosen?.code ?? '', name: chosen?.name ?? '' },
              compared: compared.map((c) => ({ code: c.code, name: c.name })),
              basis,
            }}
          />
        </section>
      )}
      {basis && <BasisNote basis={basis} />}
    </div>
  )
}
