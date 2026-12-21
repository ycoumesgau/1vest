import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { openEntityFile } from '../../../../../../../domain/institutional/entity-file-adviser'

export const dynamic = 'force-dynamic'

/** A firm's company file, from the adviser's side (#1245): see `openEntityFile`. */
export const POST = route(async ({ params, writer }) =>
  answer(await openEntityFile(database(), writer(), params.id as string)),
)
