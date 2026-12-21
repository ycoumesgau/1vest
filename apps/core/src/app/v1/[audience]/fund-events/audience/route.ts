import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { eventAudience } from '../../../../../domain/events/reads'

export const dynamic = 'force-dynamic'

/** BO-82 « Qui verra l'échéance »: `?fundId=`, `?shareClassId=`, `?kind=`, nothing written. */
export const GET = route(async ({ rights, query }) =>
  answer(
    await eventAudience(database(), rights, {
      fundId: query.get('fundId') ?? '',
      shareClassId: query.get('shareClassId'),
      kind: query.get('kind') ?? '',
    }),
  ),
)
