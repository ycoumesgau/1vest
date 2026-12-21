import { authConfig, database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { notFound } from '../../../../../../../api/handler'
import { changeRight, endRight } from '../../../../../../../domain/institutional/team'
import { confirmationOf, rightTo } from '../../../../../../../domain/institutional/team-input'

export const dynamic = 'force-dynamic'

/**
 * INV-72 and BO-34: a right of an LP's team changed (`change`, `{ to, code }`) or ended (`end`,
 * `{ code }`), confirmed by the team administrator's code, or by 1vest with `reason` and, when
 * it widens a right, `evidenceDocumentId`.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const how = confirmationOf(body)
    const id = params.id as string
    if (params.action === 'end') {
      return answer(await endRight(database(), writer(), id, how, authConfig().secret))
    }
    if (params.action !== 'change') return notFound()
    const to = rightTo(
      typeof body.to === 'object' && body.to !== null ? (body.to as Record<string, unknown>) : {},
    )
    return answer(await changeRight(database(), writer(), id, to, how, authConfig().secret))
  },
  { body: true },
)
