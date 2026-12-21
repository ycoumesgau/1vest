import { createHash } from 'node:crypto'
import { countryOf } from '@1vest/places'

/**
 * INV-65 « Auto-certification fiscale » (investor PRD 10, D1 v269 `Fiscalite`, v247
 * `FiscaliteEtats`, (suite) v29 point 16-20, v31 point 19-21, v46): what the team answers of the
 * entity's tax residence and its status under the two exchanges of tax information (CRS, FATCA),
 * how complete it is, the status the answers lead to, and the form's fingerprint. Pure: no
 * database, so the section's read (`entity-tax.ts`) and the block's write (`files/blocks.ts`)
 * share it.
 *
 * The answers live in the entity's `tax_residence` block under `answers`, beside the keys the
 * summary of INV-68 reads (`country`, `fatca`, `crs`), which a confirmed status writes.
 */

export type YesNo = 'no' | 'yes'
const YES_NO: readonly YesNo[] = ['no', 'yes']

/**
 * Why a country gives no tax number (CRS self-certification, reasons A to C): the country issues
 * none; the entity cannot obtain one (its explanation required); the country does not ask for it.
 */
export const NO_TIN_REASONS = ['not_issued', 'cannot_obtain', 'not_required'] as const
export type NoTinReason = (typeof NO_TIN_REASONS)[number]
export type NoTin = { reason: NoTinReason; text?: string }

/** A country where the entity pays tax, and its number there or why it has none. */
export type Residence = { country?: string; tin?: string; noTin?: NoTin }
/** A person who controls the entity: her number in her country of residence, or why none. */
export type ControllingAnswer = { personId: string; tin?: string; noTin?: NoTin }

export type TaxAnswers = {
  /** The first is the register's country (read only on the page); the others the team adds. */
  residences?: Residence[]
  /** « Entité américaine ? », « Non » unless answered. */
  us?: YesNo
  /** « 1. L'entité est-elle une institution financière ? » */
  financialInstitution?: YesNo
  /** « 2. Plus de la moitié de ses revenus de l'an dernier viennent-ils de placements ? » */
  investmentIncome?: YesNo
  /** « 3. Plus de la moitié de ses actifs produisent-ils de tels revenus ? » */
  investmentAssets?: YesNo
  /** On « Oui » to the first: its GIIN, kept as typed and checked by `validGiin`. */
  giin?: string
  controlling?: ControllingAnswer[]
  /** Who signs the form, among several legal representatives (v46 3 b). */
  signerId?: string
}

/** The three questions, in their order. */
export const QUESTIONS = ['financialInstitution', 'investmentIncome', 'investmentAssets'] as const
export type Question = (typeof QUESTIONS)[number]

/** CRS's and FATCA's statuses of an entity, as the three answers lead to them. */
export type TaxStatus = 'financial_institution' | 'active_nfe' | 'passive_nfe'

/** At most five countries, as a person's block (`files/fields.ts`). */
export const RESIDENCES_MAX = 5
export const TIN_MAX = 40
/** The explanation of « L'entité ne peut pas en obtenir un », as long as any reason the page sends. */
export const NO_TIN_TEXT_MAX = 2000
/** As typed, before `validGiin` says whether it holds (« vérifié à la sortie du champ »). */
const GIIN_TYPED_MAX = 40
const CONTROLLING_MAX = 20
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * A GIIN as the IRS prints it: 19 characters, `XXXXXX.XXXXX.XX.XXX` (v31 point 19 b). The format
 * only: the demo's entities are invented, so none is looked up on the IRS list (rule 9).
 */
export function validGiin(raw: string): boolean {
  return /^[0-9A-Z]{6}\.[0-9A-Z]{5}\.[0-9A-Z]{2}\.[0-9]{3}$/.test(raw.trim().toUpperCase())
}

const KNOWN = new Set<string>(['residences', 'us', ...QUESTIONS, 'giin', 'controlling', 'signerId'])

