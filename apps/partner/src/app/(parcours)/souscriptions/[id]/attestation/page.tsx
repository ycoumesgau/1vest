import { t } from '@1vest/i18n'
import { firmLine } from '@1vest/portal/server'
import { formatPercent, ofName } from '@1vest/ui'
import { redirect } from 'next/navigation'
import { AttestForm } from '../../../../../components/attest-form'
import { ChangeThread } from '../../../../../components/change-asked'
import { JourneyBanner } from '../../../../../components/journey-banner'
import { partner } from '../../../../../lib/core'
import { clock, day, money, say, sayMaybe } from '../../../../../lib/format'
import { journeySteps } from '../../../../../lib/journey'
import { changeAsked, classLine } from '../../../../../lib/lines'
import { orderOf } from '../../../../../lib/order'
import { session } from '../../../../../lib/session'
import { attestOrder, sendBack } from '../../actions'

/**
 * PAR-32 (D2 v116): the adviser attests the order's suitability, the statement uploaded first.
 * A change the client asked heads the step (state 5) and locks the attestation until answered.
 */
export default async function Attestation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { me, locale } = await session()
  const { sub, holder, file, name, female, index, party } = await orderOf(id)
  // The client's firm: an adviser's statement names the firm the order is made in.
  const firm = me.firms.find((f) => f.adviserFirmId === holder.adviserFirmId) ?? me.firms[0]
  if (!sub.actions.includes('attest')) redirect(`/souscriptions/${id}`)
  const change = changeAsked(sub.status, await partner.timeline(id))
  const fees = Math.round(((sub.amount ?? 0) * (sub.entryFeeBp ?? 0)) / 10_000)
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
  const f = female ? '.f' : ''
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
      <AttestForm
        action={attestOrder}
        sendBack={sendBack}
        steps={journeySteps(
          'attest',
          {
            id,
            female,
            clientDone: sub.status === 'awaiting_adviser',
            changedOn: change ? day(change.at, locale) : undefined,
          },
          locale,
        )}
        railTitle={say('partner.journey.title', locale, { name, of: ofName(name, locale) })}
        id={id}
        holderId={holder.id}
        name={name}
        female={female}
        canSendBack={sub.actions.includes('send_back')}
        notice={
          change && (
            <ChangeThread
              mode="attest"
              id={id}
              change={change}
              name={name}
              female={female}
              at={say('partner.track.thread.at', locale, {
                date: day(change.at, locale),
                time: clock(change.at, locale),
              })}
              sendBack={sendBack}
              locale={locale}
            />
          )
        }
        locked={
          change
            ? say('partner.change.locked', locale, {
                name: change.by ?? name,
                of: ofName(change.by ?? name, locale),
              })
            : undefined
        }
        today={today}
        order={[
          {
            label: t('partner.list.col.status', locale),
            value: sayMaybe(`status.partner.${sub.status}`, locale) ?? '',
          },
          {
            label: t(`partner.attest.order.client${f}` as 'partner.attest.order.client', locale),
            value: name,
          },
          {
            label: t('partner.journey.fund', locale),
            value: classLine(sub.fundId, sub.shareClassId, index, locale, true),
          },
          {
            label: t('partner.journey.amount', locale),
            value: sub.amount === null ? t('partner.dash', locale) : money(sub.amount, locale, 0),
          },
          {
            label: t('partner.journey.fee', locale),
            value:
              sub.entryFeeBp === null
                ? t('partner.dash', locale)
                : say('partner.attest.order.fee', locale, {
                    rate: formatPercent(sub.entryFeeBp / 100, { locale, decimals: 2 }),
                    amount: money(fees, locale, 0),
                  }),
          },
        ]}
        // #346: the firm's legal line, as the partner footer prints it (PAR-60's note).
        mentions={firmLine(firm, locale)}
        printed={[
          { label: t('partner.attest.printed.adviser', locale), value: me.user.displayName },
          { label: t('partner.attest.printed.firm', locale), value: firm?.name ?? '' },
          {
            label: t('partner.attest.printed.status', locale),
            // PAR-32 rule 2: from the firm's profile (PAR-60), the drawn text until it is given.
            value:
              firm?.legal?.regulatoryStatus ?? t('partner.attest.printed.status.value', locale),
          },
        ]}
        locale={locale}
      />
    </>
  )
}
