import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { checkExtract } from '../../../../../../domain/files/registry-check'

export const dynamic = 'force-dynamic'

/**
 * « Aider le client » on a company's update (D2 v216 `PAR-26-kbis`): the extract's values as the
 * adviser corrected them, `{ legalName, registrationNumber, president }`, compared again with the
 * national register and the file, without reading the piece. Answers the note: `{ state, lines,
 * register, presidency }`, its lines in the board's order.
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await checkExtract(database(), writer(), params.id as string, {
        legalName: body.legalName,
        registrationNumber: body.registrationNumber,
        president: body.president,
      }),
    ),
  { body: true },
)
