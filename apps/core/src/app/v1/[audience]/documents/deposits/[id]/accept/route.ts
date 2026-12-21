import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { acceptDepositFiles } from '../../../../../../../domain/documents/deposits'

export const dynamic = 'force-dynamic'

/**
 * « Accepter », « Accepter la sélection »: `{ files: [{ id, fields }] }`, each file's fields as
 * BO-70's « Publier » takes them. Answers `{ accepted, refused }`, each refused file with its
 * fields' codes.
 */
export const POST = route(
  async ({ body, writer, params }) =>
    answer(
      await acceptDepositFiles(database(), writer(), params.id as string, { files: body.files }),
    ),
  { body: true },
)
