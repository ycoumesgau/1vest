import { PATHS } from '@1vest/portal/server'
import { NextResponse } from 'next/server'
import { idOf, meetingPacks } from '../../../../../lib/meeting-pack'

export const dynamic = 'force-dynamic'

/**
 * PAR-71 « Exporter en PDF »: the pack as `core` prints it, read, for the adviser to download.
 * Signed out, the sign-in; a pack not read yet (409), the page, which says why; `core` down,
 * « Réessayer ».
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = idOf((await params).id)
  const to = (target: string) => NextResponse.redirect(new URL(target, request.url), 303)
  let answer: Response
  try {
    answer = await meetingPacks.pdf(id)
  } catch {
    answer = new Response(null, { status: 503 })
  }
  const path = `/rendez-vous/${id}/pdf`
  if (answer.status >= 500) return to(`/indisponible?reessayer=${encodeURIComponent(path)}`)
  if (answer.status === 401) return to(PATHS.signIn)
  if (answer.status === 409) return to(`/rendez-vous/${id}`)
  if (answer.status !== 200) return to('/introuvable')
  return new NextResponse(await answer.arrayBuffer(), {
    headers: {
      'content-type': answer.headers.get('content-type') ?? 'application/pdf',
      'content-disposition': answer.headers.get('content-disposition') ?? 'attachment',
      'cache-control': 'private, no-store',
    },
  })
}
