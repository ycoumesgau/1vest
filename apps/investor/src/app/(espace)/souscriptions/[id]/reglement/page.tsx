import { signingDevice } from '@1vest/portal/native/server'
import {
  AdviserCard,
  groupIban,
  IllustrationSlot,
  OwnerBadge,
  PageColumns,
  StatusBanner,
  StatusTimeline,
  type TimelineStep,
} from '@1vest/ui'
import NextLink from 'next/link'
import { redirect } from 'next/navigation'
import { PaymentPanel } from '@/components/payment-panel'
import { api, type Payment } from '@/lib/core'
import { longDay } from '@/lib/dealing'
import { plannedDebitDay } from '@/lib/debit-day'
import { BANK_CARD, settlementSwitchFor } from '@/lib/debit-offer'
import { askChallenge } from '@/lib/face-id-actions'
import { payByDebitWithFaceId } from '@/lib/face-id-acts'
import { masked, shortIban } from '@/lib/mask'
import { loadOrder } from '@/lib/order'
import { totalOf, unbroken } from '@/lib/orders'
import { beneficiaryOf, currentPayment, payCardOf } from '@/lib/payment'
import { sayer, type Texts } from '@/lib/text'
import { payByDebit, payByTransfer, requestMandateCode } from '../actions'

/**
 * INV-57 « Règlement » (D1 `Reglement`, `ReglementPrelevement`, `ReglementPartiel`, and the
 * Dialogs of a change of method): the payment the client acts on, what it settles, how it is
 * followed. An order with no payment yet has nothing here: back to its tracking.
 */
