import type { TFunction } from 'i18next'
import type { MasterChoice } from '@/components/shared/RecordDialog'
import type { ItemKind } from '@/lib/db/db'
import type { Links } from '@/lib/db/formulations'
import type { Masters } from './useMasters'

/** What the material or product form offers. An archived record is offered only where it is already chosen. */
export function masterChoices(masters: Masters | undefined, kind: ItemKind, chosen: Links | undefined, t: TFunction): MasterChoice[] {
  return (masters?.of(kind) ?? []).map((master) => ({
    id: master.id,
    name: master.name,
    records: masters!
      .recordsOf(master.id)
      .filter((r) => !r.archived || chosen?.[master.id] === r.id)
      .map((r) => {
        const name = `${r.code} ${r.name}`
        return { id: r.id, label: r.archived ? t('master.archivedChoice', { name }) : name }
      }),
  }))
}

export function linksOf(masters: Masters | undefined, kind: ItemKind, itemId: string): Links {
  return Object.fromEntries((masters?.of(kind) ?? []).map((m) => [m.id, masters!.chosen(itemId, m.id)?.id ?? null]))
}
