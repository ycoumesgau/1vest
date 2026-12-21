import type { Fund, ShareClass, Subscription } from './core'
import type { Texts } from './text'

/** The statuses of an order still on its way (not issued, not rejected, not cancelled). */
export const IN_PROGRESS = [
  'draft',
  'awaiting_investor',
  'awaiting_adviser',
  'awaiting_signature',
  'under_review',
  'info_requested',
  'approved',
  'funded',
]

/**
 * « préparée par votre conseiller »: an advised order she did not open herself. Her own, opened
 * from « Souscrire » (INV-31), goes through her adviser all the same but was not prepared by them
 * (D1 v236); one our team entered from her adviser's paper form was. `me` unknown, every advised
 * order reads as before.
 */
export const preparedByAdviser = (
  sub: Pick<Subscription, 'channel' | 'initiatorUserId'>,
  me?: string | null,
) => sub.channel === 'advised' && (!me || sub.initiatorUserId !== me)

/** The fund and the share class an order names, from the catalogue (closed funds included). */
export function fundOf(sub: Pick<Subscription, 'fundId' | 'shareClassId'>, catalogue: Fund[]) {
  const fund = catalogue.find((f) => f.id === sub.fundId) ?? null
  const shareClass: ShareClass | null =
    fund?.shareClasses.find((c) => c.id === sub.shareClassId) ?? null
  return { fund, shareClass }
}

/** The total the client pays: the amount and the entry fee on it (cents). */
export function totalOf(sub: Pick<Subscription, 'amount' | 'entryFeeBp'>) {
  const amount = sub.amount ?? 0
  const fee = Math.round((amount * (sub.entryFeeBp ?? 0)) / 10_000)
  return { amount, fee, total: amount + fee }
}

/** « Part A · 20 000,00 € · préparée par votre conseiller » (D1 `Accueil`). */
export function orderLine(
  sub: Subscription,
  shareClass: ShareClass | null,
  x: Texts,
  extra: string[] = [],
) {
  return [
    shareClass ? x.say('inv.order.class', { code: shareClass.code }) : null,
    sub.amount != null ? x.money(sub.amount, sub.currency) : null,
    ...extra,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** A fund whose units may carry a tax regime of favour (FCPR fiscal, FCPI, FIP): INV-52 asks. */
export { taxRegimeOf } from '@1vest/portal/tax'

/**
 * Whether signing the form signs a mandate too (D1 `SignatureMandat`): `core` signs one in the
 * same act when the order pays by direct debit and none is in force (`mandateAtSignature`). Before
 * a first signature `core`'s `mandateToSign` is false (it speaks of a signed order), so the
 * portal reads the method and the mandate in force instead.
 */
export const signsMandate = (sub: Pick<Subscription, 'paymentMethod'>) =>
  sub.paymentMethod.method === 'direct_debit' && !sub.paymentMethod.mandate

/**
 * The mandate the confirmation stamps « signé avec le même code »: the one `core` wrote in the
 * same act as the form (both at one time), never one kept from an earlier signature.
 */
export const mandateSignedWith = (sub: Pick<Subscription, 'paymentMethod' | 'signedAt'>) => {
  const mandate = sub.paymentMethod.mandate
  return mandate && sub.signedAt && Date.parse(mandate.signedAt) === Date.parse(sub.signedAt)
    ? mandate
    : null
}

/**
 * INV-52 « Demander une modification »: offered only where `core` opens it (an advised order
 * waiting for the signature, the signatory only).
 */
export const askable = (sub: { actions: string[] }) => sub.actions.includes('ask_change')

/**
 * The most a message to the adviser holds, as `core` takes it (INV-52), and a cancel reason
 * (INV-34, D1 v176 `SuiviAnnulerLong`), which only the portal caps for now.
 */
export const REASON_MOST = 1000

/**
 * A reference shown in a line of text, whose hyphens never break it at the end of a line
 * (« SOUS‑2026‑00041 », D1's non-breaking hyphens). Display only: a reference to copy keeps its
 * plain hyphens.
 */
export const unbroken = (reference: string) => reference.replaceAll('-', '‑')

/**
 * A class's minimum in units when it has no unit value yet to read it at: her subscription
 * cannot be taken (#617; D1 v259 `MontantMinimumParts`). Null for a minimum in euros, or once a
 * value is published.
 */
export const unitsWithoutNav = (
  cls: { minimumUnits?: number | null; nav?: { value: string } | null } | null | undefined,
) => (cls?.minimumUnits && !cls.nav ? cls.minimumUnits : null)