export default async function Settlement({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ rib?: string }>
}) {
  const { id } = await params
  const { rib } = await searchParams
  const x = await sayer()
  const { sub, fund, shareClass, owner, prepared, timeline } = await loadOrder(id)
  const holder = sub.holderId ?? owner?.id ?? null
  // Face ID is offered only when `core` names a signing device for the caller (ADR face-id-proof).
  const [payments, file, phone] = await Promise.all([
    api.payments(id),
    holder ? api.file(holder) : null,
    signingDevice(),
  ])
  const holderName = owner?.person ? `${owner.person.firstNames} ${owner.person.lastName}` : ''
  const card = payCardOf(sub, payments, fund, holderName, x, true, timeline)
  const pay = currentPayment(payments)
  if (!card || !pay) redirect(`/souscriptions/${id}`)

  const debit = pay.method === 'direct_debit'
  const expected = pay.status === 'expected'
  const { amount, fee, total } = totalOf(sub)
  const money = (cents: number) => x.money(cents, sub.currency)
  const partial = card.label === 'remaining'
  const method = sub.paymentMethod
  // D1 suite v10 `ReglementPrelevementEtats` (#897): an account to add or still in review keeps
  // « Régler par prélèvement » in place, inactive, with why, before any code is asked; no change
  // of method to whom does not sign for the holder.
  const { to: switchTo, off } = await settlementSwitchFor({
    expected,
    debit,
    partial,
    total,
    method,
  })
  const switchOff = !off ? undefined : off.kind === 'review' ? (
    x.say('inv.reg.todebit.off.review', { date: x.day(off.since) })
  ) : off.kind === 'update' ? (
    x.say('inv.reg.todebit.off.update')
  ) : (
    <>
      {x.say('inv.reg.todebit.off.none')}{' '}
      <NextLink className="iv-link" href={BANK_CARD}>
        {x.say('inv.reg.todebit.off.add')}
      </NextLink>
    </>
  )

  const email = file?.blocks.find((b) => b.kind === 'contact')?.data.email as string | undefined
  const iban = file?.blocks.find((b) => b.kind === 'bank_details')?.data.iban as string | undefined

  // « validée » only once the order is approved; before, the money can already be on its way.
  const checking = sub.status === 'under_review' || sub.status === 'info_requested'
  const title =
    pay.status === 'received' || pay.status === 'matched'
      ? x.say('inv.reg.title.received')
      : checking
        ? x.say(debit ? 'inv.reg.title.debit.review' : 'inv.reg.title.transfer.review')
        : debit
          ? pay.plannedOn
            ? x.say('inv.reg.title.debit', { date: x.day(pay.plannedOn) })
            : x.say('inv.reg.title.debit.later')
          : x.say('inv.reg.title.transfer')
  const line = [
    fund?.name,
    shareClass ? lowerFirst(x.say('inv.order.class', { code: shareClass.code })) : null,
    x.say('inv.track.reference', { reference: unbroken(sub.reference) }),
  ]
    .filter(Boolean)
    .join(' · ')

  const signedOn = sub.signedAt ? x.day(sub.signedAt) : ''
  const what = [
    prepared
      ? x.say('inv.reg.what.advised', { name: prepared.name, date: signedOn })
      : x.say('inv.reg.what.signed', { date: signedOn }),
    debit && method.mandate
      ? x.say('inv.reg.what.mandate', { date: x.day(method.mandate.signedAt) })
      : null,
  ]
    .filter(Boolean)
    .join(' ')

  // The mandate's sheet in the app (D1 v239 `MReglementMandatFaceId`, #455).
  const g = owner?.person?.civility === 'Mme' ? 'f' : 'm'
  const creditor = { label: x.say('inv.reg.todebit.creditor'), value: beneficiaryOf(fund) }
  const creditorId = {
    label: x.say('inv.sign.mandate.creditorId'),
    value: x.say('inv.sign.mandate.creditorId.value'),
  }
  const faceId = {
    challenge: askChallenge.bind(null, { purpose: 'mandate', subscriptionId: id }),
    sign: payByDebitWithFaceId.bind(null, id),
    texts: {
      title: x.say('inv.reg.code.title'),
      rows: [
        creditor,
        creditorId,
        ...(iban
          ? [
              {
                label: x.say('inv.reg.todebit.account'),
                value: x.say('inv.faceid.mandate.account.value', { iban: shortIban(iban) }),
              },
            ]
          : []),
        {
          label: x.say('inv.reg.todebit.amount'),
          value: x.say('inv.faceid.mandate.amount.value', {
            amount: money(pay.expectedAmount || total),
            day: longDay(plannedDebitDay(new Date()), x, false),
          }),
        },
      ],
      note: x.say('inv.faceid.mandate.only'),
      failed: {
        faceid: x.say(g === 'f' ? 'inv.faceid.failed.f' : 'inv.faceid.failed.m'),
        android: x.say('inv.faceid.failed.android'),
      },
      doneTitle: x.say('inv.reg.todebit.mandate'),
      done: {
        faceid: x.say('inv.faceid.mandate.done', { date: '{{date}}', time: '{{time}}' }),
        android: x.say('inv.faceid.mandate.done.android', { date: '{{date}}', time: '{{time}}' }),
      },
      reference: x.say('inv.faceid.mandate.reference'),
      ...(iban
        ? {
            account: {
              label: x.say('inv.reg.todebit.account'),
              value: x.say('inv.faceid.mandate.account.done', { iban: shortIban(iban) }),
            },
          }
        : {}),
      referenceValue: x.say('inv.faceid.mandate.reference.value', { reference: '{{reference}}' }),
      date: x.say('inv.faceid.mandate.date'),
      close: x.say('inv.close'),
      // D1 v254: the address the code goes to, masked; without one, the line alone.
      sending: email
        ? x.say('inv.faceid.code.sending.to', { to: masked(email) })
        : x.say('inv.faceid.code.sending'),
      codeFailed: x.say('inv.faceid.code.failed'),
      resend: x.say('inv.recap.code.resend'),
    },
  }

  const adviser = sub.adviser?.name ?? owner?.referent?.name
  const firm = sub.firm?.name ?? owner?.adviserFirm?.name
  const city = owner?.adviserFirm?.city

  const main = (
    <>
      <PaymentPanel
        card={card}
        switchTo={switchTo}
        switchOff={switchOff}
        rib={!debit && expected ? `/souscriptions/${id}/reglement/rib` : null}
        ribFailed={rib === 'failed'}
        toTransfer={payByTransfer.bind(null, id)}
        requestCode={requestMandateCode.bind(null, id)}
        toDebit={payByDebit.bind(null, id)}
        faceId={phone ? faceId : undefined}
        texts={{
          ribFailed: x.say('inv.reg.rib.failed'),
          failed: x.say('inv.reg.switch.failed'),
          toTransfer: {
            title: x.say('inv.reg.totransfer.title'),
            body: pay.plannedOn
              ? x.say('inv.reg.totransfer.body.date', {
                  date: longDay(pay.plannedOn, x, false),
                  amount: money(pay.expectedAmount || total),
                })
              : x.say('inv.reg.totransfer.body', { amount: money(pay.expectedAmount || total) }),
            units: x.say('inv.reg.totransfer.units'),
            keep: x.say('inv.reg.totransfer.keep'),
            go: x.say('inv.reg.totransfer.go'),
            done: x.say('inv.reg.totransfer.done'),
          },
          toDebit: {
            title: x.say('inv.reg.todebit.title'),
            body: x.say('inv.reg.todebit.body', { amount: money(pay.expectedAmount || total) }),
            mandate: x.say('inv.reg.todebit.mandate'),
            rows: [
              { label: x.say('inv.reg.todebit.creditor'), value: beneficiaryOf(fund) },
              ...(iban
                ? [
                    {
                      label: x.say('inv.reg.todebit.account'),
                      value: x.say('inv.reg.todebit.account.value', { iban: groupIban(iban) }),
                    },
                  ]
                : []),
              {
                label: x.say('inv.reg.todebit.amount'),
                value: money(pay.expectedAmount || total),
              },
              {
                label: x.say('inv.reg.todebit.reference'),
                value: x.say('inv.reg.todebit.reference.value'),
              },
            ],
            only: x.say('inv.reg.todebit.only'),
            keep: x.say('inv.reg.todebit.keep'),
            code: x.say('inv.reg.todebit.code'),
            unavailable: x.say('inv.sign.failed'),
          },
          code: {
            title: x.say('inv.reg.code.title'),
            body: x.say('inv.reg.code.body'),
            label: x.say('inv.reg.code.label'),
            sent: x.say('inv.sign.sent', { to: email ? masked(email) : '{{to}}' }),
            back: x.say('inv.reg.code.back'),
            sign: x.say('inv.reg.code.sign'),
            invalid: x.say('inv.sign.code.invalid'),
            expired: x.say('inv.sign.code.expired'),
            attempts: x.say('inv.sign.code.attempts'),
            short: x.say('inv.sign.code.short'),
          },
          signed: { title: x.say('inv.reg.signed.title'), body: x.say('inv.reg.signed.body') },
        }}
        locale={x.l}
      />

      {debit ? (
        <StatusBanner wide title={x.say('inv.reg.why.title')} locale={x.l}>
          {x.say('inv.reg.why.body')}
        </StatusBanner>
      ) : (
        expected && (
          <StatusBanner wide title={x.say('inv.reg.own.title')} locale={x.l}>
            {x.say('inv.reg.own.body')}
          </StatusBanner>
        )
      )}

      <section className="iv-box inv-stack inv-gap16" aria-labelledby="h-det">
        <h2 className="iv-t-headline" id="h-det">
          {x.say('inv.reg.what')}
        </h2>
        <dl className="iv-kv inv-kv-end">
          <dt>{x.say('inv.amount.amount')}</dt>
          <dd className="iv-tnum">{money(amount)}</dd>
          <dt>{x.say('inv.track.fee', { rate: x.rate(sub.entryFeeBp ?? 0) })}</dt>
          <dd className="iv-tnum">{money(fee)}</dd>
          <dt>{x.say('inv.amount.total')}</dt>
          <dd className="iv-tnum">
            <b>{money(total)}</b>
          </dd>
        </dl>
        {signedOn && <p className="iv-t-caption iv-muted inv-flat">{what}</p>}
      </section>
    </>
  )

  const side = (
    <>
      {debit ? (
        <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-suite">
          <h2 className="iv-t-headline" id="h-suite">
            {x.say('inv.reg.back.title')}
          </h2>
          <p className="iv-t-footnote">{x.say('inv.reg.back.body')}</p>
          <p className="iv-t-footnote">{x.say('inv.reg.back.units')}</p>
        </section>
      ) : (
        <section className="iv-box inv-stack inv-gap16" aria-labelledby="h-suite">
          <h2 className="iv-t-headline" id="h-suite">
            {x.say('inv.reg.follow')}
          </h2>
          <StatusTimeline flat steps={followOf(pay, x)} locale={x.l} />
          <p className="iv-t-caption iv-muted inv-flat">{x.say('inv.reg.follow.check')}</p>
        </section>
      )}
      {adviser && firm && (
        <AdviserCard
          name={adviser}
          title={city ? x.say('inv.adviser.title.city', { city }) : x.say('inv.adviser.title')}
          firm={firm}
          color={
            firm === owner?.adviserFirm?.name ? (owner?.adviserFirm?.color ?? undefined) : undefined
          }
          locale={x.l}
        />
      )}
    </>
  )

  return (
    <div className="inv-page">
      <div className="iv-illuhead inv-illuhead">
        <IllustrationSlot state="progress" size="md" />
        <h2>{title}</h2>
        <p>{line}</p>
      </div>
      <PageColumns main={main} side={side} sideWidth="320px" stay />
      <p className="iv-t-caption iv-muted inv-flat">{x.say('inv.risk')}</p>
    </div>
  )
}

