import { database, fromPortal } from '../../../../../api/context'
import { json } from '../../../../../api/handler'
import { resetNotice } from '../../../../../domain/demo/countdown'

export const dynamic = 'force-dynamic'
/** A portal's server only (its key), with or without a mark: 404 otherwise. */
export const anonymous = ['GET'] as const

/**
 * What every open page of the three portals shows (D0 v159 `DemoReset`): a reset announced and
 * when it runs, or one just cancelled; the same for everyone, so the portal caches it a moment.
 */
export async function GET(request: Request) {
  if (!fromPortal(request)) return json(404, { error: 'not_found' })
  return json(200, { notice: await resetNotice(database(), new Date()) })
}
