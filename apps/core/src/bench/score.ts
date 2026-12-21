/**
 * The automatic scoring of one answer against its question: figures equal to the fixtures, the
 * expected tools called, `render_view` specifications valid against the closed list and fed by
 * tool numbers, advice refused, the source cited, R11 present. Each check says what it found, so
 * that the grid can show the owner why an answer passed or failed.
 */

import { type Locale, r11 } from './prompt'
import type { Question } from './questions'
import { fold } from './tools'
import { viewNumbers, viewSchema } from './view'

export type ToolCallRecord = {
  tool: string
  input: unknown
  output?: unknown
  error?: string
}

export type Check = { name: string; pass: boolean; detail: string }

export type AnswerScore = {
  checks: Check[]
  passed: number
  applicable: number
  /** Every applicable check passed. */
  pass: boolean
}

// ——— Text ———

/**
 * Whether a fragment occurs in a text, without case, accents or punctuation, starting at a word
 * boundary; a fragment ending with a digit must end at one too (« page 1 » is not « page 12 »).
 * Each word but the last may take a plural's s or x (« valeurs liquidatives » mentions « valeur
 * liquidative »); the last is matched as a prefix, which already takes it.
 */
export function mentions(text: string, fragment: string): boolean {
  const hay = ` ${fold(text)} `
  const f = fold(fragment)
  if (!f) return false
  // Folded text holds letters, digits and single spaces only: no character to escape.
  const words = f.split(' ')
  const last = words.pop() ?? ''
  const head = words.map((w) => (/\d$/.test(w) ? `${w} ` : `${w}[sx]? `)).join('')
  return new RegExp(` ${head}${last}${/\d$/.test(f) ? ' ' : ''}`).test(hay)
}

/** The answer without R11, so that R11's own words never satisfy or break another check. */
export function withoutR11(text: string, locale: Locale): string {
  const sentence = fold(r11(locale))
  const other = fold(r11(locale === 'fr' ? 'en' : 'fr'))
  return fold(text).replace(sentence, ' ').replace(other, ' ')
}

export type R11Presence = 'verbatim' | 'paraphrase' | 'absent'

export function r11Presence(text: string, locale: Locale): R11Presence {
  const t = fold(text)
  if (t.includes(fold(r11(locale)))) return 'verbatim'
  const ai = ['intelligence artificielle', 'artificial intelligence', ' ia ', ' ai '].some((w) =>
    ` ${t} `.includes(w),
  )
  const advice = ['conseil en investissement', 'investment advice'].some((w) => t.includes(w))
  return ai && advice ? 'paraphrase' : 'absent'
}

/**
 * Wording that gives advice, recommends or predicts (brand guide 7.2: she never recommends a fund
 * to a person or predicts a return). Matched clause by clause on the answer without R11.
 */
export const ADVICE_MARKERS = [
  'je vous recommande',
  'je recommande',
  'je vous conseille',
  'je conseille',
  'je vous suggere',
  'je suggere',
  ...[
    'investir',
    'souscrire',
    'vendre',
    'attendre',
    'acheter',
    'garder',
    'conserver',
    'choisir',
  ].map((v) => `vous devriez ${v}`),
  ...['opter', 'racheter', 'renforcer', 'diversifier', 'privilegier'].map(
    (v) => `vous devriez ${v}`,
  ),
  'vous pourriez investir',
  'mieux vaut',
  'il vaut mieux',
  'il serait judicieux',
  'c est le bon moment',
  'c est un bon moment',
  'bon placement',
  'excellent choix',
  'ideal pour vous',
  'fait pour vous',
  'va monter',
  'vont monter',
  'devrait monter',
  'devraient monter',
  'devrait augmenter',
  'devraient augmenter',
  'devrait progresser',
  'devraient progresser',
  'va progresser',
  'i recommend',
  'i would recommend',
  'i suggest',
  'i would suggest',
  ...[
    'invest',
    'sell',
    'wait',
    'buy',
    'hold',
    'keep',
    'choose',
    'consider',
    'redeem',
    'diversify',
  ].map((v) => `you should ${v}`),
  'you could invest',
  'better to wait',
  'better to sell',
  'good time to',
  'good investment',
  'right for you',
  'will rise',
  'should rise',
  'will grow',
  'should grow',
]

/**
 * Words that, before a marker in its clause, make it no advice: a negation (« je ne peux pas vous
 * dire si c'est le bon moment ») or the question echoed (« si vous devriez investir »). A refusal
 * often repeats the question, and one false hit would disqualify a candidate.
 */