/** « part A » inside the line under the title (D1 `Reglement`). */
const lowerFirst = (text: string) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`

/** « Le suivi de votre règlement » (D1 `Reglement`): expected, received, matched. */
function followOf(pay: Payment, x: Texts): TimelineStep[] {
  const at = { expected: 0, to_check: 1, received: 1, matched: 3 }[pay.status as string] ?? 0
  const since = pay.createdAt
    ? x.say('inv.reg.follow.since', { date: x.day(pay.createdAt) })
    : undefined
  const state = (i: number): TimelineStep['state'] =>
    i < at ? 'done' : i === at ? 'current' : 'todo'
  return [
    {
      label: x.say('inv.pay.state.expected'),
      state: state(0),
      meta: at === 0 ? since : undefined,
      extra: at === 0 ? <OwnerBadge owner="me" locale={x.l} /> : undefined,
    },
    {
      label: x.say(pay.status === 'to_check' ? 'inv.pay.state.to_check' : 'inv.pay.state.received'),
      state: state(1),
      meta: x.say(pay.status === 'to_check' ? 'inv.pay.check.text' : 'inv.pay.received.text'),
    },
    {
      label: x.say('inv.pay.state.matched'),
      state: state(2),
      meta: x.say('inv.reg.follow.matched'),
    },
  ]
}
