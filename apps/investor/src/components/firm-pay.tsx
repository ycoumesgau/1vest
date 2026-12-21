import type { Texts } from '@/lib/text'

/**
 * « Ce que reçoit le cabinet de votre conseiller » (INV-54, advised channel: D1 v288 `Signature`
 * and its states, D1 suite v36 `SignatureRemuneration`, #148): the entry fee the adviser set, and
 * the firm's yearly share of the management fee, both always there, even at zero; then the
 * sentence for the case. The figures are PAR-31's (rule 6): the agreement's rate on the class and
 * the class's published management fee. Never in the direct channel.
 */
export function FirmPay({
  firm,
  amount,
  fee,
  feeBp,
  shareBp,
  managementFeeBp,
  currency,
  x,
}: {
  firm: string
  /** Cents: the amount invested, and the entry fee on it. */
  amount: number
  fee: number
  feeBp: number
  /** The agreement's yearly rate on the class, of the units' value; null when it sets none. */
  shareBp: number | null
  /** The class's management fee as published; null when it publishes none. */
  managementFeeBp: number | null
  currency: string
  x: Texts
}) {
  const hasFee = fee > 0
  const hasShare = shareBp != null && shareBp > 0
  const note = hasFee
    ? hasShare
      ? 'inv.sign.firm.note.both'
      : 'inv.sign.firm.note.fee'
    : hasShare
      ? 'inv.sign.firm.note.share'
      : 'inv.sign.firm.note.neither'
  return (
    <section className="iv-box" aria-labelledby="r-cabinet">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="r-cabinet">
          {x.say('inv.sign.firm.title')}
        </h2>
      </div>
      <dl className="iv-kv iv-kv--stacked">
        <dt>{x.say('inv.sign.firm.fee')}</dt>
        <dd className="iv-tnum">
          {x.money(fee, currency)}
          <span className="iv-mark">
            {hasFee
              ? x.say('inv.sign.firm.fee.meta', { rate: x.rate(feeBp) })
              : x.say('inv.sign.firm.fee.none')}
          </span>
        </dd>
        <dt>{x.say('inv.sign.firm.share')}</dt>
        <dd className="iv-tnum">
          {hasShare ? (
            <>
              {x.say('inv.sign.firm.share.value', {
                amount: x.euros(Math.round((amount * shareBp) / 10_000), currency),
              })}
              <span className="iv-mark">
                {managementFeeBp
                  ? x.say('inv.sign.firm.share.meta.fee', {
                      rate: x.rate(shareBp, 2),
                      share: x.rate(Math.round((shareBp * 10_000) / managementFeeBp), 0),
                    })
                  : x.say('inv.sign.firm.share.meta', { rate: x.rate(shareBp, 2) })}
              </span>
            </>
          ) : (
            <>
              {x.say('inv.sign.firm.share.none')}
              <span className="iv-mark">{x.say('inv.sign.firm.share.none.meta')}</span>
            </>
          )}
        </dd>
      </dl>
      <p className="iv-t-caption iv-muted inv-mt12">{x.say(note, { firm })}</p>
    </section>
  )
}
