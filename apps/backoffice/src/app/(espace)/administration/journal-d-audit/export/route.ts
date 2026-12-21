import { locale as localeOf, PATHS } from '@1vest/portal/server'
import { NextResponse } from 'next/server'
import { registerExport } from '../../../../../lib/audit'

export const dynamic = 'force-dynamic'

const LOG = '/administration/journal-d-audit'
const to = (request: Request, target: string) =>
  NextResponse.redirect(new URL(target, request.url), 303)

/**
 * BO-91 « Exporter »: the register's workbook as `core` writes it (`register/export`, foundations
 * 8.5), its hashes in it, in the reader's language. Asked by `POST` alone: an export writes its
 * own entry in the register, which no link, prefetch or other site's image may do. Signed out,
 * the sign-in; any other refusal, or `core` down, the log with what failed (`?erreur=`).
 */
export async function POST(request: Request) {
  // Another site's form, a sibling domain's too, never starts one.
  const site = request.headers.get('sec-fetch-site')
  const origin = request.headers.get('origin')
  if ((site && site !== 'same-origin') || (origin && origin !== new URL(request.url).origin)) {
    return to(request, LOG)
  }
  let answer: Response
  try {
    answer = await registerExport(await localeOf('backoffice'))
  } catch {
    answer = new Response(null, { status: 503 })
  }
  if (answer.status === 401) return to(request, PATHS.signIn)
  if (answer.status !== 200) return to(request, `${LOG}?erreur=export`)
  return new NextResponse(await answer.arrayBuffer(), {
    headers: {
      'content-type': answer.headers.get('content-type') ?? 'application/octet-stream',
      'content-disposition': answer.headers.get('content-disposition') ?? 'attachment',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

/** Opened as a link: the log, where « Exporter » is. */
export function GET(request: Request) {
  return to(request, LOG)
}
