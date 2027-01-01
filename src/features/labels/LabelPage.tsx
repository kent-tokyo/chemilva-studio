import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, ArrowLeft, Download, Lock, Printer, Trash2, Undo2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { createLabel, deleteLabel, saveLabel, saveTemplate } from '@/lib/db/labels'
import { contentOf, pictogramsOf, sourceValue, textKinds, valueOf, warningsOf } from '@/lib/label/content'
import { align, elementKinds, round, type Alignment, type ElementKind, type LabelElement } from '@/lib/label/model'
import { LabelBody } from './LabelSvg'
import { measure, pictogramUrls } from './graphics'
import { useLabelFonts } from './useLabelFonts'
import { useLabel, type LabelData } from './useLabel'

const MAX_LOGO = 200_000

export function LabelPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const data = useLabel(id)
  if (data === undefined) return <p>{t('common.loading')}</p>
  if (!data) {
    return (
      <Link className="underline" to="/labels">
        {t('labels.notFound')}
      </Link>
    )
  }
  return <Editor key={data.label.id} data={data} />
}

const alignments: [Alignment, typeof AlignStartVertical][] = [
  ['left', AlignStartVertical],
  ['center', AlignCenterVertical],
  ['right', AlignEndVertical],
  ['top', AlignStartHorizontal],
  ['middle', AlignCenterHorizontal],
  ['bottom', AlignEndHorizontal],
]

