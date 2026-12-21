import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getEntityRecord } from '../../../../../../domain/institutional/entity-record'

export const dynamic = 'force-dynamic'

/** BO-33 « Fiche entité »: an LP entity as every staff role reads it, read only (404 elsewhere). */
export const GET = route(async ({ rights, params }) =>
  answer(await getEntityRecord(database(), rights, params.id as string)),
)
