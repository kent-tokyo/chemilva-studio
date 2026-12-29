import { useEffect, useState } from 'react'
import { toCompositionInput } from '@/lib/composition/expansion'
import { expand, type ExpandOutcome } from '@/lib/engine/client'
import type { Formulations } from '@/features/items/useFormulations'

/** The engine's totals for each version, `undefined` while they are being asked. */
export function useTotals(revisionIds: string[], data: Formulations): Map<string, ExpandOutcome> | undefined {
  const casOf = new Map([...data.substances.values()].map((s) => [s.id, s.cas]))
  const inputs = revisionIds.flatMap((id) => {
    const revision = data.revisions.get(id)
    return revision ? [toCompositionInput(revision, data.revisions, casOf)] : []
  })
  const key = JSON.stringify(inputs)
  const [answer, setAnswer] = useState<{ key: string; totals: Map<string, ExpandOutcome> } | null>(null)

  useEffect(() => {
    let current = true
    const wanted = JSON.parse(key) as typeof inputs
    void Promise.all(
      wanted.map((input) =>
        expand(input)
          .catch((e: unknown): ExpandOutcome => ({ ok: false, message: String(e) }))
          .then((outcome) => [input.product, outcome] as const),
      ),
    ).then((entries) => {
      if (current) setAnswer({ key, totals: new Map(entries) })
    })
    return () => {
      current = false
    }
  }, [key])

  return answer?.key === key ? answer.totals : undefined
}
