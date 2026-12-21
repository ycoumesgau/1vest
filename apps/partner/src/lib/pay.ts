import type { Locale, MessageKey } from '@1vest/i18n'
import { formatPercent, ofName } from '@1vest/ui'
import type { HoldReason, Quarter } from './core'
import { day, say } from './format'

/**
 * The remuneration screens' formats (lot 8, #148): a quarter in words, a rate. `core` gives
 * rates in basis points, of the base (0,81 %) or of the management fee (45 %).
 */

/** « 3e trimestre 2026 ». */
export const quarterName = (p: Quarter, locale: Locale) =>
  say(`partner.pay.quarter.${p.q}` as MessageKey, locale, { year: p.year })

/** « 1er et 2e », « Q1 and Q2 ». */
export function quarterList(quarters: Quarter[], locale: Locale) {
  const names = quarters.map((p) => say(`partner.pay.quarter.short.${p.q}` as MessageKey, locale))
  if (names.length < 2) return names.join('')
  return `${names.slice(0, -1).join(', ')}${say('partner.pay.and', locale)}${names.at(-1)}`
}

/** A percentage: « 0,81 % », « 45 % » (the decimals a value needs, up to `decimals`). */
export function percent(value: number, locale: Locale, decimals = 2, fixed = true) {
  const d = fixed ? decimals : Number.isInteger(value) ? 0 : decimals
  return formatPercent(value, { locale, decimals: d })
}

/** Basis points of the base, as a yearly rate: 81 → « 0,81 % ». */
export const bpRate = (bp: number, locale: Locale) => percent(bp / 100, locale, 2)

/** « 01/10 » when the period's two days fall in the same year, the whole date otherwise. */
export function fromTo(from: string, to: string, locale: Locale) {
  const a = day(from, locale)
  return {
    from: from.slice(0, 4) === to.slice(0, 4) ? a.slice(0, 5) : a,
    to: day(to, locale),
  }
}

/** The reasons a payment waits, in D2's order (v147, PAR-52 d). */
export const HOLD_ORDER: readonly HoldReason[] = [
  'attestation_missing',
  'bank_details_unverified',
  'agreement_not_in_force',
  'firm_not_registered',
]

/**
 * What a banner offers for a reason (D2 v147, PAR-52 d): the billing details for the account;
 * a message to 1vest for the agreement or the registration. PAR-62, the attestation's own,
 * comes with the households (#93).
 */
export function holdAction(reason: HoldReason): { label: MessageKey; href: string } | null {
  if (reason === 'bank_details_unverified')
    return { label: 'partner.pay.banner.billing', href: '/cabinet' }
  if (reason === 'agreement_not_in_force' || reason === 'firm_not_registered')
    return { label: 'partner.pay.banner.write', href: '/aide' }
  return null
}

/**
 * « d’Hélianthe Patrimoine »: a firm's name after « de », as D2 writes it (PAR-53 « Facture »).
 * The kit's `ofName` keeps « de » before every h, which D2 elides before this one.
 */
export const ofFirm = (name: string, locale: Locale) =>
  /^h/i.test(name) ? say('ui.of.vowel', locale, { name }) : ofName(name, locale)
