import { database } from '../../../../../../../api/context'
import { answer, route, shown, str } from '../../../../../../../api/domain'
import { notFound } from '../../../../../../../api/handler'
import { screeningProvider } from '../../../../../../../domain/files/live-screening'
import { shownRequirement } from '../../../../../../../domain/files/requirements'
import { decideRequirement } from '../../../../../../../domain/files/service'

export const dynamic = 'force-dynamic'

const DECISIONS = ['accept', 'reject', 'waive'] as const

/**
 * Compliance or the middle office decides an item; a waiver only by compliance, with a reason. A
 * refusal takes one of D3 v123's eight reasons, the message to whoever provided the piece and an
 * internal comment (`docs/adr/2026-11-30-piece-refusal.md`).
 */
export const POST = route(
  async ({ body, params, rights, writer }) => {
    const decision = DECISIONS.find((d) => d === params.action)
    if (!decision) return notFound()
    const db = database()
    return answer(
      shown(
        await decideRequirement(
          db,
          writer(),
          params.id as string,
          decision,
          str(body, 'reason'),
          { message: str(body, 'message'), comment: str(body, 'comment') },
          // An entity's file this decision submits is screened as any submission (#721 28.11).
          screeningProvider(db, rights.userId),
        ),
        (item) => shownRequirement(rights, item),
      ),
    )
  },
  { body: true },
)
