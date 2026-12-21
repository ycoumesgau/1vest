import { locale as localeOf, PATHS } from '@1vest/portal/server'
import { NextResponse } from 'next/server'
import { outcome, withParam } from '../../../../../../lib/answers'
import { voteResultPdf } from '../../../../../../lib/vote-reads'

export const dynamic = 'force-dynamic'

/**
 * BO-82 « Résultat en PDF » (D3 v228 `BO-82-resultat-pdf`): the closed vote's result in the
 * reader's language, as `core` prints it. Signed out, the sign-in; any other refusal, or `core`
 * down, the assembly with what failed (`?erreur=`).
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const locale = await localeOf('backoffice')
  const page = `/operations/echeances/${encodeURIComponent(id)}`
  const to = (target: string) => NextResponse.redirect(new URL(target, request.url), 303)
  let answer: Response
  try {
    answer = await voteResultPdf(id, locale)
  } catch {
    answer = new Response(null, { status: 503 })
  }
  if (answer.status === 401) return to(PATHS.signIn)
  if (answer.status !== 200)
    return to(withParam(page, 'erreur', outcome(answer.status, {}) ?? 'failed'))
  return new NextResponse(await answer.arrayBuffer(), {
    headers: {
      'content-type': answer.headers.get('content-type') ?? 'application/pdf',
      'content-disposition': answer.headers.get('content-disposition') ?? 'attachment',
      'cache-control': 'private, no-store',
    },
  })
}
