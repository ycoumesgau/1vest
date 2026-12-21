import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { searchVehicle } from '../../../../../../../domain/institutional/vehicle-companies'

export const dynamic = 'force-dynamic'

/**
 * INV-60 « Une autre société »: the companies a name or a SIREN finds, the demo's first, each
 * with whether it may be chosen (#721 point 27).
 */
export const GET = route(async ({ params, query, writer }) =>
  answer(
    await searchVehicle(database(), writer(), params.id as string, query.get('q') ?? undefined),
  ),
)
