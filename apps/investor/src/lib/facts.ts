import type { Fund, ShareClass } from './core'
import { legalFormOf } from './positions'
import type { Texts } from './text'

/**
 * The key facts of a fund and its class, only as `core` publishes them (rule 9): a fact `core`
 * does not have is left out, never drawn from an example.
 */
export function factsOf(fund: Fund | null, cls: ShareClass | null, x: Texts) {
  const facts: { label: string; value: string; sub?: string }[] = []
  if (fund?.riskIndicator)
    facts.push({
      label: x.say('inv.fact.risk'),
      value: x.say('inv.fact.risk.value', { n: fund.riskIndicator }),
    })
  if (fund?.horizonYears)
    facts.push({
      label: x.say('inv.fact.horizon'),
      value: x.say('inv.fact.horizon.value', { n: fund.horizonYears }),
      sub: x.say('inv.fact.horizon.sub'),
    })
  if (cls?.entryFeeCapBp != null)
    facts.push({
      label: x.say('inv.fact.entry'),
      value: x.say('inv.fact.atmost', { rate: x.rate(cls.entryFeeCapBp) }),
    })
  if (cls?.ongoingCostsBp != null)
    facts.push({
      label: x.say('inv.fact.ongoing'),
      value: x.say('inv.fact.peryear', { rate: x.rate(cls.ongoingCostsBp, 2) }),
    })
  return facts
}

/** « FCPR fiscal evergreen, ouvert à la souscription »; « FCPR · ELTIF à durée fixe, … » (D1 v254). */
export function kindOf(fund: Fund, x: Texts) {
  const open = fund.openForSubscription ? x.say('inv.fund.open') : x.say('inv.fund.closed')
  const type =
    fund.fundType === 'evergreen' ? x.say('inv.fund.evergreen') : x.say('inv.fund.closed_ended')
  return x.say('inv.fund.kind', { form: legalFormOf(fund), type, open })
}

/** « 20 000 € au moins · frais d'entrée de 4 % au plus ». */
export function classLine(cls: ShareClass, x: Texts) {
  return [
    cls.minimumAmount != null
      ? x.say('inv.class.min', {
          amount: x.money(cls.minimumAmount, cls.currency).replace(/[,.]00(?=\s| |€|$)/, ''),
        })
      : null,
    cls.entryFeeCapBp != null ? x.say('inv.class.fee', { rate: x.rate(cls.entryFeeCapBp) }) : null,
  ]
    .filter(Boolean)
    .join(' · ')
}
