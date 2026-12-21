/**
 * INV-62 « Identité de l'entité » (investor PRD 10, D1 v269 `IdentiteEntite`): what the team
 * answers of what the register does not say, its shape and when it is complete, and the investor
 * category the answers propose (MiFID II annex II). Pure: no database, so the file's read
 * (`entity-file.ts`) and the block's write (`files/blocks.ts`) share it.
 *
 * The answers live in the entity's `identity` block under `answers`, beside the register's facts,
 * which a save never changes (`mergeIdentity`).
 */

/** A size threshold, answered below or at or above it (« Moins de 20 M€ », « 20 M€ ou plus »). */
export type Band = 'below' | 'above'
export const BANDS: readonly Band[] = ['below', 'above']
export type YesNo = 'no' | 'yes'

/** MiFID II annex II, I.2: the three thresholds of a large undertaking, two of which suffice. */
export const SIZE_KEYS = ['balanceSheet', 'turnover', 'equity'] as const
export type SizeKey = (typeof SIZE_KEYS)[number]

export type CategoryRequest = { text: string; documentIds: string[] }

export type IdentityAnswers = {
  purpose?: string
  businessCountries?: string
  regulated?: YesNo
  /** On « Oui »: its supervisory authority and its authorisation number. */
  regulator?: string
  authorisation?: string
  listed?: YesNo
  /** On « Oui »: the market and the ticker. */
  market?: string
  ticker?: string
  lei?: string
  balanceSheet?: Band
  turnover?: Band
  equity?: Band
  /** « Demander à être traité en professionnel » (professional on request, annex II, II). */
  categoryRequest?: CategoryRequest
}

/**
 * What the accounts propose: INV-62's three thresholds (« Proposé d'après … 2025 »), and for
 * INV-65 whether more than half of the income, and of the assets, are investments (questions 2
 * and 3 of the entity's status).
 */
export type AccountsProposal = { year: number } & Partial<Record<SizeKey, Band>> & {
    investmentIncome?: YesNo
    investmentAssets?: YesNo
  }

/** The order in which the bar names what is still to answer (« Encore 1 réponse : … »). */
export const ANSWER_ORDER = [
  'purpose',
  'businessCountries',
  'regulated',
  'regulator',
  'authorisation',
  'listed',
  'market',
  'ticker',
  'balanceSheet',
  'turnover',
  'equity',
  /** A request opened, its text still empty. */
  'requestText',
] as const
export type AnswerKey = (typeof ANSWER_ORDER)[number]

const TEXT = ['purpose', 'businessCountries', 'regulator', 'authorisation', 'market', 'ticker']
const SHORT_MAX = 120
const LONG_MAX = 300
/** The request's text, as long as any reason the page sends. */
export const REQUEST_MAX = 2000
const REQUEST_PIECES_MAX = 10
/** A document's id, as the database stores it. */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KNOWN = new Set<string>([
  ...ANSWER_ORDER.filter((k) => k !== 'requestText'),
  'lei',
  'categoryRequest',
])

/**
 * ISO 17442: 20 characters, letters and digits, the last two check digits (ISO 7064 mod 97-10,
 * letters A to Z read 10 to 35). The format and the check digits only: the demo's entities are
 * invented and hold no real LEI, so none is looked up (rule 9).
 */
export function validLei(raw: string): boolean {
  const lei = raw.toUpperCase()
  if (!/^[0-9A-Z]{18}[0-9]{2}$/.test(lei)) return false
  let rest = 0
  for (const c of lei) {
    const digits = /[0-9]/.test(c) ? c : String(c.charCodeAt(0) - 55)
    for (const d of digits) rest = (rest * 10 + Number(d)) % 97
  }
  return rest === 1
}

/**
 * The answers as the page sends them, each optional (the page saves as it is typed): a text
 * trimmed (empty, left out), a choice among its own, a LEI with valid check digits, a request
 * with its text and the pieces it joins. Any other key is refused.
 */
