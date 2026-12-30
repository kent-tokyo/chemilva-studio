import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { bases } from '@/lib/composition/model'
import { sha256 } from '@/lib/io/backup'
import { sectionStates, type SdsComponent, type SdsDocument, type SdsProperty, type SdsReference, type SdsSource } from '@/lib/sds/model'
import { today } from './download'
import { Masking } from './Masking'
import { Phrases } from './Phrases'
import { Statements } from './Statements'
import type { Withheld } from '@/lib/sds/masking'
import { Choice, Text } from './fields'

export type Target = 'header' | 'sources' | number

interface Props {
  target: Target
  document: SdsDocument
  logo: string
  disabled: boolean
  withheld: Withheld[]
  change: (document: SdsDocument, manual?: string[], logo?: string, withheld?: Withheld[]) => void
}

export function Editor(props: Props) {
  const { t } = useTranslation()
  const { target, document: d } = props
  return (
    // A disabled fieldset makes every control of an issued revision read-only at once.
    <fieldset disabled={props.disabled} className="grid min-w-0 gap-4">
      <legend className="pb-2 text-base font-semibold">
        {typeof target === 'number' ? `${target}. ${t(`sdsDoc.section${target}` as 'sdsDoc.section1')}` : t(`sds.${target}`)}
      </legend>
      {target === 'header' && <Header {...props} />}
      {target === 'sources' && <Sources {...props} />}
      {typeof target === 'number' && (
        <>
          {target === 1 && <Identification {...props} />}
          <SectionText key={target} {...props} number={target} />
          {target === 3 && <Composition {...props} />}
          {target >= 8 && target <= 12 && <Properties {...props} number={target} />}
          {target === 2 && d.ghs.length > 0 && <p>{t('sds.carried', { number: d.ghs.length })}</p>}
          {target === 15 && d.regulations.length > 0 && <p>{t('sds.carried', { number: d.regulations.length })}</p>}
        </>
      )}
    </fieldset>
  )
}

function Header({ document: d, change, logo, disabled }: Props) {
  const { t } = useTranslation()
  const [problem, setProblem] = useState(false)
  const set = (patch: Partial<SdsDocument>) => change({ ...d, ...patch })
  const readLogo = (file: File | undefined) => {
    setProblem(false)
    if (!file) return
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 500_000) return setProblem(true)
    const reader = new FileReader()
    reader.onload = () => change(d, [], String(reader.result))
    reader.readAsDataURL(file)
  }
  return (
    <>
      <Text id="sds-date" type="date" label={t('sds.issuedOn')} value={d.issued_on} onChange={(v) => v && set({ issued_on: v })} />
      <p className="text-muted-foreground">
        {t('sds.fixedHeader', { jurisdiction: d.jurisdiction, language: d.language, revision: d.revision })}
      </p>
      <Field>
        <FieldLabel htmlFor="sds-logo">{t('sds.logo')}</FieldLabel>
        <Input id="sds-logo" type="file" accept="image/png,image/jpeg" onChange={(e) => readLogo(e.target.files?.[0])} />
        <FieldDescription>{t('sds.logoHelp')}</FieldDescription>
      </Field>
      {problem && (
        <Alert variant="destructive">
          <AlertDescription>{t('sds.logoRefused')}</AlertDescription>
        </Alert>
      )}
      {logo && (
        <div className="flex items-center gap-2">
          <img src={logo} alt={t('sds.logo')} className="max-h-12 max-w-40" />
          <Button variant="outline" size="sm" disabled={disabled} onClick={() => change(d, [], '')}>
            {t('sds.remove')}
          </Button>
        </div>
      )}
    </>
  )
}

