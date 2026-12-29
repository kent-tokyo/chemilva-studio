import { ArrowLeft, Printer } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Choice, Text } from '@/features/sds/fields'
import { A4, impose, type Sheet } from '@/lib/label/model'
import { LabelBody } from './LabelSvg'
import { useLabel, type LabelData } from './useLabel'
import { useLabelFonts } from './useLabelFonts'

export function LabelPrintPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const data = useLabel(id)
  const fonts = useLabelFonts(
    data ? JSON.stringify([data.revision.document, data.label.elements, t('labels.stamp', { lng: data.revision.document.language })]) : '',
  )
  if (data === undefined || !fonts) return <p>{t('common.loading')}</p>
  if (!data) return <Link to="/labels">{t('labels.notFound')}</Link>
  return <Print data={data} />
}

function Print({ data: { label, revision } }: { data: LabelData }) {
  const { t } = useTranslation()
  const [mode, setMode] = useState('single')
  const [values, setValues] = useState({
    marginX: '5',
    marginY: '5',
    pitchX: String(label.paper.w),
    pitchY: String(label.paper.h),
    start: '1',
    count: '1',
  })
  const sheet = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Number(v)])) as unknown as Sheet
  const laid = impose(label.paper, sheet)
  const page = mode === 'single' ? label.paper : A4
  const pages = mode === 'single' ? [[{ x: 0, y: 0 }]] : laid.pages
  const stamp = revision.status === 'issued' ? '' : t('labels.stamp', { lng: revision.document.language })
  const body = <LabelBody paper={label.paper} elements={label.elements} document={revision.document} logo={label.logo} stamp={stamp} />

  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <style>{`@page { size: ${page.w}mm ${page.h}mm; margin: 0; }`}</style>
      <div className="grid max-w-xl gap-3 print:hidden">
        <Link className="text-muted-foreground flex items-center gap-1" to={`/labels/${label.id}`}>
          <ArrowLeft className="size-4" aria-hidden />
          {t('labels.back')}
        </Link>
        <Choice
          id="print-mode"
          label={t('labels.layout')}
          value={mode}
          onChange={setMode}
          options={[
            ['single', t('labels.single', { w: label.paper.w, h: label.paper.h })],
            ['sheet', t('labels.sheet')],
          ]}
        />
        {mode === 'sheet' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              {(Object.keys(values) as (keyof typeof values)[]).map((key) => (
                <Text key={key} id={key} type="number" label={t(`labels.${key}`)} value={values[key]} onChange={(v) => setValues((s) => ({ ...s, [key]: v }))} />
              ))}
            </div>
            <p>{laid.pages.length === 0 ? t('labels.doesNotFit') : t('labels.fits', { columns: laid.columns, rows: laid.rows, pages: laid.pages.length })}</p>
          </>
        )}
        <Button className="justify-self-start" disabled={pages.length === 0} onClick={() => window.print()}>
          <Printer aria-hidden />
          {t('labels.printNow')}
        </Button>
        <p className="text-muted-foreground">{t('labels.printHelp')}</p>
      </div>
      <div className="grid justify-items-start gap-4 overflow-auto print:block print:overflow-visible">
        {pages.map((positions, i) => (
          <svg
            key={i}
            data-testid="page"
            viewBox={`0 0 ${page.w} ${page.h}`}
            width={`${page.w}mm`}
            height={`${page.h}mm`}
            className="bg-white shadow print:shadow-none"
            style={{ breakAfter: i < pages.length - 1 ? 'page' : 'auto', display: 'block' }}
          >
            {positions.map((at, j) => (
              <svg key={j} x={at.x} y={at.y} width={label.paper.w} height={label.paper.h} viewBox={`0 0 ${label.paper.w} ${label.paper.h}`}>
                {body}
              </svg>
            ))}
          </svg>
        ))}
      </div>
    </div>
  )
}
