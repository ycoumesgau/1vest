import { backTo, passStored } from '@1vest/portal/file-route'
import { PATHS } from '@1vest/portal/server'
import { NextResponse } from 'next/server'
import { document } from '../../../lib/core'

export const dynamic = 'force-dynamic'

/**
 * A piece, as an attachment under the name it was dropped with (D3 BO-41-visionneuse): `core`
 * checks the right and logs the read, the back office passes the file on and stores nothing. The
 * viewer reads it (`?voir`), which answers a refusal by its status (404; `core` or the store down,
 * 502). « Télécharger », a link marked `download` or a click for a tab save it, and the page
 * stays: a piece never opens in a tab of the browser. Such a download that fails never ends on a
 * blank error page: signed out, the sign-in; otherwise back to the page it was asked from.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const file = await passStored(await document(id))
  if (file.ok || new URL(request.url).searchParams.has('voir')) return file
  if (file.status === 401) return NextResponse.redirect(new URL(PATHS.signIn, request.url), 303)
  return NextResponse.redirect(new URL(backTo(request), request.url), 303)
}
