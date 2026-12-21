import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { json } from '../../../../../../api/handler'
import { exportOperations, listOperations } from '../../../../../../domain/reads/operations'

export const dynamic = 'force-dynamic'

/**
 * INV-23 « Opérations »: the holder's operations and open orders, most recent first, with
 * `fund`, `type`, `year`, `entity`, `cursor` and `limit`. `format=xlsx`, `csv` (an LP team's) or
 * `pdf` (a person's statement, D1 `DocOperations`) answers the file of every line the filters
 * keep, `locale=en` in English.
 */
export const GET = route(async ({ rights, params, query }) => {
  const holderId = params.id as string
  const filters = {
    fund: query.get('fund'),
    type: query.get('type'),
    year: query.get('year'),
    entity: query.get('entity'),
  }
  const format = query.get('format')
  if (format === null) {
    return answer(
      await listOperations(database(), rights, holderId, {
        ...filters,
        cursor: query.get('cursor'),
        limit: query.has('limit') ? Number(query.get('limit')) : null,
      }),
    )
  }
  if (format !== 'xlsx' && format !== 'csv' && format !== 'pdf') {
    return json(400, { error: 'invalid', fields: { format: 'invalid' } })
  }
  const locale = query.get('locale') === 'en' ? 'en' : 'fr'
  const outcome = await exportOperations(database(), rights, holderId, filters, format, locale)
  if (!outcome.ok) return answer(outcome)
  const { bytes, filename, type } = outcome.value
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      'content-type': type,
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'no-store',
    },
  })
})
