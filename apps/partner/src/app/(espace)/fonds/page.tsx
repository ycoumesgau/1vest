import { FundCatalogue } from '../../../components/fund-catalogue'
import { catalogueOf } from '../../../lib/catalogue'
import { partner } from '../../../lib/core'
import { say } from '../../../lib/format'
import { session } from '../../../lib/session'

/**
 * PAR-40 « Fonds » (D2 v137): 1vest's funds and the classes the firm's distribution agreement
 * opens to it. « Ouverts à la souscription » first; « Tous les fonds » adds the closed ones, those
 * the firm's clients hold first. Only what `core` publishes is shown.
 */
export default async function FundsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { me, locale } = await session()
  const query = await searchParams
  const funds = await partner.catalogue()
  const { open, closed } = catalogueOf(funds, locale)
  const firm = me.firms[0]?.name
  return (
    <div className="iv-vstack par-page par-funds">
      <div className="par-head par-funds__lead">
        <div className="iv-vstack par-head__text">
          <p className="iv-t-body iv-muted">
            {firm
              ? say('partner.funds.lead', locale, { firm })
              : say('partner.funds.lead.nofirm', locale)}
          </p>
        </div>
      </div>
      <FundCatalogue
        open={open}
        closed={closed}
        initial={query.vue === 'tous' ? 'all' : 'open'}
        locale={locale}
      />
    </div>
  )
}
