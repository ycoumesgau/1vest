import { locale as localeOf } from '@1vest/portal/server'
import { partner } from '../../../../../../lib/core'
import { statementFile } from '../../../../../../lib/statement-file'

export const dynamic = 'force-dynamic'

/**
 * PAR-53 « PDF » and « Facture n° … »: the statement (D2 `PAR-53-releve`), or with `?facture`
 * the self-billed invoice (D2 `PAR-53-facture`), in the reader's language.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const invoice = new URL(request.url).searchParams.has('facture')
  const locale = await localeOf('partner')
  return statementFile(
    request,
    id,
    `/cabinet/remuneration/${encodeURIComponent(id)}/pdf${invoice ? '?facture' : ''}`,
    () => partner.statementPdf(id, invoice ? 'invoice' : 'statement', locale),
  )
}
