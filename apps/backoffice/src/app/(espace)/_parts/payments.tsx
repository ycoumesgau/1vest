import type { BadgeTone } from '@1vest/ui'
import type { Funds, Payment, Subscription } from '../../../lib/core'
import type { Words } from '../../../lib/say'

/**
 * The payments of an order (D3 v92, `BO-21-paiement`, `BO-80-paiements`): its funds by state and
 * its payment lines. The states' words are those of foundations 7.1 and 9 (Q14).
 */
const tones: Record<string, BadgeTone> = {
  expected: 'neutral',
  received: 'info',
  matched: 'success',
  mismatch: 'warning',
  rejected: 'error',
  refunded: 'neutral',
  cancelled: 'neutral',
}

/** A payment's state: « Prélevé » for a debit collected that is not final yet. */
export function paymentState(p: Payment) {
  const clearing = p.method === 'direct_debit' && p.status === 'received'
  const key = clearing ? 'clearing' : p.status
  return { key, tone: clearing ? ('info' as const) : (tones[p.status] ?? 'neutral') }
}

export function PaymentBadge({ p, w }: { p: Payment; w: Words }) {
  const state = paymentState(p)
  return (
    <span className={`iv-badge iv-badge--${state.tone}`}>
      {w.say(`bo.payment.state.${state.key}`)}
    </span>
  )
}

/** « Fonds de l'ordre »: asked, matched, collected, to check, refunded, left to pay, surplus. */
export function FundsList({ funds, s, w }: { funds: Funds | null; s: Subscription; w: Words }) {
  const { say } = w
  const rows: [string, number | null | undefined][] = funds
    ? [
        ['asked', funds.asked],
        ['matched', funds.matched],
        ['clearing', funds.clearing],
        ['toCheck', funds.toCheck],
        ['refunded', funds.refunded],
        ['remainder', funds.remainder],
        ['surplus', funds.surplus],
      ]
    : // Before `core` sums the order's funds, what it asks: the amount and its entry fee.
      [
        [
          'asked',
          s.amount === null
            ? null
            : s.amount + Math.round((s.amount * (s.entryFeeBp ?? 0)) / 10_000),
        ],
      ]
  return (
    <dl className="iv-kv bo-kv-num">
      {rows.map(([key, value]) => (
        <div key={key} style={{ display: 'contents' }}>
          <dt>{say(`bo.funds.${key}`)}</dt>
          <dd>{w.money(value ?? 0, s.currency)}</dd>
        </div>
      ))}
    </dl>
  )
}

/** « Lignes de paiement »: one line per payment, its reference, its payer, amount, date, state. */
export function PaymentLines({
  payments,
  holder,
  w,
  id,
  compact,
}: {
  payments: Payment[]
  holder: string
  w: Words
  id: string
  /** In a panel: line, amount, date, state. */
  compact?: boolean
}) {
  const { say } = w
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby={id}>
      <table className="iv-datatable iv-datatable--compact">
        <caption id={id} className={compact ? 'iv-sr' : undefined}>
          {say('bo.payments.lines')}
          {!compact && <small>{say('bo.payments.lines.note')}</small>}
        </caption>
        <thead>
          <tr>
            <th scope="col">{say('bo.payments.col.line')}</th>
            {!compact && <th scope="col">{say('bo.payments.col.reference')}</th>}
            {!compact && <th scope="col">{say('bo.payments.col.payer')}</th>}
            <th scope="col" className="is-num">
              {say('bo.payments.col.amount')}
            </th>
            <th scope="col">{say('bo.payments.col.date')}</th>
            <th scope="col">{say('bo.payments.col.state')}</th>
          </tr>
        </thead>
        <tbody>
          {payments.length === 0 && (
            <tr>
              <td colSpan={compact ? 4 : 6}>{say('bo.payments.none')}</td>
            </tr>
          )}
          {payments.map((p) => {
            const amount = p.receivedAmount ?? p.expectedAmount
            const at = p.receivedAt ?? p.plannedOn ?? p.createdAt ?? null
            return (
              <tr key={p.id}>
                <td>
                  {say(`bo.payments.kind.${p.method}.${p.receivedAt ? 'in' : 'expected'}`)}
                  {compact && <small>{p.reference}</small>}
                </td>
                {!compact && (
                  <td>
                    {p.reference}
                    {p.dedicatedIban && <small>{p.dedicatedIban}</small>}
                  </td>
                )}
                {!compact && (
                  <td>
                    {p.payerName ?? holder}
                    {/* Another payer is `core`'s finding, under the house's tolerance on names;
                        it stays on the payment once compliance accepts the payer. */}
                    {p.mismatchReason === 'payer' && (
                      <small>{say('bo.payments.payer.other')}</small>
                    )}
                  </td>
                )}
                <td className="is-num">{w.money(amount, p.currency)}</td>
                <td>{w.date(at)}</td>
                <td>
                  <PaymentBadge p={p} w={w} />
                  {p.method === 'direct_debit' && p.status === 'received' && p.clearsOn && (
                    <small>{say('bo.payments.clears', { date: w.date(p.clearsOn) })}</small>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
