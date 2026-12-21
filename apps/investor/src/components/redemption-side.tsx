import type { RedemptionDates } from '@1vest/portal/redemptions/server'
import { DemoTag, KeyValue } from '@1vest/ui'
import { Term } from '@/components/lexicon'
import { datesText, hasEnded, ibanText, navMoney, scaledText } from '@/lib/redemption'
import type { Texts } from '@/lib/text'

/**
 * INV-26's side column (D1 v236 `Rachat`, `RachatRecue`): « Votre position » and « Les dates de
 * votre rachat », the same on every state of a request until it ends. Once ended (D1 v255
 * `RachatTermineeEtats`), « Votre position » values the units left at the last published value,
 * marked when it is an example (rule 9), and « Les dates de votre rachat » goes: its dates are in
 * « Les étapes ».
 */
export function RedemptionSide({
  x,
  heldScaled,
  unitDecimals,
  nav,
  value,
  currency,
  dates,
  account,
  status,
}: {
  x: Texts
  heldScaled: number
  unitDecimals: number
  nav: { date: string; value: string; example?: boolean } | null
  value: number | null
  currency: string
  dates: RedemptionDates
  account: { iban: string | null; ibanEnd: string } | null
  /** The request's status, null before one is made: once ended, the column changes. */
  status: string | null
}) {
  const ended = status !== null && hasEnded(status)
  const written = datesText(dates, x)
  const mark = (text: string) => <span className="iv-mark">{text}</span>
  return (
    <>
      <section className="iv-box inv-rach-box" aria-labelledby="h-pos">
        <h2 className="iv-t-headline" id="h-pos">
          {x.say('inv.rach.pos.title')}
        </h2>
        <KeyValue
          stacked
          items={[
            {
              key: 'held',
              label: x.say('inv.rach.pos.held'),
              value: <span className="iv-tnum">{scaledText(heldScaled, unitDecimals, x)}</span>,
            },
            ...(nav
              ? [
                  {
                    key: 'nav',
                    label: (
                      <Term slug="valeur-liquidative" locale={x.l}>
                        {x.say('inv.rach.pos.nav')}
                      </Term>
                    ),
                    value: (
                      <span className="iv-tnum">
                        {navMoney(nav.value, currency, x)}
                        {mark(x.say('inv.rach.pos.nav.at', { date: x.day(nav.date) }))}
                        {/* As « Votre demande » marks the execution value (D1 v255). */}
                        {ended && nav.example && (
                          <>
                            {' '}
                            <DemoTag locale={x.l} />
                          </>
                        )}
                      </span>
                    ),
                  },
                ]
              : []),
            ...(value != null
              ? [
                  {
                    key: 'value',
                    label: x.say('inv.rach.pos.value'),
                    value: <span className="iv-tnum">{x.money(value, currency)}</span>,
                  },
                ]
              : []),
          ]}
        />
      </section>
      {!ended && (
        <section className="iv-box inv-rach-box" aria-labelledby="h-cal">
          <h2 className="iv-t-headline" id="h-cal">
            {x.say('inv.rach.dates.title')}
          </h2>
          <KeyValue
            stacked
            items={[
              { key: 'last', label: x.say('inv.rach.dates.last'), value: written.last },
              {
                key: 'central',
                label: (
                  <Term slug="centralisation" locale={x.l}>
                    {x.say('inv.rach.dates.central')}
                  </Term>
                ),
                value: (
                  <>
                    {x.say('inv.rach.dates.central.at', { date: written.central })}
                    {mark(x.say('inv.rach.dates.paris'))}
                  </>
                ),
              },
              {
                key: 'price',
                label: x.say('inv.rach.dates.price'),
                value: x.say('inv.rach.dates.price.value'),
              },
              {
                key: 'payment',
                label: x.say('inv.rach.dates.payment'),
                value: x.say('inv.rach.dates.payment.value'),
              },
              ...(account
                ? [
                    {
                      key: 'account',
                      label: x.say('inv.rach.dates.account'),
                      value: (
                        <>
                          {account.iban
                            ? ibanText(account.iban)
                            : x.say('inv.rach.dates.account.end', { end: account.ibanEnd })}
                          {mark(x.say('inv.rach.dates.account.mark'))}
                        </>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </section>
      )}
    </>
  )
}
