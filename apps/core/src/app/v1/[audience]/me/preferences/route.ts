import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getPreferences, setPreferences } from '../../../../../domain/account/preferences'

export const dynamic = 'force-dynamic'

/** INV-103, PAR-80: `{ locale, appearance, detailedPortfolio }`, kept on the account. */
export const GET = route(async ({ writer }) => answer(await getPreferences(database(), writer())))

/** One or more of the three; answers them all. */
export const PATCH = route(
  async ({ body, writer }) => answer(await setPreferences(database(), writer(), body)),
  { body: true },
)
