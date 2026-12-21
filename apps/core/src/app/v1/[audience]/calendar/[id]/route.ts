import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getCalendarEvent } from '../../../../../domain/events/calendar'

export const dynamic = 'force-dynamic'

/** INV-25 « Détail d'une échéance »: one fund event as one holder reads it (`?holderId=`). */
export const GET = route(async ({ rights, params, query }) =>
  answer(
    await getCalendarEvent(database(), rights, params.id as string, {
      holderId: query.get('holderId'),
    }),
  ),
)