function Editor({ data }: { data: LabelData }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { workspace } = useStudio()
  const { label, revision, newer, productMoved } = data
  const [elements, setElements] = useState(label.elements)
  const [history, setHistory] = useState<LabelElement[][]>([])
  const [selected, setSelected] = useState<string>('')
  const [logo, setLogo] = useState(label.logo)
  const [templateName, setTemplateName] = useState('')
  const [message, setMessage] = useState('')
  const [scale, setScale] = useState(5)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ id: string; x: number; y: number; from: LabelElement[] } | null>(null)

  const doc = revision.document
  const stamp = revision.status === 'issued' ? '' : t('labels.stamp', { lng: doc.language })
  // Widths are measured with the fonts themselves, so wait for them.
  const fonts = useLabelFonts(JSON.stringify([doc, elements, stamp]))
  const content = contentOf(doc)
  const current = elements.find((e) => e.id === selected)
  const warnings = fonts ? warningsOf(elements, label.paper, doc, measure) : []

  const save = (patch: Parameters<typeof saveLabel>[2]) => {
    setMessage('')
    saveLabel(workspace, label.id, patch).catch(() => setMessage(t('formulation.failed')))
  }
  const commit = (next: LabelElement[], before = elements) => {
    setHistory((h) => [...h.slice(-49), before])
    setElements(next)
    save({ elements: next })
  }
  const change = (id: string, patch: Partial<LabelElement>) => commit(elements.map((e) => (e.id === id ? { ...e, ...patch } : e)))
  const undo = () => {
    const last = history.at(-1)
    if (!last) return
    setHistory((h) => h.slice(0, -1))
    setElements(last)
    save({ elements: last })
  }
  const add = (kind: ElementKind) => {
    const id = `${kind}-${crypto.randomUUID().slice(0, 8)}`
    const size = Math.round(Math.max(1.8, Math.min(label.paper.w, label.paper.h) / 36) * 10) / 10
    const w = Math.min(label.paper.w, kind === 'qr' ? 15 : 40)
    const h = kind === 'qr' ? 15 : kind === 'barcode' || kind === 'logo' || kind === 'pictograms' ? 12 : size * 3
    commit([...elements, { id, kind, x: 0, y: 0, w, h: round(h), size, locked: false, text: null }])
    setSelected(id)
  }

  const keys = (event: React.KeyboardEvent, element: LabelElement) => {
    const step = event.shiftKey ? 5 : 1
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]
    if (move) {
      event.preventDefault()
      if (!element.locked) change(element.id, { x: round(element.x + move[0]!), y: round(element.y + move[1]!) })
    } else if (event.key === 'Delete' && !element.locked) {
      commit(elements.filter((e) => e.id !== element.id))
    } else if (event.key === 'z' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      undo()
    }
  }

  const down = (event: React.PointerEvent, element: LabelElement) => {
    setSelected(element.id)
    if (element.locked) return
    ;(event.currentTarget as Element).setPointerCapture(event.pointerId)
    drag.current = { id: element.id, x: event.clientX, y: event.clientY, from: elements }
  }
  const moved = (event: React.PointerEvent) => {
    const start = drag.current
    if (!start) return
    const perMm = svg.current!.getBoundingClientRect().width / label.paper.w
    const dx = (event.clientX - start.x) / perMm
    const dy = (event.clientY - start.y) / perMm
    setElements(start.from.map((e) => (e.id === start.id ? { ...e, x: round(e.x + dx), y: round(e.y + dy) } : e)))
  }
  const up = () => {
    const start = drag.current
    drag.current = null
    if (start && JSON.stringify(start.from) !== JSON.stringify(elements)) commit(elements, start.from)
  }


  const exportSvg = () => {
    const node = svg.current!.cloneNode(true) as SVGSVGElement
    node.querySelectorAll('[data-editor]').forEach((n) => n.remove())
    node.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    node.setAttribute('width', `${label.paper.w}mm`)
    node.setAttribute('height', `${label.paper.h}mm`)
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(node)], { type: 'image/svg+xml' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${label.name.replace(/[\\/:*?"<>|]/g, '_')}.svg`
    link.click()
    URL.revokeObjectURL(url)
  }

  const chooseLogo = async (file: File | undefined) => {
    if (!file) return
    if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > MAX_LOGO) return setMessage(t('labels.logoRefused'))
    const value = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })
    setLogo(value)
    save({ logo: value })
    if (!elements.some((e) => e.kind === 'logo')) add('logo')
  }

  const update = async () => {
    const id = await createLabel(workspace, {
      projectId: label.projectId,
      sdsRevisionId: newer!.id,
      name: `${label.name} (${t('labels.version', { number: newer!.number })})`,
      paper: label.paper,
      elements,
      logo,
    })
    await navigate(`/labels/${id}`)
  }

  const number = (key: 'x' | 'y' | 'w' | 'h' | 'size') =>
    current && (
      <Field key={key}>
        <FieldLabel htmlFor={`element-${key}`}>{t(`labels.${key}`)}</FieldLabel>
        <Input
          id={`element-${key}`}
          type="number"
          step={key === 'size' ? 0.1 : 0.5}
          disabled={current.locked}
          value={current[key]}
          onChange={(e) => {
            const value = Number(e.target.value)
            const min = key === 'x' || key === 'y' ? -2000 : key === 'size' ? 0.5 : 0.5
            if (e.target.value !== '' && value >= min && value <= (key === 'size' ? 100 : 2000)) change(current.id, { [key]: value })
          }}
        />
      </Field>
    )

  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <Link className="text-muted-foreground flex items-center gap-1" to="/labels">
        <ArrowLeft className="size-4" aria-hidden />
        {t('nav.labels')}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold break-all">{label.name}</h1>
        <Badge variant="outline">
          {label.paper.w} × {label.paper.h} mm
        </Badge>
        <Badge variant={revision.status === 'issued' ? 'secondary' : 'destructive'}>
          SDS {t('labels.version', { number: revision.number })} · {t(revision.status === 'issued' ? 'labels.issued' : 'labels.draft')}
        </Badge>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={history.length === 0} onClick={undo}>
            <Undo2 aria-hidden />
            {t('labels.undo')}
          </Button>
          <Button variant="outline" size="sm" onClick={exportSvg}>
            <Download aria-hidden />
            SVG
          </Button>
          <Button size="sm" asChild>
            <Link to={`/labels/${label.id}/print`}>
              <Printer aria-hidden />
              {t('labels.print')}
            </Link>
          </Button>
        </div>
      </div>

      {newer && (
        <Alert>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            {t('labels.newer', { number: newer.number })}
            <Button size="sm" variant="outline" onClick={() => void update().catch(() => setMessage(t('formulation.failed')))}>
              {t('labels.makeUpdated')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {productMoved && (
        <Alert>
          <AlertDescription>{t('labels.productMoved')}</AlertDescription>
        </Alert>
      )}
      {!content.signal && !content.hazard && content.pictograms.length === 0 && (
        <Alert>
          <AlertDescription>{t('labels.noClassification')}</AlertDescription>
        </Alert>
      )}
      {message && (
        <Alert variant="destructive">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}

      <div className="grid min-w-0 gap-4 lg:grid-cols-[14rem_minmax(0,1fr)_18rem]">
        <section className="grid content-start gap-3" aria-label={t('labels.parts')}>
          <h2 className="font-semibold">{t('labels.parts')}</h2>
          <ul className="grid gap-1">
            {elements.map((e) => (
              <li key={e.id}>
                <Button variant={e.id === selected ? 'secondary' : 'ghost'} size="sm" className="w-full justify-start" aria-pressed={e.id === selected} onClick={() => setSelected(e.id)}>
                  {t(`labels.kind_${e.kind}`)}
                  {e.locked && <Lock aria-label={t('labels.locked')} />}
                </Button>
              </li>
            ))}
          </ul>
          <label className="grid gap-1">
            <span className="font-medium">{t('labels.add')}</span>
            <NativeSelect
              className="border-input bg-background h-8 rounded-lg border px-2"
              value=""
              onChange={(e) => e.target.value && add(e.target.value as ElementKind)}
            >
              <option value="">—</option>
              {elementKinds.map((k) => (
                <option key={k} value={k}>
                  {t(`labels.kind_${k}`)}
                </option>
              ))}
            </NativeSelect>
          </label>
          <Field>
            <FieldLabel htmlFor="logo">{t('labels.logo')}</FieldLabel>
            <Input id="logo" type="file" accept="image/png,image/jpeg" onChange={(e) => void chooseLogo(e.target.files?.[0]).catch(() => setMessage(t('labels.logoRefused')))} />
          </Field>
          <Field>
            <FieldLabel htmlFor="template-name">{t('labels.templateName')}</FieldLabel>
            <Input id="template-name" value={templateName} onChange={(e) => setTemplateName(e.target.value)} />
          </Field>
          <Button
            variant="outline"
            size="sm"
            disabled={!templateName.trim()}
            onClick={() =>
              void saveTemplate(workspace, { ...label, elements }, templateName.trim()).then(
                () => setTemplateName(''),
                () => setMessage(t('formulation.failed')),
              )
            }
          >
            {t('labels.saveTemplate')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => window.confirm(t('labels.deleteConfirm')) && void deleteLabel(workspace, label.id).then(() => navigate('/labels'))}
          >
            {t('labels.delete')}
          </Button>
        </section>

        <section className="grid min-w-0 content-start gap-3" aria-label={t('labels.preview')}>
          <div className="flex flex-wrap items-center gap-2">
            <span>{t('labels.zoom')}</span>
            {[3, 5, 8].map((z) => (
              <Button key={z} size="sm" variant={scale === z ? 'secondary' : 'outline'} aria-pressed={scale === z} onClick={() => setScale(z)}>
                ×{z}
              </Button>
            ))}
          </div>
          <div className="bg-muted max-h-[70vh] overflow-auto rounded-lg border p-3">
            <svg
              ref={svg}
              viewBox={`0 0 ${label.paper.w} ${label.paper.h}`}
              style={{ width: label.paper.w * scale, height: label.paper.h * scale }}
              className="block shadow"
              aria-label={t('labels.preview')}
              data-testid="label"
            >
              <LabelBody paper={label.paper} elements={elements} document={doc} logo={logo} stamp={stamp} />
              {fonts &&
                elements.map((e) => (
                  <rect
                    key={e.id}
                    data-editor=""
                    data-handle={e.kind}
                    tabIndex={0}
                    role="button"
                    aria-label={t('labels.handle', { part: t(`labels.kind_${e.kind}`), x: e.x, y: e.y })}
                    x={e.x}
                    y={e.y}
                    width={e.w}
                    height={e.h}
                    fill="transparent"
                    stroke={e.id === selected ? '#2563eb' : '#9ca3af'}
                    strokeWidth={e.id === selected ? 0.5 : 0.15}
                    strokeDasharray={e.id === selected ? undefined : '1 1'}
                    className={e.locked ? 'cursor-default touch-none' : 'cursor-move touch-none'}
                    onFocus={() => setSelected(e.id)}
                    onKeyDown={(event) => keys(event, e)}
                    onPointerDown={(event) => down(event, e)}
                    onPointerMove={moved}
                    onPointerUp={up}
                  />
                ))}
            </svg>
          </div>
          <p className="text-muted-foreground">{t('labels.keys')}</p>
          <section className="grid gap-1" aria-label={t('labels.warnings')}>
            <h2 className="font-semibold">{t('labels.warnings')}</h2>
            {warnings.length === 0 && <p>{t('labels.noWarnings')}</p>}
            <ul className="grid gap-1">
              {warnings.map((w, i) => (
                <li key={i}>
                  <button type="button" className="w-full rounded-lg border p-2 text-left" onClick={() => setSelected(w.id)}>
                    {t(`labels.warn_${w.code}`, {
                      part: t(`labels.kind_${w.element}`),
                      other: w.code === 'overlap' ? t(`labels.kind_${w.other}`) : '',
                    })}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </section>

        <section className="grid content-start gap-3" aria-label={t('labels.properties')}>
          <h2 className="font-semibold">{t('labels.properties')}</h2>
          {!current ? (
            <p className="text-muted-foreground">{t('labels.choosePart')}</p>
          ) : (
            <>
              <p className="font-medium">{t(`labels.kind_${current.kind}`)}</p>
              <div className="grid grid-cols-2 gap-2">
                {(['x', 'y', 'w', 'h'] as const).map(number)}
                {(textKinds.includes(current.kind) || current.kind === 'barcode') && number('size')}
              </div>
              <div className="flex flex-wrap gap-1">
                {alignments.map(([to, Icon]) => (
                  <Button key={to} variant="outline" size="icon" aria-label={t(`labels.align_${to}`)} disabled={current.locked} onClick={() => commit(elements.map((e) => (e.id === current.id ? align(e, label.paper, to) : e)))}>
                    <Icon aria-hidden />
                  </Button>
                ))}
              </div>
              <Field orientation="horizontal">
                <Checkbox id="locked" checked={current.locked} onCheckedChange={(on) => change(current.id, { locked: on === true })} />
                <FieldLabel htmlFor="locked">{t('labels.locked')}</FieldLabel>
              </Field>
              {current.kind === 'pictograms' && (
                <fieldset className="grid grid-cols-3 gap-2">
                  <legend className="pb-1 font-medium">{t('labels.kind_pictograms')}</legend>
                  {Object.keys(pictogramUrls).sort().map((code) => {
                    const chosen = pictogramsOf(valueOf(current, content, doc))
                    return (
                      <label key={code} className="grid justify-items-center gap-1 text-xs">
                        <img src={pictogramUrls[code]} alt="" className="size-10" />
                        <span className="flex items-center gap-1">
                          <Checkbox
                            aria-label={code}
                            checked={chosen.includes(code)}
                            onCheckedChange={(on) => change(current.id, { text: (on ? [...chosen, code].sort() : chosen.filter((c) => c !== code)).join(' ') })}
                          />
                          {code}
                        </span>
                      </label>
                    )
                  })}
                </fieldset>
              )}
              {current.kind !== 'pictograms' && current.kind !== 'logo' && (
                <Field>
                  <FieldLabel htmlFor="element-text">{t(current.kind === 'qr' || current.kind === 'barcode' ? 'labels.codeContent' : 'labels.text')}</FieldLabel>
                  <Textarea id="element-text" value={valueOf(current, content, doc)} onChange={(e) => change(current.id, { text: e.target.value })} />
                </Field>
              )}
              {current.text !== null && current.kind !== 'text' && (
                <Button variant="outline" size="sm" onClick={() => change(current.id, { text: null })}>
                  {t('labels.useSds')}
                </Button>
              )}
              {current.kind !== 'text' && current.kind !== 'logo' && (
                <p className="text-muted-foreground break-all whitespace-pre-wrap">{t('labels.fromSds', { value: sourceValue(current, content, doc) || '—' })}</p>
              )}
              <Button variant="ghost" size="sm" disabled={current.locked} onClick={() => commit(elements.filter((e) => e.id !== current.id))}>
                <Trash2 aria-hidden />
                {t('labels.removePart')}
              </Button>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
