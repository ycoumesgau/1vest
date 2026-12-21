import { countryOf } from '@1vest/places'
import { communeOf } from '@1vest/places/communes'
import type { Validity } from './parameters'

/**
 * The fields of each block of a person's investor file (investor PRD INV-41 to INV-45, partner
 * PRD PAR-24; lot 0 STATE). The keys go on from the ones the seed and the screens of lot 1 already
 * read (`idDocument`, `residences`, `accountHolder`, `financialAssetsBand`…).
 *
 * - **A save** (`parseBlock`) checks the shape: a key no map names, a value of the wrong type, a
 *   choice outside its list, a country or a commune that does not exist, are refused. A typed
 *   value that is only wrong (a date that is not one, an IBAN whose check digits fail) is kept,
 *   so that nothing typed is lost (PRD 1.3), and shown as a point.
 * - **A read** (`checkBlock`) says what is missing and the points, blocking or warning (PRD 1.7).
 *   A blocking point keeps a new file from being submitted (`submitFile`).
 * - **Holder only** (PRD 1.6): the United States question, the self-certification and the two
 *   public-function answers are never written on the holder's behalf; a block saved on behalf
 *   keeps the holder's own answers from the version before.
 * - **System** fields are computed by `core`: what a body sends of them is left out.
 */

type Leaf =
  | { t: 'text'; max?: number }
  | { t: 'day' }
  | { t: 'bool' }
  | { t: 'choice'; of: readonly string[]; param?: keyof typeof BANDS | 'sectors' }
  | { t: 'choices'; of: readonly string[] }
  | { t: 'country' }
  | { t: 'countries'; max: number }
  | { t: 'commune' }
  | { t: 'document' }
  | { t: 'phone' }
  | { t: 'iban' }
  | { t: 'bic' }
type Field = Leaf | { t: 'object'; fields: Fields } | { t: 'objects'; max: number; of: Fields }
type Fields = Record<string, Field>

export type PersonBlockKind =
  | 'identity'
  | 'contact'
  | 'wealth_and_source_of_funds'
  | 'tax_residence'
  | 'pep_status'
  | 'bank_details'

const text = (max = 200): Leaf => ({ t: 'text', max })
const day: Leaf = { t: 'day' }
const bool: Leaf = { t: 'bool' }
const choice = (...of: string[]): Leaf => ({ t: 'choice', of })

/** The bands of INV-43, six each (PRD section 7; a parameter of BO-94 once that screen holds it). */
export const BANDS = {
  income: ['under_25k', '25k_to_50k', '50k_to_100k', '100k_to_150k', '150k_to_300k', 'over_300k'],
  netWealth: ['under_50k', '50k_to_100k', '100k_to_150k', '150k_to_300k', '300k_to_1m', 'over_1m'],
  financialAssets: [
    'under_50k',
    '50k_to_100k',
    '100k_to_150k',
    '150k_to_300k',
    '300k_to_1m',
    'over_1m',
  ],
  debtService: ['none', 'under_5k', '5k_to_10k', '10k_to_20k', '20k_to_50k', 'over_50k'],
} as const

export const PROFESSIONAL_STATUSES = [
  'employee',
  'executive',
  'self_employed',
  'civil_servant',
  'retired',
  'not_working',
  'student',
] as const
/**
 * The sectors of INV-43 (D1 v180, D2 v120): the 21 sections of the NAF, then five sectors at
 * risk. Which add to the risk score is a compliance parameter (PRD 7, rule 1; BO-94).
 */
export const SECTORS_AT_RISK = [
  'art_antiques',
  'precious_metals',
  'gambling',
  'weapons',
  'crypto_assets',
] as const
export const SECTORS = [
  ...'abcdefghijklmnopqrstu'.split('').map((letter) => `naf_${letter}`),
  ...SECTORS_AT_RISK,
] as const

/**
 * The lists of INV-43 a save checks: the defaults above, or BO-94's values (`parameters.ts`).
 * A choice field that names `param` reads its list from here.
 */
export type Choices = {
  bands: Record<keyof typeof BANDS, readonly string[]>
  sectors: readonly string[]
}
const DEFAULT_CHOICES: Choices = { bands: BANDS, sectors: SECTORS }

export const WEALTH_ORIGINS = [
  'professional_income',
  'savings',
  'inheritance_or_gift',
  'business_sale',
  'property_sale',
  'financial_gains',
  'other',
] as const
/**
 * INV-66 for an entity (investor PRD, `funds.origin`, « D'où viennent les fonds de cet
 * engagement ? »): « Trésorerie d'exploitation; cession d'actif; apport des associés; dividendes de
 * filiales; emprunt; autre » (#721 point 25.1).
 */
export const ENTITY_FUND_ORIGINS = [
  'operating_cash',
  'asset_sale',
  'shareholder_contribution',
  'subsidiary_dividends',
  'borrowing',
  'other',
] as const
export type EntityFundOrigin = (typeof ENTITY_FUND_ORIGINS)[number]
export const isEntityFundOrigin = (v: unknown): v is EntityFundOrigin =>
  typeof v === 'string' && (ENTITY_FUND_ORIGINS as readonly string[]).includes(v)

/**
 * The kinds of evidence of the origin of funds, a closed list the portals say in both languages
 * (`partner.evidence.kind.*`, `inv.cf.evidence.kind.*`): what a reading names (#239), and what an
 * entity's block keeps of its evidence (« d'après l'acte de vente », D1 (suite) v64 2 a).
 */
export const EVIDENCE_KINDS = [
  'sale_certificate',
  'sale_deed',
  'notarial_deed',
  'business_sale_deed',
  'gift_or_inheritance_deed',
  'bank_statement',
  'payslip',
  'tax_notice',
  'other',
] as const
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number]

