import { PageCrumb, PageHead } from '@1vest/portal/client'
import { signingDevice } from '@1vest/portal/native/server'
import { redemptionCalls } from '@1vest/portal/redemptions/server'
import { PageColumns } from '@1vest/ui'
import { notFound, redirect } from 'next/navigation'
import { RedemptionForm } from '@/components/redemption'
import { RedemptionKnow } from '@/components/redemption-know'
import { RedemptionSide } from '@/components/redemption-side'
import { api, holderId } from '@/lib/core'
import { masked } from '@/lib/mask'
import { formOf, partOf } from '@/lib/positions'
import { datesText, navMoney, redemptionTexts } from '@/lib/redemption'
import { redemptionFaceId } from '@/lib/redemption-face-id'
import { sayer } from '@/lib/text'
import '../../rachats.css'

/**
 * INV-26 « Demande de rachat » (D1 v236 `Rachat`, `RachatMontant`, `RachatMontantEntier`): her
 * own request on the units she bought direct, everything or a part, in units or in euros when
 * the fund's rules give a rounding, confirmed with a code sent by e-mail (#563). Units her
 * adviser's firm advised are redeemed through her adviser (#262): INV-21 says so, and this page
 * leads back there. A position the session does not hold is a 404. In the app, when `core`
 * names a signing device for the session, with Face ID in the kit's sign sheet (D1 v256
 * `MRachatFaceId`, #641).
 */
export default async function RedemptionRequestPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const x = await sayer()
  const holder = await holderId()
  const book = holder ? await api.positions(holder) : null
  const p = book?.positions.find((position) => position.id === id)
  if (!holder || !p) notFound()
  const terms = await redemptionCalls('investor').terms(holder, p.shareClass.id)
  if (!terms) notFound()
  // Nothing she may ask herself on this class today: the position says why.
  if (!terms.open || !terms.nav || terms.availableScaled === 0)
    redirect(`/portefeuille/${encodeURIComponent(p.id)}`)
  const [fund, owner, phone] = await Promise.all([
    api.fund(p.fund.id),
    api.holder(holder),
    signingDevice(),
  ])
  const kind = [formOf(fund ?? null, x), partOf(p, x, fund), p.shareClass.isin]
    .filter(Boolean)
    .join(' · ')
  const written = datesText(terms.dates, x)
  const know = <RedemptionKnow x={x} recent={terms.recentUnits} capBp={terms.capBp} />
  const title = x.say('inv.rach.title')
  const email = owner?.person?.email
  const faceId = phone
    ? redemptionFaceId(
        x,
        owner?.person?.civility === 'Mme' ? 'f' : 'm',
        terms.dates,
        terms.account,
        [
          {
            label: x.say('inv.rach.prepared.fund'),
            value: x.say('inv.rach.prepared.fund.value', {
              fund: p.fund.name,
              code: p.shareClass.code,
            }),
          },
        ],
        email ? masked(email) : null,
      )
    : undefined
  return (
    <div className="inv-page inv-rach-main">
      <PageHead title={title} />
      <PageCrumb
        items={[
          { label: x.say('inv.ev.crumb.portfolio'), href: '/portefeuille' },
          { label: p.fund.name, href: `/portefeuille/${encodeURIComponent(p.id)}` },
        ]}
        current={title}
      />
      <div className="iv-hstack inv-rach-row">
        <span className="iv-t-subhead iv-muted">{kind}</span>
      </div>
      <PageColumns
        sideWidth="320px"
        stay
        main={
          <RedemptionForm
            terms={{
              holderId: holder,
              shareClassId: p.shareClass.id,
              unitDecimals: terms.shareClass.unitDecimals,
              rounding: terms.shareClass.rounding,
              availableScaled: terms.availableScaled,
              availableValue: terms.availableValue,
              heldScaled: terms.heldScaled,
              nav: terms.nav,
              cancelUntil: written.centralInline,
              navDate: x.day(terms.nav.date),
              navText: navMoney(terms.nav.value, p.currency, x),
            }}
            texts={redemptionTexts(x)}
            locale={x.l}
            know={know}
            faceId={faceId}
          />
        }
        side={
          <RedemptionSide
            x={x}
            heldScaled={terms.heldScaled}
            unitDecimals={terms.shareClass.unitDecimals}
            nav={terms.nav}
            value={terms.positionValue}
            currency={p.currency}
            dates={terms.dates}
            account={terms.account}
            status={null}
          />
        }
      />
      <p className="iv-t-caption iv-muted">{x.say('inv.risk')}</p>
    </div>
  )
}
