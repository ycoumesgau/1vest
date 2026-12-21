import type { BirthPlaceValue } from '@1vest/ui'
import type { FileStepKey } from './client-file'

/**
 * The blocks PAR-24 writes, and back: the step's form to the block's data, the block's data to the
 * step's fields. The keys are `core`'s (the seed's, `apps/core/src/domain/files/fields.ts` once
 * #210 fixes them); the screens never name a key of `core` themselves.
 */

/**
 * A document a step rests on: the form's input, the category it is filed under (requirements),
 * where its id goes in the block, and where its origin and date of receipt go, if anywhere.
 */
export type StepDocument = {
  name: string
  category: string
  /** Its path in the step's block; empty for a document that answers a request, not a block. */
  id: string
  meta?: string
  /** The request of 1vest it answers (PAR-24 state 5): filed on it, never asked by the step. */
  requirementId?: string
}

/** The pieces with two faces (`core`, INV-41): a card or a residence permit; a passport has one. */
export const TWO_SIDED = ['identity_card', 'residence_permit'] as const
export const twoSided = (type: unknown) =>
  typeof type === 'string' && (TWO_SIDED as readonly string[]).includes(type)

/** One file read as both faces: the block names the same document twice. */
export function sameFaces(data: Record<string, unknown> | undefined): boolean {
  const doc = data?.idDocument
  if (!doc || typeof doc !== 'object') return false
  const { documentId, backDocumentId, type } = doc as Record<string, unknown>
  return (
    twoSided(type) &&
    typeof documentId === 'string' &&
    documentId !== '' &&
    documentId === backDocumentId
  )
}

/**
 * The documents a step asks for, from its form: one, or the host's three when the client is
 * hosted (D2 v120, PAR-24 · États des étapes, state 1).
 */
export function documentsOf(key: FileStepKey, form: FormData): StepDocument[] {
  switch (key) {
    case 'identity': {
      const front: StepDocument = {
        name: 'document',
        category: 'identity_document',
        id: 'idDocument.documentId',
        meta: 'idDocument',
      }
      // D2 v176 `PAR-24-verso`: a card or a residence permit has its back in a place of its own,
      // under one origin and date for both faces, unless one file holds both (`back.same`).
      return twoSided(form.get('docType')) && form.get('back.same') !== '1'
        ? [front, { name: 'back', category: 'identity_document', id: 'idDocument.backDocumentId' }]
        : [front]
    }
    case 'contact':
      return form.get('hosted') === 'on'
        ? [
            {
              name: 'hostAttestation',
              category: 'hosting_attestation',
              id: 'host.attestationDocumentId',
              // One origin and date for the three, which come together (core's `host.source`).
              meta: 'host',
            },
            { name: 'hostIdentity', category: 'host_identity_document', id: 'host.idDocumentId' },
            { name: 'hostProof', category: 'host_proof_of_address', id: 'host.proofDocumentId' },
          ]
        : [
            {
              name: 'document',
              category: 'proof_of_address',
              id: 'proof.documentId',
              meta: 'proof',
            },
          ]
    case 'bank':
      return [{ name: 'document', category: 'bank_statement_header', id: 'documentId', meta: '' }]
    case 'situation': {
      // The evidence of the origin of wealth 1vest asks (D2 v121, state 5): its own request.
      const requirementId = form.get('evidence.requirement')
      return typeof requirementId === 'string' && requirementId
        ? [{ name: 'evidence', category: 'wealth_origin_evidence', id: '', requirementId }]
        : []
    }
    default:
      return []
  }
}

/** Sets `value` at a dotted `path` of `data`, making the objects on the way. */
export function setAt(data: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split('.').filter(Boolean)
  let at = data
  for (const key of keys.slice(0, -1)) {
    const next = at[key]
    at[key] = next && typeof next === 'object' ? next : {}
    at = at[key] as Record<string, unknown>
  }
  const last = keys.at(-1)
  if (last) at[last] = value
}

