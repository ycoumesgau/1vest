import { parisDay as typedToDay } from './paper'

/**
 * BO-21 « Adresse de résidence » with the proof of address the piece received carries (D3 v137
 * `BO-21-saisir-justificatif`, issue #356): its kind and its date, sent in block `contact`'s
 * `proof` with the piece and its origin, as core takes it (`files/fields.ts`).
 */

/** `core`'s kinds of proof (`PROOF_TYPES`), in D1 and D2's order. */
export const PROOF_TYPES = [
  'energy_bill',
  'water_bill',
  'internet_or_landline_bill',
  'tax_notice',
  'home_insurance',
] as const
export type ProofType = (typeof PROOF_TYPES)[number]

/** BO-94's longest age of a proof when it lists none (`core`'s `FILE_DEFAULTS.proofMonths`). */
export const PROOF_MONTHS = 3
/** A home insurance certificate's, its own row (`core`'s `FILE_DEFAULTS.validity`, D3 v191). */
export const HOME_INSURANCE_MONTHS = 3

/** BO-94's longest ages of a proof (« Validité des pièces »): the bills', home insurance's. */
export type ProofMonths = { bills: number; homeInsurance: number }

/** The ages `core`'s `file-choices` lists, each its default when it lists none. */
export function proofMonthsOf(
  choices: { proofMaxMonths?: number; homeInsuranceMonths?: number } | null | undefined,
): ProofMonths {
  return {
    bills: choices?.proofMaxMonths ?? PROOF_MONTHS,
    homeInsurance: choices?.homeInsuranceMonths ?? HOME_INSURANCE_MONTHS,
  }
}

/** The months a kind of proof is held to: home insurance its own, every other the bills'. */
export const monthsOf = (type: string, months: ProofMonths) =>
  type === 'home_insurance' ? months.homeInsurance : months.bills

/** The dialog's fields of a proof, beside the address's. */
export const PROOF_FIELDS = ['proofType', 'proofDate'] as const

/**
 * Block `contact`'s `proof`, or the first field it misses. Only from a piece received (e-mail or
 * post), which it names; a proof dated after today, or after the day the piece was received, is
 * refused, as « Date du justificatif » asks a day it was issued. One older than BO-94's months when received is signalled, not refused:
 * the entry is saved as without a proof (D3 v138 `-justificatif-etats`), null.
 */
export function proofData(
  typed: { proofType?: string; proofDate?: string },
  piece: { documentId: string; source: string; receivedOn: string; today: string },
  months: ProofMonths,
): { proof: Record<string, string> | null } | { error: string } {
  const type = PROOF_TYPES.find((t) => t === (typed.proofType ?? '').trim())
  if (!type) return { error: 'invalid.proof.type.required' }
  const written = (typed.proofDate ?? '').trim()
  if (!written) return { error: 'invalid.proof.date.required' }
  const date = typedToDay(written)
  if (!date) return { error: 'invalid.proof.date.invalid' }
  if (date > piece.today) return { error: 'invalid.proof.date.future' }
  if (!piece.documentId || (piece.source !== 'email' && piece.source !== 'post')) {
    return { error: 'invalid.document.required' }
  }
  // Issued after the piece came, it cannot be the one received in it.
  if (date > piece.receivedOn) return { error: 'invalid.proof.date.received' }
  if (proofAge(type, written, months, piece.receivedOn) === 'old') return { proof: null }
  return {
    proof: {
      type,
      date,
      documentId: piece.documentId,
      source: piece.source,
      receivedOn: piece.receivedOn,
    },
  }
}

/**
 * The day `months` months after `day` (`YYYY-MM-DD`), compared as text: a day past the month's
 * end (« 2026-11-31 ») sorts as its last day would, before the next month's first.
 */
