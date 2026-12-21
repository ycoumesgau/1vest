import { t } from '@1vest/i18n'
import { PageCrumb, PageTitle } from '@1vest/portal/client'
import { notFound } from 'next/navigation'
import { FundSheet } from '../../../../components/fund-sheet'
import { partner } from '../../../../lib/core'
import { session } from '../../../../lib/session'

/**
 * PAR-41 « Fiche fonds » (D2 v136): a fund as the adviser sells it. Its state, form and SFDR
 * article; « Nouvelle souscription » to PAR-31 with its first class chosen; the video and the
 * terms for the firm; the key figures of the class; the unit value through time; the risk
 * indicator and the regulatory documents; the sales kit; the fees; the risk factors. Only what
 * `core` publishes is shown (rule 9). A fund `core` does not show the firm is a 404.
 *
 * A fund closed to subscription (D2 v138, PAR-41-ferme) is the firm's book in it: « Ce fonds pour
 * votre cabinet » beside the video, four key facts, then the adviser's clients' positions beside
 * the risk indicator and the documents; no curve, kit, fees nor risk factors.
 *
 * A fund in liquidation, or liquidated, has its own page (D2 v139, `FundInLiquidation`,
 * `FundLiquidated`): the head, then where the liquidation stands.
 */
export default async function FundPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { locale } = await session()
  const fund = await partner.fund(id)
  if (!fund) notFound()
  return (
    <div className="iv-vstack par-page">
      <PageTitle title={fund.name} />
      <PageCrumb items={[{ label: t('portal.nav.partner.funds', locale), href: '/fonds' }]} />
      <FundSheet fund={fund} locale={locale} />
    </div>
  )
}
