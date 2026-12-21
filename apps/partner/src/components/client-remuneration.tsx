import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { Badge, KeyValue } from '@1vest/ui'
import type { HolderRemuneration } from '../lib/core'
import { day, money, say } from '../lib/format'
import './client-remuneration.css'

/**
 * « Rémunération perçue sur ce client » (D2 PAR-21 · États, state 4): under the portfolio's
 * value, before the events, for the firm head only (`core` refuses it to another adviser). The
 * year's entry fees and retrocessions; the footnote says which statements, what is still to be
 * paid, a fee to come at the issue of an order in progress, and what the amount is for.
 */
export function ClientRemuneration({
  pay,
  name,
  female,
  locale,
}: {
  pay: HolderRemuneration
  /** The client's name, in « Antoine Mercadier est au cabinet depuis le … » (D2 v203 4 c). */
  name: string
  female: boolean
  locale: Locale
}) {
  const sentence = statementsSentence(pay, { name, female }, locale)
  return (
    <section className="iv-box" aria-labelledby="remuneration-client">
      <div className="iv-box__head">
        <h2 id="remuneration-client" className="iv-box__title">
          {t('partner.client.pay.title', locale)}
        </h2>
        <Badge tone="plain">{String(pay.year)}</Badge>
      </div>
      <KeyValue
        items={[
          {
            key: 'fees',
            label: t('partner.client.pay.fees', locale),
            value: <span className="iv-tnum">{money(pay.entryFees, locale)}</span>,
          },
          {
            key: 'retro',
            label: t('partner.client.pay.retro', locale),
            value: <span className="iv-tnum">{money(pay.retrocessions, locale)}</span>,
          },
        ]}
      />
      <p className="iv-t-footnote iv-muted par-pay-note">
        {[
          sentence,
          pay.feeToCome ? t('partner.client.pay.to_come', locale) : null,
          t(female ? 'partner.client.pay.use.f' : 'partner.client.pay.use', locale),
        ]
          .filter(Boolean)
          .join(' ')}
      </p>
    </section>
  )
}

const quarterOf = (iso: string) => Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1
const ordinal = (q: number, locale: Locale) => t(`partner.client.pay.q.${q}` as MessageKey, locale)

/**
 * The footnote's first sentence (D2 v203, PAR-21 4 b to 4 d): the statements of the year that
 * carry the client, named in order (« Relevé du 3e trimestre », « Relevés des 1er, 2e et 4e
 * trimestres »; the first three together keep « des trois premiers »), with what is not paid; the
 * day the client came to the firm, when this year; or, with no statement yet, the quarter from
 * which units issued this year count.
 */
export function statementsSentence(
  pay: HolderRemuneration,
  who: { name: string; female: boolean },
  locale: Locale,
) {
  const g = who.female ? '.f' : ''
  const qs = pay.quarters
  if (qs.length === 0) {
    const from = pay.since?.by === 'subscription' ? pay.since.on : null
    return from
      ? say(`partner.client.pay.none.from${g}` as MessageKey, locale, {
          year: pay.year,
          date: day(from, locale),
          q: ordinal(quarterOf(from), locale),
        })
      : say(`partner.client.pay.none${g}` as MessageKey, locale, { year: pay.year })
  }
  const named = qs.map((q) => ordinal(q, locale))
  const lead =
    qs.length === 4
      ? t('partner.client.pay.statements.4', locale)
      : qs.join() === '1,2,3'
        ? t('partner.client.pay.statements.3', locale)
        : qs.length === 1
          ? say('partner.client.pay.statements.one', locale, { q: named[0] ?? '' })
          : say('partner.client.pay.statements.some', locale, {
              list: say('partner.client.pay.and', locale, {
                a: named.slice(0, -1).join(', '),
                b: named.at(-1) ?? '',
              }),
            })
  const unpaid =
    pay.pending <= 0
      ? ''
      : pay.pending === pay.retrocessions
        ? t('partner.client.pay.pending.all', locale)
        : say('partner.client.pay.pending', locale, { amount: money(pay.pending, locale) })
  const arrived =
    pay.since?.by === 'arrival'
      ? ` ${say('partner.client.pay.arrived', locale, { name: who.name, date: day(pay.since.on, locale) })}`
      : ''
  return `${lead}${unpaid}.${arrived}`
}