function Identification({ document: d, change }: Props) {
  const { t } = useTranslation()
  const product = (patch: Partial<SdsDocument['product']>) => change({ ...d, product: { ...d.product, ...patch } }, ['product'])
  const supplier = (patch: Partial<SdsDocument['supplier']>) => change({ ...d, supplier: { ...d.supplier, ...patch } })
  return (
    <div className="grid gap-3">
      <Text id="p-name" label={t('sds.productName')} value={d.product.name} onChange={(name) => product({ name })} />
      <Text id="p-code" label={t('sds.productCode')} value={d.product.id} onChange={(id) => product({ id })} />
      <Text id="p-cas" label={t('sds.productCas')} value={d.product.cas ?? ''} onChange={(cas) => product({ cas: cas || null })} />
      <Text
        id="p-uses"
        label={t('sds.uses')}
        value={d.product.recommended_uses}
        onChange={(recommended_uses) => product({ recommended_uses })}
      />
      <Text id="s-name" label={t('sds.supplierName')} value={d.supplier.name} onChange={(name) => supplier({ name })} />
      <Text id="s-address" label={t('sds.address')} value={d.supplier.address} onChange={(address) => supplier({ address })} />
      <Text id="s-contact" label={t('sds.contact')} value={d.supplier.contact} onChange={(contact) => supplier({ contact })} />
      <Text
        id="s-emergency"
        label={t('sds.emergency')}
        value={d.supplier.emergency_contact}
        onChange={(emergency_contact) => supplier({ emergency_contact })}
      />
    </div>
  )
}

function SectionText({ document: d, change, number }: Props & { number: number }) {
  const { t } = useTranslation()
  const section = d.sections[number - 1]!
  const set = (patch: Partial<typeof section>) =>
    change({ ...d, sections: d.sections.map((s) => (s.number === number ? { ...s, ...patch } : s)) }, [`section:${number}`])
  return (
    <div className="grid gap-3">
      <Choice
        id="sds-state"
        label={t('sds.state')}
        value={section.state}
        onChange={(state) => set({ state: state as typeof section.state })}
        options={sectionStates.map((s) => [s, t(`sds.state_${s}`)])}
      />
      <Text
        id="sds-text"
        multiline
        label={t(section.state === 'reported' ? 'sds.text' : 'sds.why')}
        value={section.text}
        onChange={(text) => set({ text })}
      />
      {number === 2 && (d.language === 'ja' || d.language === 'en') && (
        <Statements
          language={d.language}
          insert={(wording) => set({ state: 'reported', text: section.state === 'reported' && section.text ? `${section.text}\n${wording}` : wording })}
        />
      )}
      <Phrases
        section={number}
        language={d.language}
        text={section.text}
        insert={(phrase) => set({ state: 'reported', text: section.state === 'reported' && section.text ? `${section.text}\n${phrase}` : phrase })}
      />
      <References
        sources={d.sources}
        value={section.references}
        onChange={(references) => set({ references })}
        prefix={`section-${number}`}
      />
    </div>
  )
}

