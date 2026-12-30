import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { statements } from '@/lib/engine/client'
import { hasBlank, statementCodes } from '@/lib/sds/statements'
import { Text } from './fields'

/** Inserts the engine's published wording of H and P codes; nothing is composed here. */
export function Statements(props: { language: 'ja' | 'en'; insert: (text: string) => void }) {
  const { t } = useTranslation()
  const [input, setInput] = useState('')
  const [notes, setNotes] = useState<string[]>([])

  const insert = async () => {
    const found = await statements(statementCodes(input), props.language).catch(() => null)
    if (!found) return setNotes([t('sds.statementsFailed')])
    const known = found.filter((f): f is { code: string; text: string } => f.text !== null)
    const unknown = found.filter((f) => f.text === null).map((f) => f.code)
    const blank = known.filter((f) => hasBlank(f.text)).map((f) => f.code)
    if (known.length > 0) props.insert(known.map((f) => `${f.code} ${f.text}`).join('\n'))
    setInput(unknown.join(' '))
    setNotes([
      ...(unknown.length ? [t('sds.statementsUnknown', { codes: unknown.join(', ') })] : []),
      ...(blank.length ? [t('sds.statementsBlank', { codes: blank.join(', ') })] : []),
    ])
  }

  return (
    <div className="grid gap-2 rounded-lg border p-3">
      <Text id="statement-codes" label={t('sds.statementCodes')} value={input} onChange={setInput} help={t('sds.statementSource')} />
      <Button variant="outline" size="sm" className="justify-self-start" disabled={!input.trim()} onClick={() => void insert()}>
        {t('sds.insertStatements')}
      </Button>
      <div role="status">
        {notes.map((note) => (
          <p key={note}>{note}</p>
        ))}
      </div>
    </div>
  )
}
