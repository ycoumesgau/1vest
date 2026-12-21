import { passStored } from '@1vest/portal/file-route'
import { PATHS } from '@1vest/portal/server'
import { NextResponse } from 'next/server'
import { partner } from '../../../../../../../lib/core'

export const dynamic = 'force-dynamic'

/**
 * A client message's attachment (D2 v214 state 1), as an attachment (D2 v213 PAR-visionneuse):
 * `core` checks the right and logs the read, the portal passes the file on under its own name,
 * and the page stays. The viewer reads it with `?voir`, which answers a refusal by its status; a
 * download lands on « introuvable » for a refusal, on « Réessayer » when `core` or the store fails.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; message: string }> },
) {
  const { id, message } = await params
  const view = new URL(request.url).searchParams.has('voir')
  const answer = await partner.clientMessageAttachment(id, message)
  const file = await passStored({
    status: answer.status,
    body: {
      url: answer.body.url,
      mimeType: answer.body.mimeType,
      fileName: answer.body.name ?? null,
    },
  })
  if (view || file.ok) return file
  if (file.status === 401) return NextResponse.redirect(new URL(PATHS.signIn, request.url), 303)
  if (file.status >= 500) {
    const retry = `/clients/${encodeURIComponent(id)}/messages/piece/${encodeURIComponent(message)}`
    return NextResponse.redirect(
      new URL(`/indisponible?reessayer=${encodeURIComponent(retry)}`, request.url),
      303,
    )
  }
  return NextResponse.redirect(new URL('/introuvable', request.url), 303)
}
