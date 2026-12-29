import { useTranslation } from 'react-i18next'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'

export function LawPicker({
  laws,
  selected,
  label,
  onChange,
  invalid,
}: {
  laws: string[]
  selected: string[]
  label: (code: string) => string
  onChange: (laws: string[]) => void
  invalid: boolean
}) {
  const { t } = useTranslation()
  return (
    <FieldSet className="gap-2">
      <FieldLegend variant="label">{t('search.laws')}</FieldLegend>
      <div className="grid gap-2 sm:grid-cols-2">
        {laws.map((law) => (
          <Field key={law} orientation="horizontal">
            <Checkbox
              id={`law-${law}`}
              checked={selected.includes(law)}
              onCheckedChange={(on) => onChange(laws.filter((l) => (l === law ? !!on : selected.includes(l))))}
            />
            <FieldLabel htmlFor={`law-${law}`} className="font-normal">
              {label(law)}
            </FieldLabel>
          </Field>
        ))}
      </div>
      {invalid && <FieldError>{t('search.lawRequired')}</FieldError>}
    </FieldSet>
  )
}
