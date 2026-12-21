import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getOwnership } from '../../../../../../domain/files/ownership'

export const dynamic = 'force-dynamic'

/**
 * BO-42 « 1. Détention et contrôle » and « 2. Bénéficiaires effectifs » (#889): the entity's graph
 * and its beneficial owners, to compliance alone.
 */
export const GET = route(async ({ rights, params }) =>
  answer(await getOwnership(database(), rights, params.id as string, new Date())),
)
