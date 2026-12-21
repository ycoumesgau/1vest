import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { getSteering } from '../../../../domain/reads/steering'

export const dynamic = 'force-dynamic'

/** BO-12 « Pilotage », back-office audience: `?from&to&fundId&channel`. */
export const GET = route(async ({ rights, query }) =>
  answer(
    await getSteering(database(), rights, {
      from: query.get('from'),
      to: query.get('to'),
      fundId: query.get('fundId'),
      channel: query.get('channel'),
    }),
  ),
)
