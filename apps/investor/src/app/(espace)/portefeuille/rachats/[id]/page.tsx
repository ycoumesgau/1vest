import { PageCrumb, PageHead } from '@1vest/portal/client'
import { signingDevice } from '@1vest/portal/native/server'
import { type Rounding, redemptionCalls } from '@1vest/portal/redemptions/server'
import { Badge, Icon, IlluHead, KeyValue, OwnerBadge, PageColumns, StatusTimeline } from '@1vest/ui'
import { notFound, redirect } from 'next/navigation'
import { CancelRedemption, ConfirmPrepared } from '@/components/redemption'
import { redemptionEnded } from '@/components/redemption-ended'
import { RedemptionKnow } from '@/components/redemption-know'
import { requestRows, sheetFigures } from '@/components/redemption-rows'
import { RedemptionSide } from '@/components/redemption-side'
import { api, holderId, holderRole } from '@/lib/core'
import { formOf, partOf } from '@/lib/positions'
import {
  adviserOf,
  againHref,
  confirmedBy,
  datesText,
  hasEnded,
  redemptionTexts,
  scaledText,
} from '@/lib/redemption'
import { redemptionFaceId } from '@/lib/redemption-face-id'
import { sayer } from '@/lib/text'
import { readerOf } from '@/lib/viewer'
import '../../rachats.css'

/**
 * INV-26, a request she or her adviser made (D1 v236 `RachatConfirmer`, `RachatRecue`,
 * `RachatAnnuler`): one her adviser prepared waits for her code; once received, its steps until
 * the NAV that follows the centralisation, and « Annuler ma demande » until 5 pm on that day.
 * Once ended (executed, in part, not executed, cancelled), the page says how (D1 v250
 * `RachatTermineeEtats`), as the end notification opens it. A request the session does not read
 * is a 404. In the app, the request waiting for her is confirmed with Face ID in the kit's sign
 * sheet, and its steps say how she confirmed it (D1 v256 #641).
 */
const OPEN = ['awaiting_confirmation', 'requested', 'centralised']

