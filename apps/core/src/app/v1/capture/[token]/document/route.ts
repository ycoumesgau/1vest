import { database, fromPortal } from '../../../../../api/context'
import {
  answer,
  documentStorage,
  later,
  paperEngine,
  storageUnavailable,
} from '../../../../../api/domain'
import { notFound, type RouteContext } from '../../../../../api/handler'
import { sendCapture } from '../../../../../domain/documents/capture'
import { readPieceOnUpload } from '../../../../../domain/files/piece-reading'
import { deliverAfterResponse } from '../../../../../email'

export const dynamic = 'force-dynamic'
/** Open to an anonymous caller through the investor portal's server only (capture links ADR). */
export const anonymous = ['POST'] as const

/**
 * A photo is in storage: `core` files it as the investor's, now (`{ replaces? }`: in place of one
 * this link sent, « Reprendre »). On an item, it is read like any piece dropped (BO-41).
 */
export async function POST(request: Request, context: RouteContext) {
  if (!fromPortal(request)) return notFound()
  const storage = documentStorage()
  if (!storage) return storageUnavailable()
  const { token } = (await context.params) as { token?: string }
  const body = (await request.json().catch(() => ({}))) as { replaces?: unknown }
  const sent = await sendCapture(
    database(),
    storage,
    token ?? '',
    { replaces: body?.replaces },
    new Date(),
    (w, requirementId, documentId) =>
      later(() =>
        readPieceOnUpload(
          database(),
          { ...w, now: new Date() },
          storage,
          paperEngine(),
          requirementId,
          documentId,
        ),
      ),
  )
  deliverAfterResponse()
  return answer(sent, 201)
}
