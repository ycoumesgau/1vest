import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getAttributionHistory } from '../../../../../domain/remuneration/attributions'

export const dynamic = 'force-dynamic'

/** BO-85 « Historique d'une détention »: `?holderId=&shareClassId=`. */
export const GET = route(async ({ rights, query }) =>
  answer(
    await getAttributionHistory(database(), rights, {
      holderId: query.get('holderId') ?? '',
      shareClassId: query.get('shareClassId') ?? '',
    }),
  ),
)
