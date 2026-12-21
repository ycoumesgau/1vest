import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { screeningProvider } from '../../../../../../domain/files/live-screening'
import { resyncLink } from '../../../../../../domain/integrations/resync'

export const dynamic = 'force-dynamic'

/**
 * BO-93's « Resynchroniser » on the screening, the register or push: `core` asks the link now.
 * 200 `{ link, n, left? }`; 403 for anyone but an administrator or an unknown link; 429 `daily_cap`;
 * 503 `provider_unavailable` when the link still fails. Salesforce's is its own route.
 */
export const POST = route(async ({ writer, params }) => {
  const db = database()
  return answer(
    await resyncLink(db, writer(), params.link ?? '', {
      // The night's pass, run sooner: its queries count in the night's budget (`LIVE_NIGHTLY`),
      // never in the account's own, which the persona's visitors share with « Relancer ».
      provider: screeningProvider(db, null),
    }),
  )
})
