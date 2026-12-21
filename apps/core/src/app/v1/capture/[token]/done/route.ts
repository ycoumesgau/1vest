import { database, fromPortal } from '../../../../../api/context'
import { answer } from '../../../../../api/domain'
import { notFound, type RouteContext } from '../../../../../api/handler'
import { finishCapture } from '../../../../../domain/documents/capture'

export const dynamic = 'force-dynamic'
/** Open to an anonymous caller through the investor portal's server only (capture links ADR). */
export const anonymous = ['POST'] as const

/** « Terminer » (MPhoto): the link serves no more. */
export async function POST(request: Request, context: RouteContext) {
  if (!fromPortal(request)) return notFound()
  const { token } = (await context.params) as { token?: string }
  return answer(await finishCapture(database(), token ?? '', new Date()))
}