type Refused = Record<string, string>

function parseNoTin(raw: unknown, at: string, refused: Refused): NoTin | undefined {
  if (raw === undefined || raw === null) return undefined
  const r = raw as Record<string, unknown>
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    refused[at] = 'invalid'
    return undefined
  }
  if (!(NO_TIN_REASONS as readonly unknown[]).includes(r.reason)) {
    refused[`${at}.reason`] = 'unknown_choice'
    return undefined
  }
  const text = typeof r.text === 'string' ? r.text.trim() : ''
  if (r.text !== undefined && r.text !== null && typeof r.text !== 'string')
    refused[`${at}.text`] = 'invalid'
  else if (text.length > NO_TIN_TEXT_MAX) refused[`${at}.text`] = 'too_long'
  const reason = r.reason as NoTinReason
  // Only the second reason is explained (« Expliquez pourquoi dans le champ ci-dessous »).
  return reason === 'cannot_obtain' && text ? { reason, text } : { reason }
}

/** A number trimmed, or why there is none: one or the other, the number winning. */
function parseNumber(
  raw: Record<string, unknown>,
  at: string,
  refused: Refused,
): Pick<Residence, 'tin' | 'noTin'> {
  const tin = raw.tin
  if (tin !== undefined && tin !== null && typeof tin !== 'string') refused[`${at}.tin`] = 'invalid'
  else if (typeof tin === 'string' && tin.trim().length > TIN_MAX) refused[`${at}.tin`] = 'too_long'
  else if (typeof tin === 'string' && tin.trim()) return { tin: tin.trim() }
  const noTin = parseNoTin(raw.noTin, `${at}.noTin`, refused)
  return noTin ? { noTin } : {}
}

/**
 * The answers as the page sends them, each optional (the page saves as it is typed): a choice
 * among its own, a country by its ISO code, a number trimmed or a reason for none, a GIIN as typed.
 * Any other key is refused.
 */
export function parseTaxAnswers(raw: unknown): { answers: TaxAnswers } | { refused: Refused } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { refused: { answers: 'required' } }
  }
  const input = raw as Record<string, unknown>
  const refused: Refused = {}
  const out: TaxAnswers = {}
  for (const key of Object.keys(input)) if (!KNOWN.has(key)) refused[key] = 'unknown'
  for (const key of ['us', ...QUESTIONS] as const) {
    const v = input[key]
    if (v === undefined || v === null) continue
    if ((YES_NO as readonly unknown[]).includes(v)) out[key] = v as YesNo
    else refused[key] = 'unknown_choice'
  }
  const residences = input.residences
  if (residences !== undefined && residences !== null) {
    if (!Array.isArray(residences)) refused.residences = 'invalid'
    else if (residences.length > RESIDENCES_MAX) refused.residences = 'too_many'
    else {
      out.residences = residences.map((r, i) => {
        const at = `residences.${i}`
        if (typeof r !== 'object' || r === null || Array.isArray(r)) {
          refused[at] = 'invalid'
          return {}
        }
        const row = r as Record<string, unknown>
        const one: Residence = {}
        if (row.country !== undefined && row.country !== null && row.country !== '') {
          if (typeof row.country === 'string' && countryOf(row.country)) one.country = row.country
          else refused[`${at}.country`] = 'unknown_country'
        }
        return { ...one, ...parseNumber(row, at, refused) }
      })
      const countries = out.residences.flatMap((r) => (r.country ? [r.country] : []))
      if (new Set(countries).size !== countries.length) refused.residences = 'duplicate_country'
    }
  }
  const giin = input.giin
  if (giin !== undefined && giin !== null) {
    if (typeof giin !== 'string') refused.giin = 'invalid'
    else if (giin.trim().length > GIIN_TYPED_MAX) refused.giin = 'too_long'
    else if (giin.trim()) out.giin = giin.trim().toUpperCase()
  }
  const controlling = input.controlling
  if (controlling !== undefined && controlling !== null) {
    if (!Array.isArray(controlling)) refused.controlling = 'invalid'
    else if (controlling.length > CONTROLLING_MAX) refused.controlling = 'too_many'
    else {
      const seen = new Set<string>()
      out.controlling = controlling.flatMap((c, i) => {
        const at = `controlling.${i}`
        const row = c as Record<string, unknown>
        if (typeof c !== 'object' || c === null || Array.isArray(c)) {
          refused[at] = 'invalid'
          return []
        }
        if (typeof row.personId !== 'string' || !UUID.test(row.personId)) {
          refused[`${at}.personId`] = 'invalid'
          return []
        }
        const personId = row.personId.toLowerCase()
        if (seen.has(personId)) {
          refused[`${at}.personId`] = 'duplicate'
          return []
        }
        seen.add(personId)
        return [{ personId, ...parseNumber(row, at, refused) }]
      })
    }
  }
  const signer = input.signerId
  if (signer !== undefined && signer !== null) {
    if (typeof signer !== 'string' || !UUID.test(signer)) refused.signerId = 'invalid'
    else out.signerId = signer.toLowerCase()
  }
  if (Object.keys(refused).length > 0) return { refused }
  // What hangs on « Oui » goes with it: a GIIN answered « Non » is dropped.
  if (out.financialInstitution !== 'yes') delete out.giin
  return { answers: out }
}

