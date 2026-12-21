import { database } from '../../../../../../../api/context'
import { answer, route, str } from '../../../../../../../api/domain'
import { notFound } from '../../../../../../../api/handler'
import { decideHit } from '../../../../../../../domain/files/service'

export const dynamic = 'force-dynamic'

/** Compliance clears or confirms a possible match, with a reason (8.2). */
export const POST = route(
  async ({ body, params, writer }) => {
    const decision =
      params.action === 'clear' ? 'cleared' : params.action === 'confirm' ? 'confirmed' : null
    if (!decision) return notFound()
    return answer(
      await decideHit(
        database(),
        writer(),
        params.id as string,
        decision,
        str(body, 'reason') ?? '',
      ),
    )
  },
  { body: true },
)
