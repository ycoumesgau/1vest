import { database, fromPortal } from '../../../api/context'
import { json, notFound } from '../../../api/handler'
import { minimumAppVersion } from '../../../domain/account/app-version'

export const dynamic = 'force-dynamic'
/**
 * Open to an anonymous caller (auth ADR, the named list) but answering only a portal's server
 * (`PORTAL_KEY`): the investor portal tells an older shell to update before any sign-in. A 404 to
 * anyone else, before the database is read.
 */
export const anonymous = ['GET'] as const

/** `{ minimumVersion }`: the lowest version of the mobile shell accepted (investor PRD 11.2, 7). */
export async function GET(request: Request) {
  if (!fromPortal(request)) return notFound()
  return json(200, { minimumVersion: await minimumAppVersion(database()) })
}
