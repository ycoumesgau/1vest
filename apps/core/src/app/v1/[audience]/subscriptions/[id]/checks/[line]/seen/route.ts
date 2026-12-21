import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { invalid } from '../../../../../../../../domain/outcome'
import { seeCheck } from '../../../../../../../../domain/subscriptions/checks'

export const dynamic = 'force-dynamic'

/** « Marquer comme vu » `{ comment? }` on a line to look at (BO-21). */
export const POST = route(
  async ({ body, params, writer }) => {
    const n = Number(params.line)
    if (!Number.isInteger(n) || n < 1 || n > 17) return answer(invalid({ line: 'unknown' }))
    if (body.comment !== undefined && body.comment !== null && typeof body.comment !== 'string') {
      return answer(invalid({ comment: 'invalid' }))
    }
    const comment = typeof body.comment === 'string' ? body.comment : null
    return answer(await seeCheck(database(), writer(), params.id as string, n, comment))
  },
  { body: true },
)
