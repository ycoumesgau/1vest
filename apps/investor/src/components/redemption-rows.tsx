import type { RedemptionDetail, Rounding } from '@1vest/portal/redemptions/server'
import { Badge } from '@1vest/ui'
import { navMoney } from '@/lib/redemption'
import type { Texts } from '@/lib/text'

/**
 * « Fonds et part », then « Parts à racheter » and « Montant estimé » for units asked (D1
 * `RachatConfirmer`, `RachatRecue`); for an amount, the amount asked and the units it is
 * estimated to take, rounded the fund's way (D1 v251 `RachatRecueDirecte`, foundations 6.6).
 */
export function requestRows(
  r: RedemptionDetail,
  x: Texts,
  units: (scaled: number) => string,
  rounding: Rounding,
) {
  const asked = r.estimate?.unitsScaled ?? r.unitsScaled ?? 0
  const decimals = r.shareClass.unitDecimals
  const fund = {
    key: 'fund',
    label: x.say('inv.rach.prepared.fund'),
    value: x.say('inv.rach.prepared.fund.value', { fund: r.fund.name, code: r.shareClass.code }),
  }
  const lastNav = r.nav
    ? { nav: navMoney(r.nav.value, r.currency, x), date: x.day(r.nav.date) }
    : null
  if (r.kind === 'amount' && r.amount != null) {
    const one =
      decimals > 0 ? x.say(`inv.rach.one.${Math.min(decimals, 3)}` as 'inv.rach.one.3') : ''
    const precision =
      decimals > 0 ? x.say('inv.rach.precision.n', { one }) : x.say('inv.rach.precision.0')
    const way = x.say(`inv.rach.way.${rounding}` as 'inv.rach.way.down')
    return [
      fund,
      {
        key: 'amount',
        label: x.say('inv.rach.prepared.amount'),
        value: (
          <span className="iv-tnum">
            {x.money(r.amount, r.currency)}
            <span className="iv-mark">
              {x.say(`inv.rach.amount.paid.${rounding}` as 'inv.rach.amount.paid.down', {
                precision,
              })}
            </span>
          </span>
        ),
      },
      ...(r.estimate && lastNav
        ? [
            {
              key: 'units',
              label: x.say('inv.rach.units.estimated'),
              value: (
                <span className="iv-tnum">
                  <span className="iv-hstack inv-rach-row">
                    {x.say('inv.rach.units.about', {
                      units: units(r.estimate.unitsScaled),
                      held: units(r.position.heldScaled),
                    })}
                    <Badge tone="plain">{x.say('inv.rach.estimate.badge')}</Badge>
                  </span>
                  <span className="iv-mark">
                    {x.say('inv.rach.units.about.mark', {
                      ...lastNav,
                      rounded:
                        decimals > 0
                          ? x.say('inv.rach.rounded.to.n', { one, way })
                          : x.say('inv.rach.rounded.to.0', { way }),
                    })}
                  </span>
                </span>
              ),
            },
          ]
        : []),
    ]
  }
  const navAt = lastNav ? x.say('inv.rach.estimate.units', { units: units(asked), ...lastNav }) : ''
  return [
    fund,
    {
      key: 'units',
      label: x.say('inv.rach.prepared.units'),
      value: (
        <span className="iv-tnum">
          {x.say('inv.rach.prepared.units.value', {
            units: units(asked),
            held: units(r.position.heldScaled),
          })}
        </span>
      ),
    },
    ...(r.estimate
      ? [
          {
            key: 'estimate',
            label: x.say('inv.rach.prepared.estimate'),
            value: (
              <span className="iv-tnum">
                <span className="iv-hstack inv-rach-row">
                  {x.money(r.estimate.amount, r.currency)}
                  <Badge tone="plain">{x.say('inv.rach.estimate.badge')}</Badge>
                </span>
                <span className="iv-mark">{`${navAt} ${x.say('inv.rach.estimate.later')}`}</span>
              </span>
            ),
          },
        ]
      : []),
  ]
}

/**
 * The request's figures in the app's sign sheet (D1 v256 `MRachatConfirmerFaceId`): « Parts à
 * racheter » and « Montant estimé », or for an amount « Montant demandé » and « Parts
 * estimées », each estimate with its badge, without the marks of the page.
 */
export function sheetFigures(r: RedemptionDetail, x: Texts, units: (scaled: number) => string) {
  const held = units(r.position.heldScaled)
  const estimated = (value: string) => (
    <span className="iv-hstack inv-rach-row">
      {value}
      <Badge tone="plain">{x.say('inv.rach.estimate.badge')}</Badge>
    </span>
  )
  if (r.kind === 'amount' && r.amount != null)
    return [
      {
        label: x.say('inv.rach.prepared.amount'),
        value: <span className="iv-tnum">{x.money(r.amount, r.currency)}</span>,
      },
      ...(r.estimate
        ? [
            {
              label: x.say('inv.rach.units.estimated'),
              value: estimated(
                x.say('inv.rach.units.about', { units: units(r.estimate.unitsScaled), held }),
              ),
            },
          ]
        : []),
    ]
  const asked = r.estimate?.unitsScaled ?? r.unitsScaled ?? 0
  return [
    {
      label: x.say('inv.rach.prepared.units'),
      value: x.say('inv.rach.prepared.units.value', { units: units(asked), held }),
    },
    ...(r.estimate
      ? [
          {
            label: x.say('inv.rach.prepared.estimate'),
            value: estimated(x.money(r.estimate.amount, r.currency)),
          },
        ]
      : []),
  ]
}
