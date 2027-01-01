import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStudio } from '@/app/context'
import type { Language } from '@/i18n'
import { databases } from '@/lib/db/db'
import { listLaws } from '@/lib/engine/client'
import type { LabelMap } from '@/lib/engine/schema'
import { ownLists } from '@/lib/impact/own'

export function useLabel(labels: LabelMap) {
  const { i18n } = useTranslation()
  const language = i18n.language as Language
  return useCallback((code: string) => labels[code]?.[language] ?? code, [labels, language])
}

type State = { status: 'loading' | 'failed'; laws: string[]; labels: LabelMap } | { status: 'ready'; laws: string[]; labels: LabelMap }

const loading: State = { status: 'loading', laws: [], labels: {} }

/** The regulations that can be checked: bundled lists and the current project's imported ones. */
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
  const { workspace, active } = useStudio()
  const datasets = useLiveQuery(
    () => (active ? databases[workspace].regDatasets.where('projectId').equals(active.id).toArray() : []),
    [workspace, active?.id],
  )
  // Nothing is imported until the bundled lists are known, so an import never stands in for one.
  const own = useMemo(
    () => (state.status === 'ready' ? ownLists(datasets ?? [], state.laws) : undefined),
    [datasets, state],
  )
  const laws = useMemo(() => [...state.laws, ...(own?.laws ?? [])], [state.laws, own])
  return { ...state, laws, own, retry }
}