/** The options of PAR-24's steps 2, 3 and 5 (D2 v120, from D1 v180 INV-42 and INV-43). */
export const PROOF_TYPES = [
  'energy_bill',
  'water_bill',
  'internet_or_landline_bill',
  'tax_notice',
  'home_insurance',
] as const
export const PROFESSIONAL_STATUSES = [
  'employee',
  'executive',
  'self_employed',
  'civil_servant',
  'retired',
  'not_working',
  'student',
] as const
export const WEALTH_ORIGINS = [
  'professional_income',
  'savings',
  'inheritance_or_gift',
  'business_sale',
  'property_sale',
  'financial_gains',
  'other',
] as const
export const INCOME_BANDS = [
  'under_25k',
  '25k_to_50k',
  '50k_to_100k',
  '100k_to_150k',
  '150k_to_300k',
  'over_300k',
] as const
export const WEALTH_BANDS = [
  'under_50k',
  '50k_to_100k',
  '100k_to_150k',
  '150k_to_300k',
  '300k_to_1m',
  'over_1m',
] as const
export const LOAN_BANDS = [
  'none',
  'under_5k',
  '5k_to_10k',
  '10k_to_20k',
  '20k_to_50k',
  'over_50k',
] as const

/** The sectors (D1 v180, 6.75): the 21 NAF sections in plain words, then five risk sectors. */
export const SECTORS = [
  ...'abcdefghijklmnopqrstu'.split('').map((l) => `naf_${l}`),
  'art_antiques',
  'precious_metals',
  'gambling',
  'weapons',
  'crypto_assets',
] as const

/**
 * The lists of a person's file as BO-94 holds them (`GET file-choices`): the bands by kind, the
 * sectors, the proof types and the longest age of a proof. The constants above are the default
 * `core` itself falls back to, used only when the read fails.
 */
export type FileChoices = {
  bands: { income: string[]; netWealth: string[]; financialAssets: string[]; debtService: string[] }
  sectors: string[]
  proofTypes: string[]
  proofMaxMonths: number
  /** A home insurance certificate's own months (« Validité des pièces »). */
  homeInsuranceMonths?: number
}
export const FILE_CHOICES: FileChoices = {
  bands: {
    income: [...INCOME_BANDS],
    netWealth: [...WEALTH_BANDS],
    financialAssets: [...WEALTH_BANDS],
    debtService: [...LOAN_BANDS],
  },
  sectors: [...SECTORS],
  proofTypes: [...PROOF_TYPES],
  proofMaxMonths: 3,
  homeInsuranceMonths: 3,
}

/** Whether the status asks for a sector (not « Sans activité », « Étudiant ») and a company. */
export const asksSector = (status: string) => status !== 'not_working' && status !== 'student'
export const asksCompany = (status: string) => status === 'executive'

