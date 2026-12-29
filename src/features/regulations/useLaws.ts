import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Language } from '@/i18n'
import { listLaws } from '@/lib/engine/client'
import type { LabelMap } from '@/lib/engine/schema'

export function useLabel(labels: LabelMap) {
  const { i18n } = useTranslation()
  const language = i18n.language as Language
  return useCallback((code: string) => labels[code]?.[language] ?? code, [labels, language])
}

type State = { status: 'loading' | 'failed'; laws: string[]; labels: LabelMap } | { status: 'ready'; laws: string[]; labels: LabelMap }

const loading: State = { status: 'loading', laws: [], labels: {} }

/** The regulations that have a bundled list. */
export function useLaws() {
  const [state, setState] = useState<State>(loading)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    listLaws().then(
      (answer) => current && setState({ status: 'ready', ...answer }),
      () => current && setState({ status: 'failed', laws: [], labels: {} }),
    )
    return () => {
      current = false
    }
  }, [attempt])

  const retry = () => {
    setState(loading)
    setAttempt((n) => n + 1)
  }
  return { ...state, retry }
}
