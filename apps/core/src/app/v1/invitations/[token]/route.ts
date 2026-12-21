import { authConfig, database } from '../../../../api/context'
import { json, type RouteContext } from '../../../../api/handler'
import { landing } from '../../../../domain/invitations/service'

export const dynamic = 'force-dynamic'
/** Methods of this route open to an anonymous caller (auth ADR: the institutional link). */
export const anonymous = ['GET'] as const

/**
 * INV-03's landing, before any account: who invites, to what, and whether the link still works.
 * The token is the only key; it opens no session and changes nothing.
 */
export async function GET(_request: Request, context: RouteContext) {
  const { token } = (await context.params) as { token?: string }
  const found = await landing(database(), authConfig(), token ?? '')
  return found.ok ? json(200, found.value) : json(404, { error: 'not_found' })
}
