import { passStored } from '@1vest/portal/file-route'
import { PATHS } from '@1vest/portal/server'
import { NextResponse } from 'next/server'
import { partner } from '../../../lib/core'

export const dynamic = 'force-dynamic'

/**
 * A document of the adviser's clients or of the firm, as an attachment (D2 v213 PAR-visionneuse):
 * `core` checks the right and logs the read, the portal passes the file on, and the page it was
 * asked from stays. The viewer reads it with `?voir`, which answers a refusal by its status; a
 * download asked from a row lands on « introuvable » for a refusal, on « Réessayer » when `core`
 * or the store fails (5xx), never on a document not found.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const view = new URL(request.url).searchParams.has('voir')
  const file = await passStored(await partner.download(id))
  if (view || file.ok) return file
  if (file.status === 401) return NextResponse.redirect(new URL(PATHS.signIn, request.url), 303)
  if (file.status >= 500) {
    const retry = `/telecharger/${encodeURIComponent(id)}`
    return NextResponse.redirect(
      new URL(`/indisponible?reessayer=${encodeURIComponent(retry)}`, request.url),
      303,
    )
  }
  return NextResponse.redirect(new URL('/introuvable', request.url), 303)
}
