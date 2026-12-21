import { Icon, OwnerBadge, Select, TextArea, TextField } from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { simulationsShown } from '@/lib/simulations'
import {
  allSubscriptions,
  bo,
  holderName,
  holderOf,
  type Payment,
  paymentsByOrder,
  type Subscription,
} from '../../../lib/core'
import { debitAnswers } from '../../../lib/debit-answers'
import { OBJECTS, type OutgoingObject, outgoingPayments } from '../../../lib/outgoing'
import { decisionHeld, payerEvidence } from '../../../lib/payer-case'
import { type Words, words } from '../../../lib/say'
import { fundWords, nameOfHolder } from '../../../lib/subjects'
import { proposedAmount } from '../../../lib/transfer'
import { FilterForm, ViewSwitch } from '../_parts/client'
import { Outcome, one, Page, type Query } from '../_parts/frame'
import { HeadActions } from '../_parts/head'
import { UrlDialog, UrlRowPanel } from '../_parts/overlay'
import { FundsList, PaymentLines } from '../_parts/payments'
import { Region } from '../_parts/region'
import { paymentDecision, refundSurplus, simulateDebit, simulateTransfer } from '../actions'
import { DebitAnswers, type DebitChoices } from './debit'
import { awaitsTransfer, methodOf, paid, paidInFull } from './offered'
import { OutgoingList } from './outgoing'
import { AcceptPayer } from './payer'
import { SimulatedToast } from './simulated-toast'
import { OpsTabs } from './tabs'

export const dynamic = 'force-dynamic'

/** The orders whose money is awaited or kept: approved (to pay) and funded (paid, to centralise). */
const PAYING = ['approved', 'funded']

type Row = {
  s: Subscription
  /** The holder's name (`holderName` on the list is owed by the core track). */
  name: string
  payments: Payment[]
  state: 'check' | 'clearing' | 'surplus' | 'matched' | 'expected'
  line: string
}

/** An order's state in the list, and its line under the badge (D3 v92, `BO-80-paiements`). */
function rowOf(s: Subscription, payments: Payment[], w: Words): Omit<Row, 'name'> {
  const { say } = w
  const f = s.funds
  const cur = s.currency
  const mismatch = payments.find((p) => p.status === 'mismatch')
  if (mismatch) {
    const asked = mismatch.expectedAmount ?? 0
    const got = mismatch.receivedAmount ?? 0
    const line =
      mismatch.mismatchReason === 'payer'
        ? say('bo.pay.line.payer')
        : got < asked
          ? say('bo.pay.line.less', { amount: w.money(asked - got, cur) })
          : say('bo.pay.line.more', { amount: w.money(got - asked, cur) })
    return { s, payments, state: 'check', line }
  }
  const clearing = payments.find((p) => p.method === 'direct_debit' && p.status === 'received')
  if (clearing) {
    return {
      s,
      payments,
      state: 'clearing',
      line: say('bo.pay.line.clearing', {
        amount: w.money(clearing.receivedAmount ?? clearing.expectedAmount, cur),
        date: w.date(clearing.receivedAt),
        until: w.date(clearing.clearsOn),
      }),
    }
  }
  if (f && f.surplus > 0)
    return {
      s,
      payments,
      state: 'surplus',
      line: say('bo.pay.line.surplus', { amount: w.money(f.surplus, cur) }),
    }
  const matched = payments.filter((p) => p.status === 'matched')
  if (f && f.remainder === 0 && matched.length > 0) {
    const last =
      matched
        .map((p) => p.matchedAt ?? '')
        .sort()
        .at(-1) ?? null
    return {
      s,
      payments,
      state: 'matched',
      line: say('bo.pay.line.matched', { date: w.date(last) }),
    }
  }
  const planned = payments.find((p) => p.method === 'direct_debit' && p.status === 'expected')
  if (planned?.plannedOn)
    return {
      s,
      payments,
      state: 'expected',
      line: say('bo.pay.line.planned', { date: w.date(planned.plannedOn) }),
    }
  if (matched.length > 0)
    return {
      s,
      payments,
      state: 'expected',
      line: say(matched.length === 1 ? 'bo.pay.line.part.one' : 'bo.pay.line.part.many', {
        n: matched.length,
        date: w.date(matched[0]?.matchedAt ?? null),
      }),
    }
  return { s, payments, state: 'expected', line: '' }
}

const TONE: Record<Row['state'], string> = {
  check: 'iv-badge--warning',
  clearing: 'iv-badge--info',
  surplus: 'iv-badge--warning',
  matched: 'iv-badge--success',
  expected: '',
}

