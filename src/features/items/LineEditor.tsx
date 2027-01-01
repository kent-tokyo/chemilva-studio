import { nameOf } from '@/lib/names'
import { Plus, Redo2, Trash2, Undo2 } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import {
  bases,
  lineError,
  newLine,
  units,
  wouldCycle,
  type Amount,
  type Basis,
  type Component,
  type Line,
} from '@/lib/composition/model'
import { parsePaste, type PasteError } from '@/lib/composition/paste'
import { componentName } from './describe'
import type { Formulations } from './useFormulations'

export interface Draft {
  basis: Basis
  lines: Line[]
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string
  value: T
  options: [T, string][]
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([option, text]) => (
          <SelectItem key={option} value={option}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Edits a draft revision. Every change is saved at once; problems are shown per row. */
export function LineEditor({
  initial,
  itemId,
  data,
  persist,
}: {
  initial: Draft
  itemId: string
  data: Formulations
  persist: (basis: Basis, lines: Line[]) => Promise<void>
}) {
  const { t } = useTranslation()
  const [history, setHistory] = useState<{ past: Draft[]; now: Draft; future: Draft[] }>(() => ({
    past: [],
    now: initial,
    future: [],
  }))
  // The box holds its own text. A value set by React can replace rows that were just pasted, when
  // another render is applied before React has seen the paste.
  const box = useRef<HTMLTextAreaElement>(null)
  const [hasPaste, setHasPaste] = useState(false)
  const [pasteErrors, setPasteErrors] = useState<{ row: number; error: PasteError }[]>([])
  const [failed, setFailed] = useState(false)
  const lastEdit = useRef('')
  const pasteId = useId()
  const { basis, lines } = history.now

  const save = (draft: Draft) => {
    setFailed(false)
    persist(draft.basis, draft.lines).catch(() => setFailed(true))
  }

  /** Keystrokes in one field form a single step of undo. */
  const change = (next: Draft, field = '') => {
    const merge = field !== '' && field === lastEdit.current
    lastEdit.current = field
    setHistory((h) => ({ past: merge ? h.past : [...h.past, h.now].slice(-100), now: next, future: [] }))
    save(next)
  }

  const step = (direction: 'undo' | 'redo') => {
    const from = direction === 'undo' ? history.past : history.future
    const next = direction === 'undo' ? from.at(-1) : from[0]
    if (!next) return
    lastEdit.current = ''
    setHistory(
      direction === 'undo'
        ? { past: from.slice(0, -1), now: next, future: [history.now, ...history.future] }
        : { past: [...history.past, history.now], now: next, future: from.slice(1) },
    )
    save(next)
  }

  const update = (id: string, patch: Partial<Line>, field = '') =>
    change({ basis, lines: lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) }, field && `${id}:${field}`)

  const substanceIds = new Set(data.substances.keys())
  const materials = [...data.revisions.values()].filter((r) => {
    const item = data.items.get(r.itemId)
    return r.status === 'issued' && item?.kind === 'material' && !item.archived
  })
  const usable = materials.filter((r) => !wouldCycle(itemId, r.id, data.revisions))

  const valueOf = (c: Component) =>
    c.kind === 'substance' ? `s:${c.substanceId}` : c.kind === 'material' ? `m:${c.revisionId}` : c.kind
  const componentOf = (value: string): Component => {
    if (value.startsWith('s:')) return { kind: 'substance', substanceId: value.slice(2) }
    if (value.startsWith('m:')) return { kind: 'material', revisionId: value.slice(2) }
    return value === 'undisclosed' ? { kind: 'undisclosed', name: '' } : { kind: 'none' }
  }
  const options = (current: Component): [string, string][] => {
    const list: [string, string][] = [
      ['none', t('formulation.noComponent')],
      ...[...data.substances.values()].map((s): [string, string] => [`s:${s.id}`, `${nameOf(s)} (${s.cas})`]),
      ...usable.map((r): [string, string] => [`m:${r.id}`, componentName({ kind: 'material', revisionId: r.id }, data, t)]),
      ['undisclosed', t('formulation.undisclosed')],
    ]
    // The current value stays visible even if it is no longer offered.
    if (!list.some(([v]) => v === valueOf(current))) list.push([valueOf(current), componentName(current, data, t)])
    return list
  }

  const amountType = (line: Line, type: Amount['type']) => {
    const amount: Amount =
      type === 'exact' ? { type, value: '' } : type === 'range' ? { type, min: '', max: '' } : { type }
    update(line.id, { amount })
  }

  const paste = () => {
    const newest = new Map<string, string>()
    for (const r of materials.sort((a, b) => a.number - b.number)) newest.set(data.items.get(r.itemId)!.code, r.id)
    const rows = parsePaste(box.current!.value, basis, {
      substances: new Map([...data.substances.values()].map((s) => [s.cas, s.id])),
      materials: newest,
    })
    if (rows.length === 0) return
    setPasteErrors(rows.flatMap((r, i) => (r.error ? [{ row: i + 1, error: r.error }] : [])))
    change({ basis, lines: [...lines, ...rows.map((r) => r.line)] })
    box.current!.value = ''
    setHasPaste(false)
  }

  const numberInput = (line: Line, label: string, value: string, set: (v: string) => Amount, field: string) => (
    <Input
      aria-label={label}
      inputMode="decimal"
      className="w-24 text-right tabular-nums"
      value={value}
      onChange={(e) => update(line.id, { amount: set(e.target.value.normalize('NFKC').trim()) }, field)}
    />
  )

  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field className="w-52">
          <FieldLabel>{t('formulation.basis')}</FieldLabel>
          <Choice
            label={t('formulation.basis')}
            value={basis}
            options={bases.map((b) => [b, t(`formulation.${b}`)])}
            onChange={(value) => change({ basis: value, lines })}
          />
        </Field>
        <Button variant="outline" disabled={history.past.length === 0} onClick={() => step('undo')}>
          <Undo2 aria-hidden />
          {t('formulation.undo')}
        </Button>
        <Button variant="outline" disabled={history.future.length === 0} onClick={() => step('redo')}>
          <Redo2 aria-hidden />
          {t('formulation.redo')}
        </Button>
      </div>
      {failed && (
        <Alert variant="destructive">
          <AlertDescription className="grid gap-2">
            {t('formulation.failed')}
            <Button variant="outline" size="sm" className="justify-self-start" onClick={() => save(history.now)}>
              {t('common.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <div className="min-w-0 rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('formulation.component')}</TableHead>
              <TableHead>{t('formulation.amount')}</TableHead>
              <TableHead>{t('formulation.unit')}</TableHead>
              <TableHead>{t('formulation.basis')}</TableHead>
              <TableHead>{t('formulation.source')}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((line, index) => {
              const n = index + 1
              const error = lineError(line, itemId, data.revisions, substanceIds)
              const label = (key: string) => `${t(`formulation.${key}`)} ${n}`
              const { amount } = line
              return (
                <TableRow key={line.id} data-testid="line">
                  <TableCell className="align-top">
                    <Choice
                      className="w-60"
                      label={label('component')}
                      value={valueOf(line.component)}
                      options={options(line.component)}
                      onChange={(value) => update(line.id, { component: componentOf(value) })}
                    />
                    {line.component.kind === 'undisclosed' && (
                      <Input
                        className="mt-1 w-60"
                        aria-label={label('undisclosedName')}
                        value={line.component.name}
                        onChange={(e) =>
                          update(line.id, { component: { kind: 'undisclosed', name: e.target.value } }, 'name')
                        }
                      />
                    )}
                    <div className="mt-1 grid gap-1 text-xs whitespace-normal">
                      {error && <p className="text-destructive">{t(`lineErrors.${error}`)}</p>}
                      {line.basis !== basis && <p className="text-muted-foreground">{t('formulation.basisDiffers')}</p>}
                    </div>
                  </TableCell>
                  <TableCell className="align-top">
                    <div className="flex items-center gap-1">
                      <Choice
                        className="w-32"
                        label={label('amountType')}
                        value={amount.type}
                        options={(['exact', 'range', 'undisclosed'] as const).map((a) => [a, t(`formulation.${a}`)])}
                        onChange={(type) => amountType(line, type)}
                      />
                      {amount.type === 'exact' &&
                        numberInput(line, label('value'), amount.value, (value) => ({ type: 'exact', value }), 'value')}
                      {amount.type === 'range' && (
                        <>
                          {numberInput(line, label('min'), amount.min, (min) => ({ ...amount, min }), 'min')}
                          <span aria-hidden>–</span>
                          {numberInput(line, label('max'), amount.max, (max) => ({ ...amount, max }), 'max')}
                        </>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="align-top">
                    <Choice
                      label={label('unit')}
                      value={line.unit}
                      options={units.map((u) => [u, u === 'ppm' ? 'ppm' : '%'])}
                      onChange={(unit) => update(line.id, { unit })}
                    />
                  </TableCell>
                  <TableCell className="align-top">
                    <Choice
                      className="w-32"
                      label={label('basis')}
                      value={line.basis}
                      options={bases.map((b) => [b, t(`formulation.${b}`)])}
                      onChange={(value) => update(line.id, { basis: value })}
                    />
                  </TableCell>
                  <TableCell className="align-top">
                    <Input
                      className="w-48"
                      aria-label={label('source')}
                      value={line.source}
                      onChange={(e) => update(line.id, { source: e.target.value }, 'source')}
                    />
                  </TableCell>
                  <TableCell className="align-top">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={label('removeLine')}
                      onClick={() => change({ basis, lines: lines.filter((l) => l.id !== line.id) })}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      <Button variant="outline" className="justify-self-start" onClick={() => change({ basis, lines: [...lines, newLine(basis)] })}>
        <Plus aria-hidden />
        {t('formulation.addLine')}
      </Button>
      <Field className="max-w-3xl">
        <FieldLabel htmlFor={pasteId}>{t('formulation.paste')}</FieldLabel>
        <Textarea ref={box} id={pasteId} rows={3} onInput={(e) => setHasPaste(!!e.currentTarget.value.trim())} />
        <Button variant="outline" className="!w-fit" disabled={!hasPaste} onClick={paste}>
          {t('formulation.addPasted')}
        </Button>
      </Field>
      {pasteErrors.length > 0 && (
        <Alert variant="destructive">
          <AlertDescription>
            <ul>
              {pasteErrors.map((e) => (
                <li key={`${e.row}${e.error}`}>
                  {t('formulation.pasteRow', { row: e.row })}: {t(`lineErrors.${e.error}`)}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
    </div>
  )
}