/** « 25/11/2026 » to « 2026-11-25 », or null when it is not a day of the calendar. */
export function isoDay(value: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim())
  if (!m) return null
  const iso = `${m[3]}-${m[2]?.padStart(2, '0')}-${m[1]?.padStart(2, '0')}`
  const d = new Date(`${iso}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null
}

/** « 2026-11-25 » to « 25/11/2026 »; anything else as it is. */
export function frenchDay(value: unknown): string {
  if (typeof value !== 'string') return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : value
}

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

type Built = {
  data: Record<string, unknown> | null
  fields: Record<string, string>
  /** Another block the step writes: the tax address of step 2 lives in `tax_residence`. */
  also?: { kind: string; data: Record<string, unknown> }
}

/** A required day: its ISO form, or the field's error. */
function day(form: FormData, name: string, fields: Record<string, string>, required = true) {
  const raw = text(form, name)
  if (!raw) {
    if (required) fields[name] = 'required'
    return null
  }
  const iso = isoDay(raw)
  if (!iso) fields[name] = 'date'
  return iso
}

function required(form: FormData, name: string, fields: Record<string, string>) {
  const value = text(form, name)
  if (!value) fields[name] = 'required'
  return value
}

function birthPlaceOf(form: FormData): BirthPlaceValue {
  try {
    const v = JSON.parse(text(form, 'birthPlace') || '{}') as Partial<BirthPlaceValue>
    return {
      country: typeof v.country === 'string' ? v.country : null,
      commune: typeof v.commune === 'string' ? v.commune : null,
      department: typeof v.department === 'string' ? v.department : null,
      city: typeof v.city === 'string' ? v.city : '',
    }
  } catch {
    return { country: null, commune: null, department: null, city: '' }
  }
}

/** Step 1 « Identité » (INV-41 in adviser mode, PAR-24). */
function identity(form: FormData): Built {
  const fields: Record<string, string> = {}
  const place = birthPlaceOf(form)
  if (!place.country) fields.birthCountry = 'required'
  else if (place.country === 'FR' && !place.commune) fields.birthCommune = 'required'
  else if (place.country !== 'FR' && !place.city.trim()) fields.birthPlace = 'required'
  const nationality = required(form, 'nationality', fields)
  const other = text(form, 'hasOther') === 'yes' ? required(form, 'otherNationality', fields) : ''
  const data = {
    civility: required(form, 'civility', fields),
    lastName: required(form, 'lastName', fields),
    birthName: text(form, 'birthName') || null,
    firstNames: required(form, 'firstNames', fields),
    birthDate: day(form, 'birthDate', fields),
    birthCountry: place.country,
    birthCommune: place.country === 'FR' ? place.commune : null,
    // The commune's name in France (the form sends it beside its code), the city elsewhere.
    birthPlace: place.country === 'FR' ? text(form, 'birthCommuneName') || null : place.city.trim(),
    birthDepartment: place.country === 'FR' ? place.department : null,
    nationalities: other ? [nationality, other] : [nationality],
    idDocument: {
      type: required(form, 'docType', fields),
      number: required(form, 'docNumber', fields),
      issuingCountry: required(form, 'docCountry', fields),
      issuedOn: day(form, 'issuedOn', fields),
      expiresOn: day(form, 'expiresOn', fields),
      // No back unless the step names one (its own file, or the front's when it holds both): a
      // passport, or a back refused, leaves none behind.
      backDocumentId: null,
    },
  }
  return { data, fields }
}

/** `today` as Paris's calendar day, `YYYY-MM-DD`: the day `core` measures against. */
export function parisDay(today = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(today)
}

/** `day` plus `months`, clamped to the month's last day, as `core`'s `addMonths` does. */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  const first = new Date(Date.UTC(y, m - 1 + months, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(d, last))
  return first.toISOString().slice(0, 10)
}

/** A day at most `months` old on `today` (Paris), by `core`'s rule (`fields.ts`). */
export function within(iso: string, months: number, today = new Date()): boolean {
  return addMonths(iso, months) >= parisDay(today)
}

/** Step 2 « Coordonnées » (INV-42 in adviser mode, D2 v120). */
function contact(form: FormData, today?: Date): Built {
  const fields: Record<string, string> = {}
  const hosted = form.get('hosted') === 'on'
  const sameAddress = form.get('sameTaxAddress') === 'on'
  // The client's proof, or the host's when the client is hosted (D2 v121, PAR-24 states, 1).
  const dateName = hosted ? 'hostProofDate' : 'proofDate'
  const proofDate = day(form, dateName, fields)
  // The latest tax notice counts whatever its date (INV-42, rule 2).
  const anyAge = !hosted && text(form, 'proofType') === 'tax_notice'
  if (proofDate && !anyAge && !within(proofDate, 3, today)) fields[dateName] = 'too_old'
  const data = {
    address: {
      line1: required(form, 'line1', fields),
      line2: text(form, 'line2') || null,
      postalCode: required(form, 'postalCode', fields),
      city: required(form, 'city', fields),
      country: required(form, 'country', fields),
    },
    phone: required(form, 'phone', fields).replace(/[\s.\-()]/g, ''),
    hosted,
    ...(hosted
      ? { host: { proofDate } }
      : { proof: { type: required(form, 'proofType', fields), date: proofDate } }),
  }
  const taxAddress = sameAddress
    ? null
    : {
        line1: required(form, 'taxLine1', fields),
        postalCode: required(form, 'taxPostalCode', fields),
        city: required(form, 'taxCity', fields),
        country: required(form, 'taxCountry', fields),
      }
  return { data, fields, also: { kind: 'tax_residence', data: { sameAddress, taxAddress } } }
}

/** Step 3 « Situation professionnelle et financière » (INV-43 in adviser mode, D2 v120). */
function situation(form: FormData): Built {
  const fields: Record<string, string> = {}
  const status = required(form, 'professionalStatus', fields)
  const origins = form.getAll('sourceOfFunds').filter((v): v is string => typeof v === 'string')
  if (origins.length === 0) fields.sourceOfFunds = 'required'
  const data = {
    professionalStatus: status,
    profession: required(form, 'profession', fields),
    sector: status && asksSector(status) ? required(form, 'sector', fields) : null,
    company: status && asksCompany(status) ? required(form, 'company', fields) : null,
    sourceOfFunds: origins,
    sourceOfFundsDetail: origins.includes('other')
      ? required(form, 'sourceOfFundsDetail', fields)
      : null,
    incomeBand: required(form, 'incomeBand', fields),
    netWealthBand: required(form, 'netWealthBand', fields),
    financialAssetsBand: required(form, 'financialAssetsBand', fields),
    debtServiceBand: required(form, 'debtServiceBand', fields),
  }
  return { data, fields }
}

/** An IBAN compacted, upper case. */
export const compactIban = (value: string) => value.replace(/\s+/g, '').toUpperCase()

/**
 * The demonstration's own account numbers are visibly fictitious (rule 9): a country, « 00 » and
 * zeros. They pass, as in `core`, though their check digits are not the standard's.
 */
export const isFictitiousIban = (iban: string) => /^[A-Z]{2}00(0)+$/.test(compactIban(iban))

/** ISO 13616 as `core` checks it: the shape, a French length of 27, and modulo 97. */
export function ibanValid(value: string): boolean {
  const iban = compactIban(value)
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false
  if (iban.startsWith('FR') && iban.length !== 27) return false
  if (isFictitiousIban(iban)) return true
  const moved = `${iban.slice(4)}${iban.slice(0, 4)}`
  let rest = 0
  for (const char of moved) {
    const digits = /\d/.test(char) ? char : String(char.charCodeAt(0) - 55)
    for (const d of digits) rest = (rest * 10 + Number(d)) % 97
  }
  return rest === 1
}

/** Step 5 « Coordonnées bancaires » (INV-45 in adviser mode, D2 v120). */
function bank(form: FormData): Built {
  const fields: Record<string, string> = {}
  const iban = compactIban(required(form, 'iban', fields))
  if (iban && !ibanValid(iban)) fields.iban = 'iban'
  const data = {
    iban,
    accountHolder: required(form, 'accountHolder', fields),
    jointAccount: form.get('jointAccount') === 'on',
  }
  return { data, fields }
}

/**
 * Step 4 « Résidence fiscale et statut » (D2 PAR-24 · États, state 1): the country and the tax
 * number only. The answers reserved to the client (US person, public functions, certification)
 * are not written; `core` keeps the client's own from the block's previous version.
 */
function tax(form: FormData): Built {
  const fields: Record<string, string> = {}
  const country = required(form, 'taxCountry', fields)
  const tin = text(form, 'tin')
  if (country === 'FR' && tin && !/^\d{13}$/.test(tin.replace(/\s/g, ''))) fields.tin = 'tin_fr'
  return { data: { residences: [{ country, tin: tin.replace(/\s/g, '') || null }] }, fields }
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * What a step writes, merged into what its block holds, since a PUT replaces the whole block:
 * keys the step does not write stay; the objects it writes (`idDocument`, `address`, `proof`,
 * `host`) are merged one level down; the tax step replaces only the first residence's country
 * and number; the proof of a client no longer hosted, or the host of one now hosted, goes.
 */
export function mergeBlock(
  before: Record<string, unknown>,
  written: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...before }
  for (const [key, value] of Object.entries(written)) {
    if (key === 'residences' && Array.isArray(value) && Array.isArray(before.residences)) {
      const [first, ...rest] = before.residences
      merged.residences = [
        { ...(isObject(first) ? first : {}), ...(isObject(value[0]) ? value[0] : {}) },
        ...rest,
      ]
    } else if (isObject(value) && isObject(before[key])) {
      merged[key] = { ...(before[key] as Record<string, unknown>), ...value }
    } else merged[key] = value
  }
  if (written.hosted === true) delete merged.proof
  if (written.hosted === false) delete merged.host
  return merged
}

/** The step's form to its block's data, with the fields the portal refuses before `core`. */
export function blockOf(key: FileStepKey, form: FormData, today?: Date): Built {
  switch (key) {
    case 'identity':
      return identity(form)
    case 'contact':
      return contact(form, today)
    case 'situation':
      return situation(form)
    case 'bank':
      return bank(form)
    case 'tax':
      return tax(form)
    default:
      return { data: null, fields: {} }
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/** The identity block, or the person created on PAR-22, to step 1's fields. */
export function identityValues(
  data: Record<string, unknown> | undefined,
  person: { civility: string | null; firstNames: string; lastName: string } | null,
) {
  const d = data ?? {}
  const doc = obj(d.idDocument)
  const nationalities = Array.isArray(d.nationalities) ? d.nationalities.map(str) : []
  const met = obj(d.metInPerson)
  return {
    docType: str(doc.type) || 'identity_card',
    docNumber: str(doc.number),
    docCountry: str(doc.issuingCountry) || null,
    issuedOn: frenchDay(doc.issuedOn),
    expiresOn: frenchDay(doc.expiresOn),
    civility: str(d.civility) || person?.civility || 'M.',
    lastName: str(d.lastName) || person?.lastName || '',
    birthName: str(d.birthName),
    firstNames: str(d.firstNames) || person?.firstNames || '',
    birthDate: frenchDay(d.birthDate),
    birthPlace: {
      country: str(d.birthCountry) || null,
      commune: str(d.birthCommune) || null,
      department: str(d.birthDepartment) || null,
      city: str(d.birthCountry) === 'FR' ? '' : str(d.birthPlace),
    },
    nationality: nationalities[0] || null,
    otherNationality: nationalities[1] || null,
    met: Boolean(d.metInPerson),
    metOn: frenchDay(met.on),
    note: '',
  }
}

/** The contact block to step 2's fields; the mobile from the client created on PAR-22. */
export function contactValues(
  data: Record<string, unknown> | undefined,
  taxData: Record<string, unknown> | undefined,
  mobile: string | null,
) {
  const d = data ?? {}
  const address = obj(d.address)
  const proof = obj(d.proof)
  const tax = taxData?.taxAddress ? obj(taxData.taxAddress) : null
  return {
    line1: str(address.line1),
    line2: str(address.line2),
    postalCode: str(address.postalCode),
    city: str(address.city),
    country: str(address.country) || 'FR',
    hosted: d.hosted === true,
    proofType: str(proof.type) || PROOF_TYPES[0],
    proofDate: frenchDay(proof.date),
    hostProofDate: frenchDay(obj(d.host).proofDate),
    sameTaxAddress: tax === null,
    taxLine1: str(tax?.line1),
    taxPostalCode: str(tax?.postalCode),
    taxCity: str(tax?.city),
    taxCountry: str(tax?.country) || null,
    phone: str(d.phone) || mobile || '',
    /** The number comes from the client's record, the block holding none yet. */
    phoneFromRecord: !str(d.phone) && !!mobile,
  }
}
export type ContactValues = ReturnType<typeof contactValues>

/** The wealth and source of funds block to step 3's fields. */
export function situationValues(data: Record<string, unknown> | undefined) {
  const d = data ?? {}
  return {
    professionalStatus: str(d.professionalStatus),
    profession: str(d.profession),
    sector: str(d.sector) || null,
    company: str(d.company),
    sourceOfFunds: Array.isArray(d.sourceOfFunds) ? d.sourceOfFunds.map(str) : [],
    sourceOfFundsDetail: str(d.sourceOfFundsDetail),
    incomeBand: str(d.incomeBand),
    netWealthBand: str(d.netWealthBand),
    financialAssetsBand: str(d.financialAssetsBand),
    debtServiceBand: str(d.debtServiceBand),
  }
}
export type SituationValues = ReturnType<typeof situationValues>

/** The bank details block to step 5's fields. */
export function bankValues(data: Record<string, unknown> | undefined) {
  const d = data ?? {}
  return {
    iban: compactIban(str(d.iban))
      .replace(/(.{4})/g, '$1 ')
      .trim(),
    bic: str(d.bic),
    accountHolder: str(d.accountHolder),
    jointAccount: d.jointAccount === true,
  }
}
export type BankValues = ReturnType<typeof bankValues>

/** The tax residence block to step 4's fields: the first residence, as the client will read it. */
export function taxValues(data: Record<string, unknown> | undefined, country: string | null) {
  const residences = Array.isArray(data?.residences) ? data.residences.map(obj) : []
  return {
    taxCountry: str(residences[0]?.country) || country,
    tin: str(residences[0]?.tin),
  }
}
export type TaxValues = ReturnType<typeof taxValues>

/** A document a step already holds, shown back as its row, with its origin and date. */
export type ShownDocument = {
  title: string
  depositedOn: string
  source: string
  receivedOn: string
}

/**
 * The documents a step's block already names, by the step's input names, from the holder's
 * documents (`GET holders/{id}/documents`): reopening a step shows them, not an empty drop zone.
 */
export function shownDocuments(
  key: FileStepKey,
  data: Record<string, unknown> | undefined,
  held: readonly { id: string; title: string }[],
): Record<string, ShownDocument> {
  if (!data) return {}
  const form = new FormData()
  if (data.hosted === true) form.set('hosted', 'on')
  const idDoc = data.idDocument
  if (idDoc && typeof idDoc === 'object') {
    const type = (idDoc as Record<string, unknown>).type
    if (typeof type === 'string') form.set('docType', type)
    if (sameFaces(data)) form.set('back.same', '1')
  }
  const steps = documentsOf(key, form)
  const meta = (name: string) => steps.find((d) => d.name === name)?.meta
  const shown: Record<string, ShownDocument> = {}
  for (const doc of steps) {
    const id = pathValue(data, doc.id)
    const found = typeof id === 'string' ? held.find((h) => h.id === id) : undefined
    if (!found) continue
    // The host's three share the origin and date written under the first (`host.*`).
    const at = meta(doc.name) ?? meta('hostAttestation')
    const prefix = at ? `${at}.` : ''
    const receivedOn = frenchDay(pathValue(data, `${prefix}receivedOn`))
    shown[doc.name] = {
      title: found.title,
      depositedOn: receivedOn,
      source: str(pathValue(data, `${prefix}source`)) || 'email',
      receivedOn,
    }
  }
  return shown
}

function pathValue(data: Record<string, unknown>, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (at, k) => (at && typeof at === 'object' ? (at as Record<string, unknown>)[k] : undefined),
      data,
    )
}
