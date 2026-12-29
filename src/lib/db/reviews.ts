import { engineVersion } from '@/lib/engine/client'
import type { ReviewKind } from '@/lib/trade/schema'
import { databases, newId, type Workspace } from './db'
import { tracked } from './saveState'

export async function saveTradeReview(
  workspace: Workspace,
  review: { projectId: string; kind: ReviewKind; title: string; input: unknown; output: unknown; memo: string },
) {
  const id = newId('trv', workspace)
  await tracked(() =>
    databases[workspace].tradeReviews.add({
      id,
      projectId: review.projectId,
      kind: review.kind,
      title: review.title,
      input: JSON.stringify(review.input),
      output: JSON.stringify(review.output),
      memo: review.memo,
      engineVersion,
      createdAt: new Date().toISOString(),
    }),
  )
  return id
}
