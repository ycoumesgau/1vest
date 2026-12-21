import { PATHS } from '@1vest/portal/server'
import { NextResponse } from 'next/server'

/**
 * A file of PAR-53 (« Tableur », the statement's PDF, the invoice's) or PAR-51 (the agreement's
 * PDF), which `core` writes for the firm's head only. Signed out, the sign-in; an adviser who is not the head, the statement page
 * and its state 5; another refusal, « introuvable »; `core` down or unreachable, « Réessayer ».
 */
export async function statementFile(
  request: Request,
  id: string,
  path: string,
  fetchFile: () => Promise<Response>,
  /** Where an adviser who is not the head lands: the statement's page, or PAR-50 for PAR-51. */
  page = `/cabinet/remuneration/${encodeURIComponent(id)}`,
) {
  const to = (target: string) => NextResponse.redirect(new URL(target, request.url), 303)
  let answer: Response
  try {
    answer = await fetchFile()
  } catch {
    answer = new Response(null, { status: 503 })
  }
  if (answer.status >= 500) return to(`/indisponible?reessayer=${encodeURIComponent(path)}`)
  if (answer.status === 401) return to(PATHS.signIn)
  if (answer.status === 403) return to(page)
  if (answer.status !== 200) return to('/introuvable')
  return new NextResponse(await answer.arrayBuffer(), {
    headers: {
      'content-type': answer.headers.get('content-type') ?? 'application/octet-stream',
      // Always a download: the viewer reads the bytes itself, and « Télécharger » navigates here.
      'content-disposition': (answer.headers.get('content-disposition') ?? 'attachment').replace(
        /^\s*inline/i,
        'attachment',
      ),
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    },
  })
}