/** The answers a block holds, re-read through the parser (anything malformed counts as absent). */
export function taxAnswersOf(data: Record<string, unknown> | null | undefined): TaxAnswers {
  const parsed = parseTaxAnswers(data?.answers ?? {})
  return 'answers' in parsed ? parsed.answers : {}
}

/**
 * What the register and the accounts propose for the three questions (« Nous les avons proposées
 * d'après l'activité de l'entité et ses comptes »): the activity code and the accounts' year they
 * rest on. Or why nothing is proposed (v46 2 a).
 */
export type StatusProposal =
  | { answers: Record<Question, YesNo>; activityCode: string; year: number }
  | { reason: 'accounts_missing' | 'activity_missing' | 'accounts_unread' }

/**
 * NAF rev. 2 (INSEE): banks (64.1), trusts and funds (64.3), other financial services (64.9),
 * insurance (65), securities brokerage (66.12) and fund management (66.30): financial institutions.
 */
const FINANCIAL = /^(64\.?1|64\.?3|64\.?9|65\.?|66\.?12|66\.?30)/i

/**
 * The proposal: no activity known to the register, no accounts filed, or accounts filed and not
 * read, propose nothing. Else the activity says whether the entity is a financial institution
 * (question 1), and the accounts read whether more than half of its income and of its assets are
 * investments (questions 2 and 3), as of their year; a financial institution is not asked them.
 */
export function proposeStatus(input: {
  activityCode: string | null
  accountsFiled: boolean
  accountsYear: number | null
  /** What the accounts read say for questions 2 and 3 (`proposalOf`), when they were read. */
  investmentIncome?: YesNo | null
  investmentAssets?: YesNo | null
}): StatusProposal {
  const code = input.activityCode?.replace(/\s/g, '') || null
  if (!code) return { reason: 'activity_missing' }
  if (!input.accountsFiled) return { reason: 'accounts_missing' }
  if (input.accountsYear === null) return { reason: 'accounts_unread' }
  const financial = FINANCIAL.test(code)
  if (financial)
    return {
      answers: { financialInstitution: 'yes', investmentIncome: 'no', investmentAssets: 'no' },
      activityCode: code,
      year: input.accountsYear,
    }
  if (!input.investmentIncome || !input.investmentAssets) return { reason: 'accounts_unread' }
  return {
    answers: {
      financialInstitution: 'no',
      investmentIncome: input.investmentIncome,
      investmentAssets: input.investmentAssets,
    },
    activityCode: code,
    year: input.accountsYear,
  }
}

