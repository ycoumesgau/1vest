import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { invalid } from '../../../../../../../domain/outcome'
import { statementPdf } from '../../../../../../../domain/remuneration/service'

export const dynamic = 'force-dynamic'

/**
 * PAR-53 « Voir le relevé » and « Voir la facture »: `?kind=statement|invoice`, `?locale=en` for
 * its English. The firm head only, as the statement.
 */
export const GET = route(async ({ rights, params, query }) => {
  const kind = query.get('kind') ?? 'statement'
  if (kind !== 'statement' && kind !== 'invoice') return answer(invalid({ kind: 'unknown' }))
  const locale = query.get('locale') === 'en' ? 'en' : 'fr'
  const outcome = await statementPdf(database(), rights, params.id as string, kind, locale)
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
