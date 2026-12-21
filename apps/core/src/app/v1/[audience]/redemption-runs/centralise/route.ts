import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { centraliseRun } from '../../../../../domain/redemptions/run'

export const dynamic = 'force-dynamic'

/** « Centraliser les demandes » `{ fundId, centralisationDate }`, from 5 pm on the day. */
export const POST = route(
  async ({ body, writer }) =>
    answer(
      await centraliseRun(database(), writer(), {
        fundId: body.fundId,
        centralisationDate: body.centralisationDate,
      }),
    ),
  { body: true },
)
