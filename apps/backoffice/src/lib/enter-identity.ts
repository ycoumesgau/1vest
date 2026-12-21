import { BIC, compactIban, ibanValid } from '@1vest/places'
import { typedDay, parisDay as typedToDay } from './paper'

// « Saisir pour le compte de »: « Identité et pièce d'identité » and « Coordonnées bancaires »
// (D3 v132, v133 `BO-21-saisir-identite`, `-banque`), each from a piece received by e-mail or
// post, never a call (D3, 01/12/2026). Pure, so that it is tested without a server.

/** INV-41's pieces (`core`'s `DOCUMENT_TYPES`). */
export const ID_TYPES = ['identity_card', 'passport', 'residence_permit'] as const
/** A card or a permit has two sides; a passport, one page (INV-41). */
export const TWO_SIDES: readonly string[] = ['identity_card', 'residence_permit']
export const CIVILITIES = ['Mme', 'M.'] as const

/** The fields « Identité et pièce d'identité » posts, as `id.{name}`. */
export const ID_FIELDS = [
  'type',
  'number',
  'issuingCountry',
  'issuedOn',
  'expiresOn',
  'civility',
  'lastName',
  'birthName',
  'firstNames',
  'birthDate',
  'birthCountry',
  'birthCommune',
  'birthPlace',
  'nationality',
  /** « A-t-elle une autre nationalité ? »: `yes` or `no`. */
  'other',
  'nationality2',
] as const
export type IdField = (typeof ID_FIELDS)[number]
export type IdentityTyped = Record<IdField, string>

/** The fields « Coordonnées bancaires » posts, as `bank.{name}`. */
export const BANK_FIELDS = ['iban', 'bic', 'accountHolder', 'joint'] as const
export type BankField = (typeof BANK_FIELDS)[number]
export type BankTyped = Record<BankField, string>

/** The piece received the entry rests on, named in the block with its origin (PAR-24). */
export type PieceOf = {
  documentId: string
  source: string
  receivedOn: string
  /**
   * The other side of a card or a permit, dropped as its own piece (D3 v137
   * `-identite-recto`), which the save publishes with the first (core, after #357).
   */
  other?: { documentId: string; side: 'front' | 'back' }
}

const text = (v: unknown) => (typeof v === 'string' ? v : '')
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** `core`'s lengths (`fields.ts`): a longer value is refused, not cut. */
const MAX: Partial<Record<IdField | BankField, number>> = {
  number: 40,
  lastName: 100,
  birthName: 100,
  firstNames: 200,
  birthPlace: 100,
  accountHolder: 200,
}

/** The nationalities a file holds, in their order. */
const nationalitiesIn = (d: Record<string, unknown>) =>
  Array.isArray(d.nationalities)
    ? (d.nationalities as unknown[]).filter((n): n is string => typeof n === 'string')
    : []

/**
 * What the identity entry starts from: the person as the file holds her (D3 `-identite`:
 * « Dans le dossier aujourd'hui : inchangé, comme les champs ci-dessous »), the piece's fields
 * empty, a new piece having come.
 */
export function identityStart(data: Record<string, unknown> | null): IdentityTyped {
  const d = data ?? {}
  const held = nationalitiesIn(d)
  return {
    type: '',
    number: '',
    issuingCountry: '',
    issuedOn: '',
    expiresOn: '',
    civility: text(d.civility),
    lastName: text(d.lastName),
    // `core` keeps the last name when none is given (INV-41 « same as last name »).
    birthName: text(d.birthName) || text(d.lastName),
    firstNames: text(d.firstNames),
    birthDate: typedDay(text(d.birthDate)) ?? '',
    birthCountry: text(d.birthCountry),
    birthCommune: text(d.birthCommune),
    birthPlace: text(d.birthPlace),
    nationality: held[0] ?? '',
    other: held.length === 0 ? '' : held.length > 1 ? 'yes' : 'no',
    nationality2: held[1] ?? '',
  }
}

/** The person's own fields, whose change from the file the dialog says under « Civilité ». */
export const PERSON_FIELDS: readonly IdField[] = [
  'civility',
  'lastName',
  'birthName',
  'firstNames',
  'birthDate',
  'birthCountry',
  'birthCommune',
  'birthPlace',
  'nationality',
  'other',
  'nationality2',
]

export const bankStart = (): BankTyped => ({ iban: '', bic: '', accountHolder: '', joint: '' })

