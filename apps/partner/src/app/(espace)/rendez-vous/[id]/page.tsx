import { JourneyDictation } from '@1vest/portal/server'
import { notFound } from 'next/navigation'
import { meetingPacks } from '../../../../lib/meeting-pack'
import { session } from '../../../../lib/session'
import { clientTarget, householdTarget, presentableFunds } from '../load'
import { PackScreen } from '../pack-screen'

export const dynamic = 'force-dynamic'

/**
 * PAR-71 « Dossier de rendez-vous » (D2 v153, v163, v164): a pack prepared for a client or a
 * household, as it was left; while it assembles, the page reads it again until it is done.
 */
export default async function PackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { locale } = await session()
  const pack = await meetingPacks.get(id)
  if (!pack) notFound()
  const [target, funds] = await Promise.all([
    pack.for.kind === 'client' ? clientTarget(pack.for.id) : householdTarget(pack.for.id),
    presentableFunds(),
  ])
  // A fund the pack presents that is no longer open stays listed, ticked, as the pack holds it.
  const listed = [
    ...funds,
    ...pack.funds
      .filter((f) => !funds.some((o) => o.shareClassId === f.shareClassId))
      .map((f) => ({ shareClassId: f.shareClassId, name: f.fund, shortName: f.shortName })),
  ]
  return (
    <JourneyDictation audience="partner">
      <PackScreen
        target={
          target ?? {
            kind: pack.for.kind,
            id: pack.for.id,
            name: pack.for.name,
            href:
              pack.for.kind === 'client'
                ? `/clients/${pack.for.id}`
                : `/clients/foyers/${pack.for.id}`,
            female: false,
          }
        }
        funds={listed}
        pack={pack}
        locale={locale}
      />
    </JourneyDictation>
  )
}
