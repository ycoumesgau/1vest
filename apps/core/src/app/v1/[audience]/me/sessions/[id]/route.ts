import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { signOutSession } from '../../../../../../domain/account/sessions'

export const dynamic = 'force-dynamic'

/** « Déconnecter » one open session of the account: 204; the caller's own is a sign-out. */
export const DELETE = route(async ({ params, writer }) => {
  const ended = await signOutSession(database(), writer(), params.id as string)
  return ended.ok ? new Response(null, { status: 204 }) : answer(ended)
})
