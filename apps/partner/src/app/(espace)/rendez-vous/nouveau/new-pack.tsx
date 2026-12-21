import { JourneyDictation } from '@1vest/portal/server'
import { notFound } from 'next/navigation'
import { session } from '../../../../lib/session'
import { presentableFunds } from '../load'
import { PackScreen, type Target } from '../pack-screen'

/**
 * PAR-71 before the first assembly (D2 v164 `PAR-71-etats-suite`, state 1): opened from a
 * client's file or a household's, whom it is for already chosen and in the path. No design opens
 * a pack for no one: without a client or a household, there is no page.
 */
export async function NewPack({ target }: { target: Target | null }) {
  if (!target) notFound()
  const [{ locale }, funds] = await Promise.all([session(), presentableFunds()])
  return (
    <JourneyDictation audience="partner">
      <PackScreen target={target} funds={funds} pack={null} locale={locale} />
    </JourneyDictation>
  )
}
