import type { BankTyped, IdentityTyped } from './enter-identity'
import { PROOF_FIELDS, type ProofRead } from './enter-proof'
import { onOtherSide, type PieceField, sideMissing } from './enter-sides'
import { typedDay } from './paper'

// « Saisir pour le compte de »: what the automatic reading of a piece received proposes for each
// entry (D3 v137 `BO-21-saisir-*`, `core` #344's `received-reading`), the fields it fills and the
// words of « Lu dans … ». A reading only proposes: it fills the empty fields, for the person to
// check, and the save says it accepted it (`readingOf`). Pure, so that it is tested without a
// server.

/** What `received-reading` gives (`core` #344), each part null when not read. */
export type Reading = {
  documentId: string
  receivedAt: string | null
  /** The day the e-mail was sent or the letter dated, `YYYY-MM-DD`. */
  sentOn: string | null
  /** The instant the e-mail was sent, when its hour is read (core #357). */
  sentAt?: string | null
  address: {
    line1: string | null
    line2: string | null
    postalCode: string | null
    city: string | null
    country: string | null
  } | null
  phone?: string | null
  situation?: {
    professionalStatus: string | null
    profession: string | null
    sector: string | null
    company: string | null
    incomeBand: string | null
    netWealthBand: string | null
    financialAssetsBand: string | null
    debtServiceBand: string | null
    sourceOfFunds: string[]
    sourceOfFundsDetail: string | null
  } | null
  residences?: { country: string; tin: string | null }[] | null
  identity?: {
    type: string | null
    number: string | null
    issuedOn: string | null
    expiresOn: string | null
    issuingCountry: string | null
    civility: string | null
    lastName: string | null
    firstNames: string | null
    birthDate: string | null
    birthPlace: string | null
    birthCountry: string | null
    nationality: string | null
    /** The commune of a birth in France, found by its name on the server (`readReceived`). */
    birthCommune?: string | null
    /** That commune's name as the official list writes it. */
    birthTown?: string | null
    /** The sides the piece shows: `front`, `back` or `both` (core #357). */
    sides?: string | null
  } | null
  rib?: { iban: string | null; bic: string | null; accountHolder: string | null } | null
  /**
   * A proof of address the piece carries (D3 v137 `-justificatif`, core #344): its kind among
   * `PROOF_TYPES`, its date, and whether it is in her name and at the address read; a check is
   * null when one side is not known.
   */
  proof?: ProofRead | null
  /** What the piece holds: its pages and its parts (« 2 pages : une lettre et une facture »). */
  contents?: { pageCount: number | null; parts: string[] } | null
  /** The sentence read that carries a value, as written (core #357). */
  quotes?: { situation: string | null; origin: string | null } | null
  /** On a tax notice, its year and the year of the income (core #357). */
  taxNotice?: { noticeYear: number | null; incomeYear: number | null } | null
  read: number
}

/** The entries the piece is read for, as D3 v137 draws their « Lu dans … ». */
export const READ_FOR: readonly string[] = [
  'residence',
  'work',
  'means',
  'origin',
  'tax',
  'identity',
  'bank',
]

/** The four bands, by the situation's field. */
const BANDS = ['incomeBand', 'netWealthBand', 'financialAssetsBand', 'debtServiceBand'] as const
const WORK = ['professionalStatus', 'profession', 'sector', 'company'] as const
const ID_READ = [
  'type',
  'number',
  'issuedOn',
  'expiresOn',
  'issuingCountry',
  'civility',
  'lastName',
  'firstNames',
  'birthDate',
  'birthPlace',
  'birthCountry',
  'nationality',
] as const
const RIB_READ = ['iban', 'bic', 'accountHolder'] as const

/** A name read without the civility written before it: « Mme Mathilde Aubrac » → « Mathilde Aubrac ». */
const withoutCivility = (name: string) =>
  name
    .replace(/^\s*(mme|mlle|mme\.|m\.|mr\.?|mrs\.?|ms\.?|madame|mademoiselle|monsieur)\s+/i, '')
    .trim()

const given = (v: unknown) => (typeof v === 'string' ? v.trim() !== '' : v != null)

/** A proof of address read: its kind or its date (D3 v137 `-justificatif`). */
export const proofRead = (reading: Pick<Reading, 'proof'>) =>
  !!reading.proof && (given(reading.proof.type) || given(reading.proof.date))

