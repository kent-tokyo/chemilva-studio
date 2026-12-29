import type { AssessedProduct, Assessment } from '@/lib/db/db'

export const filters = ['open', 'review', 'unjudged', 'done', 'all'] as const
export type Filter = (typeof filters)[number]

export const matches: Record<Filter, (p: AssessedProduct) => boolean> = {
  open: (p) => !p.done,
  review: (p) => p.status === 'review' && !p.done,
  unjudged: (p) => p.status === 'unjudged' && !p.done,
  done: (p) => p.done,
  all: () => true,
}

/** Counted per product, however many routes lead a change into it. Materials are not counted. */
export function countsOf(assessment: Assessment): Record<Filter, number> {
  const products = assessment.products.filter((p) => p.kind === 'product')
  return Object.fromEntries(filters.map((f) => [f, products.filter(matches[f]).length])) as Record<Filter, number>
}
