import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { updateFund, withoutSource } from '../../../../../domain/funds/service'
import { openRequestOn } from '../../../../../domain/introductions/reads'
import { ownHolder } from '../../../../../domain/introductions/service'
import { fundClients } from '../../../../../domain/reads/fund-clients'
import { getFund } from '../../../../../domain/reads/funds'
import { heldOf } from '../../../../../domain/subscriptions/held'

export const dynamic = 'force-dynamic'

/**
 * INV-51, PAR-41: one fund, the classes the session sees with their NAVs, its documents. For an
 * investor, `adviserRequest`: the session's open request « Être mis en relation » (#245), and
 * `subscribedInFund`: what her own holder subscribed in it, a class's maximum's basis. For an
 * adviser, `clients`: their own clients' positions in the fund (D2 v138).
 */
export const GET = route(async ({ rights, params }) => {
  const fund = await getFund(database(), rights, params.id as string)
  if (!fund.ok) return answer(fund)
  if (rights.audience === 'partner') {
    const clients = await fundClients(database(), rights, params.id as string)
    return answer({ ...fund, value: { ...fund.value, clients } })
  }
  if (rights.audience !== 'investor') return answer(fund)
  const adviserRequest = await openRequestOn(database(), rights, params.id as string)
  // What the person subscribed in the fund in all, issued or signed and not issued, the basis of
  // a class's maximum (#654); INV-31 says when it is reached (D1 v278, #1272). Null without a
  // holder of her own.
  const own = await ownHolder(database(), rights)
  const held = own ? await heldOf(database(), own.id, params.id as string, '') : null
  const subscribedInFund = held ? held.subscribedInFund + (held.pendingInFund ?? 0) : null
  return answer({ ...fund, value: { ...fund.value, adviserRequest, subscribedInFund } })
})

/**
 * BO-61 « Enregistrer les changements » on the fund: `fundType` (« Profil de liquidité »),
 * `isEltif` (« Régime »), `lockUpYears`, `withdrawalPeriodDays`, `taxOption`,
 * `dealingCalendar` (« Calendrier de centralisation »), `videoUrl` and `videoTitle` (« Présentation vidéo »; `videoUrl: null` removes it).
 * Answers the fund as `GET` reads it.
 */
export const PATCH = route(
  async ({ body, params, writer }) =>
    answer(await updateFund(database(), writer(), params.id as string, withoutSource(body))),
  { body: true },
)
