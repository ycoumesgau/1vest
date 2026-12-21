import { database, fromPortal } from '../../../../../api/context'
import { answer, documentStorage, storageUnavailable } from '../../../../../api/domain'
import { body, notFound, type RouteContext } from '../../../../../api/handler'
import { prepareCapture } from '../../../../../domain/documents/capture'

export const dynamic = 'force-dynamic'
/** Open to an anonymous caller through the investor portal's server only (capture links ADR). */
export const anonymous = ['POST'] as const

/** `{ mimeType, sizeBytes, replaces? }`: a signed URL for the photo, under the investor’s day’s cap. */
export async function POST(request: Request, context: RouteContext) {
  if (!fromPortal(request)) return notFound()
  const storage = documentStorage()
  if (!storage) return storageUnavailable()
  const { token } = (await context.params) as { token?: string }
  const input = ((await body(request)) ?? {}) as Record<string, unknown>
  return answer(await prepareCapture(database(), storage, token ?? '', input), 201)
}
