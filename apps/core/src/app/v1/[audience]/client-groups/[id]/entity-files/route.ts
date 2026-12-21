import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getEntityFiles } from '../../../../../../domain/institutional/entity-files'

export const dynamic = 'force-dynamic'

/** INV-71 « Entités »: where each entity's file stands, beside the group's read. */
export const GET = route(async ({ rights, params }) =>
  answer(await getEntityFiles(database(), rights, params.id as string)),
)
