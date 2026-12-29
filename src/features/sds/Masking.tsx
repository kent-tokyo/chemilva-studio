import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { canWithhold, conditions, reveal, shownRange, withhold, type Withheld } from '@/lib/sds/masking'
import type { SdsComponent, SdsDocument } from '@/lib/sds/model'
import { Text } from './fields'

/** One component's trade-secret notice: stated by the author, never judged here. */
export function Masking(props: {
  document: SdsDocument
  component: SdsComponent
  withheld: Withheld[]
  change: (document: SdsDocument, withheld: Withheld[]) => void
}) {
  const { t } = useTranslation()
  const { document: d, component: c, withheld } = props
  const [open, setOpen] = useState(false)
  const [substitute, setSubstitute] = useState('')
  const [stated, setStated] = useState<string[]>([])
  const record = withheld.find((w) => w.componentId === c.id)
  const others = withheld.filter((w) => w.componentId !== c.id)

  if (record && !c.cas) {
    return (
      <div className="bg-muted grid gap-1 rounded-lg p-2">
        <p className="break-words">
          {t('sds.withheldRecord', { name: record.name, cas: record.cas, min: record.min, max: record.max, date: record.attestedAt.slice(0, 10) })}
        </p>
        <Button variant="outline" size="sm" className="justify-self-start" onClick={() => props.change(reveal(d, record), others)}>
          {t('sds.reveal')}
        </Button>
      </div>
    )
  }
  if (!canWithhold(d, c)) return null
  const us = d.jurisdiction === 'US'
  const required = us ? conditions.US : conditions.JP
  // Japan's manual requires a contact for doctors; the US rule requires disclosure on demand.
  const emergency = us || d.supplier.emergency_contact.trim() !== ''
  const exact = shownRange(d.jurisdiction, c.concentration.min, c.concentration.max) === null

  const apply = () => {
    const made = withhold(d, c.id, substitute, new Date().toISOString())
    if (!made) return
    props.change(made.document, [...others, made.record])
    setOpen(false)
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={() => {
          setSubstitute('')
          setStated([])
          setOpen(true)
        }}
      >
        {t('sds.withhold')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('sds.withhold')}</DialogTitle>
            <DialogDescription>
              {t(us ? 'sds.withholdHelpUs' : 'sds.withholdHelp')}{' '}
              <a
                className="underline"
                href={
                  us
                    ? 'https://www.ecfr.gov/current/title-29/section-1910.1200#p-1910.1200(i)'
                    : 'https://www.mhlw.go.jp/content/11300000/001663302.pdf'
                }
                target="_blank"
                rel="noreferrer noopener"
              >
                {t(us ? 'sds.ecfr' : 'sds.manual')}
              </a>
            </DialogDescription>
          </DialogHeader>
          <Text id="substitute" label={t('sds.substitute')} value={substitute} onChange={setSubstitute} />
          {required.map((key) => (
            <Field key={key} orientation="horizontal">
              <Checkbox
                id={`condition-${key}`}
                checked={stated.includes(key)}
                onCheckedChange={(on) => setStated((s) => (on ? [...s, key] : s.filter((k) => k !== key)))}
              />
              <FieldLabel htmlFor={`condition-${key}`}>{t(`sds.condition_${key}`)}</FieldLabel>
            </Field>
          ))}
          {!emergency && <p className="text-destructive">{t('sds.needEmergency')}</p>}
          {exact && <p>{t('sds.noRange')}</p>}
          <DialogFooter>
            <Button disabled={!emergency || !substitute.trim() || stated.length < required.length} onClick={apply}>
              {t('sds.withholdApply')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
