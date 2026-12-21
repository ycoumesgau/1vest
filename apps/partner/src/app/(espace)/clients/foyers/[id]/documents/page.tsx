import { ClientDocumentsTab } from '../../../../../../components/client-tab/documents'
import { HouseholdTab } from '../../../../../../components/household-tabs'
import { session } from '../../../../../../lib/session'

/** A household's tab (D2 v148 `PAR-21-foyer`): each subscriber's own, under its name. */
export default async function HouseholdDocuments({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { locale } = await session()
  return (
    <HouseholdTab
      id={id}
      locale={locale}
      tab="documents"
      render={(s, scope) => <ClientDocumentsTab id={s.holderId} scope={scope} />}
    />
  )
}
