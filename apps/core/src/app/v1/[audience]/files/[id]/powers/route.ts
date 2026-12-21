import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getPowers } from '../../../../../../domain/files/powers'

export const dynamic = 'force-dynamic'

/** BO-42 « 4. Pouvoirs » (#889 point 3): the entity's signature rule and powers, to compliance alone. */
export const GET = route(async ({ rights, params }) =>
  answer(await getPowers(database(), rights, params.id as string, new Date())),
)
