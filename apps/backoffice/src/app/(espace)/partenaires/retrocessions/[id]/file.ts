import { PATHS } from '@1vest/portal/server'
import { NextResponse } from 'next/server'
import { outcome, withParam } from '../../../../../lib/answers'

/**
 * A file of BO-84 (« PDF », « Tableur », 1vest's invoice in the firm's name), which `core`
 * writes for the retrocession staff only. Signed out, the sign-in; any other refusal, or `core`
 * down, the statement with what failed (`?erreur=`).
 */
export async function statementFile(
  request: Request,
  id: string,
  fetchFile: () => Promise<Response>,
) {
  const page = `/partenaires/retrocessions/${encodeURIComponent(id)}`
  const to = (target: string) => NextResponse.redirect(new URL(target, request.url), 303)
  let answer: Response
  try {
    answer = await fetchFile()
  } catch {
    answer = new Response(null, { status: 503 })
  }
  if (answer.status === 401) return to(PATHS.signIn)
  if (answer.status !== 200)
    return to(withParam(page, 'erreur', outcome(answer.status, {}) ?? 'failed'))
  return new NextResponse(await answer.arrayBuffer(), {
    headers: {
      'content-type': answer.headers.get('content-type') ?? 'application/octet-stream',
      // Always a download: the viewer reads the bytes itself, and « Télécharger » navigates here.
      'content-disposition': (answer.headers.get('content-disposition') ?? 'attachment').replace(
        /^\s*inline/i,
        'attachment',
      ),
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}
