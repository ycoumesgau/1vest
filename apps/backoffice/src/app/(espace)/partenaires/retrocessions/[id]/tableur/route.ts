import { locale as localeOf } from '@1vest/portal/server'
import { retro } from '../../../../../../lib/core'
import { statementFile } from '../file'

export const dynamic = 'force-dynamic'

/** BO-84 « Tableur »: the statement's lines as CSV, in the reader's language. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const locale = await localeOf('backoffice')
  return statementFile(request, id, () => retro.file(id, 'sheet', { locale }))
}
