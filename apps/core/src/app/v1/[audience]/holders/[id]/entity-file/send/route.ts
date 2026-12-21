import { database, invitationConfig } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { sendEntityFileToHolder } from '../../../../../../../domain/institutional/entity-file-adviser'

export const dynamic = 'force-dynamic'

/** A firm's company file, from the adviser's side (#1245): see `sendEntityFileToHolder`. */
export const POST = route(
  async ({ params, writer, body }) =>
    answer(
      await sendEntityFileToHolder(
        database(),
        writer(),
        invitationConfig(),
        params.id as string,
        body ?? {},
      ),
    ),
  { body: 'optional' },
)
