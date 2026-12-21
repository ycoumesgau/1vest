/**
 * The checks of a paper form and its mandate against the order (#243, D2 PAR-33 « Déposer un
 * bulletin signé sur papier »), from what the automatic reading found. Pure: the reading is the
 * engine's, the verdict is ours, and a person checks before filing (foundations 11.1, 3).
 */
import { compactIban } from '../payments/mandate'

/** What the reading found on the form; `null` where it found nothing. */
export type FormRead = {
  subscriber: string | null
  fund: string | null
  shareClass: string | null
  /** In cents. */
  amount: number | null
  /** In basis points. */
  entryFeeBp: number | null
  signed: boolean | null
  /** The day written beside the holder's signature, `YYYY-MM-DD`. */
  signedOn: string | null
  /** The day in the box « Réservé au conseiller », page 4, `YYYY-MM-DD`. */
  receivedOn: string | null
}

export type MandateRead = {
  holder: string | null
  iban: string | null
  signed: boolean | null
  /** The day written beside the holder's signature, `YYYY-MM-DD`; shown, not checked. */
  signedOn?: string | null
  /** How many pages the scan has, as the engine counted them; shown, not checked. */
  pageCount?: number | null
}

/** The order as it stands, to compare. */
export type FormExpected = {
  subscriber: string
  /** The fund's names: its name and its short name, either on the form. */
  fund: string[]
  shareClass: string
  amount: number
  entryFeeBp: number
  /** The day the adviser attested, the order came to « À signer »: a signature dates from it. */
  attestedOn: string
  /** Today, a Paris day: a signature is not dated after it. */
  today: string
}

export type MandateExpected = { holder: string; iban: string }

export type Check = 'conform' | 'differs' | 'missing'
export type FormChecks = {
  subscriber: Check
  fundAndClass: Check
  amountAndFees: Check
  signature: Check
}
export type MandateChecks = { holder: Check; account: Check; signature: Check }

/** Names compared without case, accents, punctuation or the order of their words. */
export const sameName = (a: string, b: string) => {
  const words = (s: string) =>
    s
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean)
      .sort()
      .join(' ')
  return words(a) !== '' && words(a) === words(b)
}

const check = (found: boolean | null, ok: boolean): Check =>
  found === null ? 'missing' : ok ? 'conform' : 'differs'

/** A day read in the box of page 4 that may be filed: from the attestation to today. */
const fileable = (day: string | null, expected: FormExpected) =>
  day !== null && day >= expected.attestedOn && day <= expected.today

export function checkForm(read: FormRead, expected: FormExpected): FormChecks {
  const has = (v: unknown) => (v === null ? null : true)
  return {
    subscriber: check(
      has(read.subscriber),
      read.subscriber !== null && sameName(read.subscriber, expected.subscriber),
    ),
    fundAndClass: check(
      read.fund === null || read.shareClass === null ? null : true,
      read.fund !== null &&
        read.shareClass !== null &&
        expected.fund.some((name) => sameName(read.fund as string, name)) &&
        sameName(read.shareClass, expected.shareClass),
    ),
    amountAndFees: check(
      read.amount === null || read.entryFeeBp === null ? null : true,
      read.amount === expected.amount && read.entryFeeBp === expected.entryFeeBp,
    ),
    // Signed, and dated from the attestation to the day the form arrived (the box of page 4
    // when it reads as a day that may be filed, else today): a form signed before it is not
    // this order, and a form is not signed after it came back (BO-21: `after_receipt`).
    signature: check(
      read.signed === null || (read.signed && read.signedOn === null) ? null : true,
      read.signed === true &&
        read.signedOn !== null &&
        read.signedOn >= expected.attestedOn &&
        read.signedOn <= expected.today &&
        (!fileable(read.receivedOn, expected) || read.signedOn <= (read.receivedOn as string)),
    ),
  }
}

export function checkMandate(read: MandateRead, expected: MandateExpected): MandateChecks {
  return {
    holder: check(
      read.holder === null ? null : true,
      read.holder !== null && sameName(read.holder, expected.holder),
    ),
    account: check(
      read.iban === null ? null : true,
      read.iban !== null && compactIban(read.iban) === compactIban(expected.iban),
    ),
    signature: check(read.signed, read.signed === true),
  }
}

/** Every check conform: anything else blocks the filing. */
export const conform = (checks: Record<string, Check>) =>
  Object.values(checks).every((c) => c === 'conform')
