import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { statementSheet } from '../../../../../../../domain/remuneration/service'

export const dynamic = 'force-dynamic'

/** PAR-53 « Tableur »: the statement's lines as CSV; `?locale=en` for its English. */
export const GET = route(async ({ rights, params, query }) => {
  const locale = query.get('locale') === 'en' ? 'en' : 'fr'
  const outcome = await statementSheet(database(), rights, params.id as string, locale)
  if (!outcome.ok) return answer(outcome)
  return new Response(`﻿${outcome.value.csv}`, {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${outcome.value.fileName}"`,
      'cache-control': 'private, no-store',
    },
  })
})