export default async function RedemptionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const x = await sayer()
  const r = await redemptionCalls('investor').detail(id)
  if (!r) notFound()
  const holder = await holderId()
  const [book, owner, fund] = await Promise.all([
    holder ? api.positions(holder) : null,
    holder ? api.holder(holder) : null,
    r.fund.id ? api.fund(r.fund.id) : null,
  ])
  const position = book?.positions.find((p) => p.shareClass.id === r.shareClass.id)
  const positionHref = position
    ? `/portefeuille/${encodeURIComponent(position.id)}`
    : '/portefeuille'
  // A request she never reads (a draft) has no page here.
  if (!hasEnded(r.status) && !OPEN.includes(r.status)) redirect(positionHref)

  const decimals = r.shareClass.unitDecimals
  const units = (scaled: number) => scaledText(scaled, decimals, x)
  const written = datesText(r.dates, x)
  const asked = r.estimate?.unitsScaled ?? r.unitsScaled ?? 0
  const adviser = adviserOf(owner)
  const adviserName = r.preparedBy?.name ?? adviser?.name ?? ''
  const title = x.say('inv.rach.title')
  const part = partOf({ shareClass: r.shareClass }, x, fund)
  const kind = [formOf(fund ?? null, x), part, r.shareClass.isin].filter(Boolean).join(' · ')

  // The class's terms: its cap for « À savoir avant de confirmer », its rounding for a request by
  // amount (D1 v251 `RachatRecueDirecte`); `core` rounds down where the class names none.
  const terms = holder
    ? await redemptionCalls('investor')
        .terms(holder, r.shareClass.id)
        .catch(() => null)
    : null
  const rounding: Rounding = terms?.shareClass.rounding ?? 'down'

  const side = (
    <RedemptionSide
      x={x}
      heldScaled={r.position.heldScaled}
      unitDecimals={decimals}
      nav={r.nav}
      value={r.position.value}
      currency={r.currency}
      dates={r.dates}
      account={r.account}
      status={r.status}
    />
  )
  const request = (heading: string, titleKey: 'inv.rach.prepared.title' | 'inv.rach.ask.title') => (
    <section className="iv-box inv-rach-box inv-rach-box--16 iv-confirm" aria-labelledby={heading}>
      <h2 className="iv-t-headline" id={heading}>
        {x.say(titleKey)}
      </h2>
      {r.status === 'awaiting_confirmation' && r.preparedBy && (
        <p className="iv-confirm__by">
          <Icon name="person" />
          <span>
            {x.say('inv.rach.prepared.by', {
              name: r.preparedBy.name,
              date: x.day(r.requestedAt),
            })}
          </span>
        </p>
      )}
      <KeyValue items={requestRows(r, x, units, rounding)} />
    </section>
  )

  const crumbs = [
    { label: x.say('inv.ev.crumb.portfolio'), href: '/portefeuille' },
    ...(position ? [{ label: r.fund.name, href: positionHref }] : []),
  ]
  const head = (
    <>
      <PageHead title={title} />
      <PageCrumb items={crumbs} current={title} />
    </>
  )

  if (hasEnded(r.status)) {
    // D1 v250 `RachatTermineeEtats`: the same page once the request has ended.
    const ended = redemptionEnded({
      r,
      x,
      units,
      capBp: terms?.capBp ?? null,
      againHref: againHref(position?.id ?? null, await holderRole()),
      now: new Date(),
    })
    return (
      <div className="inv-page inv-rach-main">
        {head}
        {ended.banner}
        <IlluHead state="resolved" title={ended.title}>
          {x.say('inv.rach.received.sub', {
            fund: r.fund.name,
            code: r.shareClass.code,
            reference: r.reference ?? '',
          })}
        </IlluHead>
        <PageColumns sideWidth="320px" stay main={ended.main} side={side} />
        <p className="iv-t-caption iv-muted">{x.say('inv.risk')}</p>
      </div>
    )
  }

  if (r.status === 'awaiting_confirmation') {
    // Confirmed by a signatory of the holder alone (`core`'s `redemption.request`, #897, D1 suite
    // v10 `PositionLecteur`): a reader is told who confirms, in its place.
    const reader = await readerOf(owner)
    // D1 v256 `MRachatConfirmerFaceId`: the sheet, when `core` names a signing device.
    const phone = holder ? await signingDevice() : null
    const faceId = phone
      ? redemptionFaceId(
          x,
          owner?.person?.civility === 'Mme' ? 'f' : 'm',
          r.dates,
          r.account,
          [
            ...(r.preparedBy
              ? [
                  {
                    label: x.say('inv.rach.app.by'),
                    value: x.say('inv.rach.app.by.value', {
                      name: r.preparedBy.name,
                      date: x.day(r.requestedAt),
                    }),
                  },
                ]
              : []),
            {
              label: x.say('inv.rach.prepared.fund'),
              value: x.say('inv.rach.prepared.fund.value', {
                fund: r.fund.name,
                code: r.shareClass.code,
              }),
            },
            ...sheetFigures(r, x, units),
          ],
          r.codeTo,
        )
      : undefined
    // « À savoir avant de confirmer » (D1 `RachatConfirmer`): the class's cap; a recent
    // subscription's tax advantage is said whatever the units, as drawn, since it may apply.
    return (
      <div className="inv-page inv-rach-main">
        {head}
        <div className="iv-hstack inv-rach-row">
          <span className="iv-t-subhead iv-muted">{kind}</span>
          <Badge tone="warning">{x.say('inv.rach.badge.confirm')}</Badge>
        </div>
        <PageColumns
          sideWidth="320px"
          stay
          main={
            <>
              {request('h-dem', 'inv.rach.prepared.title')}
              <RedemptionKnow x={x} recent capBp={terms?.capBp ?? null} />
              {reader && (
                <p className="iv-t-footnote iv-muted inv-pos-viewer">
                  <Icon name="visibility" size="sm" /> {x.say(reader.key, { name: reader.name })}
                </p>
              )}
              {holder && !reader && (
                <ConfirmPrepared
                  requestId={r.id}
                  holderId={holder}
                  texts={redemptionTexts(x)}
                  locale={x.l}
                  deadline={x.say('inv.rach.prepared.deadline', {
                    date: written.centralInline,
                    last: written.lastInline,
                    short: written.centralShort,
                  })}
                  writeHref={adviser?.writeHref ?? '/profil/conseiller'}
                  adviser={adviserName}
                  mask={r.codeTo ?? ''}
                  faceId={faceId}
                />
              )}
            </>
          }
          side={side}
        />
        <p className="iv-t-caption iv-muted">{x.say('inv.risk')}</p>
      </div>
    )
  }

  // Received, then centralised and waiting for the NAV that follows (D1 `RachatRecue`).
  const confirmedAt = r.confirmedAt ?? r.requestedAt
  // « …, avec Face ID. » once confirmed with it (D1 v256), Android's words from an Android phone.
  const face = confirmedBy(r.confirmedWith)
  const receivedMeta =
    (r.preparedBy
      ? x.say(`inv.rach.step.received.prepared${face}` as 'inv.rach.step.received.prepared', {
          name: r.preparedBy.name,
          prepared: x.day(r.requestedAt),
          confirmed: x.day(confirmedAt),
          time: x.hour(confirmedAt),
        })
      : x.say(`inv.rach.step.received.own${face}` as 'inv.rach.step.received.own', {
          confirmed: x.day(confirmedAt),
          time: x.hour(confirmedAt),
        })) +
    (r.status === 'requested'
      ? x.say('inv.rach.step.received.next', { date: written.centralInline })
      : '')
  const centralised = r.status === 'centralised'
  return (
    <div className="inv-page inv-rach-main">
      {head}
      <IlluHead state="progress" title={x.say('inv.rach.received.title')}>
        {x.say('inv.rach.received.sub', {
          fund: r.fund.name,
          code: r.shareClass.code,
          reference: r.reference ?? '',
        })}
      </IlluHead>
      <PageColumns
        sideWidth="320px"
        stay
        main={
          <>
            <StatusTimeline
              title={x.say('inv.rach.steps.title')}
              locale={x.l}
              steps={[
                {
                  id: 'received',
                  state: centralised ? 'done' : 'current',
                  label: x.say('inv.rach.step.received'),
                  meta: receivedMeta,
                  extra: centralised ? undefined : <OwnerBadge owner="none" locale={x.l} />,
                },
                {
                  id: 'nav',
                  state: centralised ? 'current' : 'todo',
                  label: x.say('inv.rach.step.nav'),
                  meta: x.say('inv.rach.step.nav.meta'),
                  extra: centralised ? <OwnerBadge owner="none" locale={x.l} /> : undefined,
                },
                {
                  id: 'executed',
                  state: 'todo',
                  label: x.say('inv.rach.step.executed'),
                  meta: x.say('inv.rach.step.executed.meta'),
                },
              ]}
            />
            {request('h-dem', 'inv.rach.ask.title')}
            {r.cancellable && (
              <CancelRedemption
                requestId={r.id}
                texts={redemptionTexts(x)}
                locale={x.l}
                until={x.say('inv.rach.cancel.until', { date: written.centralInline })}
                body={
                  r.preparedBy
                    ? x.say('inv.rach.cancel.body.prepared', {
                        units: units(asked),
                        name: r.preparedBy.name,
                      })
                    : x.say('inv.rach.cancel.body.own', { units: units(asked) })
                }
                positionHref={positionHref}
              />
            )}
          </>
        }
        side={side}
      />
      <p className="iv-t-caption iv-muted">{x.say('inv.risk')}</p>
    </div>
  )
}
