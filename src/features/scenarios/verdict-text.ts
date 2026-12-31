import type { TFunction } from 'i18next'
import { ENGINE_RANGE_LIMIT, type Classification } from '@/lib/engine/schema'

/** One endpoint of the engine's classification in the UI language. */
export function verdictText(t: TFunction, { verdict, search }: Classification['outcomes'][number]) {
  if (verdict.state === 'classified') return t('compare.category', { category: verdict.category })
  if (verdict.state === 'not_classified') return t('compare.notClassified')
  const title = t('compare.undetermined')
  if (search?.limit_reached) {
    return `${title}: ${t('compare.reason_range_limit', { found: search.ranged_components, limit: ENGINE_RANGE_LIMIT })}`
  }
  const reason = `${title}: ${t(`compare.reason_${verdict.reason}`)}`
  if (verdict.reason !== 'straddles') return reason
  // The engine calls them at_lower and at_upper: the mildest and the most severe result in the ranges.
  const category = (value: string | null | undefined) =>
    value ? t('compare.category', { category: value }) : t('compare.notClassified')
  return `${reason} ${t('compare.span', { mildest: category(verdict.at_lower), severest: category(verdict.at_upper) })}`
}
