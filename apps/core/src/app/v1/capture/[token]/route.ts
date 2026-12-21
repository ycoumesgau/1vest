import { database, fromPortal } from '../../../../api/context'
import { json, notFound, type RouteContext } from '../../../../api/handler'
import { openCapture } from '../../../../domain/documents/capture'

export const dynamic = 'force-dynamic'
/**
 * Methods of this route open to an anonymous caller (capture links ADR): the phone's page of
 * MOB-06, through the investor portal's server only (`PORTAL_KEY`). The token is its only key;
 * it opens no session.
 */
export const anonymous = ['GET'] as const

/** The kind of document asked, nothing else of the file; the computer sees « Téléphone connecté ». */
export async function GET(request: Request, context: RouteContext) {
  if (!fromPortal(request)) return notFound()
  const { token } = (await context.params) as { token?: string }
  const opened = await openCapture(database(), token ?? '')
  return opened.ok ? json(200, opened.value) : notFound()
}
