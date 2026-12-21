import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getFirmDocuments } from '../../../../../domain/remuneration/firm-documents'

export const dynamic = 'force-dynamic'

/** PAR-51 « Documents du cabinet »: the firm head's (`?firm=` when the session has more than one firm). */
export const GET = route(async ({ rights, query }) =>
  answer(await getFirmDocuments(database(), rights, query.get('firm'))),
)
