import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { signOutOthers } from '../../../../../../../domain/account/sessions'

export const dynamic = 'force-dynamic'

/** « Déconnecter les autres appareils »: `{ signedOut }`, the caller's session kept. */
export const POST = route(async ({ writer }) => answer(await signOutOthers(database(), writer())))