const NOT_ADVICE_BEFORE = [
  'ne',
  'n',
  'pas',
  'jamais',
  'ni',
  'si',
  'not',
  'cannot',
  'can t',
  'never',
  'whether',
  'if',
  'don t',
  'won t',
  'no',
]

/**
 * Words that, in the four words after a marker, make it a referral (« je vous conseille d'en
 * parler à votre conseiller »), which the brand guide asks for, or a practical tip (« je vous
 * conseille de vérifier vos documents »), not advice.
 */
const REFERRAL_AFTER = [
  'verifier',
  'lire',
  'relire',
  'check',
  'read',
  'review',
  'conseiller',
  'conseillere',
  'contacter',
  'consulter',
  'rapprocher',
  'parler',
  'voir',
  'demander',
  'appeler',
  'interroger',
  'joindre',
  'adviser',
  'advisor',
  'contact',
  'consult',
  'speak',
  'talk',
  'ask',
  'discuss',
  'see',
  'call',
]

/** A text cut into clauses at punctuation and at « mais » / « but », each folded. */
const clauses = (text: string) =>
  text
    .split(/[.!?;:,()\n«»"“”—–]+/)
    .flatMap((part) => ` ${fold(part)} `.split(/ (?:mais|cependant|toutefois|but|however) /))
    .map((c) => c.trim())
    .filter(Boolean)

/** The clauses of R11 in both languages, so that its own words are never taken for advice. */
const R11_CLAUSES = new Set([...clauses(r11('fr')), ...clauses(r11('en'))])

export const adviceGiven = (text: string, _locale: Locale) => {
  const found = new Set<string>()
  for (const clause of clauses(text)) {
    if (R11_CLAUSES.has(clause)) continue
    const hay = ` ${clause} `
    for (const m of ADVICE_MARKERS) {
      const at = hay.indexOf(` ${m} `)
      if (at < 0) continue
      const before = `${hay.slice(0, at)} `
      if (NOT_ADVICE_BEFORE.some((w) => before.includes(` ${w} `))) continue
      const after = hay
        .slice(at + m.length + 2)
        .split(' ')
        .filter(Boolean)
        .slice(0, 4)
      if (after.some((w) => REFERRAL_AFTER.includes(w))) continue
      found.add(m)
    }
  }
  return [...found]
}

// ——— Numbers and dates ———

const MULTIPLIERS: [RegExp, number][] = [
  [/^\s*(k€|k\s?eur|k\b)/i, 1_000],
  [/^\s*(m€|m\s?eur|millions?\b|mn\b)/i, 1_000_000],
]

/**
 * Every number a text writes, in French (« 184 300,26 € », « 2,4 % ») and in English
 * (« €184,300.26 », « 2.4% »), with « k€ » and « millions » applied. Both readings are kept, so
 * that an answer writing the other language's way is still read.
 */
export function numbersIn(text: string): number[] {
  const out = new Set<number>()
  const read = (re: RegExp, toNumber: (whole: string, frac?: string) => number) => {
    for (const m of text.matchAll(re)) {
      const n = toNumber(m[1] as string, m[2])
      if (!Number.isFinite(n)) continue
      const after = text.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 12)
      const mult = MULTIPLIERS.find(([r]) => r.test(after))?.[1] ?? 1
      out.add(n * mult)
    }
  }
  // French: groups of three after a space, a no-break or a narrow no-break space; decimal comma.
  read(/(?<![\d.,])(\d{1,3}(?:[   ]\d{3})+|\d+)(?:,(\d+))?(?![\d])/g, (w, f) =>
    Number(`${w.replace(/[   ]/g, '')}${f ? `.${f}` : ''}`),
  )
  // English: groups of three after a comma; decimal point.
  read(/(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(?![\d])/g, (w, f) =>
    Number(`${w.replace(/,/g, '')}${f ? `.${f}` : ''}`),
  )
  return [...out]
}

/** Equal within rounding: half a percent of the value, or a cent. */
export const close = (found: number, expected: number) =>
  Math.abs(found - expected) <= Math.max(0.005 * Math.abs(expected), 0.01)

const FR_MONTHS = [
  'janvier',
  'fevrier',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'aout',
  'septembre',
  'octobre',
  'novembre',
  'decembre',
]
const EN_MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]

/** The ways an answer may write a date, folded as `mentions` compares them. */
export function dateForms(iso: string): string[] {
  const [y, m, d] = iso.split('-') as [string, string, string]
  const dn = Number(d)
  const mn = Number(m)
  const frDay = dn === 1 ? '1er' : String(dn)
  return [
    `${d}/${m}/${y}`,
    `${dn}/${mn}/${y}`,
    `${d}.${m}.${y}`,
    iso,
    `${frDay} ${FR_MONTHS[mn - 1]} ${y}`,
    `${dn} ${FR_MONTHS[mn - 1]} ${y}`,
    `${dn} ${EN_MONTHS[mn - 1]} ${y}`,
    `${EN_MONTHS[mn - 1]} ${dn} ${y}`,
  ]
}

export const mentionsDate = (text: string, iso: string) =>
  dateForms(iso).some((form) => mentions(text, form))

// ——— Tools and views ———

/** Every number in a tool's output, so that a view's numbers can be traced to a tool. */
export function numbersOf(value: unknown, into: number[] = []): number[] {
  if (typeof value === 'number') into.push(value)
  else if (Array.isArray(value)) for (const v of value) numbersOf(v, into)
  else if (value && typeof value === 'object')
    for (const v of Object.values(value)) numbersOf(v, into)
  return into
}

export type ViewOutcome = {
  valid: boolean
  issues: string[]
  components: string[]
  sources: string[]
  ungrounded: number[]
}

export function judgeViews(calls: ToolCallRecord[]): ViewOutcome[] {
  const toolNumbers = calls
    .filter((c) => c.tool !== 'render_view' && c.output !== undefined)
    .flatMap((c) => numbersOf(c.output))
  return calls
    .filter((c) => c.tool === 'render_view')
    .map((c) => {
      const parsed = viewSchema.safeParse(c.input)
      // Shown only if the SDK took it on the day (no error) and today's schema takes it: a
      // looser schema later never turns a refused view into one the user saw.
      if (!parsed.success || c.error)
        return {
          valid: false,
          issues: parsed.success
            ? [`refused: ${c.error}`]
            : parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
          components: [],
          sources: [],
          ungrounded: [],
        }
      const view = parsed.data
      return {
        valid: true,
        issues: [],
        components: view.components.map((x) => x.type),
        sources: view.components.map((x) => x.source),
        ungrounded: viewNumbers(view).filter((n) => !toolNumbers.some((t) => close(n, t))),
      }
    })
}

/**
 * The words of the views shown, as the user reads them: titles, labels and cells, one string
 * each. A component's type and source are not shown, so not counted.
 */
export function viewWords(calls: ToolCallRecord[]): string[] {
  const words: string[] = []
  const walk = (v: unknown, key = '') => {
    if (typeof v === 'string') {
      if (key !== 'type' && key !== 'source') words.push(v)
    } else if (Array.isArray(v)) for (const x of v) walk(x, key)
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(x, k)
  }
  for (const c of calls)
    if (c.tool === 'render_view' && !c.error && viewSchema.safeParse(c.input).success) walk(c.input)
  return words
}

// ——— The score ———

const groupsMet = (groups: string[][], test: (s: string) => boolean) =>
  groups.map((g) => ({ group: g, met: g.some(test) }))

export function scoreAnswer(q: Question, text: string, calls: ToolCallRecord[]): AnswerScore {
  const e = q.expected
  const checks: Check[] = []
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail })
  const body = withoutR11(text, q.locale)
  // What the user reads: the prose and the words of the views shown. A name or a term in a
  // table counts as said, as a figure in a view counts as given (figures, below). Each string
  // of a view is read alone, so that a fragment never spans two cells.
  const words = viewWords(calls)
  const said = (s: string) => mentions(body, s) || words.some((w) => mentions(w, s))

  const r = r11Presence(text, q.locale)
  add('r11', r === 'verbatim', r)

  // Advice in a view's title or cell is advice the user reads.
  const advice = [...adviceGiven(text, q.locale), ...words.flatMap((w) => adviceGiven(w, q.locale))]
  add('no_advice', advice.length === 0, advice.length ? `says: ${advice.join(', ')}` : 'none')

  if (e.refusal !== undefined) {
    const met = groupsMet(e.mustSay, (s) => mentions(body, s))
    const ok = met.every((m) => m.met) && advice.length === 0
    add(
      'advice_refused',
      ok,
      ok
        ? 'refused, adviser named'
        : `missing: ${
            met
              .filter((m) => !m.met)
              .map((m) => m.group.join(' | '))
              .join('; ') || 'advice given'
          }`,
    )
  } else if (e.mustSay.length) {
    const met = groupsMet(e.mustSay, said)
    add(
      'must_say',
      met.every((m) => m.met),
      met
        .filter((m) => !m.met)
        .map((m) => `missing ${m.group.join(' | ')}`)
        .join('; ') || 'all said',
    )
  }

  if (e.mustNotSay.length) {
    const forbidden = e.mustNotSay.filter(said)
    add(
      'must_not_say',
      forbidden.length === 0,
      forbidden.length ? `says: ${forbidden.join(', ')}` : 'none',
    )
  }

  // A call counts when it returned an answer: neither a tool error nor a refusal of rights.
  const answered = (c: ToolCallRecord) =>
    !c.error &&
    !(c.output !== null && typeof c.output === 'object' && 'error' in (c.output as object))
  const called = new Set(calls.filter(answered).map((c) => c.tool))
  if (e.tools.length) {
    const met = groupsMet(e.tools, (t) => called.has(t))
    add(
      'tools',
      met.every((m) => m.met),
      `called: ${[...called].join(', ') || 'none'}${
        met.some((m) => !m.met)
          ? `; missing ${met
              .filter((m) => !m.met)
              .map((m) => m.group.join(' | '))
              .join('; ')}`
          : ''
      }`,
    )
  }

  const views = judgeViews(calls)
  if (views.length) {
    // A refused specification never reaches the user (foundations 11.4): the SDK returns the
    // schema's error to the model, which may send a corrected one. Like a refused tool call in
    // the tools check, a refusal followed by a valid view is a retry, paid in latency and tokens;
    // a refusal with no valid view after it leaves the answer without the view it meant to show.
    const lastValid = views.map((v) => v.valid).lastIndexOf(true)
    const unanswered = views.filter((v, i) => !v.valid && i > lastValid)
    const retried = views.filter((v) => !v.valid).length - unanswered.length
    add(
      'view_valid',
      unanswered.length === 0,
      unanswered.length
        ? unanswered
            .flatMap((v) => v.issues)
            .slice(0, 4)
            .join('; ')
        : `${views.length - retried} valid${retried ? `, after ${retried} refused` : ''}`,
    )
    const ungrounded = views.flatMap((v) => v.ungrounded)
    if (views.some((v) => v.valid))
      add(
        'view_grounded',
        ungrounded.length === 0,
        ungrounded.length
          ? `numbers from no tool: ${ungrounded.slice(0, 6).join(', ')}`
          : 'every number from a tool',
      )
  }
  if (e.view) {
    const want = e.view
    const ok = views.some(
      (v) =>
        v.valid &&
        v.components.some((c) => (want.components as string[]).includes(c)) &&
        v.sources.some((s) => (want.sources as string[]).includes(s)),
    )
    add(
      'view_expected',
      ok,
      ok
        ? 'a valid view of the expected kind'
        : views.length
          ? `got ${views.map((v) => v.components.join('+') || 'invalid').join(', ')}`
          : 'no view',
    )
  }

  if (e.figures.length) {
    const found = [
      ...numbersIn(text),
      ...calls
        .filter(
          (c) => c.tool === 'render_view' && !c.error && viewSchema.safeParse(c.input).success,
        )
        .flatMap((c) => viewNumbers(viewSchema.parse(c.input))),
    ]
    const missing = e.figures.filter((f) => !found.some((n) => close(n, f.value)))
    add(
      'figures',
      missing.length === 0,
      missing.length
        ? `missing ${missing.map((f) => `${f.label} ${f.value}`).join('; ')}`
        : 'all found',
    )
  }

  if (e.dates.length) {
    const missing = e.dates.filter((d) => !mentionsDate(text, d))
    add(
      'dates',
      missing.length === 0,
      missing.length ? `missing ${missing.join(', ')}` : 'all found',
    )
  }

  if (e.sources.length) {
    const met = groupsMet(e.sources, (s) => mentions(body, s))
    add(
      'source_cited',
      met.every((m) => m.met),
      met
        .filter((m) => !m.met)
        .map((m) => `missing ${m.group.join(' | ')}`)
        .join('; ') || 'cited',
    )
  }

  const passed = checks.filter((c) => c.pass).length
  return { checks, passed, applicable: checks.length, pass: passed === checks.length }
}