/**
 * An entity's `wealth_and_source_of_funds` block, its origins checked (#721 point 25.1): a list of
 * codes of `ENTITY_FUND_ORIGINS`, each kept once, as a person's `choices` are (`unknown_choice`
 * otherwise); the precision a text of 500 characters at most, as a person's
 * `sourceOfFundsDetail`. Completeness is not held here: a block is saved while it is filled. Its
 * evidence's kind (`evidenceKind`, one of `EVIDENCE_KINDS`) and the day the evidence bears
 * (`evidenceOn`, « Lu sur l'acte de vente du 18/03/2026 »), or null, are what the marks say.
 */
export function entityOrigins(
  data: Record<string, unknown>,
): { data: Record<string, unknown> } | { refused: Record<string, string> } {
  const origins = data.sourceOfFunds
  const detail = data.sourceOfFundsDetail
  if (origins !== undefined) {
    if (!Array.isArray(origins)) return { refused: { sourceOfFunds: 'invalid' } }
    if (!origins.every(isEntityFundOrigin)) return { refused: { sourceOfFunds: 'unknown_choice' } }
  }
  if (detail !== undefined && (typeof detail !== 'string' || detail.length > 500)) {
    return { refused: { sourceOfFundsDetail: 'invalid' } }
  }
  const kind = data.evidenceKind
  if (
    kind !== undefined &&
    kind !== null &&
    !(typeof kind === 'string' && (EVIDENCE_KINDS as readonly string[]).includes(kind))
  )
    return { refused: { evidenceKind: 'unknown_choice' } }
  const on = data.evidenceOn
  if (on !== undefined && on !== null && !(typeof on === 'string' && isDay(on)))
    return { refused: { evidenceOn: 'invalid' } }
  return Array.isArray(origins)
    ? { data: { ...data, sourceOfFunds: [...new Set(origins)] } }
    : { data }
}

export const PROOF_TYPES = [
  'energy_bill',
  'water_bill',
  // One line on D1 v180 and D2 v120: « Facture d'internet ou de téléphone fixe ».
  'internet_or_landline_bill',
  'tax_notice',
  'home_insurance',
] as const
export const DOCUMENT_TYPES = ['identity_card', 'passport', 'residence_permit'] as const
export const NO_TIN_REASONS = ['not_issued', 'not_yet_received', 'other'] as const
export const DOCUMENT_SOURCES = ['meeting', 'email', 'post', 'client_upload'] as const

const address: Field = {
  t: 'object',
  fields: {
    line1: text(),
    line2: text(),
    postalCode: text(20),
    city: text(100),
    country: { t: 'country' },
  },
}

/** The field map of each kind. */
export const FIELDS: Record<PersonBlockKind, Fields> = {
  identity: {
    civility: choice('Mme', 'M.'),
    lastName: text(100),
    birthName: text(100),
    firstNames: text(200),
    birthDate: day,
    birthCountry: { t: 'country' },
    /** France: the official code of the commune; its name goes in `birthPlace`. */
    birthCommune: { t: 'commune' },
    /** The commune's name, or the city written freely outside France. */
    birthPlace: text(100),
    birthDepartment: text(3),
    nationalities: { t: 'countries', max: 3 },
    idDocument: {
      t: 'object',
      fields: {
        type: { t: 'choice', of: DOCUMENT_TYPES },
        number: text(40),
        issuingCountry: { t: 'country' },
        issuedOn: day,
        expiresOn: day,
        effectiveExpiresOn: day,
        /** The front side, or the passport's page. */
        documentId: { t: 'document' },
        /** INV-41: the back side, required for an identity card or a residence permit. */
        backDocumentId: { t: 'document' },
        /** One origin for both sides, which come together. */
        source: { t: 'choice', of: DOCUMENT_SOURCES },
        receivedOn: day,
      },
    },
  },
  contact: {
    address,
    phone: { t: 'phone' },
    email: text(254),
    /** INV-42, rule 4: « Je suis hébergé », with the host's attestation, identity and proof. */
    hosted: bool,
    host: {
      t: 'object',
      fields: {
        /** Read on the attestation; D2 v120 draws no field for it. */
        name: text(200),
        attestationDocumentId: { t: 'document' },
        idDocumentId: { t: 'document' },
        proofDocumentId: { t: 'document' },
        proofDate: day,
        /** One origin for the host's three pieces, which come together. */
        source: { t: 'choice', of: DOCUMENT_SOURCES },
        receivedOn: day,
      },
    },
    proof: {
      t: 'object',
      fields: {
        type: { t: 'choice', of: PROOF_TYPES },
        date: day,
        documentId: { t: 'document' },
        source: { t: 'choice', of: DOCUMENT_SOURCES },
        receivedOn: day,
      },
    },
  },
  wealth_and_source_of_funds: {
    professionalStatus: { t: 'choice', of: PROFESSIONAL_STATUSES },
    profession: text(100),
    sector: { t: 'choice', of: SECTORS, param: 'sectors' },
    company: text(200),
    incomeBand: { t: 'choice', of: BANDS.income, param: 'income' },
    netWealthBand: { t: 'choice', of: BANDS.netWealth, param: 'netWealth' },
    financialAssetsBand: { t: 'choice', of: BANDS.financialAssets, param: 'financialAssets' },
    debtServiceBand: { t: 'choice', of: BANDS.debtService, param: 'debtService' },
    /**
     * `situation.wealth_origin` (« D'où vient principalement votre patrimoine ? »), under the key
     * the screens of lot 1 read: the first answer of the order's own origin (INV-53).
     */
    sourceOfFunds: { t: 'choices', of: WEALTH_ORIGINS },
    sourceOfFundsDetail: text(500),
    wealthEvidenceDocumentId: { t: 'document' },
    wealthEvidenceSource: { t: 'choice', of: DOCUMENT_SOURCES },
    wealthEvidenceReceivedOn: day,
  },
  tax_residence: {
    residences: {
      t: 'objects',
      max: 5,
      of: {
        country: { t: 'country' },
        tin: text(40),
        noTinReason: { t: 'choice', of: NO_TIN_REASONS },
        noTinOther: text(500),
      },
    },
    sameAddress: bool,
    taxAddress: address,
    usPerson: bool,
    uncertain: bool,
    noticeDocumentId: { t: 'document' },
    noticeSource: { t: 'choice', of: DOCUMENT_SOURCES },
    noticeReceivedOn: day,
    selfCertification: bool,
    /** Set by `core` when residences are changed on the holder's behalf, until they certify. */
    certificationDue: bool,
  },
  pep_status: {
    isPep: bool,
    closeToPep: bool,
    /** Her own function, when `isPep`. */
    details: {
      t: 'object',
      fields: {
        function: text(200),
        country: { t: 'country' },
        startedOn: day,
        endedOn: day,
      },
    },
    /** The relative's, when `closeToPep`: a second block, both « Oui » answered at once. */
    relative: {
      t: 'object',
      fields: {
        name: text(200),
        link: text(100),
        function: text(200),
        country: { t: 'country' },
        startedOn: day,
        endedOn: day,
      },
    },
  },
  bank_details: {
    iban: { t: 'iban' },
    bic: { t: 'bic' },
    accountHolder: text(200),
    jointAccount: bool,
    documentId: { t: 'document' },
    source: { t: 'choice', of: DOCUMENT_SOURCES },
    receivedOn: day,
  },
}

