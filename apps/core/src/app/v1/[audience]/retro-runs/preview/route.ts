import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { previewRun } from '../../../../../domain/remuneration/run'

export const dynamic = 'force-dynamic'

/** BO-84 « Aperçu »: `?start=&end=` (a calendar quarter) and `?fundIds=a,b`, nothing written. */
export const GET = route(async ({ rights, query }) =>
  answer(
    await previewRun(database(), rights, {
      start: query.get('start') ?? '',
      end: query.get('end') ?? '',
      fundIds: query.get('fundIds') ?? '',
    }),
  ),
)
