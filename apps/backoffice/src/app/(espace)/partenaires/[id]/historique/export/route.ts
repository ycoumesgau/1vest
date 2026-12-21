import { locale as localeOf, PATHS } from '@1vest/portal/server'
import { NextResponse } from 'next/server'
import { firms } from '../../../../../../lib/core'

export const dynamic = 'force-dynamic'

const to = (request: Request, target: string) =>
  NextResponse.redirect(new URL(target, request.url), 303)

/**
 * BO-51 « Historique » → « Exporter » (D3 v201, state 9): every line of the firm since its
 * opening, whatever the tab's filters, with the register's hashes, as `core` writes the workbook, an entry of the register, in the
 * reader's language. Asked by `POST` alone, like BO-91's: no link, prefetch or other site may
 * write one. Signed out, the sign-in; any other refusal, or `core` down, the tab with
 * `?erreur=export`.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const url = new URL(request.url)
  const tab = `/partenaires/${encodeURIComponent(id)}/historique`
  const site = request.headers.get('sec-fetch-site')
  const origin = request.headers.get('origin')
  if ((site && site !== 'same-origin') || (origin && origin !== url.origin)) {
    return to(request, tab)
  }
  const query = { locale: await localeOf('backoffice') }
  let answer: Response
  try {
    answer = await firms.historyExport(id, query)
  } catch {
    answer = new Response(null, { status: 503 })
  }
  if (answer.status === 401) return to(request, PATHS.signIn)
  if (answer.status !== 200) {
    return to(request, `${tab}?erreur=export`)
  }
  return new NextResponse(await answer.arrayBuffer(), {
    headers: {
      'content-type': answer.headers.get('content-type') ?? 'application/octet-stream',
      'content-disposition': answer.headers.get('content-disposition') ?? 'attachment',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

/** Opened as a link: the tab, where « Exporter » is. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return to(request, `/partenaires/${encodeURIComponent(id)}/historique`)
}