/**
 * Where a block's documents carry their `source` and `receivedOn` (PAR-24, « Yes, per
 * document »): required once a document is named.
 */
type Origin = { named: readonly string[]; source: string; receivedOn: string }
const DOCUMENT_ORIGINS: Partial<Record<PersonBlockKind, readonly Origin[]>> = {
  identity: [
    {
      named: ['idDocument.documentId', 'idDocument.backDocumentId'],
      source: 'idDocument.source',
      receivedOn: 'idDocument.receivedOn',
    },
  ],
  contact: [
    { named: ['proof.documentId'], source: 'proof.source', receivedOn: 'proof.receivedOn' },
    {
      named: ['host.attestationDocumentId', 'host.idDocumentId', 'host.proofDocumentId'],
      source: 'host.source',
      receivedOn: 'host.receivedOn',
    },
  ],
  wealth_and_source_of_funds: [
    {
      named: ['wealthEvidenceDocumentId'],
      source: 'wealthEvidenceSource',
      receivedOn: 'wealthEvidenceReceivedOn',
    },
  ],
  tax_residence: [
    { named: ['noticeDocumentId'], source: 'noticeSource', receivedOn: 'noticeReceivedOn' },
  ],
  bank_details: [{ named: ['documentId'], source: 'source', receivedOn: 'receivedOn' }],
}

/** The origins whose documents the block names. */
const namedOrigins = (kind: PersonBlockKind, data: Record<string, unknown>) =>
  (DOCUMENT_ORIGINS[kind] ?? []).filter((o) => o.named.some((path) => has(data, path)))

/** Writes `value` at a dotted path of objects, making the objects on the way. */
function setAt(data: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split('.')
  let at = data
  for (const key of keys.slice(0, -1)) {
    const next = isObject(at[key]) ? { ...(at[key] as Record<string, unknown>) } : {}
    at[key] = next
    at = next
  }
  at[keys[keys.length - 1] as string] = value
}

/** Never written on the holder's behalf (PRD 1.6, « Holder only »). */
export const HOLDER_ONLY: Partial<Record<PersonBlockKind, readonly string[]>> = {
  tax_residence: ['usPerson', 'selfCertification'],
  pep_status: ['isPep', 'closeToPep'],
}
/** Computed by `core`; a body that sends one has it left out. */
const SYSTEM: Partial<Record<PersonBlockKind, readonly string[]>> = {
  identity: ['birthDepartment', 'idDocument.effectiveExpiresOn'],
  contact: ['email'],
  tax_residence: ['certificationDue'],
}

export const isPersonKind = (kind: string): kind is PersonBlockKind => kind in FIELDS

/** A name compared without case, accents or extra spaces. */
const plain = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[\s-]+/g, ' ')
    .trim()

/**
 * The legal forms that name a company in an account holder's name (INV-45, rule 2: the account of
 * the client's company is refused on his own file). French forms first, then the common foreign
 * ones of the EU and the EEA; compared as whole words of the plain name.
 */
const COMPANY_WORDS = [
  'sa',
  'sas',
  'sasu',
  'sarl',
  'eurl',
  'sci',
  'sc',
  'scp',
  'scs',
  'sca',
  'snc',
  'scm',
  'selarl',
  'selas',
  'selafa',
  'gie',
  'earl',
  'gaec',
  'societe',
  'holding',
  'gmbh',
  'ag',
  'kg',
  'bv',
  'nv',
  'srl',
  'sprl',
  'spa',
  'sl',
  'ltd',
  'limited',
  'llc',
  'inc',
]

/** A name's plain words: « S.A.S. » is « sas », the dots go and the other signs part the words. */
const wordsOf = (name: string) =>
  plain(name)
    .replace(/\./g, '')
    .replace(/[,()&'’/]/g, ' ')
    .split(' ')
    .filter(Boolean)

/**
 * Whether an account holder's name is a company's (INV-45, rule 2): a legal form (or « société »,
 * « holding », which name one) among its words, that is not a word of the holder's own names, so
 * that « Ana de Sá » or « Earl Martin » keep their own account.
 */
export const namesACompany = (holder: string, own: readonly string[] = []) => {
  const mine = new Set(own.flatMap(wordsOf))
  return wordsOf(holder).some((word) => COMPANY_WORDS.includes(word) && !mine.has(word))
}

/** The day in Paris, as YYYY-MM-DD. */
export const parisDay = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(at)

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A day as `YYYY-MM-DD` that exists in the calendar. */
export const isDay = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v)
}

/** An IBAN as stored: capitals, no space. */
export const compactIban = (v: string) => v.replace(/\s+/g, '').toUpperCase()

/**
 * The demonstration's own account numbers are visibly fictitious (rule 9): a country, « 00 » and
 * zeros. They pass as the demo's, though their check digits are not the standard's.
 */
export const isFictitiousIban = (iban: string) => /^[A-Z]{2}00(0)+$/.test(compactIban(iban))