/**
 * The situation's fields the form shows for a status: the sector, but for the statuses that have
 * none (`noSector`, the page's choices); the company, for an executive only.
 */
const workShown = (status: string | null, noSector: readonly string[]) =>
  WORK.filter(
    (k) =>
      (k !== 'sector' || !status || !noSector.includes(status)) &&
      (k !== 'company' || status === 'executive'),
  )
/** The origin's detail, read beside « Autre »: the form asks it only then. */
const detailShown = (reading: Reading) =>
  !!reading.situation?.sourceOfFunds.includes('other') &&
  given(reading.situation.sourceOfFundsDetail)

/**
 * How many values the reading gives this entry: D3 v137's « 4 informations lues ». The address's
 * own count stays its own (`readCount`).
 */
export function readValues(
  entryKey: string,
  reading: Reading,
  noSector: readonly string[] = [],
  /** The status the form holds, for a reading that gives none. */
  formStatus = '',
): number {
  const s = reading.situation
  const count = (o: Record<string, unknown> | null | undefined, keys: readonly string[]) =>
    o ? keys.filter((k) => given(o[k])).length : 0
  switch (entryKey) {
    case 'residence':
      return (reading.address ? 1 : 0) + (reading.sentOn ? 1 : 0) + (proofRead(reading) ? 1 : 0)
    case 'work':
      return s ? count(s, workShown(s.professionalStatus || formStatus, noSector)) : 0
    case 'means':
      return count(s, BANDS)
    case 'origin':
      return (s && s.sourceOfFunds.length > 0 ? 1 : 0) + (detailShown(reading) ? 1 : 0)
    case 'tax':
      return (reading.residences ?? []).reduce((n, r) => n + 1 + (given(r.tin) ? 1 : 0), 0)
    case 'identity': {
      // The place of birth counts once it can be filled: a commune found, or a town abroad.
      const r = reading.identity
      const place = r && (r.birthCountry === 'FR' ? !!r.birthCommune : given(r.birthPlace))
      return (
        count(
          r,
          ID_READ.filter((k) => k !== 'birthPlace'),
        ) + (place ? 1 : 0)
      )
    }
    case 'bank':
      return count(reading.rib, RIB_READ)
    default:
      return 0
  }
}

/** What the dialog holds of the entries a reading fills. */
export type Held = {
  typed: Readonly<Record<string, string>>
  origins: readonly string[]
  rows: readonly { country: string; mode: string; tin: string }[]
  ident: IdentityTyped
  bank: BankTyped
}

const ADDRESS = ['line1', 'line2', 'postalCode', 'city', 'country'] as const

/**
 * How many of the values read for this entry the form holds: D3 v137's « 4 informations lues,
 * reprises ci-dessous » says what was taken, not what was kept as the person typed it. Equal to
 * `readValues` when every value read is in the form, as the reading proposed it.
 */
