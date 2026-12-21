import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { previewRun } from '../../../../domain/redemptions/run'

export const dynamic = 'force-dynamic'

/** BO-83's step 2: `?fundId=&centralisationDate=`, the run as it stands, with its lines. */
export const GET = route(async ({ rights, query }) =>
  answer(
    await previewRun(
      database(),
      rights,
      query.get('fundId') ?? '',
      query.get('centralisationDate') ?? '',
    ),
  ),
)
