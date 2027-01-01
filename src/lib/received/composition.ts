// Turns the engine's reading of an SDS composition section into the candidates the screen
// offers. Nothing is filled in: where the source leaves a value open, it stays empty.
import type { Extraction } from '@/lib/engine/schema'
import { percent } from './amount'
import type { FoundComponent } from './extract'
import { OCR_MARK } from './ocr'

type Component = Extraction['components'][number]

const BASIS = { volume_percent: 'volume_percent', mole_percent: 'mole_percent' } as const
/** Reasons that leave nothing for a person to decide beyond what the blank shows. */
const SETTLED = new Set(['cas_withheld', 'concentration_withheld', 'no_cas'])

function amount({ state, bounds }: Component['concentration']): { min: string; max: string } {
  if (state !== 'stated' || !bounds || bounds.unit === 'unstated') return { min: '', max: '' }
  const unit = bounds.unit === 'ppm' ? 'ppm' : '%'
  // One-sided: the range runs to the end of the scale, as the line-by-line reading does.
  const min = bounds.min === null ? '0' : percent(bounds.min, unit)
  const max = bounds.max === null ? '100' : percent(bounds.max, unit)
  return Number(max) > 100 || Number(min) > Number(max) ? { min: '', max: '' } : { min, max }
}

export function candidates(extraction: Extraction): FoundComponent[] {
  return extraction.components.map((c) => {
    const source = c.sources[0]
    const location = source?.location ?? ''
    const found = amount(c.concentration)
    const unit = c.concentration.bounds?.unit
    const basis = unit === 'volume_percent' || unit === 'mole_percent' ? BASIS[unit] : undefined
    const unread = c.concentration.state === 'stated' && !found.min
    return {
      name: c.name,
      cas: c.cas.value ?? '',
      ...found,
      location,
      written: c.concentration.written.slice(0, 200),
      // A recognised line may be misread, so it is never taken over in bulk.
      unsure: unread || location.endsWith(OCR_MARK) || c.reasons.some((r) => !SETTLED.has(r)),
      reasons: c.reasons,
      ...(basis && { basis }),
      ...(source && { line: source.index }),
    }
  })
}
