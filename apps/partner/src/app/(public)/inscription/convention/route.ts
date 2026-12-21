import { callCore, locale as localeOf } from '@1vest/portal/server'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * PAR-03 step 3 « Convention de distribution 1vest, modèle 2026 » (D2 v174
 * `PAR-03-convention-1`, `-3`): the model a firm reads before it signs, before any account
 * exists. `core` writes it for a portal's server only, from no data.
 */
export async function GET(request: Request) {
  const locale = await localeOf('partner')
  let answer: Response
  try {
    answer = await callCore('agreement-model', { query: { locale } })
  } catch {
    answer = new Response(null, { status: 503 })
  }
  // Signed out, the space's « Réessayer » page is out of reach: the sign-in says it.
  if (answer.status !== 200) {
    return NextResponse.redirect(new URL('/connexion?erreur=indisponible', request.url), 303)
  }
  return new NextResponse(await answer.arrayBuffer(), {
    headers: {
      'content-type': 'application/pdf',
      // Read in the viewer, saved by « Télécharger » (D2 v213): never a page of its own.
      'content-disposition': (answer.headers.get('content-disposition') ?? 'attachment').replace(
        /^\s*inline/i,
        'attachment',
      ),
      'cache-control': 'public, max-age=3600',
    },
  })
}
