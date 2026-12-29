import { useTranslation } from 'react-i18next'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { isLanguage, languages } from '@/i18n'
import { setLanguage } from '@/lib/db/repo'
import { BackupSection } from './BackupSection'
import { EngineSection } from './EngineSection'
import { OfflineSection } from './OfflineSection'

export function SettingsPage() {
  const { t, i18n } = useTranslation()

  const change = (value: string) => {
    if (!isLanguage(value)) return
    void i18n.changeLanguage(value)
    void setLanguage(value).catch(() => undefined)
  }

  return (
    <div className="grid max-w-3xl min-w-0 gap-6">
      <h1 className="text-xl font-semibold">{t('settings.title')}</h1>
      <Field>
        <FieldLabel htmlFor="language">{t('settings.language')}</FieldLabel>
        <Select value={i18n.language} onValueChange={change}>
          <SelectTrigger id="language" className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {languages.map((l) => (
              <SelectItem key={l.code} value={l.code} lang={l.code}>
                {l.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldDescription>{t('settings.languageHelp')}</FieldDescription>
      </Field>
      <Separator />
      <BackupSection />
      <Separator />
      <OfflineSection />
      <Separator />
      <EngineSection />
    </div>
  )
}
