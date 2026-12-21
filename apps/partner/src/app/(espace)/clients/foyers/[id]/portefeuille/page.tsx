import { ClientPortfolioTab } from '../../../../../../components/client-tab/portefeuille'
import { HouseholdTab } from '../../../../../../components/household-tabs'
import { EndedRequestPanel } from '../../../../../../components/redemption-ended/panel'
import { session } from '../../../../../../lib/session'

/**
 * A household's tab (D2 v148 `PAR-21-foyer`): each subscriber's own, under its name; an ended
 * redemption request of one of them in its panel over it (`?rachat=…`, D2 v182).
 */
export default async function HouseholdPortfolio({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  const { locale } = await session()
  const rachat = (await searchParams).rachat
  return (
    <HouseholdTab
      id={id}
      locale={locale}
      tab="portefeuille"
      render={(s, scope) => <ClientPortfolioTab id={s.holderId} scope={scope} />}
      after={(holderIds) => (
        <EndedRequestPanel
          requestId={rachat}
          holderIds={holderIds}
          close={`/clients/foyers/${encodeURIComponent(id)}/portefeuille`}
        />
      )}
    />
  )
}
