import { locale as localeOf, PATHS } from '@1vest/portal/server'
import { NextResponse } from 'next/server'
import { partner } from '../../../../../lib/core'

export const dynamic = 'force-dynamic'

/**
 * PAR-62 « Voir l'attestation », or with `?liste` « Voir » the joined list of households, with
 * `?version=` a version sent before (PAR-60 « Voir »), (D2 v148
 * `PAR-62-attestation`, `PAR-62-liste`), in the reader's language. Signed out, the sign-in; an
 * adviser, the journey's page, which says the attestation is the head's; `core` down, « Réessayer ».
 */
export async function GET(request: Request, { params }: { params: Promise<{ year: string }> }) {
  const { year } = await params
  const search = new URL(request.url).searchParams
  const list = search.has('liste')
  const raw = search.get('version')
  const version = raw && /^\d{1,3}$/.test(raw) ? Number(raw) : undefined
  const to = (target: string) => NextResponse.redirect(new URL(target, request.url), 303)
  if (!/^\d{4}$/.test(year)) return to('/introuvable')
  const locale = await localeOf('partner')
  let answer: Response
  try {
    answer = await partner.attestationPdf(Number(year), list ? 'list' : 'all', locale, version)
  } catch {
    answer = new Response(null, { status: 503 })
  }
  const path = `/attestation/${year}/pdf?${[list ? 'liste' : null, version ? `version=${version}` : null].filter(Boolean).join('&')}`
  if (answer.status >= 500) return to(`/indisponible?reessayer=${encodeURIComponent(path)}`)
  if (answer.status === 401) return to(PATHS.signIn)
  if (answer.status === 403) return to(`/attestation/${year}`)
  if (answer.status !== 200) return to('/introuvable')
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
