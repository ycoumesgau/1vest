import { database } from '../../../../api/context'
import { audienceOf, json, notFound, withSession } from '../../../../api/handler'
import { appCardFor, appCardSettings } from '../../../../domain/account/app-card'

export const dynamic = 'force-dynamic'

/**
 * `{ reshowDays, installUrl }`: the mobile app card's BO-94 parameters (investor PRD 1.13 and
 * section 7, #603), read by the investor portal's server with the user's session; a 404 to another
 * audience, which shows no card.
 */
export const GET = withSession(async (_request, _rights, context) => {
  const settings = await appCardFor(await audienceOf(context), () => appCardSettings(database()))
  return settings ? json(200, settings) : notFound()
})
