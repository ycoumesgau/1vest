import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { invalid } from '../../../../../../domain/outcome'
import { getStaffStatement } from '../../../../../../domain/remuneration/backoffice'
import { statementPdf } from '../../../../../../domain/remuneration/service'

export const dynamic = 'force-dynamic'

/**
 * BO-84 « PDF » and « Facture du cabinet … Ouvrir » (the invoice 1vest drew up in the firm's
 * name): `?kind=statement|invoice`, `?locale=en` for its English. The retrocession staff only.
 */
export const GET = route(async ({ rights, params, query }) => {
  const kind = query.get('kind') ?? 'statement'
  if (kind !== 'statement' && kind !== 'invoice') return answer(invalid({ kind: 'unknown' }))
  const locale = query.get('locale') === 'en' ? 'en' : 'fr'
  const outcome = await statementPdf(
    database(),
    rights,
    params.id as string,
    kind,
    locale,
    getStaffStatement,
  )
  if (!outcome.ok) return answer(outcome)
  return new Response(Buffer.from(outcome.value.bytes), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${outcome.value.fileName}"`,
      'cache-control': 'private, no-store',
    },
  })
})
