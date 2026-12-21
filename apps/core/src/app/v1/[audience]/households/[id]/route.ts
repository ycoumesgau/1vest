import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getHouseholdFile } from '../../../../../domain/households/file'

export const dynamic = 'force-dynamic'

/** PAR-21 « Fiche d'un foyer » (D2 v148): a household of the session's firm, for any adviser of it. */
export const GET = route(async ({ rights, params }) =>
  answer(await getHouseholdFile(database(), rights, params.id as string)),
)
