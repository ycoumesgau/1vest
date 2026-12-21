import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { removeRunCap, setRunCap } from '../../../../../domain/redemptions/run'

export const dynamic = 'force-dynamic'

/** « Activer le plafond » `{ fundId, centralisationDate, reason }`, while the run prepares. */
export const PUT = route(
  async ({ body, writer }) =>
    answer(
      await setRunCap(database(), writer(), {
        fundId: body.fundId,
        centralisationDate: body.centralisationDate,
        reason: body.reason,
      }),
    ),
  { body: true },
)

/** The cap removed: `?fundId=&centralisationDate=`. */
export const DELETE = route(async ({ query, writer }) =>
  answer(
    await removeRunCap(database(), writer(), {
      fundId: query.get('fundId'),
      centralisationDate: query.get('centralisationDate'),
    }),
  ),
)
