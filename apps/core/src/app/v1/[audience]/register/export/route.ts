import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { exportRegister } from '../../../../../domain/register'

export const dynamic = 'force-dynamic'

/**
 * The export of the whole register (BO-91, foundations 8.5): a spreadsheet file, its last hash
 * kept by whoever downloads it. Written into the chain itself. `?locale=en` for its English.
 */
export const GET = route(async ({ query, writer }) => {
  const locale = query.get('locale') === 'en' ? 'en' : 'fr'
  const outcome = await exportRegister(database(), writer(), locale)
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
