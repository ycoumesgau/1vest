import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { exportFirmHistory } from '../../../../../../../domain/reads/firm-history'

export const dynamic = 'force-dynamic'

/**
 * BO-51 « Historique » → « Exporter » (D3 v201 `BO-51-historique-etats`, 9): every line of the
 * firm since it opened, whatever the screen filters, in the tab's words, with the register's
 * numbers and hashes, the whole chain checked; written into the chain itself. `?locale=en` for
 * its English.
 */
export const GET = route(async ({ params, query, writer }) => {
  const locale = query.get('locale') === 'en' ? 'en' : 'fr'
  const outcome = await exportFirmHistory(database(), writer(), params.id as string, locale)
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
