import { database } from '../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../api/domain'
import type { Dropped } from '../../../../../../domain/remuneration/billing'
import { answerSpotCheckRequest } from '../../../../../../domain/remuneration/spot-check-answers'

export const dynamic = 'force-dynamic'

/** « Envoyer à 1vest » (D2 v194 9 c, v195 9 c bis): the firm answers a sampling request. */
export const POST = route(
  async ({ body, writer, params }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    const input = (body ?? {}) as { kind?: unknown; body?: unknown; document?: unknown }
    const document =
      typeof input.document === 'object' && input.document !== null
        ? (input.document as Dropped)
        : null
    return answer(
      await answerSpotCheckRequest(database(), writer(), storage, params.id as string, {
        kind: input.kind,
        body: input.body,
        document,
      }),
    )
  },
  { body: true },
)