export function heldValues(
  entryKey: string,
  reading: Reading,
  held: Held,
  noSector: readonly string[] = [],
): number {
  const s = reading.situation
  const same = (
    o: Record<string, unknown> | null | undefined,
    keys: readonly string[],
    at: Readonly<Record<string, string>>,
  ) => (o ? keys.filter((k) => given(o[k]) && at[k] === o[k]).length : 0)
  switch (entryKey) {
    case 'residence': {
      const a = reading.address
      const p = reading.proof
      return (
        (a && ADDRESS.every((k) => !given(a[k]) || held.typed[k] === a[k]) ? 1 : 0) +
        (p &&
        proofRead(reading) &&
        (!p.type || held.typed.proofType === p.type) &&
        (!p.date || held.typed.proofDate === typedDay(p.date))
          ? 1
          : 0)
      )
    }
    case 'work':
      return s
        ? same(
            s,
            workShown(s.professionalStatus || held.typed.professionalStatus || '', noSector),
            held.typed,
          )
        : 0
    case 'means':
      return same(s, BANDS, held.typed)
    case 'origin':
      return (
        (s && s.sourceOfFunds.length > 0 && s.sourceOfFunds.every((o) => held.origins.includes(o))
          ? 1
          : 0) +
        (detailShown(reading) && held.typed.sourceOfFundsDetail === s?.sourceOfFundsDetail ? 1 : 0)
      )
    case 'tax':
      return (reading.residences ?? []).reduce((n, r) => {
        const row = held.rows.find((x) => x.country === r.country)
        if (!row) return n
        return n + 1 + (given(r.tin) && row.mode === 'tin' && row.tin === r.tin ? 1 : 0)
      }, 0)
    case 'identity': {
      const r = reading.identity
      if (!r) return 0
      const at = held.ident
      const days = ['issuedOn', 'expiresOn', 'birthDate'] as const
      const plainKeys = ID_READ.filter(
        (k) => k !== 'birthPlace' && !(days as readonly string[]).includes(k),
      )
      const place =
        r.birthCountry === 'FR'
          ? !!r.birthCommune && at.birthCountry === 'FR' && at.birthCommune === r.birthCommune
          : given(r.birthPlace) &&
            at.birthCountry === r.birthCountry &&
            at.birthPlace === r.birthPlace
      return (
        same(r, plainKeys, at) +
        days.filter((k) => given(r[k]) && at[k] === typedDay(r[k] as string)).length +
        (place ? 1 : 0)
      )
    }
    case 'bank': {
      const r = reading.rib
      if (!r) return 0
      return (
        (r.iban && held.bank.iban === spacedIban(r.iban) ? 1 : 0) +
        (r.bic && held.bank.bic === r.bic ? 1 : 0) +
        (r.accountHolder && held.bank.accountHolder === withoutCivility(r.accountHolder) ? 1 : 0)
      )
    }
    default:
      return 0
  }
}

/**
 * What a reading proposed once it filled the entry (`next`): its fields then, how many values
 * read they hold, and whether they hold every one. None held is no proposal: an address typed
 * while only the day was read stays the person's.
 */
export function proposalOf(
  entryKey: string,
  reading: Reading,
  next: Held,
  noSector: readonly string[] = [],
  fromFile?: Held,
): { slice: string; n: number; agreed: boolean } {
  const n = heldValues(entryKey, reading, next, noSector)
  const slice = proposedSlice(entryKey, next)
  return {
    slice,
    n,
    // Every value read as read, and every other field the file's (`fromFile`: the same reading
    // on the file's answers): a field the person typed makes the save hers.
    agreed:
      n > 0 &&
      n === proposedValues(entryKey, reading, noSector, next.typed.professionalStatus) &&
      (!fromFile || proposedSlice(entryKey, fromFile) === slice),
  }
}

/**
 * The values read that the entry's block takes: `readValues`, but an address's day, which is
 * « Reçu le », not a field of the block.
 */
export const proposedValues = (
  entryKey: string,
  reading: Reading,
  noSector: readonly string[] = [],
  formStatus = '',
) =>
  entryKey === 'residence'
    ? (reading.address ? 1 : 0) + (proofRead(reading) ? 1 : 0)
    : readValues(entryKey, reading, noSector, formStatus)

/**
 * The block's fields of an entry, as the dialog holds them: what a save sends as the reading
 * proposed it (`readingOf`) while it is unchanged since the reading filled it.
 */
export function proposedSlice(entryKey: string, held: Held): string {
  const pick = (keys: readonly string[]) => keys.map((k) => held.typed[k] ?? '')
  switch (entryKey) {
    case 'residence':
      return JSON.stringify(pick([...ADDRESS, ...PROOF_FIELDS]))
    case 'work':
      return JSON.stringify(pick(WORK))
    case 'means':
      return JSON.stringify(pick(BANDS))
    case 'origin':
      return JSON.stringify([held.origins, held.typed.sourceOfFundsDetail ?? ''])
    case 'tax':
      return JSON.stringify(held.rows)
    case 'identity':
      return JSON.stringify(held.ident)
    case 'bank':
      return JSON.stringify(held.bank)
    default:
      return ''
  }
}

/**
 * « Lu sur la pièce », « Lu sur le recto » (a card read on one side, D3 v137), « Lu sur le RIB »,
 * « Lu sur l'avis d'imposition », or by its source.
 */
