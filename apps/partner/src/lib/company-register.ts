import type { Locale, MessageKey } from '@1vest/i18n'
import type { CompanyOwnership, CompanyRegister } from './company-core'
import { percentOf } from './company-graph'
import { say } from './format'

/**
 * Step 2 compared with the register of beneficial owners (D2 v198 `PAR-22-societe-etats` 1):
 * « Conforme au registre des bénéficiaires effectifs. Étienne Rouvière y figure seul, avec 100 %
 * du capital. », when the register names the same people as the graph's beneficial owners, at
 * the same share, on validated links only. A gap, or a register that holds nothing, is not drawn: nothing is said (#1290).
 */
export function registerCheck(
  register: CompanyRegister | null,
  ownership: Pick<CompanyOwnership, 'candidates'>,
  female: (personId: string) => boolean,
  locale: Locale,
): { title: string; text: string } | null {
  const owners = register?.owners
  if (!owners || owners.length === 0) return null
  // Only the owners of validated links: a dashed link to validate is never « conforme ».
  const declared = new Map(
    ownership.candidates.filter((c) => !c.toValidate).map((c) => [c.personId, c.shareBp]),
  )
  const same =
    declared.size === owners.length &&
    owners.every(
      (o) =>
        declared.has(o.personId) &&
        (o.percentBp === null || declared.get(o.personId) === o.percentBp),
    )
  if (!same) return null
  const title = say('partner.company.own.register.title', locale)
  const gap = say('partner.company.own.register.gap', locale)
  const [one] = owners
  if (owners.length === 1 && one) {
    const f = female(one.personId) ? '.f' : ''
    return {
      title,
      text: `${
        one.percentBp === null
          ? say(`partner.company.own.register.alone${f}` as MessageKey, locale, { name: one.name })
          : say(`partner.company.own.register.alone.share${f}` as MessageKey, locale, {
              name: one.name,
              share: percentOf(one.percentBp, locale),
            })
      } ${gap}`,
    }
  }
  return {
    title,
    text: `${say('partner.company.own.register.many', locale, {
      names: owners
        .map((o) =>
          o.percentBp === null ? o.name : `${o.name} (${percentOf(o.percentBp, locale)})`,
        )
        .join(', '),
    })} ${gap}`,
  }
}
