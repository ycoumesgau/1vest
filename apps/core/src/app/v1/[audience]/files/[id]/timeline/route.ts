import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { timeline } from '../../../../../../domain/reads'

export const dynamic = 'force-dynamic'

/** An investor file's timeline, each event as its reader may see it (« Historique »). */
export const GET = route(async ({ rights, params }) =>
  answer(await timeline(database(), rights, { kind: 'investor_file', id: params.id as string })),
)
