import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { libraryAudience } from '../../../../../../domain/documents/library'

export const dynamic = 'force-dynamic'

/** « Qui verra ce document » for the fields as they stand (D3 v160): a read, by POST. */
export const POST = route(
  async ({ body, rights }) => answer(await libraryAudience(database(), rights, body)),
  { body: true },
)