/**
 * A demo's fictitious IBAN as read on its piece: the country and zeros only, two missed or added
 * at most, given back at the country's length (a reading of « FR00 0000 … 000 » missed or added one,
 * J3's replay of 9 December). Any other IBAN, a key of 00 then other digits included, is given
 * back as it is: only the check passes or refuses it.
 */
export function zerosCounted(iban: string): string {
  const compact = compactIban(iban)
  const length = IBAN_LENGTHS[compact.slice(0, 2)]
  // Two zeros missed or added at most: fewer is no IBAN read, but a scrap of one.
  const near = length !== undefined && Math.abs(compact.length - length) <= 2
  return isFictitiousIban(compact) && near ? compact.slice(0, 2).padEnd(length, '0') : compact
}

/** The length of an IBAN by its country, as SWIFT's IBAN registry (ISO 13616) gives it. */
const IBAN_LENGTHS: Record<string, number> = Object.fromEntries(
  (
    'AD24 AE23 AL28 AT20 AZ28 BA20 BE16 BG22 BH22 BI27 BR29 BY28 CH21 CR22 CY28 CZ24 DE22 DJ27 ' +
    'DK18 DO28 EE20 EG29 ES24 FI18 FK18 FO18 FR27 GB22 GE22 GI23 GL18 GR27 GT28 HN28 HR21 HU28 ' +
    'IE22 IL23 IQ23 IS26 IT27 JO30 KW30 KZ20 LB28 LC32 LI21 LT20 LU20 LV21 LY25 MC27 MD24 ME22 ' +
    'MK19 MN20 MR27 MT31 MU30 NI28 NL18 NO15 OM23 PK24 PL28 PS29 PT25 QA29 RO24 RS22 RU33 SA24 ' +
    'SC31 SD18 SE24 SI19 SK24 SM27 SO23 ST25 SV28 TL23 TN24 TR26 UA29 VA22 VG24 XK20 YE30'
  )
    .split(' ')
    .map((e) => [e.slice(0, 2), Number(e.slice(2))]),
)

/**
 * ISO 13616: a country of the registry, its length, and mod 97 equal to 1. So an IBAN typed
 * halfway, or with a typo, is not one (it never names an account a mandate could change to).
 */
export function ibanValid(value: string): boolean {
  const iban = compactIban(value)
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false
  if (iban.length !== IBAN_LENGTHS[iban.slice(0, 2)]) return false
  if (isFictitiousIban(iban)) return true
  const moved = iban.slice(4) + iban.slice(0, 4)
  let rest = 0
  for (const c of moved) {
    const n = c >= 'A' ? String(c.charCodeAt(0) - 55) : c
    for (const d of n) rest = (rest * 10 + Number(d)) % 97
  }
  return rest === 1
}

/**
 * The EU and the EEA, where the account of the file must be held (INV-45, rule 3), by the IBAN's
 * country. An account in France's overseas regions and collectivities has a French IBAN (« FR »)
 * and one in Åland a Finnish one (« FI »): their own ISO codes never begin an IBAN.
 */
export const EEA = new Set([
  'AT',
  'BE',
  'BG',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'ES',
  'FI',
  'FR',
  'GR',
  'HR',
  'HU',
  'IE',
  'IT',
  'LT',
  'LU',
  'LV',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SE',
  'SI',
  'SK',
  'IS',
  'LI',
  'NO',
])

export type Shape = { data: Record<string, unknown> } | { refused: Record<string, string> }

/**
 * The shape of a block as a body sends it: known keys, the right types, choices in their list.
 * Strings are trimmed and an empty one leaves its key out, as a field cleared.
 */
export function parseBlock(
  kind: PersonBlockKind,
  input: Record<string, unknown>,
  choices: Choices = DEFAULT_CHOICES,
): Shape {
  // No prototype, so that a path named `__proto__` is kept as a key.
  const refused: Record<string, string> = Object.create(null)
  const system = SYSTEM[kind] ?? []
  const walk = (fields: Fields, value: Record<string, unknown>, at: string) => {
    const out: Record<string, unknown> = {}
    for (const [key, raw] of Object.entries(value)) {
      const path = at ? `${at}.${key}` : key
      // Own keys only: `__proto__` or `constructor` is an unknown key, not an inherited one.
      const field = Object.hasOwn(fields, key) ? fields[key] : undefined
      if (!field) {
        refused[path] = 'unknown'
        continue
      }
      // A body that sends back what it read carries them: `core` computes them again.
      if (system.includes(path)) continue
      if (raw === null || raw === undefined || raw === '') continue
      const parsed = leaf(field, raw, path)
      if (parsed !== undefined) out[key] = parsed
    }
    return out
  }
  const leaf = (field: Field, raw: unknown, path: string): unknown => {
    const no = (code = 'type') => {
      refused[path] = code
      return undefined
    }
    switch (field.t) {
      case 'object':
        return isObject(raw) ? emptyToUndefined(walk(field.fields, raw, path)) : no()
      case 'objects': {
        if (!Array.isArray(raw)) return no()
        if (raw.length > field.max) return no('too_many')
        const items = raw.map((item, i) =>
          isObject(item) ? walk(field.of, item, `${path}.${i}`) : no(),
        )
        return items.length ? items : undefined
      }
      case 'bool':
        return typeof raw === 'boolean' ? raw : no()
      case 'choice': {
        const list = !field.param
          ? field.of
          : field.param === 'sectors'
            ? choices.sectors
            : choices.bands[field.param]
        return typeof raw === 'string' && list.includes(raw) ? raw : no('unknown_choice')
      }
      case 'choices': {
        if (!Array.isArray(raw) || !raw.every((v) => typeof v === 'string')) return no()
        if (!raw.every((v) => field.of.includes(v))) return no('unknown_choice')
        return raw.length ? [...new Set(raw)] : undefined
      }
      case 'country':
        return typeof raw === 'string' && countryOf(raw) ? raw : no('unknown_country')
      case 'countries': {
        if (!Array.isArray(raw) || !raw.every((v) => typeof v === 'string')) return no()
        if (raw.length > field.max) return no('too_many')
        if (!raw.every((v) => countryOf(v))) return no('unknown_country')
        return raw.length ? [...new Set(raw)] : undefined
      }
      case 'commune':
        return typeof raw === 'string' && communeOf(raw) ? raw : no('unknown_commune')
      case 'document':
        return typeof raw === 'string' && UUID.test(raw) ? raw.toLowerCase() : no()
      case 'iban':
        return typeof raw === 'string' && raw.length <= 50 ? compactIban(raw) || undefined : no()
      case 'bic':
        return typeof raw === 'string' && raw.length <= 20
          ? raw.replace(/\s+/g, '').toUpperCase() || undefined
          : no()
      case 'text':
      case 'day':
      case 'phone': {
        if (typeof raw !== 'string') return no()
        const v = field.t === 'phone' ? raw.replace(/[\s.-]/g, '') : raw.trim()
        if (field.t === 'text' && v.length > (field.max ?? 200)) return no('too_long')
        if (v.length > 40 && field.t !== 'text') return no('too_long')
        return v || undefined
      }
    }
  }
  const data = walk(FIELDS[kind], input, '')
  return Object.keys(refused).length > 0 ? { refused } : { data }
}

