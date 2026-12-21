import { locale as localeOf } from '@1vest/portal/server'
import { retro } from '../../../../../../lib/core'
import { statementFile } from '../file'

export const dynamic = 'force-dynamic'

/**
 * BO-84 « PDF »: the statement, or with `?facture` the invoice 1vest writes in the firm's name,
 * in the reader's language.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const invoice = new URL(request.url).searchParams.has('facture')
  const locale = await localeOf('backoffice')
  return statementFile(request, id, () =>
    retro.file(id, 'pdf', { kind: invoice ? 'invoice' : 'statement', locale }),
  )
}
