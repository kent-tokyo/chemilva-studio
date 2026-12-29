import { ListPlus, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { languages } from '@/i18n'
import type { FieldDef, FieldTarget } from '@/lib/db/db'
import { saveFieldDefs } from '@/lib/db/fields'
import { newId } from '@/lib/db/db'
import type { Names } from '@/lib/names'
import { useFields } from './useFields'

const MAX_FIELDS = 20

type Draft = Pick<FieldDef, 'id' | 'labels'>

/** Adds, renames and removes the custom fields of one master. */
export function FieldsDialog({ target }: { target: FieldTarget }) {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const fields = useFields(target)
  const [drafts, setDrafts] = useState<Draft[] | null>(null)
  const [failed, setFailed] = useState(false)
  if (!active) return null

  const rename = (id: string, language: keyof Names, value: string) =>
    setDrafts((all) => all!.map((d) => (d.id === id ? { ...d, labels: { ...d.labels, [language]: value } } : d)))
  const unnamed = drafts?.some((d) => !Object.values(d.labels).some((l) => l?.trim())) ?? false
  const removing = drafts !== null && fields.some((f) => !drafts.some((d) => d.id === f.id))

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setFailed(false)
          setDrafts(fields.map(({ id, labels }) => ({ id, labels })))
        }}
      >
        <ListPlus aria-hidden />
        {t('fields.title')}
      </Button>
      <Dialog open={drafts !== null} onOpenChange={(open) => !open && setDrafts(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('fields.title')}</DialogTitle>
            <DialogDescription>{t('fields.help')}</DialogDescription>
          </DialogHeader>
          {drafts?.map((draft, i) => (
            <fieldset key={draft.id} className="grid gap-2 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">{t('fields.field', { number: i + 1 })}</legend>
              {languages.map((l) => (
                <Field key={l.code}>
                  <FieldLabel htmlFor={`${draft.id}-${l.code}`}>{t('fields.label', { language: l.label })}</FieldLabel>
                  <Input
                    id={`${draft.id}-${l.code}`}
                    lang={l.code}
                    maxLength={100}
                    value={draft.labels[l.code] ?? ''}
                    onChange={(e) => rename(draft.id, l.code, e.target.value)}
                  />
                </Field>
              ))}
              <Button
                variant="outline"
                size="sm"
                className="justify-self-start"
                onClick={() => setDrafts(drafts.filter((d) => d.id !== draft.id))}
              >
                <Trash2 aria-hidden />
                {t('fields.remove')}
              </Button>
            </fieldset>
          ))}
          <Button
            variant="outline"
            className="justify-self-start"
            disabled={(drafts?.length ?? 0) >= MAX_FIELDS}
            onClick={() => setDrafts([...(drafts ?? []), { id: newId('fld', workspace), labels: {} }])}
          >
            <Plus aria-hidden />
            {t('fields.add')}
          </Button>
          {unnamed && <p className="text-destructive text-sm">{t('fields.unnamed')}</p>}
          {removing && (
            <Alert variant="destructive">
              <AlertDescription>{t('fields.removing')}</AlertDescription>
            </Alert>
          )}
          {failed && (
            <Alert variant="destructive">
              <AlertDescription>{t('formulation.failed')}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDrafts(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              disabled={unnamed}
              onClick={() =>
                saveFieldDefs(workspace, active.id, target, drafts!).then(
                  () => setDrafts(null),
                  () => setFailed(true),
                )
              }
            >
              {t('project.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