export function readTitle(
  entryKey: string,
  source: 'email' | 'post',
  reading: Pick<Reading, 'taxNotice' | 'identity'>,
): 'email' | 'post' | 'piece' | 'front' | 'back' | 'rib' | 'notice' {
  if (entryKey === 'identity') {
    const missing = sideMissing(reading.identity)
    return missing ? (missing === 'back' ? 'front' : 'back') : 'piece'
  }
  if (entryKey === 'bank') return 'rib'
  if (entryKey === 'tax' && reading.taxNotice) return 'notice'
  return source
}

/**
 * A value kept as typed, or the one read when the field is empty or still holds what it opened
 * with (the file's answer, `start`): the reading changes what the person did not.
 */
const keep = (now: string, read: string | null | undefined, start?: string) =>
  now.trim() && now !== start ? now : (read ?? now)

/**
 * The fields of the situation, the bands and the origin's detail, filled from the reading where
 * they are empty or still the file's (`start`, D3 v137 `-revenus`: the bands read replace the
 * file's); « Reçu le » from an e-mail's day (D3 v127 `-envoye`). Keys of the dialog's typed
 * fields.
 */
export function filledTyped<T extends Record<string, string>>(
  entryKey: string,
  typed: T,
  reading: Reading,
  source: 'email' | 'post',
  start: Partial<Record<string, string>> = {},
  noSector: readonly string[] = [],
): T {
  const s = reading.situation
  const next: Record<string, string> = { ...typed }
  // Only the fields the form holds: none is added.
  const take = (k: string, read: string | null) => {
    if (k in next) next[k] = keep(next[k] ?? '', read, start[k])
  }
  if (s && entryKey === 'work') {
    take('professionalStatus', s.professionalStatus)
    // The fields the status shows, read and kept as the form will show them.
    const status = next.professionalStatus ?? ''
    for (const k of workShown(s.professionalStatus || status, noSector))
      if (k !== 'professionalStatus' && workShown(status, noSector).includes(k)) take(k, s[k])
  }
  if (s && entryKey === 'means') for (const k of BANDS) take(k, s[k])
  if (s && entryKey === 'origin' && detailShown(reading))
    take('sourceOfFundsDetail', s.sourceOfFundsDetail)
  if ('received' in next && source === 'email' && reading.sentOn)
    next.received = keep(next.received ?? '', typedDay(reading.sentOn))
  return next as T
}

/** The origins checked, with those read added (D3 v137 `-origine`). */
export function filledOrigins(checked: readonly string[], reading: Reading): string[] {
  const read = reading.situation?.sourceOfFunds ?? []
  return [...checked, ...read.filter((o) => !checked.includes(o))]
}

/**
 * The countries of tax residence, with those read (D3 v137 `-fiscal`): a country already there
 * gets the number read when its own is empty, or when its row is still the file's (« Sans numéro,
 * pas encore reçu » turns to the number); another is added, up to `max`, with its number.
 */
export function filledResidences<
  R extends { country: string; mode: 'tin' | 'none'; tin: string; reason: string; other: string },
>(rows: readonly R[], reading: Reading, max: number, start: readonly R[] = []): R[] {
  const next = rows.map((r) => ({ ...r }))
  const asFiled = (r: R) =>
    start.some(
      (s) =>
        s.country === r.country &&
        s.mode === r.mode &&
        s.tin === r.tin &&
        s.reason === r.reason &&
        s.other === r.other,
    )
  for (const read of reading.residences ?? []) {
    const at = next.find((r) => r.country === read.country)
    if (at) {
      const open = (at.mode === 'tin' && !at.tin.trim()) || asFiled(at)
      if (open && read.tin) Object.assign(at, { mode: 'tin', tin: read.tin, reason: '', other: '' })
      continue
    }
    // A first row left empty takes the first country read.
    const empty = next.find((r) => !r.country && !r.tin.trim())
    if (empty) {
      Object.assign(empty, {
        country: read.country,
        mode: 'tin',
        tin: read.tin ?? '',
        reason: '',
        other: '',
      })
      continue
    }
    // Full: a country not there is left out, and the next ones read are still matched.
    if (next.length >= max) continue
    next.push({
      country: read.country,
      mode: 'tin',
      tin: read.tin ?? '',
      reason: '',
      other: '',
    } as R)
  }
  return next
}

/** A town as written, without the department a piece prints beside it: « Rodez (12) ». */
const DEPARTMENT = /\(\s*(\d{2,3}|2[AB])\s*\)\s*$/i
const townOf = (written: string) => written.replace(DEPARTMENT, '').trim()

