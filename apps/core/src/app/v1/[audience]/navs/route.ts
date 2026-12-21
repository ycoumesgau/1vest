import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { addNav, withoutSource } from '../../../../domain/funds/service'

export const dynamic = 'force-dynamic'

/**
 * BO-62 « Enregistrer la valeur »: `{ shareClassId, date, value, sourceText?, sourceDocumentId? }`
 * (a text or a document of the fund, one at least),
 * the value an exact decimal as a string; 201, or 409 `nav_exists` for a day already valued.
 * Answers the NAV as BO-62's history lists it.
 */
export const POST = route(
  async ({ body, writer }) => answer(await addNav(database(), writer(), withoutSource(body)), 201),
  { body: true },
)