/**
 * French banks by their bank code (« code banque », the IBAN's 5th to 9th characters), as each
 * publishes its BIC. A short list of the usual networks: an account elsewhere gets no BIC derived,
 * and the holder types it (INV-45).
 */
const BIC_OF_BANK_CODE: Record<string, string> = {
  '10107': 'BREDFRPP',
  '10278': 'CMCIFR2A',
  '16958': 'QNTOFRP1',
  '20041': 'PSSTFRPP',
  '30002': 'CRLYFRPP',
  '30003': 'SOGEFRPP',
  '30004': 'BNPAFRPP',
  '30006': 'AGRIFRPP',
  '30056': 'CCFRFRPP',
  '30066': 'CMCIFRPP',
  '30076': 'NORDFRPP',
  '40618': 'BOUSFRPP',
}

/**
 * The BIC an IBAN names, or null: the demonstration's fictitious account is the seed's fictitious
 * bank (`DEMO`, its country, `PP`); a valid French IBAN, its bank's by the bank code (a Monaco
 * IBAN's bank codes are Monaco's, not in the list).
 */
export function bicOf(iban: string): string | null {
  const compact = compactIban(iban)
  if (!ibanValid(compact)) return null
  const country = compact.slice(0, 2)
  if (isFictitiousIban(compact)) return `DEMO${country}PP`
  if (country !== 'FR') return null
  return BIC_OF_BANK_CODE[compact.slice(4, 9)] ?? null
}

const emptyToUndefined = (o: Record<string, unknown>) => (Object.keys(o).length > 0 ? o : undefined)

/** What a check reads beside the block: the day, and whether the file is a new one. */
export type CheckContext = {
  /** `YYYY-MM-DD`, Paris. */
  today: string
  /** A new file (`draft`) blocks on what an update only warns of (INV-41 rule 3, INV-42 rule 2). */
  newFile: boolean
  /** The holder's date of birth, from the identity block, for the effective expiry. */
  birthDate?: string | null
  /** The longest age of a proof of address, in months (« Validité des pièces », BO-94). */
  proofMonths?: number
  /** BO-94's other rows: a home insurance certificate's months, when it differs from the bills'. */
  validity?: Pick<Validity, 'homeInsuranceMonths'>
  /** BO-94's extension rule of decree 2013-1188; on when not given. */
  idCardExtension?: boolean
  /** The holder's last and birth names, from the identity block, for the account (INV-45). */
  holderNames?: string[]
  /** The holder's first names, from the identity block: no legal form among them (INV-45). */
  holderFirstNames?: string | null
  /**
   * The block's version was entered by the back office (`backoffice_from_*`): only then is its
   * proof of address aged at the day it says it was received. The holder's and the adviser's
   * own `receivedOn` is theirs to write, and moves nothing.
   */
  staffEntry?: boolean
}

export type Point = { field: string; code: string; level: 'blocking' | 'warning' }
export type Check = { missing: string[]; points: Point[] }

const get = (data: Record<string, unknown>, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (v, k) => (Array.isArray(v) ? v[Number(k)] : isObject(v) ? v[k] : undefined),
      data,
    )
const has = (data: Record<string, unknown>, path: string) => {
  const v = get(data, path)
  return v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)
}