/**
 * The identity's fields filled from the piece read where they are empty (D3 v137
 * `-identite`): the piece, and the person as the piece writes her. A birth in France takes its
 * commune when the server found it by its name; else its place as written.
 */
export function filledIdentity(
  typed: IdentityTyped,
  reading: Reading,
  start: Partial<IdentityTyped> = {},
): IdentityTyped {
  const r = reading.identity
  if (!r) return typed
  const day = (v: string | null) => (v ? typedDay(v) || null : null)
  const next = { ...typed }
  const take = (k: keyof IdentityTyped, read: string | null) => {
    next[k] = keep(next[k], read, start[k])
  }
  take('type', r.type)
  take('number', r.number)
  take('issuingCountry', r.issuingCountry)
  take('issuedOn', day(r.issuedOn))
  take('expiresOn', day(r.expiresOn))
  take('civility', r.civility)
  take('lastName', r.lastName)
  take('firstNames', r.firstNames)
  take('birthDate', day(r.birthDate))
  // As the person left it: empty, or the file's value (the entry starts from the file's answers).
  const untouched = (k: keyof IdentityTyped) => !next[k].trim() || next[k] === (start[k] ?? '')
  // The place of birth is one whole: its country, and its commune or town, or none of them.
  if (untouched('birthCountry') && untouched('birthCommune') && untouched('birthPlace')) {
    if (r.birthCountry === 'FR' && r.birthCommune) {
      // Its name as the commune list writes it, else as read without the department beside it.
      const town = r.birthTown || townOf(r.birthPlace ?? '')
      Object.assign(next, { birthCountry: 'FR', birthCommune: r.birthCommune, birthPlace: town })
    } else if (r.birthCountry && r.birthCountry !== 'FR' && r.birthPlace) {
      Object.assign(next, {
        birthCountry: r.birthCountry,
        birthCommune: '',
        birthPlace: r.birthPlace,
      })
    } else if (r.birthCountry && r.birthCountry !== next.birthCountry) {
      // A country read without its place: the place typed for another country goes.
      Object.assign(next, { birthCountry: r.birthCountry, birthCommune: '', birthPlace: '' })
    }
  }
  // A nationality read fills an empty one only: one the file declares is never replaced (a piece
  // shows one of hers), and whether she has another is hers to answer, never read.
  if (r.nationality && !next.nationality.trim()) next.nationality = r.nationality
  return next
}

/** An IBAN in groups of four, as the frame shows it: « FR51 0000 … 741 ». */
export const spacedIban = (iban: string) =>
  iban
    .replace(/\s+/g, '')
    .toUpperCase()
    .replace(/(.{4})/g, '$1 ')
    .trim()

/** The account's fields filled from the RIB read where they are empty (D3 v137 `-banque`). */
export function filledBank(typed: BankTyped, reading: Reading): BankTyped {
  const r = reading.rib
  if (!r) return typed
  return {
    ...typed,
    iban: keep(typed.iban, r.iban ? spacedIban(r.iban) : null),
    bic: keep(typed.bic, r.bic),
    // The holder as the account names her; « Mme » stays in the sentence (D3 v137 `-banque`).
    accountHolder: keep(
      typed.accountHolder,
      r.accountHolder ? withoutCivility(r.accountHolder) : null,
    ),
  }
}

/** The words of « Lu dans … », as the page gives them; `{{…}}` filled here. */
export type ReadWords = {
  /** Under each band, its band: « Revenus du foyer {{band}} »… and « aucun emprunt ». */
  means: Record<'incomeBand' | 'netWealthBand' | 'financialAssetsBand' | 'debtServiceBand', string>
  debtNone: string
  /** « « {{quote}} » ». */
  quote: string
  /** « Résidence fiscale {{in}}, numéro fiscal {{tin}} », and without a number. */
  tax: string
  taxNoTin: string
  /** « Avis de {{notice}} sur les revenus de {{income}}. » */
  taxNotice: string
  /** « {{type}} n° {{number}} », and the piece's words by its gender (`.f`, `.m`). */
  idPiece: string
  /** « délivrée par {{by}} », « le {{date}} », and « délivrée le {{date}} » with no country. */
  idIssued: Record<'f' | 'm', string>
  idOn: string
  idIssuedOn: Record<'f' | 'm', string>
  idExpires: string
  /** « Date de délivrance : au verso », a field of the side not received (D3 v137 `-identite-recto`). */
  idOther: Record<'front' | 'back', Record<PieceField, string>>
  /** « née le {{date}} », « né le … ». */
  idBorn: Record<'f' | 'm', string>
  idAt: string
  /** « de nationalité {{nationality}} ». */
  idNationality: string
  /** « IBAN {{iban}} », « BIC {{bic}} », « au nom de {{holder}} ». */
  iban: string
  bic: string
  holder: string
  /** « Envoyé le {{date}}. », « Envoyé le {{date}} à {{time}}. », « Daté du {{date}}. » */
  sent: string
  sentAt: string
  dated: string
}