export function parseAnswers(
  raw: unknown,
): { answers: IdentityAnswers } | { refused: Record<string, string> } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { refused: { answers: 'required' } }
  }
  const input = raw as Record<string, unknown>
  const refused: Record<string, string> = {}
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(input)) if (!KNOWN.has(key)) refused[key] = 'unknown'
  for (const key of TEXT) {
    const v = input[key]
    if (v === undefined || v === null) continue
    if (typeof v !== 'string') refused[key] = 'invalid'
    else if (
      v.trim().length > (key === 'purpose' || key === 'businessCountries' ? LONG_MAX : SHORT_MAX)
    )
      refused[key] = 'too_long'
    else if (v.trim()) out[key] = v.trim()
  }
  for (const key of ['regulated', 'listed'] as const) {
    const v = input[key]
    if (v === undefined || v === null) continue
    if (v === 'yes' || v === 'no') out[key] = v
    else refused[key] = 'unknown_choice'
  }
  for (const key of SIZE_KEYS) {
    const v = input[key]
    if (v === undefined || v === null) continue
    if ((BANDS as readonly unknown[]).includes(v)) out[key] = v
    else refused[key] = 'unknown_choice'
  }
  const lei = input.lei
  if (lei !== undefined && lei !== null) {
    if (typeof lei !== 'string') refused.lei = 'invalid'
    else if (lei.trim() && !validLei(lei.trim())) refused.lei = 'invalid'
    else if (lei.trim()) out.lei = lei.trim().toUpperCase()
  }
  const request = input.categoryRequest
  if (request !== undefined && request !== null) {
    const r = request as Record<string, unknown>
    const text = typeof r.text === 'string' ? r.text.trim() : ''
    const ids = Array.isArray(r.documentIds) ? r.documentIds : null
    if (typeof request !== 'object' || Array.isArray(request)) refused.categoryRequest = 'invalid'
    else if (!ids?.every((id) => typeof id === 'string' && UUID.test(id)))
      refused['categoryRequest.documentIds'] = 'invalid'
    else if (ids.length > REQUEST_PIECES_MAX) refused['categoryRequest.documentIds'] = 'too_many'
    else if (text.length > REQUEST_MAX) refused['categoryRequest.text'] = 'too_long'
    else
      out.categoryRequest = {
        text,
        documentIds: [...new Set((ids as string[]).map((id) => id.toLowerCase()))],
      }
  }
  // What hangs on « Oui » goes with it: answered « Non », a regulator or a market is dropped.
  if (out.regulated !== 'yes') {
    delete out.regulator
    delete out.authorisation
  }
  if (out.listed !== 'yes') {
    delete out.market
    delete out.ticker
  }
  if (Object.keys(refused).length > 0) return { refused }
  return { answers: out as IdentityAnswers }
}

/** The answers a block holds, re-read through the parser (anything malformed counts as absent). */
export function answersOf(data: Record<string, unknown> | null | undefined): IdentityAnswers {
  const raw = data?.answers
  const parsed = parseAnswers(raw ?? {})
  return 'answers' in parsed ? parsed.answers : {}
}

/** The register's proposal of the thresholds, as the identity block holds it, or null. */
export function accountsOf(
  data: Record<string, unknown> | null | undefined,
): AccountsProposal | null {
  const raw = data?.accounts as Record<string, unknown> | undefined
  if (!raw || typeof raw.year !== 'number') return null
  const out: AccountsProposal = { year: raw.year }
  for (const key of SIZE_KEYS)
    if ((BANDS as readonly unknown[]).includes(raw[key])) out[key] = raw[key] as Band
  for (const key of ['investmentIncome', 'investmentAssets'] as const)
    if (raw[key] === 'yes' || raw[key] === 'no') out[key] = raw[key]
  return out
}

/** A threshold as it stands: answered, else the accounts' proposal (« Vérifiez-les »). */
export function sizesOf(answers: IdentityAnswers, accounts: AccountsProposal | null) {
  return Object.fromEntries(
    SIZE_KEYS.map((k) => [k, answers[k] ?? accounts?.[k] ?? null]),
  ) as Record<SizeKey, Band | null>
}

/** What is still to answer, in the bar's order (the LEI and the request are optional). */
export function missingOf(
  answers: IdentityAnswers,
  accounts: AccountsProposal | null,
): AnswerKey[] {
  const sizes = sizesOf(answers, accounts)
  return ANSWER_ORDER.filter((key) => {
    if (key === 'regulator' || key === 'authorisation') {
      return answers.regulated === 'yes' && !answers[key]
    }
    if (key === 'market' || key === 'ticker') return answers.listed === 'yes' && !answers[key]
    if ((SIZE_KEYS as readonly string[]).includes(key)) return sizes[key as SizeKey] === null
    if (key === 'requestText')
      return answers.categoryRequest !== undefined && !answers.categoryRequest.text
    return !answers[key]
  })
}

export type Proposal = {
  /** Professional per se (annex II, I), or not professional. */
  category: 'per_se_professional' | 'retail'
  /** Why: regulated (annex II, I.1), the size (I.2, two thresholds of three), or neither. */
  basis: 'regulated' | 'size' | 'none'
  /** The thresholds reached (« Un seul des trois seuils est atteint, le total de bilan »). */
  reached: SizeKey[]
}

/**
 * The category the answers propose, which 1vest decides (investor PRD INV-62): a regulated
 * entity is professional per se; so is one that reaches two thresholds of three; any other is not
 * professional. Null while the regulated status or a threshold is unanswered.
 */
export function proposalOf(
  answers: IdentityAnswers,
  accounts: AccountsProposal | null,
): Proposal | null {
  const sizes = sizesOf(answers, accounts)
  const reached = SIZE_KEYS.filter((k) => sizes[k] === 'above')
  if (answers.regulated === 'yes')
    return { category: 'per_se_professional', basis: 'regulated', reached }
  if (answers.regulated !== 'no' || SIZE_KEYS.some((k) => sizes[k] === null)) return null
  if (reached.length >= 2) return { category: 'per_se_professional', basis: 'size', reached }
  return { category: 'retail', basis: 'none', reached }
}

/**
 * The block a save writes: the register's facts and anything else the block held, unchanged, and
 * the answers given, which replace the previous ones whole (the page sends its form whole).
 */
export function mergeIdentity(
  previous: Record<string, unknown> | null | undefined,
  answers: IdentityAnswers,
): Record<string, unknown> {
  return { ...(previous ?? {}), answers }
}
