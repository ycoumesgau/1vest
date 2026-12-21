import type { ReactNode } from 'react'
import { MeetingPacksBox } from '../../../../../../components/meeting-packs-box'
import { session } from '../../../../../../lib/session'

/**
 * PAR-21-foyer « Documents »: the household's meeting packs (D2 v164 `PAR-71-etats-suite` state 7)
 * above the tab, which stays as its workstream left it (PAR-21 is shared: additions only).
 */
export default async function HouseholdDocumentsLayout({
  params,
  children,
}: {
  params: Promise<{ id: string }>
  children: ReactNode
}) {
  const { id } = await params
  const { locale } = await session()
  return (
    <div className="iv-vstack">
      <MeetingPacksBox of={{ kind: 'household', id }} locale={locale} />
      {children}
    </div>
  )
}
