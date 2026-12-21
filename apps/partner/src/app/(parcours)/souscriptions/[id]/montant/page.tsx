import { taxRegimeOf } from '@1vest/portal/tax'
import { formatNumber, ofName } from '@1vest/ui'
import { redirect } from 'next/navigation'
import { JourneyBanner } from '../../../../../components/journey-banner'
import { AmountForm } from '../../../../../components/journey-forms'
import { partner } from '../../../../../lib/core'
import { say } from '../../../../../lib/format'
import { journeySteps, unitsWithoutNav } from '../../../../../lib/journey'
import { classLine } from '../../../../../lib/lines'
import { orderOf } from '../../../../../lib/order'
import { session } from '../../../../../lib/session'
import { saveAmount } from '../../actions'

/** PAR-31 step 2 (D2 v115): amount, entry fees, payment method, tax; the summary beside. */
export default async function AmountStep({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { locale } = await session()
  const { sub, holder, file, name, female, index, funds, party } = await orderOf(id)
  if (!['draft', 'awaiting_investor', 'awaiting_adviser'].includes(sub.status)) {
    redirect(`/souscriptions/${id}`)
  }
  const cls = funds.flatMap((f) => f.shareClasses).find((c) => c.id === sub.shareClassId)
  const fund = funds.find((f) => f.id === sub.fundId)
  // The order's least and most amounts, said before the entry (#897, D2 v170, v186).
  const [limits, detail] = await Promise.all([
    partner.amountLimits(id),
    sub.fundId ? partner.fund(sub.fundId).catch(() => null) : null,
  ])
  // « Frais de gestion du fonds » and « Centralisation visée » (D2 v211 PAR-31-revue state 6): as
  // published, else the class's rule's fee; left out when neither says it.
  const published = detail?.shareClasses
    .find((c) => c.id === sub.shareClassId)
    ?.fees.find((f) => f.kind === 'management' && f.perYear && !f.example)
  const managementFeeBp =
    published?.rateBp ??
    (cls?.retrocessionRule?.unit === 'pct_of_fee' ? cls.retrocessionRule.feeBp : null)
  const method = (sub.answers.paymentMethod ?? sub.paymentMethod.method) as string | null
  return (
    <>
      <h1 className="iv-sr">
        {say('partner.journey.title', locale, { name, of: ofName(name, locale) })}
      </h1>
      <JourneyBanner
        holder={holder}
        file={file}
        party={party}
        referent={holder.referent?.name ?? null}
        locale={locale}
      />
      <AmountForm
        action={saveAmount}
        steps={journeySteps('amount', { id, female, draft: sub.status === 'draft' }, locale)}
        railTitle={say('partner.journey.title', locale, { name, of: ofName(name, locale) })}
        id={id}
        edit={sub.status === 'draft'}
        taxed={taxRegimeOf(fund)}
        initial={{
          amount: sub.amount === null ? '' : formatNumber(sub.amount / 100, locale, 0),
          fee: sub.entryFeeBp === null ? '' : formatNumber(sub.entryFeeBp / 100, locale, 2),
          method: method === 'transfer' ? 'transfer' : 'direct_debit',
          tax: sub.answers.taxToDiscuss === true,
        }}
        threshold={sub.paymentMethod.threshold}
        classLine={classLine(sub.fundId, sub.shareClassId, index, locale, true)}
        subscriber={say('partner.journey.subscriber.own', locale, { name })}
        cap={cls?.entryFeeCapBp ?? null}
        code={cls?.code ?? ''}
        // A minimum in units with no NAV to read it at: the order cannot be taken (#617, #656).
        unitsWithoutNav={unitsWithoutNav(cls)}
        limits={limits}
        fund={fund?.shortName ?? fund?.name ?? ''}
        female={female}
        // « Rétrocession » beside the entry fee (D2 PAR-31): the agreement's rate, and the rule.
        retro={
          cls?.retrocessionBp != null
            ? { bp: cls.retrocessionBp, rule: cls.retrocessionRule ?? null }
            : null
        }
        managementFeeBp={managementFeeBp}
        cutOff={detail?.dealing?.cutOff ?? null}
        locale={locale}
      />
    </>
  )
}