function References(props: {
  sources: SdsDocument['sources']
  value: SdsReference[]
  onChange: (value: SdsReference[]) => void
  prefix: string
}) {
  const { t } = useTranslation()
  const ids = Object.keys(props.sources)
  return (
    <div className="grid gap-2">
      <p className="font-medium">{t('sds.references')}</p>
      {ids.length === 0 && <p className="text-muted-foreground">{t('sds.noSources')}</p>}
      {ids.map((id) => {
        const used = props.value.find((r) => r.source_id === id)
        const boxId = `${props.prefix}-${id}`
        return (
          <div key={id} className="grid gap-1">
            <Field orientation="horizontal">
              <Checkbox
                id={boxId}
                checked={!!used}
                onCheckedChange={(on) =>
                  props.onChange(
                    on
                      ? [...props.value, { source_id: id, locator: props.sources[id]!.title }]
                      : props.value.filter((r) => r.source_id !== id),
                  )
                }
              />
              <FieldLabel htmlFor={boxId} className="break-all">
                [{id}] {props.sources[id]!.title}
              </FieldLabel>
            </Field>
            {used && (
              <Input
                aria-label={t('sds.locator', { id })}
                value={used.locator}
                onChange={(e) => props.onChange(props.value.map((r) => (r.source_id === id ? { ...r, locator: e.target.value } : r)))}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

function Composition({ document: d, change, withheld }: Props) {
  const { t } = useTranslation()
  const set = (composition: SdsDocument['composition']) => change({ ...d, composition }, ['composition'])
  const row = (index: number, patch: Partial<SdsComponent>) =>
    set({ ...d.composition, components: d.composition.components.map((c, i) => (i === index ? { ...c, ...patch } : c)) })
  const number = (value: string) => (value === '' || !Number.isFinite(Number(value)) ? 0 : Number(value))
  return (
    <div className="grid gap-3">
      <Field orientation="horizontal">
        <Checkbox
          id="sds-complete"
          checked={d.composition.complete}
          onCheckedChange={(on) => set({ ...d.composition, complete: !!on })}
        />
        <FieldLabel htmlFor="sds-complete">{t('sds.complete')}</FieldLabel>
      </Field>
      {d.composition.components.map((c, i) => (
        <div key={c.id} className="grid gap-2 rounded-lg border p-3">
          <Text id={`c-name-${i}`} label={t('sds.componentName')} value={c.name} onChange={(name) => row(i, { name })} />
          <Text id={`c-cas-${i}`} label="CAS" value={c.cas ?? ''} onChange={(cas) => row(i, { cas: cas || null })} />
          <Text
            id={`c-note-${i}`}
            label={t('sds.identityNote')}
            value={c.identity_note}
            onChange={(identity_note) => row(i, { identity_note })}
          />
          <div className="grid gap-2 sm:grid-cols-3">
            <Text
              id={`c-min-${i}`}
              type="number"
              label={t('sds.min')}
              value={String(c.concentration.min)}
              onChange={(v) => row(i, { concentration: { ...c.concentration, min: number(v) } })}
            />
            <Text
              id={`c-max-${i}`}
              type="number"
              label={t('sds.max')}
              value={String(c.concentration.max)}
              onChange={(v) => row(i, { concentration: { ...c.concentration, max: number(v) } })}
            />
            <Choice
              id={`c-basis-${i}`}
              label={t('formulation.basis')}
              value={c.concentration.basis}
              onChange={(basis) => row(i, { concentration: { ...c.concentration, basis: basis as (typeof bases)[number] } })}
              options={bases.map((b) => [b, t(`formulation.${b}`)])}
            />
          </div>
          <Masking
            document={d}
            component={c}
            withheld={withheld}
            change={(next, records) => change(next, ['composition'], undefined, records)}
          />
          <References
            sources={d.sources}
            value={c.references}
            onChange={(references) => row(i, { references })}
            prefix={`component-${i}`}
          />
          <Button
            variant="outline"
            size="sm"
            className="justify-self-start"
            onClick={() => set({ ...d.composition, components: d.composition.components.filter((_, j) => j !== i) })}
          >
            <Trash2 aria-hidden />
            {t('sds.remove')}
          </Button>
        </div>
      ))}
      <Button
        variant="outline"
        className="justify-self-start"
        onClick={() =>
          set({
            ...d.composition,
            components: [
              ...d.composition.components,
              {
                id: crypto.randomUUID(),
                name: '',
                cas: null,
                identity_note: '',
                concentration: { min: 0, max: 100, basis: 'mass_percent' },
                references: [],
              },
            ],
          })
        }
      >
        <Plus aria-hidden />
        {t('sds.addComponent')}
      </Button>
    </div>
  )
}

function Properties({ document: d, change, number }: Props & { number: number }) {
  const { t } = useTranslation()
  const set = (properties: SdsProperty[]) => change({ ...d, properties })
  const row = (index: number, patch: Partial<SdsProperty>) =>
    set(d.properties.map((p, i) => (i === index ? { ...p, ...patch } : p)))
  return (
    <div className="grid gap-3">
      <p className="font-medium">{t('sds.properties')}</p>
      {d.properties.map((p, i) =>
        p.section !== number ? null : (
          <div key={i} className="grid gap-2 rounded-lg border p-3">
            <Text id={`v-name-${i}`} label={t('sds.propertyName')} value={p.name} onChange={(name) => row(i, { name })} />
            <Choice
              id={`v-kind-${i}`}
              label={t('sds.kind')}
              value={p.kind}
              onChange={(kind) =>
                row(i, { kind: kind as SdsProperty['kind'], ...(kind === 'not_available' ? { value: null, unit: null } : {}) })
              }
              options={(['measured', 'calculated', 'predicted', 'not_available'] as const).map((k) => [k, t(`sds.kind_${k}`)])}
            />
            {p.kind !== 'not_available' && (
              <>
                <Text id={`v-value-${i}`} label={t('sds.value')} value={p.value ?? ''} onChange={(value) => row(i, { value })} />
                <Text id={`v-unit-${i}`} label={t('sds.unit')} value={p.unit ?? ''} onChange={(unit) => row(i, { unit })} />
                <Text id={`v-method-${i}`} label={t('sds.method')} value={p.method ?? ''} onChange={(method) => row(i, { method })} />
              </>
            )}
            <Text
              id={`v-conditions-${i}`}
              label={t('sds.conditions')}
              value={p.conditions}
              onChange={(conditions) => row(i, { conditions })}
            />
            <References sources={d.sources} value={p.references} onChange={(references) => row(i, { references })} prefix={`property-${i}`} />
            <Button variant="outline" size="sm" className="justify-self-start" onClick={() => set(d.properties.filter((_, j) => j !== i))}>
              <Trash2 aria-hidden />
              {t('sds.remove')}
            </Button>
          </div>
        ),
      )}
      <Button
        variant="outline"
        className="justify-self-start"
        onClick={() =>
          set([...d.properties, { section: number, name: '', kind: 'measured', value: '', unit: '', conditions: '', method: '', references: [] }])
        }
      >
        <Plus aria-hidden />
        {t('sds.addProperty')}
      </Button>
    </div>
  )
}

const blankSource = () => ({ publisher: '', title: '', url: '', terms_url: '', retrieved_on: today(), sha256: '', attribution: '', transformation: '' })

function Sources({ document: d, change }: Props) {
  const { t } = useTranslation()
  const [form, setForm] = useState(blankSource)
  const set = (key: keyof ReturnType<typeof blankSource>) => (value: string) => setForm((f) => ({ ...f, [key]: value }))
  const inUse = new Set(
    [...d.sections, ...d.composition.components, ...d.properties].flatMap((x) => x.references.map((r) => r.source_id)),
  )
  const hash = async (file: File | undefined) => {
    if (!file) return
    const digest = await sha256(await file.arrayBuffer())
    setForm((f) => ({ ...f, sha256: digest, title: f.title || file.name, url: f.url || `urn:sha256:${digest}` }))
  }
  const add = () => {
    let n = 1
    while (d.sources[`source-${n}`]) n += 1
    const source: SdsSource = { ...form, download_url: form.url }
    change({ ...d, sources: { ...d.sources, [`source-${n}`]: source } })
    setForm(blankSource())
  }
  return (
    <div className="grid gap-3">
      <ul className="grid gap-2">
        {Object.entries(d.sources).map(([id, s]) => (
          <li key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 break-all">
            <span>
              [{id}] {s.title}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={inUse.has(id)}
              onClick={() => change({ ...d, sources: Object.fromEntries(Object.entries(d.sources).filter(([key]) => key !== id)) })}
            >
              {t('sds.remove')}
            </Button>
          </li>
        ))}
      </ul>
      <p className="font-medium">{t('sds.addSource')}</p>
      <Field>
        <FieldLabel htmlFor="src-file">{t('sds.sourceFile')}</FieldLabel>
        <Input id="src-file" type="file" onChange={(e) => void hash(e.target.files?.[0])} />
        <FieldDescription>{t('sds.sourceFileHelp')}</FieldDescription>
      </Field>
      {(['publisher', 'title', 'url', 'terms_url', 'retrieved_on', 'sha256', 'attribution', 'transformation'] as const).map((key) => (
        <Text
          key={key}
          id={`src-${key}`}
          type={key === 'retrieved_on' ? 'date' : undefined}
          label={t(`sds.source_${key}`)}
          value={form[key]}
          onChange={set(key)}
        />
      ))}
      <Button className="justify-self-start" disabled={Object.values(form).some((v) => !v.trim())} onClick={add}>
        {t('sds.addSource')}
      </Button>
    </div>
  )
}
