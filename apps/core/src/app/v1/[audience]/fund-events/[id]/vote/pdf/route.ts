import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { voteResultPdf } from '../../../../../../../domain/votes/result-pdf'

export const dynamic = 'force-dynamic'

/**
 * BO-82 « Résultat en PDF » (D3 v228 `BO-82-resultat-pdf`): a closed vote's result, `?locale=en`
 * for English; refused before the close.
 */
export const GET = route(async ({ rights, params, query }) => {
  const locale = query.get('locale') === 'en' ? 'en' : 'fr'
  const outcome = await voteResultPdf(database(), rights, { eventId: params.id as string }, locale)
  if (!outcome.ok) return answer(outcome)
  return new Response(Buffer.from(outcome.value.bytes), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${outcome.value.fileName}"`,
      'cache-control': 'private, no-store',
    },
  })
})
