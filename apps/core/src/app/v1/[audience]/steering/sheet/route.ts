import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { steeringSheet } from '../../../../../domain/reads/steering'

export const dynamic = 'force-dynamic'

/** BO-12 « Exporter la liste »: the orders behind the figures as CSV; `?locale=en` for English. */
export const GET = route(async ({ rights, query }) => {
  const outcome = await steeringSheet(
    database(),
    rights,
    {
      from: query.get('from'),
      to: query.get('to'),
      fundId: query.get('fundId'),
      channel: query.get('channel'),
    },
    query.get('locale') === 'en' ? 'en' : 'fr',
  )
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
