import { fromPortal } from '../../../api/context'
import { notFound } from '../../../api/handler'
import { agreementModelPdf } from '../../../domain/remuneration/firm-documents'

export const dynamic = 'force-dynamic'
/**
 * Open to an anonymous caller (auth ADR: the named list), but answering only a portal's server
 * (`PORTAL_KEY`), as the interface texts: PAR-03's registration runs before any account exists
 * and reads the model of the agreement at its step 3. A fixed document that reads no data; a 404
 * to anyone else.
 */
export const anonymous = ['GET'] as const

/** PAR-03 « Convention de distribution 1vest, modèle 2026 » (D2 v174), `?locale=en`. */
export async function GET(request: Request) {
  if (!fromPortal(request)) return notFound()
  const locale = new URL(request.url).searchParams.get('locale') === 'en' ? 'en' : 'fr'
  const { fileName, bytes } = await agreementModelPdf(locale)
  return new Response(Buffer.from(bytes), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${fileName}"`,
      'cache-control': 'public, max-age=3600',
    },
  })
}
