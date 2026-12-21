import { ClientFileTab } from '../../../../../../components/client-tab/dossier'
import { HouseholdTab } from '../../../../../../components/household-tabs'
import { session } from '../../../../../../lib/session'

/** A household's tab (D2 v148 `PAR-21-foyer`): each subscriber's own, under its name. */
export default async function HouseholdFile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { locale } = await session()
  return (
    <HouseholdTab
      id={id}
      locale={locale}
      tab="dossier"
      render={(s, scope) => <ClientFileTab id={s.holderId} scope={scope} />}
    />
  )
}
