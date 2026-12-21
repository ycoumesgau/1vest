import type { Locale, MessageKey } from '@1vest/i18n'
import { formatAmount, ofName } from '@1vest/ui'
import { say } from './format'

/** `GET …/subscriptions/{id}/amount-limits` (#897): what the amount step says before any entry. */
export type AmountLimits = {
  minimum: number | null
  minimumUnits: number | null
  minimumBasis: 'initial' | 'cumulated' | null
  floor: number
  maximum: number | null
  subscribedInFund: number
  pendingInFund: number
  inClass: boolean
  inFund: boolean
  waived: boolean
  least: number | null
  most: number | null
  noDistributionFee: boolean
}

/**
 * PAR-31 step 2 before the entry (#897; D2 v170 `PAR-31-minimum` 3 a to 3 f, D2 v186
 * `PAR-31-plafond` 5 a to 5 d and 6): the help under « Montant investi », the sentence of each
 * refusal in the screen's words (never « Saisissez un montant en euros »), the field disabled
 * once the maximum is reached, and a class without distribution fee at 0 %, read only.
 */
export function amountSay(
  limits: AmountLimits | null,
  ctx: { code: string; fund: string; female: boolean },
  l: Locale,
): {
  help: string | null
  /** The maximum reached (5 d): no entry, no « Continuer »; not an error. */
  reached: boolean
  errors: Partial<Record<'below_minimum' | 'below_access_floor' | 'above_maximum', string>>
  /** The class takes no distribution fee (6): its help, and the field at 0 %, read only. */
  noFee: string | null
} {
  if (!limits) return { help: null, reached: false, errors: {}, noFee: null }
  const f = ctx.female ? '.f' : ''
  const key = (k: string) => `partner.amount.${k}${f}` as MessageKey
  const plain = (k: string) => `partner.amount.${k}` as MessageKey
  const euros = (cents: number) => formatAmount(cents / 100, { locale: l, decimals: 0 })
  const values = {
    code: ctx.code,
    of: ofName(ctx.fund, l),
    held: euros(limits.subscribedInFund + limits.pendingInFund),
    minimum: limits.minimum === null ? '' : euros(limits.minimum),
    maximum: limits.maximum === null ? '' : euros(limits.maximum),
    least: limits.least === null ? '' : euros(limits.least),
    most: limits.most === null ? '' : euros(Math.max(0, limits.most)),
    floor: euros(limits.floor),
  }
  const cumulated = limits.minimumBasis === 'cumulated'
  const held = limits.subscribedInFund + limits.pendingInFund > 0
  const noFee = limits.noDistributionFee ? say(plain('no_fee'), l, values) : null
  const errors: ReturnType<typeof amountSay>['errors'] = {}

  // The maximum (5): reached, nothing is taken; else its range, before the minimum's line.
  if (limits.most !== null && limits.most <= 0)
    return { help: say(key('max.reached'), l, values), reached: true, errors, noFee }
  if (limits.most !== null) {
    errors.above_maximum = cumulated
      ? held
        ? say(key('max.refused.held'), l, values)
        : say(plain('max.refused.total'), l, values)
      : say(plain('max.refused'), l, values)
  }
  // The floor first when it is above the class's minimum (3 f).
  if (limits.floor > 0 && limits.least === limits.floor) {
    const text = say(plain('floor'), l, values)
    errors.below_access_floor = text
    return { help: text, reached: false, errors, noFee }
  }
  if (limits.floor > 0) errors.below_access_floor = say(plain('floor'), l, values)
  if (limits.most !== null && cumulated) {
    // 5 a, 5 b: the range on the total, what the holder already subscribed said.
    errors.below_minimum = say(plain('min.refused.total'), l, values)
    return {
      help: held
        ? say(key('max.held'), l, values)
        : say(plain(limits.least ? 'range' : 'max'), l, values),
      reached: false,
      errors,
      noFee,
    }
  }
  if (limits.minimum === null || limits.minimum <= 0 || limits.waived)
    return {
      help: limits.most !== null ? say(plain('max.each'), l, values) : null,
      reached: false,
      errors,
      noFee,
    }
  if (cumulated) {
    // 3 c, 3 d, 3 e: what is left to reach the minimum on the total, or nothing.
    errors.below_minimum = say(plain('min.refused.total'), l, values)
    return {
      help: !held
        ? say(plain('min.first'), l, values)
        : limits.least
          ? say(key('min.left'), l, values)
          : say(key('min.reached'), l, values),
      reached: false,
      errors,
      noFee,
    }
  }
  if (limits.minimumBasis === 'initial') {
    // 3 a, 3 b: on the first subscription of the class only.
    errors.below_minimum = say(plain('min.first'), l, values)
    return {
      help: limits.inClass ? say(key('min.held'), l, values) : say(plain('min.first'), l, values),
      reached: false,
      errors,
      noFee,
    }
  }
  errors.below_minimum = say(plain('min.each'), l, values)
  return { help: say(plain('min.each'), l, values), reached: false, errors, noFee }
}
