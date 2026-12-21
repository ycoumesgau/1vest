import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import {
  getNotificationPreferences,
  getPartnerPreferences,
  setNotificationPreference,
  setPartnerPreference,
} from '../../../../../domain/account/preferences'
import {
  getStaffPreferences,
  setStaffPreference,
} from '../../../../../domain/account/staff-preferences'

export const dynamic = 'force-dynamic'

/**
 * INV-103 « Notifications »: one row per category, its e-mail and phone switches. For an adviser,
 * PAR-80's: one row per category, « Dans l'espace » and « Par e-mail », and the daily summary;
 * for a staff member, BO-10's five categories by the same two channels (D3 v238).
 */
export const GET = route(async ({ writer }) => {
  const w = writer()
  if (w.rights.audience === 'partner') return answer(await getPartnerPreferences(database(), w))
  if (w.rights.audience === 'backoffice') return answer(await getStaffPreferences(database(), w))
  return answer(await getNotificationPreferences(database(), w))
})

/**
 * `{ category, channel: 'email' | 'push', enabled }`: one switch; answers the whole table. For an
 * adviser, `channel` is `in_app` or `email`, or the body is `{ dailySummaryHour }` alone.
 */
export const PUT = route(
  async ({ body, writer }) => {
    const w = writer()
    if (w.rights.audience === 'partner') {
      return answer(await setPartnerPreference(database(), w, body))
    }
    if (w.rights.audience === 'backoffice') {
      return answer(await setStaffPreference(database(), w, body))
    }
    return answer(await setNotificationPreference(database(), w, body))
  },
  { body: true },
)