/** The labels a sentence names, as the page gives them. */
export type ReadLabels = {
  band: (field: string, code: string) => string
  idType: (code: string) => string
  /** « la France », « le Portugal ». */
  theCountry: (iso2: string) => string
  /** « en France », « au Portugal ». */
  inCountry: (iso2: string) => string
  countryName: (iso2: string) => string
  /** « française »: « de nationalité » takes the feminine, whoever she or he is. */
  nationality: (iso2: string) => string
  /** « 09:02 », Paris time; null for an instant that is none. */
  time: (instant: string) => string | null
  /** The civility the form holds, for a piece read without one. */
  civility: string
}

const filled = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (all, k: string) => values[k] ?? all)
/** A sentence's parts joined with commas, its first letter up, a stop at its end. */
const sentence = (parts: (string | null | false | undefined)[]) => {
  const text = parts.filter((p): p is string => !!p).join(', ')
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}.` : ''
}
/** A band's label inside a sentence: « De 50 000 à 100 000 € » becomes « de 50 000 … ». */
const inner = (label: string) => `${label.charAt(0).toLowerCase()}${label.slice(1)}`

/**
 * What « Lu dans … » says for an entry, from what was read (D3 v137): the values the entry
 * takes, then the day (an e-mail's sending, a letter's date) or the tax notice's years. A part
 * not read is left out.
 */
export function readSentence(
  entryKey: string,
  reading: Reading,
  source: 'email' | 'post',
  w: ReadWords,
  l: ReadLabels,
): string {
  const s = reading.situation
  const day = reading.sentOn ? typedDay(reading.sentOn) : null
  const when =
    source === 'email' && reading.sentAt && day && l.time(reading.sentAt)
      ? filled(w.sentAt, { date: day, time: l.time(reading.sentAt) ?? '' })
      : day
        ? filled(source === 'email' ? w.sent : w.dated, { date: day })
        : null
  const quoted = (q: string | null | undefined) => (q ? filled(w.quote, { quote: q }) : null)
  const parts: string[] = []
  const push = (text: string | null) => {
    if (text) parts.push(text)
  }
  switch (entryKey) {
    case 'work':
      push(quoted(reading.quotes?.situation))
      push(when)
      break
    case 'origin':
      push(quoted(reading.quotes?.origin))
      push(when)
      break
    case 'means':
      push(
        sentence(
          BANDS.map((k) => {
            const code = s?.[k]
            if (!code) return null
            if (k === 'debtServiceBand' && code === 'none') return w.debtNone
            return filled(w.means[k], { band: inner(l.band(k, code)) })
          }),
        ),
      )
      push(when)
      break
    case 'tax': {
      push(
        sentence(
          (reading.residences ?? []).map((r) =>
            r.tin
              ? filled(w.tax, { in: l.inCountry(r.country), tin: r.tin })
              : filled(w.taxNoTin, { in: l.inCountry(r.country) }),
          ),
        ),
      )
      const n = reading.taxNotice
      push(
        n?.noticeYear && n.incomeYear
          ? filled(w.taxNotice, { notice: String(n.noticeYear), income: String(n.incomeYear) })
          : null,
      )
      break
    }
    case 'identity': {
      const r = reading.identity
      if (!r) break
      // « délivrée » for a card, « délivré » for a passport or a permit (« titre de séjour »).
      const g = r.type === 'identity_card' ? 'f' : 'm'
      // The civility read, else the one the form holds; a woman when neither says.
      const she = (r.civility || l.civility) !== 'M.'
      push(
        sentence([
          r.type &&
            (r.number
              ? filled(w.idPiece, { type: l.idType(r.type), number: r.number })
              : l.idType(r.type)),
          r.issuingCountry &&
            [
              filled(w.idIssued[g], { by: l.theCountry(r.issuingCountry) }),
              r.issuedOn && filled(w.idOn, { date: typedDay(r.issuedOn) }),
            ]
              .filter(Boolean)
              .join(' '),
          !r.issuingCountry &&
            r.issuedOn &&
            filled(w.idIssuedOn[g], { date: typedDay(r.issuedOn) }),
          r.expiresOn && filled(w.idExpires, { date: typedDay(r.expiresOn) }),
        ]),
      )
      push(
        sentence([
          [r.firstNames, r.lastName].filter(Boolean).join(' ') || null,
          // « née le 03/06/1981 à Rodez »: the day and the place, one part.
          [
            r.birthDate && filled(w.idBorn[she ? 'f' : 'm'], { date: typedDay(r.birthDate) }),
            r.birthPlace && filled(w.idAt, { place: r.birthPlace }),
          ]
            .filter(Boolean)
            .join(' ') || null,
          r.birthCountry && l.countryName(r.birthCountry),
          r.nationality && filled(w.idNationality, { nationality: l.nationality(r.nationality) }),
        ]),
      )
      // « Date de délivrance : au verso. »: what the side not received carries.
      const missing = sideMissing(r)
      push(
        sentence(
          onOtherSide(r).map((k, i) => {
            const said = w.idOther[missing ?? 'back'][k]
            return i ? inner(said) : said
          }),
        ),
      )
      break
    }
    case 'bank': {
      const r = reading.rib
      if (!r) break
      push(
        sentence([
          r.iban && filled(w.iban, { iban: spacedIban(r.iban) }),
          r.bic && filled(w.bic, { bic: r.bic }),
          r.accountHolder && filled(w.holder, { holder: r.accountHolder }),
        ]),
      )
      break
    }
  }
  return parts.join(' ')
}

/** Lower case, no accents, letters and digits, one space: how a commune's name is compared. */
const plain = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/**
 * The commune of a birth in France written on a piece (« Rodez »): its code when one commune of
 * the official list bears that name, a current one before a former one; none when two do (the
 * person chooses, with its department), or none does.
 */
export function communeNamed(
  written: string,
  communes: readonly { code: string; name: string; former?: boolean }[],
): { code: string; name: string } | null {
  const name = plain(townOf(written))
  if (!name) return null
  // The department printed beside it (« Saint-Denis (93) ») tells two communes of one name apart.
  const department = written.match(DEPARTMENT)?.[1]?.toUpperCase()
  const same = communes.filter(
    (c) => plain(c.name) === name && (!department || c.code.startsWith(department)),
  )
  // A current commune before a former one of its own department (a commune nouvelle that kept
  // the name); a former one elsewhere is another place, and the person chooses.
  const departmentOf = (code: string) => code.slice(0, code.startsWith('97') ? 3 : 2)
  const current = same.filter((c) => !c.former)
  const [now] = current
  const pick =
    current.length === 1 &&
    now &&
    same.every((c) => !c.former || departmentOf(c.code) === departmentOf(now.code))
      ? current
      : same
  const [only] = pick
  return pick.length === 1 && only ? { code: only.code, name: only.name } : null
}

/** The part of a piece an entry is read for: a tax notice, an identity piece, a RIB, a letter. */
const OWN_PART: Readonly<Record<string, string>> = {
  tax: 'tax_notice',
  identity: 'identity',
  bank: 'rib',
}

/**
 * What the piece holds, said before what was read (D3 v138 `-justificatif-etats`, 9: « 2 pages :
 * une lettre et une facture. »): only when it has several parts, or another than the entry's;
 * null otherwise.
 */
export function contentsShown(
  entryKey: string,
  contents: Reading['contents'],
): { pages: number | null; parts: string[] } | null {
  const parts = contents?.parts ?? []
  if (parts.length === 0) return null
  if (parts.length === 1 && parts[0] === (OWN_PART[entryKey] ?? 'letter')) return null
  return { pages: contents?.pageCount ?? null, parts }
}
