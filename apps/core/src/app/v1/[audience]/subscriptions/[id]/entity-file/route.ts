import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { fileOf } from '../../../../../../api/file-of'
import { getEntityFile } from '../../../../../../domain/institutional/entity-file'

export const dynamic = 'force-dynamic'

/** INV-61 « Dossier de l'entité »: the entity's file in five sections, its items and its team. */
export const GET = route(async ({ rights, params, path }) =>
  answer(await getEntityFile(database(), rights, fileOf({ params, path }))),
)
