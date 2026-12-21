import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getFile } from '../../../../../domain/reads'

export const dynamic = 'force-dynamic'

/** An investor file (« Dossier ») with its sections, pieces and state, as its reader may see it. */
export const GET = route(async ({ rights, params }) =>
  answer(await getFile(database(), rights, params.id as string, process.env.DEMO_MAILBOX)),
)
