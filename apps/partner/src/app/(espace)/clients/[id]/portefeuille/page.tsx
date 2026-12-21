import { notFound } from 'next/navigation'
import { ClientPortfolioTab } from '../../../../../components/client-tab/portefeuille'
import { EndedRequestPanel } from '../../../../../components/redemption-ended/panel'
import { clientRecord } from '../../../../../lib/client'

/**
 * PAR-25 (D2 v115): the client's figures, positions and latest operations, read only; an ended
 * redemption request's panel over them (`?rachat=…`, D2 v182 `PAR-21-rachat-fin`).
 */
export default async function ClientPortfolio({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  if (!(await clientRecord(id))) notFound()
  const query = await searchParams
  const detailed = query.vue === 'detaillee'
  const here = `/clients/${encodeURIComponent(id)}/portefeuille`
  return (
    <>
      <ClientPortfolioTab id={id} detailed={detailed} />
      <EndedRequestPanel
        requestId={query.rachat}
        holderIds={[id]}
        close={detailed ? `${here}?vue=detaillee` : here}
      />
    </>
  )
}
