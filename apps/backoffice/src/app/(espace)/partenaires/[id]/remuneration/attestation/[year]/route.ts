import { locale as localeOf, PATHS } from '@1vest/portal/server'
import { NextResponse } from 'next/server'
import { outcome, withParam } from '../../../../../../../lib/answers'
import { firms } from '../../../../../../../lib/core'

export const dynamic = 'force-dynamic'

/**
 * BO-51 « Ouvrir l’attestation 2025 »: a year’s version in force, in the reader’s language, as
 * the firm signed it (retrocession staff); `?version=1`, a version replaced (« Ouvrir la version
 * 1 »). Signed out, the sign-in; any other refusal, or `core` down, the
 * record with what failed (`?erreur=`).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; year: string }> },
) {
  const { id, year } = await params
  const locale = await localeOf('backoffice')
  const page = `/partenaires/${encodeURIComponent(id)}/remuneration`
  const to = (target: string) => NextResponse.redirect(new URL(target, request.url), 303)
  let answer: Response
  try {
    const version = new URL(request.url).searchParams.get('version')
    answer = await firms.attestationPdf(id, year, {
      locale,
      ...(version && /^\d{1,3}$/.test(version) ? { version } : {}),
    })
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
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}
