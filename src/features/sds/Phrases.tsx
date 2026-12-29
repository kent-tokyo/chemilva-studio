import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStudio } from '@/app/context'
import { Button } from '@/components/ui/button'
import { databases } from '@/lib/db/db'
import { addPhrase, removePhrase } from '@/lib/db/phrases'
import { Choice } from './fields'

/** Saved wording for this section in the document's language. */
export function Phrases(props: { section: number; language: string; text: string; insert: (text: string) => void }) {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const [chosen, setChosen] = useState('')
  const phrases = useLiveQuery(
    () =>
      databases[workspace].phrases
        .where('projectId')
        .equals(active?.id ?? '')
        .filter((p) => p.section === props.section && p.language === props.language)
        .sortBy('createdAt'),
    [workspace, active?.id, props.section, props.language],
  )
  if (!active || !phrases) return null
  const phrase = phrases.find((p) => p.id === chosen)
  return (
    <div className="grid gap-2 rounded-lg border p-3">
      {phrases.length > 0 && (
        <Choice
          id="sds-phrase"
          label={t('sds.phrases')}
          value={phrase?.id ?? ''}
          onChange={setChosen}
          options={phrases.map((p) => [p.id, p.text.length > 60 ? `${p.text.slice(0, 60)}…` : p.text])}
        />
      )}
      <div className="flex flex-wrap gap-2">
        {phrases.length > 0 && (
          <>
            <Button variant="outline" size="sm" disabled={!phrase} onClick={() => phrase && props.insert(phrase.text)}>
              {t('sds.insertPhrase')}
            </Button>
            <Button variant="ghost" size="sm" disabled={!phrase} onClick={() => phrase && void removePhrase(workspace, phrase.id)}>
              {t('sds.removePhrase')}
            </Button>
          </>
        )}
        <Button
          variant="outline"
          size="sm"
          disabled={!props.text.trim() || phrases.some((p) => p.text === props.text.trim())}
          onClick={() => void addPhrase(workspace, active.id, props.section, props.language, props.text.trim())}
        >
          {t('sds.savePhrase')}
        </Button>
      </div>
    </div>
  )
}