function monthsAfter(day: string, months: number) {
  const [y, m, d] = day.split('-') as [string, string, string]
  const total = Number(y) * 12 + (Number(m) - 1) + months
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-${d}`
}

/**
 * How old a proof is when received (D3 v138 `-justificatif-etats`, BO-94's « Validité des
 * pièces »: the bills' months, a home insurance certificate's own): `fresh` within its months, `old` past them (signalled, and saved as without a proof), `any` for
 * a tax notice (« le dernier avis reçu : valable quelle que soit sa date »); null with no kind,
 * while its date is not a day, or after the day it came.
 */
export function proofAge(
  type: string,
  typedDate: string,
  months: ProofMonths,
  /** The day the piece was received, `YYYY-MM-DD`. */
  receivedOn: string,
): 'fresh' | 'old' | 'any' | null {
  const day = typedToDay(typedDate.trim())
  // No kind chosen, no age: the save asks one first.
  if (!(PROOF_TYPES as readonly string[]).includes(type) || !day || day > receivedOn) return null
  if (type === 'tax_notice') return 'any'
  return monthsAfter(day, monthsOf(type, months)) >= receivedOn ? 'fresh' : 'old'
}

/** The words of « Justificatif de domicile : facture … du 05/11/2026, au nom de …, à cette adresse. » */
export type ProofWords = {
  /** With `{{proof}}`. */
  sentence: string
  types: Readonly<Record<string, string>>
  /** With `{{date}}`. */
  on: string
  /** « au nom de Mathilde Aubrac », the holder named; « au nom de {{name}} », another read. */
  name: string
  nameRead: string
  /** « à un autre nom », when the name read is not given. */
  nameOther: string
  /** « à cette adresse »; « au {{address}} », another read; « à une autre adresse ». */
  here: string
  hereRead: string
  hereOther: string
}

export type ProofRead = {
  type: string | null
  date: string | null
  nameMatches: boolean | null
  addressMatches: boolean | null
  /** The name and the address the proof bears, as written (core, after #357); null when not read. */
  name?: string | null
  line1?: string | null
  postalCode?: string | null
  city?: string | null
}

/** Lower case, no accents, letters and digits only, one space: how core compares two writings. */
const plain = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/**
 * Whether the proof is at the address the window holds now (INV-42, rule 3, as core checks it:
 * the same postal code and street line): null when either side lacks one. Before core gives the
 * address read, its own check stands while the fields keep the address it read.
 */
export function proofAtAddress(
  proof: ProofRead,
  typed: { line1: string; postalCode: string },
  read: { line1: string | null; postalCode: string | null } | null,
): boolean | null {
  const line1 = typed.line1.trim()
  const postalCode = typed.postalCode.trim()
  if (proof.line1 !== undefined || proof.postalCode !== undefined) {
    if (!line1 || !postalCode || !proof.line1 || !proof.postalCode) return null
    return plain(proof.line1) === plain(line1) && plain(proof.postalCode) === plain(postalCode)
  }
  const kept = !!read && read.line1 === line1 && read.postalCode === postalCode
  return kept ? proof.addressMatches : null
}

/** The address a proof bears, on one line: « 6 rue des Tanneurs, 69005 Lyon ». */
export const proofAddress = (proof: ProofRead) =>
  [proof.line1, [proof.postalCode, proof.city].filter(Boolean).join(' ')]
    .filter((v) => !!v)
    .join(', ')

/**
 * The proof read, as « Lu dans … » says it (D3 v138 `-justificatif-etats`, 9): its kind, its day,
 * then whether it is in her name and at this address; a check not made says nothing. Empty when
 * nothing of a proof was read.
 */
export function proofSentence(
  proof: ProofRead,
  words: ProofWords,
  day: (iso: string) => string,
  /** At the address the window holds (`proofAtAddress`). */
  here: boolean | null = proof.addressMatches,
): string {
  const kind = proof.type ? words.types[proof.type] : undefined
  const on = proof.date ? words.on.replace('{{date}}', day(proof.date)) : ''
  const what = [kind, on].filter(Boolean).join(' ')
  if (!what) return ''
  const check = (v: boolean | null, yes: string, no: string) => (v === null ? '' : v ? yes : no)
  const where = proofAddress(proof)
  const parts = [
    what,
    check(
      proof.nameMatches,
      words.name,
      proof.name ? words.nameRead.replace('{{name}}', proof.name) : words.nameOther,
    ),
    check(here, words.here, where ? words.hereRead.replace('{{address}}', where) : words.hereOther),
  ].filter(Boolean)
  return words.sentence.replace('{{proof}}', parts.join(', '))
}

/** What a proof is called in the notes: « la facture », « l'avis », « l'attestation ». */
export const proofNoun = (type: string) =>
  type === 'tax_notice' ? 'notice' : type === 'home_insurance' ? 'certificate' : 'bill'

/** The notes under the proof, by key (D3 v138 `-justificatif-etats`, 3 to 6). */
export type ProofNote = {
  tone: 'ok' | 'warning' | 'info'
  key:
    | 'matches'
    | 'none'
    | 'name.false'
    | 'address.false'
    | 'name.only'
    | 'address.only'
    | 'name.unknown'
    | 'address.unknown'
}

/**
 * What the reading's checks of the name and the address say: both hold, a tick; one differs, a
 * warning, and the save is allowed (« le point lui sera montré à sa confirmation »); neither
 * compared, a note to check them on the piece; one compared, what is seen, then what is not.
 */
export function proofNotes(name: boolean | null, address: boolean | null): ProofNote[] {
  if (name === true && address === true) return [{ tone: 'ok', key: 'matches' }]
  if (name === null && address === null) return [{ tone: 'info', key: 'none' }]
  if (name === true && address === null) return [{ tone: 'info', key: 'name.only' }]
  if (address === true && name === null) return [{ tone: 'info', key: 'address.only' }]
  const notes: ProofNote[] = []
  if (name === false) notes.push({ tone: 'warning', key: 'name.false' })
  if (address === false) notes.push({ tone: 'warning', key: 'address.false' })
  if (name === null) notes.push({ tone: 'info', key: 'name.unknown' })
  if (address === null) notes.push({ tone: 'info', key: 'address.unknown' })
  return notes
}