/**
 * BO-80, payments (D3 v92, `BO-80-paiements`, `-simulation`, `-prelevement`, `-prelevement-encaisse`,
 * `-prelevement-renvoye`): one line per order, its detail in a panel over the list, a transfer
 * simulated as the bank connector would bring it, and a debit with its three answers.
 */
export default async function Payments({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const subs = ((await allSubscriptions()) ?? []).filter(
    (s) => PAYING.includes(s.status) || s.payment,
  )
  // Every order's payments in one call to `core`, not one per order (#1126).
  const paymentsOf = await paymentsByOrder(subs.map((s) => s.id))
  const rows: Row[] = await Promise.all(
    subs.map(async (s) => {
      const name = await nameOfHolder(s.holderId, s.holderName)
      return { ...rowOf(s, paymentsOf.get(s.id) ?? [], w), name: name || s.reference }
    }),
  )
  const sens = one(query.sens) === 'envoyer' ? 'envoyer' : 'recevoir'
  // Simulating a payment, received or sent, is the middle office's: another role is not offered
  // a button `core` refuses (#897).
  const sims = simulationsShown(w.me?.staffRoles as string[] | undefined, one(query.simuler))
  // « À envoyer (5) »: the payments the house still sends (lot 7, #439); those sent are read on
  // that view only.
  // On « À recevoir », the count of « À envoyer » only: a failed read leaves it at 0 rather than
  // break the payments received.
  const [expected, sent] = await Promise.all([
    sens === 'envoyer'
      ? outgoingPayments('expected')
      : outgoingPayments('expected').catch(() => null),
    sens === 'envoyer' ? outgoingPayments('sent') : Promise.resolve(null),
  ])
  const state = one(query.etat) ?? ''
  const mode = one(query.mode) ?? ''
  const shown = rows
    .filter((r) => !state || r.state === state)
    .filter((r) => !mode || methodOf(r.s) === mode)
  const toCheck = rows.filter((r) => r.state === 'check').length
  const switcher = (
    <ViewSwitch
      label={say('bo.pay.sens')}
      name="sens"
      value={sens}
      options={[
        { value: 'recevoir', label: say('bo.pay.sens.in', { n: rows.length }) },
        { value: 'envoyer', label: say('bo.pay.sens.out', { n: expected?.length ?? 0 }) },
      ]}
    />
  )
  if (sens === 'envoyer') {
    const outState = state === 'expected' || state === 'sent' ? state : ''
    const objet = one(query.objet) ?? ''
    const outObject = (OBJECTS as readonly string[]).includes(objet)
      ? (objet as OutgoingObject)
      : ''
    const here = new URLSearchParams({ sens: 'envoyer' })
    if (outState) here.set('etat', outState)
    if (outObject) here.set('objet', outObject)
    return (
      <Page>
        <Outcome query={query} w={w} />
        <OpsTabs current="pai" toCheck={toCheck} w={w} />
        <div className="bo-head">{switcher}</div>
        <OutgoingList
          sends={sims.sends}
          expected={expected}
          sent={sent}
          state={outState}
          object={outObject}
          back={`/operations?${here}`}
          w={w}
        />
      </Page>
    )
  }
  const open = rows.find((r) => r.s.id === one(query.ordre))
  const simulate = one(query.simuler)
  const keep = new URLSearchParams()
  for (const [k, v] of Object.entries({ sens: one(query.sens), etat: state, mode }))
    if (v) keep.set(k, v)
  const list = `/operations${keep.size ? `?${keep}` : ''}`
  const join = list.includes('?') ? '&' : '?'
  const transfers = rows.filter((r) => awaitsTransfer(r.s))
  // Opened from an order waiting for its transfer (D3 v214 `BO-80-ordre-simuler-fenetre`), the
  // dialog has it chosen, its remainder and its holder's name proposed; « Annuler » goes back to
  // its panel.
  const fromOrder = open && awaitsTransfer(open.s) ? open : undefined
  const simClose = fromOrder ? `${list}${join}ordre=${fromOrder.s.id}` : list
  const proposedCents = fromOrder?.s.funds?.remainder ?? null
  // The transfer simulated from the order's panel paid it in full (D3 v214 `BO-80-ordre-paye`):
  // its toast, in place of the page's banner.
  const settled =
    one(query.fait) === 'payment.transfer' && open ? paidInFull(open.s, open.payments) : null
  // Only the debits an answer applies to (D3 v205 `BO-80-prelevement-etats` 1): planned with
  // their mandate, or collected within their delay; matched or rejected ones are gone.
  const debitOf = (r: Row) =>
    r.payments.find((p) => p.method === 'direct_debit' && p.status === 'received') ??
    r.payments.find((p) => p.method === 'direct_debit' && p.status === 'expected' && p.mandate)
  const debits = rows.filter((r) => debitOf(r) !== undefined)
  const debitChoices: DebitChoices = Object.fromEntries(
    debits.map((r) => {
      const d = debitOf(r)
      const state = d?.status === 'received' ? 'collected' : 'planned'
      const date = w.date(d?.receivedAt ?? d?.plannedOn ?? null)
      return [
        r.s.id,
        debitAnswers(state).map((a) => ({
          answer: a.answer,
          off: a.off,
          label: say(`bo.sim.${a.answer}`),
          note: say(a.note, { date }),
        })),
      ]
    }),
  )
  return (
    <Page>
      {settled && open ? (
        <SimulatedToast
          title={say('bo.sim.toast.title')}
          text={say('bo.sim.toast.paid', {
            amount: w.money(settled.lastAmount, open.s.currency),
            name: open.name,
          })}
          page={`${list}${join}ordre=${open.s.id}`}
          locale={locale}
        />
      ) : (
        <Outcome query={query} w={w} />
      )}
      <OpsTabs current="pai" toCheck={toCheck} w={w} />
      <div className="bo-head">
        {switcher}
        {sims.buttons && (
          <HeadActions
            actions={[
              {
                label: say('bo.pay.simulate.transfer'),
                href: `${list}${join}simuler=virement`,
                scroll: false,
              },
              // Nothing to simulate: the button stays in place, inactive, with its reason (v205 4).
              ...(debits.length > 0
                ? [
                    {
                      label: say('bo.pay.simulate.debit'),
                      href: `${list}${join}simuler=prelevement`,
                      scroll: false,
                    },
                  ]
                : []),
            ]}
            locale={locale}
          />
        )}
        {sims.buttons && debits.length === 0 && (
          <div className="bo-head-off">
            <button
              type="button"
              className="iv-button iv-button--secondary"
              aria-disabled="true"
              aria-describedby="bo80-debit-off"
            >
              {say('bo.pay.simulate.debit')}
            </button>
            <p className="iv-note" id="bo80-debit-off">
              <Icon name="info" />
              <span>{say('bo.sim.debit.nothing')}</span>
            </p>
          </div>
        )}
      </div>
      <FilterForm className="bo-head">
        <input type="hidden" name="sens" value={sens} />
        <div className="bo-filters">
          <Select
            name="etat"
            label={say('bo.pay.filter.state')}
            defaultValue={state}
            options={[
              { value: '', label: say('bo.filter.all') },
              ...(['expected', 'clearing', 'check', 'surplus', 'matched'] as const).map((k) => ({
                value: k,
                label: say(`bo.pay.state.${k}`),
              })),
            ]}
            locale={locale}
          />
          <Select
            name="mode"
            label={say('bo.pay.filter.mode')}
            defaultValue={mode}
            options={[
              { value: '', label: say('bo.filter.all') },
              { value: 'transfer', label: say('bo.method.transfer') },
              { value: 'direct_debit', label: say('bo.method.direct_debit') },
            ]}
            locale={locale}
          />
        </div>
      </FilterForm>
      <Region cls="iv-datatable-wrap" by="bo80-list">
        <table className="iv-datatable iv-datatable--dense">
          <caption id="bo80-list">
            {say('bo.pay.list.in')}
            <small>{say('bo.pay.list.note', { at: w.dateTime(new Date().toISOString()) })}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: 200 }}>
                {say('bo.pay.col.who')}
              </th>
              <th scope="col" style={{ width: 270 }}>
                {say('bo.pay.col.state')}
              </th>
              <th scope="col" style={{ width: 104 }}>
                {say('bo.pay.col.mode')}
              </th>
              <th scope="col" className="is-num" style={{ width: 112 }}>
                {say('bo.funds.asked')}
              </th>
              <th scope="col" className="is-num" style={{ width: 112 }}>
                {say('bo.funds.matched')}
              </th>
              <th scope="col" className="is-num" style={{ width: 112 }}>
                {say('bo.funds.toCheck')}
              </th>
              <th scope="col" className="is-num">
                {say('bo.funds.remainder')}
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={7}>{say('bo.pay.none')}</td>
              </tr>
            )}
            {shown.map((r) => {
              const f = r.s.funds
              const money = (v: number | undefined) =>
                v ? (
                  w.money(v, r.s.currency)
                ) : (
                  <span className="iv-muted">{w.money(0, r.s.currency)}</span>
                )
              const current = r.s.id === open?.s.id
              return (
                <tr key={r.s.id} aria-current={current ? 'true' : undefined}>
                  <td>
                    <Link
                      className="iv-link"
                      href={`${list}${join}ordre=${r.s.id}`}
                      // A guided journey's way (J1, J3): an order the transfer simulation offers,
                      // or one paid, whose centralisation comes next.
                      data-awaits={awaitsTransfer(r.s) ? '' : undefined}
                      data-paid={paid(r.s) ? '' : undefined}
                      scroll={false}
                      aria-expanded={current}
                      aria-controls={current ? 'bo80-order' : undefined}
                    >
                      {r.name}
                    </Link>
                    <span className="bo-sub">
                      <Link className="iv-link" href={`/souscriptions/${r.s.id}?onglet=paiement`}>
                        {r.s.reference}
                      </Link>
                    </span>
                  </td>
                  <td>
                    <span className={`iv-badge ${TONE[r.state]}`}>
                      {say(`bo.pay.state.${r.state}`)}
                    </span>
                    {r.line && <span className="bo-sub">{r.line}</span>}
                  </td>
                  <td>{say(`bo.method.${methodOf(r.s)}`)}</td>
                  <td className="is-num">{money(f?.asked ?? r.s.amount ?? 0)}</td>
                  <td className="is-num">{money(f?.matched)}</td>
                  <td className="is-num">{money(f?.toCheck)}</td>
                  <td className="is-num">{money(f?.remainder)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Region>
      {open && !simulate && (
        <OrderPanel
          row={open}
          close={list}
          index={shown.findIndex((r) => r.s.id === open.s.id)}
          total={shown.length}
          neighbours={[
            shown[shown.findIndex((r) => r.s.id === open.s.id) - 1]?.s.id ?? null,
            shown[shown.findIndex((r) => r.s.id === open.s.id) + 1]?.s.id ?? null,
          ]}
          // D3 v214 `BO-80-ordre-simuler`: an order waiting for its transfer is simulated from its
          // own panel, the dialog opened with it chosen (journeys J1, J3).
          simulate={
            sims.buttons && awaitsTransfer(open.s)
              ? `${list}${join}ordre=${open.s.id}&simuler=virement`
              : null
          }
          w={w}
        />
      )}
      {sims.transfer && (
        <UrlDialog
          close={simClose}
          title={say('bo.sim.transfer.title')}
          form="bo80-sim"
          submit={say('bo.sim.transfer.submit')}
          cancel={say('bo.cancel')}
          wide
          locale={locale}
        >
          <form id="bo80-sim" action={simulateTransfer} className="bo-stack">
            <p>{say('bo.sim.transfer.lead')}</p>
            <input
              type="hidden"
              name="back"
              value={`${simClose}${simClose.includes('?') ? '&' : '?'}simuler=virement`}
            />
            {fromOrder && (
              <>
                <input type="hidden" name="proposedFor" value={fromOrder.s.id} />
                <input type="hidden" name="proposedPayer" value={fromOrder.name} />
                <input type="hidden" name="proposedCents" value={proposedCents ?? ''} />
              </>
            )}
            <Select
              name="subscription"
              label={say('bo.sim.expected')}
              help={say(fromOrder ? 'bo.sim.expected.help.order' : 'bo.sim.expected.help')}
              required
              defaultValue={fromOrder?.s.id ?? ''}
              placeholder={say('bo.compose.choose')}
              options={[
                ...transfers.map((r) => ({
                  value: r.s.id,
                  label: say('bo.sim.expected.option', {
                    reference: r.s.reference,
                    name: r.name,
                    amount: w.money(r.s.funds?.remainder ?? r.s.amount ?? 0, r.s.currency),
                  }),
                })),
              ]}
              locale={locale}
            />
            <TextField
              name="amount"
              label={say('bo.sim.amount')}
              help={say(fromOrder ? 'bo.sim.amount.help.order' : 'bo.sim.amount.help')}
              defaultValue={
                proposedCents
                  ? proposedAmount(proposedCents, locale === 'en' ? 'en' : 'fr')
                  : undefined
              }
              inputMode="decimal"
              optional
              locale={locale}
            />
            <TextField
              name="payerName"
              maxLength={70}
              label={say('bo.sim.payer')}
              help={say(fromOrder ? 'bo.sim.payer.help.order' : 'bo.sim.payer.help')}
              defaultValue={fromOrder?.name}
              optional
              locale={locale}
            />
            {fromOrder && (
              <p className="iv-note">
                <Icon name="check-circle" />
                <span>{say('bo.sim.exact.order')}</span>
              </p>
            )}
          </form>
        </UrlDialog>
      )}
      {sims.debit && (
        <UrlDialog
          close={list}
          title={say('bo.sim.debit.title')}
          form="bo80-debit"
          submit={say('bo.sim.debit.submit')}
          cancel={say('bo.cancel')}
          wide
          locale={locale}
        >
          <form id="bo80-debit" action={simulateDebit} className="bo-stack">
            <p>{say('bo.sim.debit.lead')}</p>
            <input type="hidden" name="back" value={`${list}${join}simuler=prelevement`} />
            {debits.length === 0 ? (
              <p className="iv-note">
                <Icon name="info" />
                <span>{say('bo.sim.debit.none')}</span>
              </p>
            ) : (
              <>
                <Select
                  name="subscription"
                  label={say('bo.sim.debit.which')}
                  required
                  defaultValue={debits[0]?.s.id ?? ''}
                  options={debits.map((r) => {
                    const d = debitOf(r)
                    return {
                      value: r.s.id,
                      label: say(
                        d?.status === 'received'
                          ? 'bo.sim.debit.collected'
                          : 'bo.sim.debit.planned',
                        {
                          name: r.name,
                          amount: w.money(d?.expectedAmount ?? 0, r.s.currency),
                          date: w.date(d?.receivedAt ?? d?.plannedOn ?? null),
                        },
                      ),
                    }
                  })}
                  locale={locale}
                />
                <DebitAnswers
                  form="bo80-debit"
                  legend={say('bo.sim.debit.answer')}
                  choices={debitChoices}
                  first={debits[0]?.s.id ?? ''}
                />
                <p className="bo-sub">{say('bo.sim.debit.rule')}</p>
              </>
            )}
          </form>
        </UrlDialog>
      )}
    </Page>
  )
}

/** The detail of an order, over the list: its state, the decision on a payment, lines, funds. */
async function OrderPanel({
  row,
  close,
  index,
  total,
  neighbours,
  simulate,
  w,
}: {
  row: Row
  close: string
  index: number
  total: number
  /** The previous and the next order of the list, none at its ends. */
  neighbours: [string | null, string | null]
  /** « Simuler un virement reçu » for this order, when it waits for its transfer. */
  simulate: string | null
  w: Words
}) {
  const { say, locale } = w
  const { s, payments } = row
  const fund = await fundWords(s, w)
  const mismatch = payments.find((p) => p.status === 'mismatch')
  const payerCase = mismatch?.mismatchReason === 'payer'
  const isMo = (w.me?.staffRoles as string[] | undefined)?.includes('middle_office') ?? false
  const isCompliance = (w.me?.staffRoles as string[] | undefined)?.includes('compliance') ?? false
  // Another payer (D3 v205 `BO-80-payeur`): compliance accepts it with a document of the holder
  // or refuses it; the middle office sends it back once refused, never before.
  const refused = payerCase && mismatch?.payerDecision?.decision === 'refused'
  const mayDecide = mismatch && !payerCase && isMo
  // `core` decides on a transfer only while its order is approved (#897): taken back, the
  // buttons stay in place, inactive, with why.
  const held = decisionHeld(s.status)
  const payer =
    payerCase && mismatch
      ? await payerCaseOf(
          s,
          mismatch,
          { isCompliance, isMo, refused: refused === true, held },
          fund.long,
          w,
        )
      : null
  const join = close.includes('?') ? '&' : '?'
  const here = `${close}${join}ordre=${s.id}`
  const f = s.funds
  const cur = s.currency
  const iban = payments.find((p) => p.dedicatedIban)?.dedicatedIban
  const paidFull = row.state === 'matched' ? paidInFull(s, payments) : null
  return (
    <UrlRowPanel
      id="bo80-order"
      row={s.id}
      close={close}
      title={row.name}
      sub={say('bo.pay.panel.sub', { reference: s.reference, fund: fund.long })}
      position={index >= 0 ? say('bo.pay.panel.position', { n: index + 1, total }) : ''}
      previous={{
        label: say('bo.pay.panel.previous'),
        href: neighbours[0] ? `${close}${join}ordre=${neighbours[0]}` : null,
      }}
      next={{
        label: say('bo.pay.panel.next'),
        href: neighbours[1] ? `${close}${join}ordre=${neighbours[1]}` : null,
      }}
      keysLabel={say('bo.pay.panel.keys')}
      wide
      locale={locale}
      {...(payer?.actions
        ? { actions: payer.actions }
        : mayDecide
          ? {
              actions: held ? (
                <HeldActions
                  labels={[say('bo.pay.reject'), say('bo.pay.keep')]}
                  why={say('bo.payer.held')}
                />
              ) : (
                <>
                  <button
                    type="submit"
                    form="bo80-decide"
                    name="decision"
                    value="reject"
                    className="iv-button iv-button--secondary"
                  >
                    {say('bo.pay.reject')}
                  </button>
                  <button
                    type="submit"
                    form="bo80-decide"
                    name="decision"
                    value="match"
                    className="iv-button iv-button--primary"
                  >
                    {say('bo.pay.keep')}
                  </button>
                </>
              ),
            }
          : simulate
            ? {
                actions: (
                  <Link href={simulate} scroll={false} className="iv-button iv-button--primary">
                    {say('bo.pay.simulate.transfer')}
                  </Link>
                ),
              }
            : {})}
    >
      <div className="bo-stack bo-stack--lg">
        <div className="bo-stack">
          <div className="bo-row">
            {payer ? (
              // D3 v205 `BO-80-payeur-etats`: the payer's state, and whose action it awaits.
              <span
                className={`iv-badge ${payer.badge === 'refused' ? 'iv-badge--error' : 'iv-badge--warning'}`}
              >
                {say(`bo.payer.badge.${payer.badge}`)}
              </span>
            ) : (
              <span className={`iv-badge ${TONE[row.state]}`}>
                {say(`bo.pay.state.${row.state}`)}
              </span>
            )}
            {(mayDecide || payer?.mine) && (
              <OwnerBadge owner="me" label="" icon="person" locale={locale} />
            )}
            {payer && !payer.mine && (
              <OwnerBadge
                owner="other"
                label={say(`bo.payer.owner.${payer.owner}`)}
                icon="person"
                locale={locale}
              />
            )}
          </div>
          {payer ? null : mismatch ? (
            <p>
              {payerCase
                ? say('bo.pay.panel.payer', {
                    payer: mismatch.payerName ?? '',
                    amount: w.money(mismatch.receivedAmount, cur),
                    date: w.date(mismatch.receivedAt),
                  })
                : say('bo.pay.panel.amount', {
                    date: w.date(mismatch.receivedAt),
                    got: w.money(mismatch.receivedAmount, cur),
                    asked: w.money(mismatch.expectedAmount, cur),
                  })}
            </p>
          ) : paidFull ? (
            // D3 v214 `BO-80-ordre-paye`: paid in full, the order waits for its centralisation.
            <>
              <p>
                {say(paidFull.n === 1 ? 'bo.pay.panel.paid.one' : 'bo.pay.panel.paid.many', {
                  date: w.date(paidFull.last),
                  amount: w.money(f?.matched ?? 0, cur),
                  n: paidFull.n,
                })}
              </p>
              <p>
                <Link className="iv-link" href="/operations/centralisation">
                  {say('bo.pay.panel.centralisations')}
                </Link>
              </p>
            </>
          ) : (
            row.line && <p>{row.line}</p>
          )}
          {simulate && !mismatch && (
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.pay.panel.simulate.note')}</span>
            </p>
          )}
        </div>
        {payer?.body}
        {mismatch && !payer && (
          <form id="bo80-decide" action={paymentDecision} className="bo-stack">
            <h3 className="bo-subcard__title">{say('bo.pay.decide')}</h3>
            <input type="hidden" name="payment" value={mismatch.id} />
            <input type="hidden" name="back" value={here} />
            <dl className="iv-kv bo-kv-side">
              <dt>{say('bo.pay.keep.short')}</dt>
              <dd>{say(payerCase ? 'bo.pay.keep.payer' : 'bo.pay.keep.amount')}</dd>
              <dt>{say('bo.pay.reject.short')}</dt>
              <dd>
                {say('bo.pay.reject.what', { amount: w.money(mismatch.expectedAmount, cur) })}
              </dd>
            </dl>
            {mayDecide && !held ? (
              <TextArea
                name="reason"
                label={say('bo.pay.reason')}
                help={say('bo.pay.reason.help')}
                required
                className="bo-fill"
                locale={locale}
              />
            ) : (
              <p className="iv-note">
                <Icon name="info" />
                <span>{say(payerCase ? 'bo.pay.compliance' : 'bo.pay.middle')}</span>
              </p>
            )}
          </form>
        )}
        <section className="bo-stack">
          <h3 className="bo-subcard__title">{say('bo.payments.lines')}</h3>
          <PaymentLines payments={payments} holder={row.name} w={w} id="bo80-lines" compact />
        </section>
        <section className="bo-stack">
          <h3 className="bo-subcard__title">{say('bo.funds.order.title')}</h3>
          <div className="bo-cols bo-cols--2">
            <FundsList funds={f} s={s} w={w} />
            {iban && (
              <dl className="iv-kv iv-kv--stacked">
                <dt>{say('bo.funds.iban')}</dt>
                <dd>{iban}</dd>
              </dl>
            )}
          </div>
        </section>
        {f && f.surplus > 0 && isMo && (
          <form action={refundSurplus} className="bo-stack">
            <h3 className="bo-subcard__title">{say('bo.pay.refund')}</h3>
            <input type="hidden" name="subscription" value={s.id} />
            <input type="hidden" name="back" value={here} />
            <TextArea
              name="reason"
              label={say('bo.pay.reason')}
              required
              className="bo-fill"
              locale={locale}
            />
            <div className="bo-row">
              <button type="submit" className="iv-button iv-button--secondary">
                {say('bo.pay.refund.submit', { amount: w.money(f.surplus, cur) })}
              </button>
            </div>
          </form>
        )}
      </div>
    </UrlRowPanel>
  )
}

/**
 * BO-80, a transfer from another payer (#897, D3 v205 `BO-80-payeur`, `BO-80-payeur-etats`):
 * compliance writes its reason and chooses a document of the holder's file to accept the payer,
 * or refuses it; the middle office sends the transfer back once refused, and sees why it waits
 * before. Each side sees only its own buttons, each said before the click.
 */
async function payerCaseOf(
  s: Subscription,
  p: Payment,
  who: { isCompliance: boolean; isMo: boolean; refused: boolean; held: boolean },
  fundLine: string,
  w: Words,
): Promise<{
  actions: ReactNode | null
  body: ReactNode
  mine: boolean
  /** The head's badge and the side whose action it awaits (D3 v205 states 1, 4 to 6). */
  badge: 'check' | 'refused'
  owner: 'compliance' | 'middle'
}> {
  const { say, locale } = w
  const cur = s.currency
  const holder = s.holderId ? await holderOf(s.holderId) : null
  const name = holder ? holderName(holder) : ''
  const decided = p.payerDecision
  const facts = (
    <dl className="iv-kv">
      <dt>{say('bo.payer.payer')}</dt>
      <dd>{p.payerName ?? ''}</dd>
      <dt>{say('bo.payer.received')}</dt>
      <dd>
        {say('bo.payer.received.on', {
          amount: w.money(p.receivedAmount, cur),
          date: w.date(p.receivedAt),
        })}
      </dd>
      <dt>{say('bo.payer.subscription')}</dt>
      <dd>{say('bo.payer.subscription.line', { reference: s.reference, fund: fundLine })}</dd>
    </dl>
  )
  const title = (key: string) => <h3 className="bo-subcard__title">{say(key, { name })}</h3>
  // The order taken back (#897): each side's buttons stay, inactive, with why.
  if (who.held && (who.isCompliance || who.isMo)) {
    const refused = who.refused && decided
    const labels = refused
      ? who.isMo
        ? [say('bo.payer.return')]
        : []
      : who.isCompliance
        ? [say('bo.payer.refuse'), say('bo.payer.accept')]
        : [say('bo.payer.return')]
    return {
      mine: false,
      badge: refused ? 'refused' : 'check',
      owner: refused ? 'middle' : 'compliance',
      body: (
        <div className="bo-stack">
          {title(refused ? 'bo.payer.title.refused' : 'bo.payer.title.check')}
          {facts}
        </div>
      ),
      actions:
        labels.length > 0 ? <HeldActions labels={labels} why={say('bo.payer.held')} /> : null,
    }
  }
  if (who.refused && decided) {
    const by = { name: decided.by ?? '', date: w.date(decided.at), time: w.time(decided.at) }
    if (who.isMo) {
      return {
        mine: true,
        badge: 'refused',
        owner: 'middle',
        body: (
          <form id="bo80-decide" action={paymentDecision} className="bo-stack">
            {title('bo.payer.title.return')}
            <input type="hidden" name="payment" value={p.id} />
            <input type="hidden" name="back" value={`/operations?ordre=${s.id}`} />
            <input type="hidden" name="reason" value={say('bo.payer.return.reason')} />
            {facts}
            <dl className="iv-kv">
              <dt>{say('bo.payer.badge.refused')}</dt>
              <dd>{say('bo.payer.refused.line', { ...by, reason: decided.reason ?? '' })}</dd>
            </dl>
          </form>
        ),
        actions: (
          <>
            <button
              type="submit"
              form="bo80-decide"
              name="decision"
              value="reject"
              className="iv-button iv-button--primary"
              aria-describedby="bo80-return-what"
            >
              {say('bo.payer.return')}
            </button>
            <p className="iv-note bo-foot-why" id="bo80-return-what">
              <Icon name="info" />
              <span>
                {say('bo.payer.return.what', {
                  amount: w.money(p.receivedAmount, cur),
                  payer: p.payerName ?? '',
                })}
              </span>
            </p>
          </>
        ),
      }
    }
    return {
      mine: false,
      badge: 'refused',
      owner: 'middle',
      actions: null,
      body: (
        <div className="bo-stack">
          {title('bo.payer.title.refused')}
          {facts}
          <dl className="iv-kv">
            <dt>{say('bo.payer.decision')}</dt>
            <dd>{say('bo.payer.decision.refused', by)}</dd>
            <dt>{say('bo.payer.decision.reason')}</dt>
            <dd>{decided.reason ?? ''}</dd>
            <dt>{say('bo.payer.next')}</dt>
            <dd>{say('bo.payer.next.refused')}</dd>
          </dl>
        </div>
      ),
    }
  }
  if (who.isCompliance) {
    const documents = s.holderId ? payerEvidence((await bo.holderDocuments(s.holderId)) ?? []) : []
    const fileId = holder?.file?.id
    const ask = fileId ? `/conformite/dossiers/${fileId}/demande` : null
    return {
      mine: true,
      badge: 'check',
      owner: 'compliance',
      body: (
        <form id="bo80-decide" action={paymentDecision} className="bo-stack">
          {title('bo.payer.title.check')}
          <input type="hidden" name="payment" value={p.id} />
          <input type="hidden" name="back" value={`/operations?ordre=${s.id}`} />
          {facts}
          <TextArea
            name="reason"
            label={say('bo.pay.reason')}
            help={say('bo.payer.reason.help')}
            required
            className="bo-fill"
            locale={locale}
          />
          <fieldset className="bo-fs">
            <legend className="iv-field__label">{say('bo.payer.evidence')}</legend>
            {documents.length > 0 ? (
              <div className="bo-stack bo-stack--tight">
                {documents.map((d) => (
                  <label key={d.id} className="iv-check">
                    <input type="radio" name="documentId" value={d.id} />
                    <span>
                      {d.title}
                      <small>
                        {say('bo.payer.evidence.item', {
                          category: say(`bo.docs.category.${d.category}`) || d.category,
                          date: w.date(d.addedAt ?? null),
                        })}
                      </small>
                    </span>
                  </label>
                ))}
                <span className="iv-field__help">
                  {say('bo.payer.evidence.help', { name })}{' '}
                  {ask && (
                    <Link className="iv-link" href={ask}>
                      {say('bo.payer.ask')}
                    </Link>
                  )}
                </span>
              </div>
            ) : (
              <div className="bo-stack bo-stack--tight">
                <p className="bo-sub">{say('bo.payer.evidence.none', { name })}</p>
                {ask && (
                  <Link className="iv-button iv-button--secondary iv-button--sm" href={ask}>
                    {say('bo.payer.ask')}
                  </Link>
                )}
              </div>
            )}
          </fieldset>
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.payer.note')}</span>
          </p>
        </form>
      ),
      actions: (
        <AcceptPayer
          form="bo80-decide"
          label={say('bo.payer.accept')}
          why={{
            both: say('bo.payer.accept.why'),
            reason: say('bo.payer.accept.why.reason'),
            evidence: say('bo.payer.accept.why.evidence'),
            none: documents.length > 0 ? null : say('bo.payer.accept.why.none'),
          }}
        >
          <button
            type="submit"
            form="bo80-decide"
            name="decision"
            value="refuse_payer"
            className="iv-button iv-button--secondary"
          >
            {say('bo.payer.refuse')}
          </button>
        </AcceptPayer>
      ),
    }
  }
  // The middle office, or anyone else of the staff, before compliance decides.
  return {
    mine: false,
    badge: 'check',
    owner: 'compliance',
    body: (
      <div className="bo-stack">
        {title('bo.payer.title.check')}
        {facts}
      </div>
    ),
    actions: who.isMo ? (
      <>
        <button
          type="button"
          className="iv-button iv-button--secondary"
          aria-disabled="true"
          aria-describedby="bo80-return-wait"
        >
          {say('bo.payer.return')}
        </button>
        <p className="iv-note bo-foot-why" id="bo80-return-wait">
          <Icon name="info" />
          <span>{say('bo.payer.return.wait', { date: w.date(p.receivedAt) })}</span>
        </p>
      </>
    ) : null,
  }
}

/** Buttons kept in place but inactive, with the one sentence that says why (#897). */
function HeldActions({ labels, why }: { labels: string[]; why: string }) {
  return (
    <>
      {labels.map((label) => (
        <button
          key={label}
          type="button"
          className="iv-button iv-button--secondary"
          aria-disabled="true"
          aria-describedby="bo80-held"
        >
          {label}
        </button>
      ))}
      <p className="iv-note bo-foot-why" id="bo80-held">
        <Icon name="info" />
        <span>{why}</span>
      </p>
    </>
  )
}
