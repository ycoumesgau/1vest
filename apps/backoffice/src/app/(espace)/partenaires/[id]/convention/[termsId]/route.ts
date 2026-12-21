import { locale as localeOf, PATHS } from '@1vest/portal/server'
import { NextResponse } from 'next/server'
import { outcome, withParam } from '../../../../../../lib/answers'
import { firms } from '../../../../../../lib/core'

export const dynamic = 'force-dynamic'

/**
 * BO-51 « PDF signé »: a version of the firm's agreement, in the reader's language, as `core`
 * prints it for BO-51's readers. Signed out, the sign-in; any other refusal, or `core` down, the
 * record with what failed (`?erreur=`).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; termsId: string }> },
) {
  const { id, termsId } = await params
  const locale = await localeOf('backoffice')
  const page = `/partenaires/${encodeURIComponent(id)}/convention`
  const to = (target: string) => NextResponse.redirect(new URL(target, request.url), 303)
  let answer: Response
  try {
    answer = await firms.pdf(id, termsId, { locale })
  } catch {
    answer = new Response(null, { status: 503 })
  }
  if (answer.status === 401) return to(PATHS.signIn)
  if (answer.status !== 200)
    return to(withParam(page, 'erreur', outcome(answer.status, {}) ?? 'failed'))
  return new NextResponse(await answer.arrayBuffer(), {
    headers: {
      'content-type': answer.headers.get('content-type') ?? 'application/pdf',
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
