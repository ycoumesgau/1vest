import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { listPacks } from '../../../../../../domain/meeting-packs/service'

export const dynamic = 'force-dynamic'

/** PAR-71: the packs prepared for a household of the adviser's firm, the latest first. */
export const GET = route(async ({ rights, params }) =>
  answer(await listPacks(database(), rights, { householdId: params.id as string })),
)