/** Each question as it stands: answered, else proposed (« proposées … : confirmez-les »). */
export function questionsOf(
  answers: TaxAnswers,
  proposal: StatusProposal | null,
): Record<Question, YesNo | null> {
  const proposed = proposal && 'answers' in proposal ? proposal.answers : null
  return Object.fromEntries(
    QUESTIONS.map((q) => [q, answers[q] ?? proposed?.[q] ?? null]),
  ) as Record<Question, YesNo | null>
}

/**
 * The status the questions lead to: « Oui » to the first, a financial institution (the others are
 * not asked); « Non » to it and « Oui » to either of the others, a passive non-financial entity;
 * « Non » to all three, an active one. Null while a question it needs is unanswered.
 */
export function statusOf(q: Record<Question, YesNo | null>): TaxStatus | null {
  if (q.financialInstitution === 'yes') return 'financial_institution'
  if (q.financialInstitution !== 'no' || !q.investmentIncome || !q.investmentAssets) return null
  return q.investmentIncome === 'yes' || q.investmentAssets === 'yes' ? 'passive_nfe' : 'active_nfe'
}

/** The confirmation of a status (« Confirmé par vous le 13/12/2026 »), with what it rested on. */
export type Confirmed = {
  status: TaxStatus
  questions: Record<Question, YesNo | null>
  giin: string | null
  at: string
  by: string
}

export function confirmedOf(data: Record<string, unknown> | null | undefined): Confirmed | null {
  const c = data?.confirmed as Confirmed | undefined
  if (!c || typeof c !== 'object' || typeof c.status !== 'string' || typeof c.at !== 'string')
    return null
  return c
}

/**
 * Whether the confirmation still holds: the same status, from the same answers to the three
 * questions and the same GIIN. An answer changed (« Modifier les réponses ») makes it proposed again.
 */
export function confirmationHolds(
  confirmed: Confirmed | null,
  q: Record<Question, YesNo | null>,
  giin: string | undefined,
): boolean {
  if (!confirmed) return false
  return (
    confirmed.status === statusOf(q) &&
    QUESTIONS.every((k) => confirmed.questions?.[k] === q[k]) &&
    (confirmed.giin ?? null) === (q.financialInstitution === 'yes' ? (giin ?? null) : null)
  )
}

/**
 * The persons who control the entity as « Détention et contrôle » gives them (v46 1 a-c): the
 * graph not validated yet, its calculation incomplete, or the list (each with her share, or kept as
 * the legal representative when nobody holds more than 25 %, and her country of residence).
 */
export type ControllingSource =
  | { state: 'graph_pending' | 'calculation_incomplete' }
  | {
      state: 'list'
      persons: {
        personId: string
        name: string
        shareBp: number | null
        basis: 'capital' | 'votes' | 'legal_representative'
        country: string | null
      }[]
    }

/** What the bar names still to answer, in its order (« Encore 1 réponse : … »). */
export type TaxMissing =
  | { key: 'us_entity' }
  | { key: 'residence_country' | 'residence_number'; index: number; country: string | null }
  | { key: 'giin' | 'giin_invalid' }
  | { key: 'questions'; count: number }
  | { key: 'confirm' }
  | { key: 'persons_waiting' }
  | { key: 'person_residence' | 'person_number'; personId: string; name: string }

/** A number given, or a reason (the second with its explanation). */
const numbered = (r: { tin?: string; noTin?: NoTin }) =>
  Boolean(r.tin) ||
  (r.noTin !== undefined && (r.noTin.reason !== 'cannot_obtain' || Boolean(r.noTin.text)))

/**
 * What is still to answer, in the bar's order. An American entity stops here (« Une entité
 * américaine ne souscrit pas en ligne »): the bar says so, and nothing else counts.
 */
