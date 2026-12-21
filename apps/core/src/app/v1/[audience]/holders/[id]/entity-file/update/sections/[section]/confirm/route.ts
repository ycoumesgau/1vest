import { database } from '../../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../../api/domain'
import { confirmEntityCard } from '../../../../../../../../../../domain/institutional/entity-update-service'

export const dynamic = 'force-dynamic'

/** INV-71 « C'est toujours exact »: a card of the update confirmed as it is. */
export const POST = route(async ({ params, writer }) =>
  answer(
    await confirmEntityCard(database(), writer(), params.id as string, params.section as string),
  ),
)
