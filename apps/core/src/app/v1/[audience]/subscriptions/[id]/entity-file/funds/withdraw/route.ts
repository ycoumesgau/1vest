import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../api/file-of'
import { withdrawFundsPiece } from '../../../../../../../../domain/institutional/entity-funds'

export const dynamic = 'force-dynamic'

/** INV-66 « Retirer » the evidence or the RIB (`{ piece }`) while 1vest has not accepted it. */
export const POST = route(
  async ({ body, params, path, writer }) =>
    answer(
      await withdrawFundsPiece(
        database(),
        writer(),
        fileOf({ params, path }),
        typeof body.piece === 'string' ? body.piece : '',
      ),
    ),
  { body: true },
)