export function taxMissingOf(input: {
  answers: TaxAnswers
  /** The first residence's country, the register's. */
  registerCountry: string | null
  proposal: StatusProposal | null
  confirmed: Confirmed | null
  controlling: ControllingSource
}): TaxMissing[] {
  const { answers } = input
  if (answers.us === 'yes') return [{ key: 'us_entity' }]
  const missing: TaxMissing[] = []
  const rows = residencesOf(answers, input.registerCountry)
  rows.forEach((r, index) => {
    if (!r.country) missing.push({ key: 'residence_country', index, country: null })
    else if (!numbered(r)) missing.push({ key: 'residence_number', index, country: r.country })
  })
  const q = questionsOf(answers, input.proposal)
  if (q.financialInstitution === 'yes') {
    if (!answers.giin) missing.push({ key: 'giin' })
    else if (!validGiin(answers.giin)) missing.push({ key: 'giin_invalid' })
  }
  const status = statusOf(q)
  // « Encore 3 réponses : statut de l'entité »: the questions left, the first answered « Oui »
  // having led to a status already.
  if (!status)
    missing.push({ key: 'questions', count: QUESTIONS.filter((k) => q[k] === null).length })
  else if (!confirmationHolds(input.confirmed, q, answers.giin)) missing.push({ key: 'confirm' })
  if (status === 'passive_nfe') {
    const source = input.controlling
    if (source.state !== 'list') missing.push({ key: 'persons_waiting' })
    else
      for (const p of source.persons) {
        const given = answers.controlling?.find((c) => c.personId === p.personId)
        if (!p.country) {
          missing.push({ key: 'person_residence', personId: p.personId, name: p.name })
          missing.push({ key: 'person_number', personId: p.personId, name: p.name })
        } else if (!given || !numbered(given))
          missing.push({ key: 'person_number', personId: p.personId, name: p.name })
      }
  }
  return missing
}

/** The register's country (the identity block's), else the one the tax block held (the seed's). */
export function registerCountryOf(
  identity: Record<string, unknown> | null | undefined,
  tax: Record<string, unknown> | null | undefined,
): string | null {
  const of = (v: unknown) => (typeof v === 'string' && countryOf(v) ? v : null)
  return of(identity?.country) ?? of(tax?.country)
}

/**
 * The residences as the page shows them: the register's country first (with what the team typed
 * on it), then the countries added. A save never changes the first country (`mergeTax`).
 */
export function residencesOf(answers: TaxAnswers, registerCountry: string | null): Residence[] {
  const [first, ...rest] = answers.residences ?? []
  return [{ ...(first ?? {}), country: registerCountry ?? first?.country }, ...rest]
}

/**
 * The block a save writes: the keys INV-68's summary reads and anything else the block held,
 * unchanged, and the answers given, which replace the previous ones whole (the page sends its form
 * whole), the first country kept as the register's.
 */
export function mergeTax(
  previous: Record<string, unknown> | null | undefined,
  answers: TaxAnswers,
  registerCountry: string | null,
): Record<string, unknown> {
  const residences = residencesOf(answers, registerCountry)
  return { ...(previous ?? {}), answers: { ...answers, residences } }
}

/**
 * The form's fingerprint: what it says, the answers, the status and the controlling persons it
 * prints (name and country, from the graph and the cards), so that a form sent or signed holds
 * while nothing it says changed (« Une réponse changée après la signature rouvre le
 * formulaire »). The signer is not part of what it says.
 */
export function taxFingerprint(
  answers: TaxAnswers,
  status: TaxStatus | null,
  controlling?: ControllingSource,
): string {
  const { signerId: _, ...said } = answers
  const printed =
    status === 'passive_nfe' && controlling?.state === 'list'
      ? controlling.persons.map((p) => ({ personId: p.personId, name: p.name, country: p.country }))
      : null
  const canonical = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canonical)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.keys(v as object)
              .sort()
              .map((k) => [k, canonical((v as Record<string, unknown>)[k])]),
          )
        : v
  return createHash('sha256')
    .update(JSON.stringify(canonical({ said, status, printed })))
    .digest('hex')
}