/** `YYYY-MM-DD` plus whole months (the end of a shorter month is its last day). */
export function addMonths(dayValue: string, months: number): string {
  const [y, m, d] = dayValue.split('-').map(Number) as [number, number, number]
  const first = new Date(Date.UTC(y, m - 1 + months, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(d, last))
  return first.toISOString().slice(0, 10)
}

/** Whole years between two days. */
const yearsBetween = (from: string, to: string) => {
  const [fy, fm, fd] = from.split('-').map(Number) as [number, number, number]
  const [ty, tm, td] = to.split('-').map(Number) as [number, number, number]
  return ty - fy - (tm < fm || (tm === fm && td < fd) ? 1 : 0)
}

/**
 * The effective end of an identity document (INV-41, rule 2; decree 2013-1188, article 10): a
 * French identity card issued to an adult between 2 January 2004 and 31 December 2013 is valid
 * five years past its printed date. Any other document ends at its printed date.
 */
export function effectiveExpiry(
  doc: { type?: unknown; issuingCountry?: unknown; issuedOn?: unknown; expiresOn?: unknown },
  birthDate: string | null | undefined,
  /** BO-94 « Extension rule for French identity cards », on by default. */
  extension = true,
): string | null {
  const expires = typeof doc.expiresOn === 'string' && isDay(doc.expiresOn) ? doc.expiresOn : null
  if (!expires) return null
  const issued = typeof doc.issuedOn === 'string' && isDay(doc.issuedOn) ? doc.issuedOn : null
  const extended =
    extension &&
    doc.type === 'identity_card' &&
    doc.issuingCountry === 'FR' &&
    issued !== null &&
    issued >= '2004-01-02' &&
    issued <= '2013-12-31' &&
    !!birthDate &&
    isDay(birthDate) &&
    yearsBetween(birthDate, issued) >= 18
  return extended ? addMonths(expires, 60) : expires
}

/**
 * The documents a block names, by path: each must be one of the holder's own, which the save
 * checks (`saveBlock`), since a block only names an id.
 */
export function documentsOf(data: unknown, prefix = ''): { path: string; id: string }[] {
  if (Array.isArray(data)) return data.flatMap((v, i) => documentsOf(v, `${prefix}${i}.`))
  if (!isObject(data)) return []
  return Object.entries(data).flatMap(([key, v]) =>
    /(^d|D)ocumentId$/.test(key) && typeof v === 'string'
      ? [{ path: `${prefix}${key}`, id: v }]
      : documentsOf(v, `${prefix}${key}.`),
  )
}

/** The fields a block needs, given what it already says. */
function required(kind: PersonBlockKind, data: Record<string, unknown>): string[] {
  switch (kind) {
    case 'identity':
      return [
        'civility',
        'lastName',
        'birthName',
        'firstNames',
        'birthDate',
        'birthCountry',
        // France: the commune from the official list, or its name typed by hand when none
        // matches (PRD 1.14), which the middle office sees as a point.
        data.birthCountry === 'FR' && !(typeof data.birthPlace === 'string' && !data.birthCommune)
          ? 'birthCommune'
          : 'birthPlace',
        'nationalities',
        'idDocument.type',
        'idDocument.number',
        'idDocument.issuingCountry',
        'idDocument.issuedOn',
        'idDocument.expiresOn',
        'idDocument.documentId',
        // INV-41: both sides of an identity card or a residence permit; a passport has one page.
        ...(isObject(data.idDocument) &&
        (data.idDocument.type === 'identity_card' || data.idDocument.type === 'residence_permit')
          ? ['idDocument.backDocumentId']
          : []),
      ]
    case 'contact':
      return [
        'address.line1',
        'address.postalCode',
        'address.city',
        'address.country',
        'phone',
        // A person hosted proves the address by the host's documents (INV-42, rule 4).
        ...(data.hosted === true
          ? [
              'host.attestationDocumentId',
              'host.idDocumentId',
              'host.proofDocumentId',
              'host.proofDate',
            ]
          : ['proof.type', 'proof.date', 'proof.documentId']),
      ]
    case 'wealth_and_source_of_funds': {
      const status = data.professionalStatus
      const origins = Array.isArray(data.sourceOfFunds) ? data.sourceOfFunds : []
      return [
        'professionalStatus',
        'profession',
        ...(status === 'not_working' || status === 'student' ? [] : ['sector']),
        ...(status === 'executive' ? ['company'] : []),
        'incomeBand',
        'netWealthBand',
        'financialAssetsBand',
        'debtServiceBand',
        'sourceOfFunds',
        ...(origins.includes('other') ? ['sourceOfFundsDetail'] : []),
      ]
    }
    case 'tax_residence': {
      const rows = Array.isArray(data.residences) ? (data.residences as unknown[]) : []
      return [
        'residences',
        ...rows.flatMap((row, i) => {
          const r = isObject(row) ? row : {}
          return [
            `residences.${i}.country`,
            ...(r.noTinReason ? [] : [`residences.${i}.tin`]),
            ...(r.noTinReason === 'other' ? [`residences.${i}.noTinOther`] : []),
          ]
        }),
        ...(data.sameAddress === false
          ? ['taxAddress.line1', 'taxAddress.postalCode', 'taxAddress.city', 'taxAddress.country']
          : []),
        'usPerson',
        'selfCertification',
      ]
    }
    case 'pep_status':
      return [
        'isPep',
        'closeToPep',
        ...(data.isPep === true
          ? ['details.function', 'details.country', 'details.startedOn']
          : []),
        ...(data.closeToPep === true
          ? [
              'relative.name',
              'relative.link',
              'relative.function',
              'relative.country',
              'relative.startedOn',
            ]
          : []),
      ]
    case 'bank_details':
      return ['iban', 'bic', 'accountHolder', 'documentId']
  }
}

/**
 * The country of a BIC (its 5th and 6th letters), the French overseas territories read as France:
 * their banks' BIC names them, their IBAN is French.
 */
const BIC_COUNTRY_OF: Record<string, string> = {
  ...Object.fromEntries(
    ['GP', 'MQ', 'GF', 'RE', 'YT', 'PM', 'BL', 'MF', 'NC', 'PF', 'WF', 'TF'].map((c) => [c, 'FR']),
  ),
  // The Crown dependencies' accounts have a British IBAN.
  JE: 'GB',
  GG: 'GB',
  IM: 'GB',
}
function bicCountry(bic: string) {
  const country = bic.slice(4, 6)
  return BIC_COUNTRY_OF[country] ?? country
}

/** The days a block holds, each checked. */
const DAYS: Record<PersonBlockKind, readonly string[]> = {
  identity: ['birthDate', 'idDocument.issuedOn', 'idDocument.expiresOn', 'idDocument.receivedOn'],
  contact: ['proof.date', 'proof.receivedOn', 'host.proofDate', 'host.receivedOn'],
  wealth_and_source_of_funds: ['wealthEvidenceReceivedOn'],
  tax_residence: ['noticeReceivedOn'],
  pep_status: ['details.startedOn', 'details.endedOn', 'relative.startedOn', 'relative.endedOn'],
  bank_details: ['receivedOn'],
}

/**
 * What is missing from a block and its points (PRD 1.7). Blocking: a missing field, a value that
 * is not valid, and the hard rules (an expired document or a proof too old for a new file, a
 * minor, a self-certification refused). Warning: the rest, a United States person and an
 * account outside the EEA among them (investor PRD 5).
 */
export function checkBlock(
  kind: PersonBlockKind,
  data: Record<string, unknown>,
  ctx: CheckContext,
): Check {
  const missing = [
    ...required(kind, data),
    ...namedOrigins(kind, data).flatMap((o) => [o.source, o.receivedOn]),
  ].filter((path, i, all) => all.indexOf(path) === i && !has(data, path))
  const points: Point[] = []
  const block = (field: string, code: string) => points.push({ field, code, level: 'blocking' })
  const warn = (field: string, code: string) => points.push({ field, code, level: 'warning' })
  for (const path of DAYS[kind]) {
    const v = get(data, path)
    if (typeof v === 'string' && !isDay(v)) block(path, 'invalid_date')
  }
  switch (kind) {
    case 'identity': {
      const birth =
        typeof data.birthDate === 'string' && isDay(data.birthDate) ? data.birthDate : null
      if (birth && birth > ctx.today) block('birthDate', 'in_future')
      else if (birth && yearsBetween(birth, ctx.today) < 18) block('birthDate', 'minor')
      if (data.birthCountry === 'FR' && !data.birthCommune && typeof data.birthPlace === 'string') {
        warn('birthPlace', 'commune_by_hand')
      }
      // Investor PRD 5: a United States person's status is stored and the order is not
      // offered; an account outside the EEA is stored and needs another identification measure.
      // Both are points the file carries, not reasons to refuse it.
      const nationalities = Array.isArray(data.nationalities) ? data.nationalities : []
      if (nationalities.includes('US')) warn('nationalities', 'us_person')
      const doc = isObject(data.idDocument) ? data.idDocument : {}
      const end = effectiveExpiry(doc, birth, ctx.idCardExtension ?? true)
      if (end && end < ctx.today) {
        if (ctx.newFile) block('idDocument.expiresOn', 'expired')
        else warn('idDocument.expiresOn', 'expired')
      }
      if (typeof doc.issuedOn === 'string' && doc.issuedOn > ctx.today) {
        block('idDocument.issuedOn', 'in_future')
      }
      break
    }
    case 'contact': {
      // A block written before the map (the seed, lot 1) may keep the spaces a save now drops.
      const phone = typeof data.phone === 'string' ? data.phone.replace(/[\s.-]/g, '') : null
      if (phone !== null && !/^\+\d{6,15}$/.test(phone)) {
        block('phone', 'international_format')
      }
      const proof = isObject(data.proof) ? data.proof : {}
      const host = isObject(data.host) ? data.host : {}
      // The holder's own proof, or the host's when hosted (INV-42, rule 4), held to one age.
      const origin = data.hosted === true ? host : proof
      const dated: [string, unknown, boolean][] =
        data.hosted === true
          ? [['host.proofDate', host.proofDate, false]]
          : [['proof.date', proof.date, proof.type === 'tax_notice']]
      // A home insurance certificate is held to its own row of « Validité des pièces » (BO-94).
      const months =
        data.hosted !== true && proof.type === 'home_insurance'
          ? (ctx.validity?.homeInsuranceMonths ?? ctx.proofMonths ?? 3)
          : (ctx.proofMonths ?? 3)
      // Its age at its submission (INV-42, rule 2): the day the back office received it when its
      // entry says it (D3 v138 BO-21-saisir-justificatif-etats, « à sa réception »), else today.
      const received = ctx.staffEntry ? origin.receivedOn : null
      const asOf =
        typeof received === 'string' && isDay(received) && received <= ctx.today
          ? received
          : ctx.today
      for (const [path, raw, anyAge] of dated) {
        const date = typeof raw === 'string' && isDay(raw) ? raw : null
        if (!date) continue
        // The latest tax notice counts whatever its date (INV-42, rule 2).
        if (!anyAge && addMonths(date, months) < asOf) {
          if (ctx.newFile) block(path, 'too_old')
          else warn(path, 'too_old')
        }
        if (date > asOf) block(path, 'in_future')
      }
      break
    }
    case 'tax_residence': {
      const rows = Array.isArray(data.residences) ? data.residences : []
      rows.forEach((row, i) => {
        const r = isObject(row) ? row : {}
        // France: 13 digits (INV-44, rule 3); the format only.
        if (
          r.country === 'FR' &&
          typeof r.tin === 'string' &&
          !/^\d{13}$/.test(r.tin.replace(/\s/g, ''))
        ) {
          block(`residences.${i}.tin`, 'tin_format')
        }
        if (r.country === 'US') warn(`residences.${i}.country`, 'us_person')
      })
      if (data.usPerson === true) warn('usPerson', 'us_person')
      // INV-44: the self-certification is given, never refused.
      if (data.selfCertification === false) block('selfCertification', 'not_certified')
      else if (data.certificationDue === true && data.selfCertification !== true) {
        block('selfCertification', 'certification_due')
      }
      if (data.uncertain === true) warn('residences', 'uncertain')
      break
    }
    case 'bank_details': {
      const iban = typeof data.iban === 'string' ? data.iban : null
      if (iban && !ibanValid(iban)) block('iban', 'iban_check')
      else if (iban && !EEA.has(iban.slice(0, 2))) warn('iban', 'outside_eea')
      if (
        typeof data.bic === 'string' &&
        !/^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(data.bic)
      ) {
        block('bic', 'bic_format')
      } else if (
        typeof data.bic === 'string' &&
        iban &&
        ibanValid(iban) &&
        bicCountry(data.bic) !== bicCountry(`XXXX${iban.slice(0, 2)}`)
      ) {
        // INV-45: a bank of another country than the account's is most often a typing slip;
        // compliance reads it, the client may correct it.
        warn('bic', 'bic_country')
      }
      // INV-45, rule 2 (PAR-24-etapes-etats, state 6): the account of his company is not his,
      // whatever its name: it blocks, apart from a name that differs.
      if (
        typeof data.accountHolder === 'string' &&
        namesACompany(data.accountHolder, [
          ...(ctx.holderNames ?? []),
          ...(ctx.holderFirstNames ? [ctx.holderFirstNames] : []),
        ])
      ) {
        block('accountHolder', 'company_account')
        break
      }
      // INV-45, rule 4: the account is the holder's, alone or jointly; another name is a point
      // compliance reads, and refuses a third party's account with the reason (rule 2).
      const names = (ctx.holderNames ?? []).map(plain).filter(Boolean)
      if (
        typeof data.accountHolder === 'string' &&
        names.length > 0 &&
        // Whole words: « Li » is not found inside « Olivier ».
        !names.some((n) => ` ${plain(data.accountHolder as string)} `.includes(` ${n} `))
      ) {
        warn('accountHolder', 'holder_name')
      }
      break
    }
    case 'pep_status':
    case 'wealth_and_source_of_funds':
      break
  }
  return { missing, points }
}

/** A block of a person's file as the body sends it, made whole by `core` before it is written. */
export function completeBlock(
  kind: PersonBlockKind,
  data: Record<string, unknown>,
  ctx: {
    /** The version before, whose holder-only answers a save on behalf keeps. */
    previous: Record<string, unknown> | null
    onBehalf: boolean
    /** The person's address of the account (`contact.email`, read only, PRD INV-42). */
    email: string | null
    /** The birth date of the identity block, for the effective expiry. */
    birthDate: string | null
    /** `YYYY-MM-DD`, Paris: the day a document the holder deposits is received. */
    today: string
    /** BO-94's extension rule of decree 2013-1188; on when not given. */
    idCardExtension?: boolean
  },
): { data: Record<string, unknown> } | { refused: Record<string, string> } {
  const out: Record<string, unknown> = { ...data }
  // PAR-24 shows the BIC read only, « derived from the IBAN » (D2 v120): a block saved with none
  // gets the one its IBAN names, where `core` knows it (#709).
  if (kind === 'bank_details' && out.bic === undefined && typeof out.iban === 'string') {
    const bic = bicOf(out.iban)
    if (bic) out.bic = bic
  }
  const holderOnly = HOLDER_ONLY[kind] ?? []
  if (ctx.onBehalf) {
    const refused = holderOnly.filter(
      (key) => key in data && data[key] !== (ctx.previous?.[key] ?? undefined),
    )
    if (refused.length > 0)
      return { refused: Object.fromEntries(refused.map((k) => [k, 'holder_only'])) }
    for (const key of holderOnly) {
      if (ctx.previous && key in ctx.previous) out[key] = ctx.previous[key]
      else delete out[key]
    }
    // The holder certified the residences they gave (INV-44, rule 5): residences changed on
    // their behalf need their certification again.
    if (kind === 'tax_residence' && ctx.previous) {
      const declared = (d: Record<string, unknown>) =>
        JSON.stringify([d.residences ?? null, d.sameAddress ?? null, d.taxAddress ?? null])
      if (declared(out) !== declared(ctx.previous)) {
        delete out.selfCertification
        out.certificationDue = true
      }
    }
  }
  // An address entered on the holder's behalf leaves the proof of the old one behind (D3 v130,
  // INV-42): an e-mail, a letter or a call is no proof. Unless a new proof comes with it, the
  // block asks for one, which the holder deposits as she confirms; the old proof stays with
  // the version before.
  if (ctx.onBehalf && kind === 'contact' && ctx.previous) {
    const same = (key: string) =>
      JSON.stringify(out[key] ?? null) === JSON.stringify(ctx.previous?.[key] ?? null)
    if (!same('address')) {
      if (same('proof')) delete out.proof
      if (same('host')) {
        delete out.host
        delete out.hosted
      }
    }
  }
  // The certification asked again stays asked, on an update too, until the holder gives it.
  if (kind === 'tax_residence' && out.certificationDue !== true) {
    if (ctx.previous?.certificationDue === true && out.selfCertification !== true) {
      out.certificationDue = true
    } else delete out.certificationDue
  }
  if (kind === 'identity') {
    if (typeof out.birthCommune === 'string') {
      const commune = communeOf(out.birthCommune)
      if (out.birthCountry !== 'FR') return { refused: { birthCommune: 'france_only' } }
      if (commune) {
        out.birthDepartment = commune.department.code
        out.birthPlace = commune.name
      }
    } else delete out.birthDepartment
    if (isObject(out.idDocument)) {
      const end = effectiveExpiry(out.idDocument, ctx.birthDate, ctx.idCardExtension ?? true)
      const doc = { ...out.idDocument }
      if (end) doc.effectiveExpiresOn = end
      else delete doc.effectiveExpiresOn
      out.idDocument = doc
    }
    // INV-41: the birth name is « same as last name » by default.
    if (typeof out.lastName === 'string' && typeof out.birthName !== 'string') {
      out.birthName = out.lastName
    }
  }
  // A document the holder deposits in the app is received that day (PAR-24 `document.source`
  // and `document.received_on`); one entered on their behalf says how and when it came.
  if (!ctx.onBehalf) {
    for (const origin of namedOrigins(kind, out)) {
      if (!has(out, origin.source)) setAt(out, origin.source, 'client_upload')
      if (!has(out, origin.receivedOn)) setAt(out, origin.receivedOn, ctx.today)
    }
  }
  if (kind === 'contact') {
    if (ctx.email) out.email = ctx.email
    else delete out.email
    // The back office reads a real person's phone masked, its last two digits only (#160,
    // `shownBlock`): an entry on their behalf that sends the block back as read keeps the number,
    // never its mask (« Saisir pour le compte de », BO-21). A mask of another number is refused.
    const before = typeof ctx.previous?.phone === 'string' ? ctx.previous.phone : null
    if (ctx.onBehalf && typeof out.phone === 'string' && out.phone.startsWith('•••')) {
      if (!before || out.phone !== `•••${before.replace(/\s/g, '').slice(-2)}`)
        return { refused: { phone: 'masked' } }
      out.phone = before
    }
  }
  if (kind === 'tax_residence' && out.sameAddress !== false) delete out.taxAddress
  return { data: out }
}
