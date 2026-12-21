import { database, fromPortal } from '../../../api/context'
import { json, notFound } from '../../../api/handler'
import { appLinks } from '../../../domain/account/app-links'

export const dynamic = 'force-dynamic'
/**
 * Open to an anonymous caller (auth ADR, the named list) but answering only a portal's server
 * (`PORTAL_KEY`): the investor portal's public `/application` sends a phone to its store before
 * any sign-in, and its app card offers that address. A 404 to anyone else, before the database
 * is read.
 */
export const anonymous = ['GET'] as const

/** `{ ios, android, linkedin, website }`: the store links and the builder's signature links as the CMS holds them, null where none. */
export async function GET(request: Request) {
  if (!fromPortal(request)) return notFound()
  return json(200, await appLinks(database()))
}
