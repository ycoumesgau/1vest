import { ClientSubscriptionsTab } from '../../../../../../components/client-tab/souscriptions'
import { HouseholdTab } from '../../../../../../components/household-tabs'
import { session } from '../../../../../../lib/session'

/** A household's tab (D2 v148 `PAR-21-foyer`): each subscriber's own, under its name. */
export default async function HouseholdSubscriptions({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const { locale } = await session()
  return (
    <HouseholdTab
      id={id}
      locale={locale}
      tab="souscriptions"
      render={(s, scope) => <ClientSubscriptionsTab id={s.holderId} scope={scope} />}
    />
  )
}
