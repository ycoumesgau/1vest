import { database } from '../../../../../api/context'
import { route } from '../../../../../api/domain'
import { json } from '../../../../../api/handler'
import { listSessions } from '../../../../../domain/account/sessions'

export const dynamic = 'force-dynamic'

/** INV-103, PAR-80 « Appareils connectés »: the account's open sessions, the caller's marked. */
export const GET = route(async ({ writer }) => json(200, await listSessions(database(), writer())))