/** A day typed « jj/mm/aaaa », required, as `core` keeps it; or the refusal of `field`. */
function dayOf(typed: string, field: string): { day: string } | { error: string } {
  if (!typed.trim()) return { error: `invalid.${field}.required` }
  const day = typedToDay(typed)
  return day ? { day } : { error: `invalid.${field}.invalid` }
}

/**
 * The identity block an entry sends: the file's block with the person typed and the new piece,
 * named with its origin; or the first field it misses. The piece received is both sides of a
 * card or a permit (D3 v132: « Recto et verso »), the page of a passport.
 */
export function identityData(
  typed: Partial<IdentityTyped>,
  current: Record<string, unknown>,
  piece: PieceOf,
  today: string,
): { data: Record<string, unknown> } | { error: string } {
  const f = (name: IdField) => (typed[name] ?? '').trim()
  const long = ID_FIELDS.find((k) => MAX[k] !== undefined && f(k).length > (MAX[k] as number))
  if (long) return { error: `invalid.${long}.too_long` }
  const type = ID_TYPES.find((t) => t === f('type'))
  if (!type) return { error: 'invalid.idDocument.type.required' }
  // A passport has one page: no other side joins it.
  if (piece.other && !TWO_SIDES.includes(type)) return { error: 'invalid' }
  if (!f('number')) return { error: 'invalid.idDocument.number.required' }
  if (!f('issuingCountry')) return { error: 'invalid.idDocument.issuingCountry.required' }
  const issued = dayOf(f('issuedOn'), 'idDocument.issuedOn')
  if ('error' in issued) return issued
  if (issued.day > today) return { error: 'invalid.idDocument.issuedOn.future' }
  const expires = dayOf(f('expiresOn'), 'idDocument.expiresOn')
  if ('error' in expires) return expires
  if (expires.day <= issued.day) return { error: 'invalid.idDocument.expiresOn.before' }
  const civility = CIVILITIES.find((c) => c === f('civility'))
  if (!civility) return { error: 'invalid.civility.required' }
  for (const name of ['lastName', 'birthName', 'firstNames'] as const) {
    if (!f(name)) return { error: `invalid.${name}.required` }
  }
  const born = dayOf(f('birthDate'), 'birthDate')
  if ('error' in born) return born
  if (born.day > today) return { error: 'invalid.birthDate.future' }
  const country = f('birthCountry')
  if (!country) return { error: 'invalid.birthCountry.required' }
  // France: the commune's official code, its name beside it; abroad, the city written freely.
  // A French commune typed by hand, which no official one matched (PRD 1.14), is kept as the
  // file holds it: its name without a code, as `core` takes it.
  if (country === 'FR' && !f('birthCommune') && !f('birthPlace')) {
    return { error: 'invalid.birthCommune.required' }
  }
  if (country !== 'FR' && !f('birthPlace')) return { error: 'invalid.birthPlace.required' }
  const first = f('nationality')
  if (!first) return { error: 'invalid.nationality.required' }
  if (f('other') !== 'yes' && f('other') !== 'no') return { error: 'invalid.other.required' }
  const second = f('other') === 'yes' ? f('nationality2') : ''
  if (f('other') === 'yes' && !second) return { error: 'invalid.nationality2.required' }
  if (second && second === first) return { error: 'invalid.nationality2.same' }
  // A third nationality the file holds is kept, never added here (D3 v132).
  const third = second ? nationalitiesIn(current).slice(2) : []
  const data: Record<string, unknown> = { ...current }
  delete data.birthCommune
  delete data.birthDepartment
  delete data.birthPlace
  Object.assign(data, {
    civility,
    lastName: f('lastName'),
    birthName: f('birthName'),
    firstNames: f('firstNames'),
    birthDate: born.day,
    birthCountry: country,
    ...(country === 'FR' && f('birthCommune') ? { birthCommune: f('birthCommune') } : {}),
    ...(f('birthPlace') ? { birthPlace: f('birthPlace') } : {}),
    nationalities: [...new Set([first, ...(second ? [second] : []), ...third])],
    idDocument: {
      type,
      number: f('number'),
      issuingCountry: f('issuingCountry'),
      issuedOn: issued.day,
      expiresOn: expires.day,
      // One piece holds both sides, or each side is its own piece.
      documentId: piece.other?.side === 'front' ? piece.other.documentId : piece.documentId,
      ...(TWO_SIDES.includes(type)
        ? {
            backDocumentId:
              piece.other?.side === 'back' ? piece.other.documentId : piece.documentId,
          }
        : {}),
      source: piece.source,
      receivedOn: piece.receivedOn,
    },
  })
  return { data }
}

