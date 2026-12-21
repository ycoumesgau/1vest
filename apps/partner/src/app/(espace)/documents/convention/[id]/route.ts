import { locale as localeOf } from '@1vest/portal/server'
import { partner } from '../../../../../lib/core'
import { statementFile } from '../../../../../lib/statement-file'

export const dynamic = 'force-dynamic'

/**
 * PAR-51's download (D2 v174 `PAR-51-convention-1` to `-3`): a version of the firm's
 * distribution agreement as a PDF, in the reader's language. The firm's head only: an adviser
 * lands back on PAR-50, another refusal on « introuvable ».
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const locale = await localeOf('partner')
  return statementFile(
    request,
    id,
    `/documents/convention/${encodeURIComponent(id)}`,
    () => partner.agreementPdf(id, locale),
    '/documents',
  )
}
