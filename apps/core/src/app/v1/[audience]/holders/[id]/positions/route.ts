import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { listPositions } from '../../../../../../domain/reads/positions'

export const dynamic = 'force-dynamic'

/** INV-20, INV-21, PAR-25: the holder's positions, their figures, NAV history and operations. */
export const GET = route(async ({ rights, params }) =>
  answer(await listPositions(database(), rights, params.id as string)),
)
