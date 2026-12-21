import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { timeline } from '../../../../../../domain/reads'

export const dynamic = 'force-dynamic'

/** A subscription's timeline, each event as its reader may see it (« Historique »). */
export const GET = route(async ({ rights, params }) =>
  answer(await timeline(database(), rights, { kind: 'subscription', id: params.id as string })),
)