/**
 * The bank block an entry sends: the account typed from the RIB received, which it names with
 * its origin; or the first field it misses. The IBAN and the BIC are checked as `core` checks
 * them: nothing is deduced from the IBAN (D3 v132).
 */
export function bankData(
  typed: Partial<BankTyped>,
  current: Record<string, unknown>,
  piece: PieceOf,
): { data: Record<string, unknown> } | { error: string } {
  const f = (name: BankField) => (typed[name] ?? '').trim()
  const iban = compactIban(f('iban'))
  if (!iban) return { error: 'invalid.iban.required' }
  if (!ibanValid(iban)) return { error: 'invalid.iban.check' }
  const bic = f('bic').replace(/\s+/g, '').toUpperCase()
  if (!bic) return { error: 'invalid.bic.required' }
  if (!BIC.test(bic)) return { error: 'invalid.bic.format' }
  if (!f('accountHolder')) return { error: 'invalid.accountHolder.required' }
  if (f('accountHolder').length > (MAX.accountHolder as number)) {
    return { error: 'invalid.accountHolder.too_long' }
  }
  return {
    data: {
      ...current,
      iban,
      bic,
      accountHolder: f('accountHolder'),
      jointAccount: f('joint') === 'on',
      documentId: piece.documentId,
      source: piece.source,
      receivedOn: piece.receivedOn,
    },
  }
}

/** « FR76 ···· 0233 »: an account as the back office shows it beside the entry (D3 `-banque`). */
export const ibanMasked = (iban: string) => {
  const i = compactIban(iban)
  return i.length > 8 ? `${i.slice(0, 4)} ···· ${i.slice(-4)}` : i
}

/** The identity piece a file holds now: its type, number and end, for « Pièce du dossier ». */
export function idDocumentIn(data: Record<string, unknown> | null) {
  const doc = isObject(data?.idDocument) ? data.idDocument : null
  if (!doc || !text(doc.type)) return null
  return {
    type: text(doc.type),
    number: text(doc.number),
    expiresOn: text(doc.effectiveExpiresOn) || text(doc.expiresOn),
  }
}

/** One payment of the order, as `core` lists them (`subscriptions/{id}/payments`). */
type PaymentOf = { direction?: string; method: string; status: string }

/**
 * What the bank entry says of the order's payment (D3 v133 `-banque`), as `core` acts on a
 * change of account (`payments/account.ts`): a transfer is not touched; a debit already taken
 * (`debitCollected`: an incoming debit received or matched) is not touched; a mandate in force
 * on a debit not taken ends once the holder confirms. Nothing when the order has no method
 * yet, or pays by debit with no mandate in force: there is no mandate to end.
 */
export function paymentNote(
  method: string | null | undefined,
  payments: readonly PaymentOf[],
  mandateInForce: boolean,
): 'transfer' | 'debit' | 'debit.collected' | null {
  if (method === 'transfer') return 'transfer'
  if (method !== 'direct_debit') return null
  const collected = payments.some(
    (p) =>
      p.direction !== 'outgoing' &&
      p.method === 'direct_debit' &&
      ['received', 'matched'].includes(p.status),
  )
  if (collected) return 'debit.collected'
  return mandateInForce ? 'debit' : null
}

/**
 * The bank note's payment sentence for an order as `core` reads it: its method (the order's,
 * or its answer before the signature), its payments, its mandate in force. Payments not read
 * (`null`) say nothing of a debit: whether it was taken is not known.
 */
export function orderPaymentNote(
  s: {
    paymentMethod?: { method?: string | null; mandate?: unknown } | null
    answers?: Record<string, unknown>
  },
  payments: readonly PaymentOf[] | null,
) {
  const answered = s.answers?.paymentMethod
  const method = s.paymentMethod?.method ?? (typeof answered === 'string' ? answered : undefined)
  if (method === 'direct_debit' && payments === null) return null
  return paymentNote(method, payments ?? [], !!s.paymentMethod?.mandate)
}

/** A piece past its end on `today` (« Pièce du dossier aujourd'hui : …, expirée le … »). */
export const pieceExpired = (doc: { expiresOn: string }, today: string) =>
  !!doc.expiresOn && doc.expiresOn < today

