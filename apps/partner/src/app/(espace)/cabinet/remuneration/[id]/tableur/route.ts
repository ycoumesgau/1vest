import { locale as localeOf } from '@1vest/portal/server'
import { partner } from '../../../../../../lib/core'
import { statementFile } from '../../../../../../lib/statement-file'

export const dynamic = 'force-dynamic'

/** PAR-53 « Tableur »: the statement's lines as CSV, in the reader's language. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const locale = await localeOf('partner')
  return statementFile(request, id, `/cabinet/remuneration/${encodeURIComponent(id)}/tableur`, () =>
    partner.statementSheet(id, locale),
  )
}
