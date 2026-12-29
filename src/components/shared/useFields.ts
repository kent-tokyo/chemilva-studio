import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { useStudio } from '@/app/context'
import { databases, type FieldDef, type FieldTarget } from '@/lib/db/db'
import { labelOf, type CustomValues } from '@/lib/names'
import type { Column } from './DataTable'

export function useFields(target: FieldTarget): FieldDef[] {
  const { workspace, active } = useStudio()
  const fields = useLiveQuery(
    () => databases[workspace].fieldDefs.where('projectId').equals(active?.id ?? '').toArray(),
    [workspace, active?.id],
  )
  return useMemo(() => (fields ?? []).filter((f) => f.target === target).sort((a, b) => a.order - b.order), [fields, target])
}

/** A list column for each custom field. Call inside a memo that also depends on the language. */
export const fieldColumns = <T extends { custom?: CustomValues }>(fields: FieldDef[]): Column<T>[] =>
  fields.map((field) => ({
    id: field.id,
    label: labelOf(field.labels),
    value: (row: T) => row.custom?.[field.id] ?? '',
    className: 'whitespace-normal max-sm:hidden',
  }))