type Say = (key: string, values?: Record<string, string | number>) => string
const str = (d: Record<string, unknown> | null, k: string) => text(d?.[k])

/** « Pièce du dossier aujourd'hui : … », valid until or expired on its effective end. */
export function identityToday(data: Record<string, unknown> | null, today: string, say: Say) {
  const doc = idDocumentIn(data)
  if (!doc) return say('bo.enter.today.identity.none')
  return say(
    pieceExpired(doc, today) ? 'bo.enter.today.identity.expired' : 'bo.enter.today.identity',
    {
      type: say(`bo.enter.identity.lower.${doc.type}`),
      number: doc.number,
      date: typedDay(doc.expiresOn) ?? '',
    },
  )
}

/** « Dans le dossier aujourd'hui : FR76 ···· 0233, au nom de … » (D3 `-banque`). */
export function bankToday(data: Record<string, unknown> | null, say: Say) {
  const iban = str(data, 'iban')
  if (!iban) return say('bo.enter.today.bank.none')
  const holder = str(data, 'accountHolder')
  return holder
    ? say('bo.enter.today.bank', { iban: ibanMasked(iban), holder })
    : say('bo.enter.today.bank.unnamed', { iban: ibanMasked(iban) })
}

/**
 * The line under « Civilité » (D3 v132, confirmed 01/12): « inchangé » while the person is the
 * file's, else what the file holds of what the dialog changes (civility, names, birth day). A
 * file with no person says so either way: nothing is unchanged.
 */
export function personToday(data: Record<string, unknown> | null, g: 'f' | 'm', say: Say) {
  const civility = str(data, 'civility')
  const who = [
    civility === 'Mme' || civility === 'M.'
      ? say(`bo.enter.civility.${civility === 'M.' ? 'M' : 'Mme'}`)
      : '',
    str(data, 'firstNames'),
    str(data, 'lastName'),
  ]
    .filter(Boolean)
    .join(' ')
  const born = str(data, 'birthDate')
  const other = !who
    ? say('bo.enter.today.person.none')
    : born
      ? say(`bo.enter.today.person.${g}`, { name: who, date: typedDay(born) ?? '' })
      : say('bo.enter.today.person.nodate', { name: who })
  return { same: who ? say('bo.enter.today.person.same') : other, other }
}

/** « Le dossier garde aussi la nationalité italienne. »: a third the file holds (D3 v132). */
export function thirdToday(
  data: Record<string, unknown> | null,
  name: (iso2: string) => string,
  say: Say,
) {
  const third = nationalitiesIn(data ?? {})[2]
  return third ? say('bo.enter.identity.third', { nationality: name(third) }) : undefined
}

/**
 * Whether an account the back office enters on this file awaits her code (D3 v133): core asks it
 * on an approved file (`CHANGES_ON`, #353), the holder's current one; on any other, she confirms
 * it without a code and no task opens.
 */
export const byCode = (file: { status: string } | null | undefined) => file?.status === 'approved'

/** The toast's text of an entry, where its pronoun or its proof differs (« le », « les »). */
const DONE_TEXTS: Record<string, string> = {
  residence: 'residence.',
  phone: 'phone.',
  means: 'means.',
  tax: 'means.',
  identity: 'identity.',
  bank: 'bank.',
}

/**
 * The toast's key (D3 v127 `-enregistree`): an account entered on an approved file, by code; an
 * address with the proof received (D3 v138 `-justificatif-etats`, 8).
 */
export const doneText = (
  key: string,
  g: 'f' | 'm',
  file: { status: string } | null | undefined,
  proof = false,
) =>
  `bo.enter.done.text.${DONE_TEXTS[key] ?? ''}${key === 'bank' && byCode(file) ? 'code.' : ''}${key === 'residence' && proof ? 'proof.' : ''}${g}`

/** The bank entry's line under its fields: the code, the task, then the payment's sentence. */
export function bankHint(
  note: ReturnType<typeof paymentNote>,
  name: string,
  g: 'f' | 'm',
  say: Say,
  code = false,
) {
  const by = code ? '.code' : ''
  return [
    say(`bo.enter.bank.hint${by}`, { name }),
    note === 'debit'
      ? say(`bo.enter.bank.debit${by}.${g}`, { name })
      : note
        ? say(`bo.enter.bank.${note}`)
        : '',
  ]
    .filter(Boolean)
    .join(' ')
}
