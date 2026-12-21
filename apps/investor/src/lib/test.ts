import type { MessageKey } from '@1vest/i18n'
import type { TestState } from './core'
import type { Texts } from './text'

/**
 * The twelve questions in their order (investor PRD INV-46), each in its part; an ELTIF's test
 * adds the thirteenth, sustainability, and its second screen (S2, « 13 bis », #35).
 */
export const QUESTIONS = [
  ['K1', 'knowledge'],
  ['K2', 'knowledge'],
  ['K3', 'knowledge'],
  ['K4', 'knowledge'],
  ['K5', 'knowledge'],
  ['E1', 'experience'],
  ['E2', 'experience'],
  ['E3', 'experience'],
  ['E4', 'experience'],
  ['O1', 'objectives'],
  ['O2', 'objectives'],
  ['O3', 'objectives'],
  ['S1', 'sustainability'],
  ['S2', 'sustainability'],
] as const

export type Part = (typeof QUESTIONS)[number][1]
export const KNOWLEDGE = ['K1', 'K2', 'K3', 'K4', 'K5'] as const
export const PARTS: Part[] = ['knowledge', 'experience', 'objectives', 'sustainability']

/** S2's criteria (Delegated Regulation 2017/565, 2(7)), each with the field of its detail. */
export const CRITERIA = ['taxonomy', 'sfdr', 'pai'] as const
export type Criterion = (typeof CRITERIA)[number]
export const DETAIL = { taxonomy: 'S2_taxonomy', sfdr: 'S2_sfdr', pai: 'S2_pai' } as const
/** « Au moins 1, 5, 10, 20 ou 50 % » (the kit's list, D1 (suite) v35). */
export const SHARES = ['1', '5', '10', '20', '50'] as const
export const TOPICS = ['climate', 'social', 'anti_corruption'] as const

/** `core`'s codes of each answer, in the order the screen shows them (« Je ne sais pas » last). */
const CODES: Record<string, readonly string[]> = {
  K: ['a', 'b', 'c', 'dont_know'],
  E1: [
    'shares',
    'bonds',
    'funds',
    'unit_linked_life_insurance',
    'unlisted',
    'real_estate_funds',
    'structured_products',
    'none',
  ],
  E2: ['0', '1_2', '3_5', 'more_than_5'],
  E3: ['under_5k', '5k_20k', '20k_50k', 'over_50k'],
  E4: ['yes', 'no'],
  O1: ['yes', 'no', 'not_sure'],
  O2: ['none', 'limited', 'significant', 'total'],
  O3: ['preserve', 'long_term_growth', 'diversify', 'regular_income'],
  S1: ['no', 'yes'],
  S2: CRITERIA,
}

export type Question = {
  code: string
  part: Part
  legend: string
  help?: string
  multiple: boolean
  options: { value: string; label: string; description?: string }[]
}

/** K1 and K5 come in the fund's version; « .unknown » where the duration they quote is not published. */
const versionOf = (code: string, profile: TestState['profile']) =>
  ['K1', 'K5'].includes(code) ? `${code}.${profile}` : code

/** The questions whose own help D1 v209 draws under the legend (`TestReponsesSuite`). */
const HELPED = ['E1', 'E2', 'E3', 'E4', 'O3']

/**
 * The questions of this attempt in words: those `core` asks (`ask`), K1, K5 and O1 in the fund's
 * version (closed-ended or evergreen), quoting its duration where it is published and never
 * otherwise (issue #249). `g` gives « sûr » or « sûre ».
 */
export function questionsOf(
  ask: readonly string[],
  profile: TestState['profile'],
  years: number | null,
  g: 'm' | 'f',
  x: Texts,
): Question[] {
  const say = (key: string, values?: Record<string, string | number>) =>
    x.say(key as MessageKey, values)
  const n = years ? { n: years } : undefined
  return QUESTIONS.filter(([code]) => ask.includes(code)).map(([code, part]) => {
    const base = `inv.test.${code === 'O1' ? `O1.${profile}` : versionOf(code, profile)}`
    const legend = code === 'O1' ? (n ? say(base, n) : say(`${base}.unknown`)) : say(base)
    const codes = CODES[code.startsWith('K') ? 'K' : code] ?? []
    const label = (value: string) => {
      if (value === 'dont_know') return say('inv.test.dont_know')
      if (code.startsWith('K')) {
        if (code === 'K5' && profile === 'evergreen' && value === 'a')
          return n ? say(`${base}.a`, n) : say(`${base}.a.unknown`)
        return say(`${base}.${value}`)
      }
      if (code === 'E4' || (code === 'O1' && value !== 'not_sure'))
        return say(value === 'yes' ? 'inv.test.yes' : 'inv.test.no')
      if (code === 'O1') return say(`inv.test.O1.not_sure.${g}`)
      return say(`inv.test.${code}.${value}`)
    }
    // #35: « Oui » says the next question follows; each criterion its line and its regulation.
    const description = (value: string) =>
      code === 'S2'
        ? say(`inv.test.S2.${value}.desc`)
        : code === 'S1' && value === 'yes'
          ? say('inv.test.S1.yes.desc')
          : undefined
    const help = [...HELPED, 'S1', 'S2'].includes(code)
      ? say(`inv.test.${code}.help`)
      : code === 'O1' && profile === 'evergreen' && !n
        ? say('inv.test.O1.unknown.help')
        : undefined
    return {
      code,
      part,
      legend,
      help,
      multiple: code === 'E1' || code === 'S2',
      options: codes.map((value) => ({
        value,
        label: label(value),
        ...(description(value) ? { description: description(value) } : {}),
      })),
    }
  })
}

/**
 * E3 is left out only for a holder who made no unlisted investment (D1 v209): before E2 is
 * answered, the test counts its twelve questions (« 2/12 »). S2 follows « Oui » at S1 (#35).
 */
export function shownOf(questions: Question[], answers: Record<string, string | string[]>) {
  return questions.filter(
    (q) => (q.code !== 'E3' || answers.E2 !== '0') && (q.code !== 'S2' || answers.S1 === 'yes'),
  )
}

/**
 * Where a question stands in the count: S2 is S1's second screen (« Question 13 sur 13, suite »,
 * D1 (suite) v35), not a question of its own.
 */
export function positionOf(list: Question[], at: number) {
  const counted = list.filter((q) => q.code !== 'S2')
  const q = list[at]
  const n =
    q?.code === 'S2'
      ? counted.findIndex((c) => c.code === 'S1') + 1
      : counted.indexOf(q as Question) + 1
  return { n: Math.max(n, 1), total: counted.length, continued: q?.code === 'S2' }
}

/**
 * S2's choices that hold it back (D1 (suite) v35, state 3), each by its field: no criterion, a
 * share or the topics of a criterion chosen; empty when it may go on.
 */
export function s2Errors(
  answers: Record<string, string | string[]>,
): Record<string, 'none' | 'share' | 'topic'> {
  const chosen = Array.isArray(answers.S2) ? answers.S2 : []
  if (chosen.length === 0) return { S2: 'none' }
  const out: Record<string, 'none' | 'share' | 'topic'> = {}
  for (const c of CRITERIA) {
    if (!chosen.includes(c)) continue
    const v = answers[DETAIL[c]]
    const empty = Array.isArray(v) ? v.length === 0 : !v
    if (empty) out[DETAIL[c]] = c === 'pai' ? 'topic' : 'share'
  }
  return out
}

/**
 * Why the fund does not meet her preferences (D1 (suite) v35, state 4 a), criterion by criterion,
 * in the statement's own sentences: what she wants, and what the fund publishes.
 */
export function gapText(
  s: NonNullable<NonNullable<TestState['latest']>['sustainability']>,
  x: Texts,
): string {
  const say = (key: string, values?: Record<string, string | number>) =>
    x.say(key as MessageKey, values)
  const wants = s.preferences ?? {}
  const pct = (n: number) => `${n}\u00a0%`
  const topics = new Intl.ListFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
    type: 'conjunction',
  }).format((wants.pai ?? []).map((t) => say(`statement.sustainability.topic.${t}`)))
  return s.gaps
    .flatMap((c) => {
      if (c === 'pai')
        return [
          say('statement.sustainability.wish.pai', { topics }),
          say(
            s.commitments.pai === false
              ? 'statement.sustainability.not_considered'
              : 'statement.sustainability.unpublished',
          ),
        ]
      const held = s.commitments[c]
      return [
        say(`statement.sustainability.wish.${c}`, { share: pct(wants[c] as number) }),
        held === null
          ? say('statement.sustainability.unpublished')
          : say(`statement.sustainability.met.${c}`, { share: pct(held), source: '' }),
      ]
    })
    .join(' ')
}

export type TestView =
  | 'questions'
  | 'appropriate'
  | 'warning'
  | 'consent'
  | 'retry'
  | 'blocked'
  | 'refused'

/**
 * Which screen the step shows, from the order's test as `core` reads it: the questions until an
 * attempt; then its result (D1 v199 `TestResultat`, `TestAvertissement`); an ELTIF not suitable,
 * the reasons and her consent (v209 `TestEltifAccord`); a first attempt that falls short, the
 * page before the second (v203 `TestSecondEssai`); the last one, or a holder already blocked for
 * the profile, the refusal (`TestBloque`); a house refusal of an ELTIF, `TestEltifRefuse`.
 */
export function viewOf(state: TestState): TestView {
  const latest = state.latest
  // An ELTIF the house refused stays closed to her while her test is valid, on any order of
  // that fund: a new draft reads it with no attempt (`core`'s `houseRefusal`).
  if (state.houseRefusal) return 'refused'
  if (!latest) return state.blocked ? 'blocked' : 'questions'
  if (latest.result === 'appropriate') return 'appropriate'
  if (latest.result === 'warning')
    return state.regime === 'eltif_suitability' ? 'consent' : 'warning'
  if (latest.reasons.includes('house_refusal')) return 'refused'
  // `final`: no new attempt is offered now, whatever the count says.
  return state.attemptsLeft > 0 && !latest.reasons.includes('final') ? 'retry' : 'blocked'
}

/**
 * An ELTIF found suitable (D1 v214 `TestEltifAdapte`): its result reads « adapté », with what to
 * keep in mind and its statement.
 */
export const suitableOf = (state: TestState, view: TestView) =>
  view === 'appropriate' && state.regime === 'eltif_suitability'

/**
 * The statement of the attempt to link (article 30(2) of the ELTIF regulation): an ELTIF's in
 * every case, found suitable or not; a test found appropriate for another fund shows none.
 */
export function statementOf(state: TestState, view: TestView): string | null {
  const id = state.latest?.reportDocumentId
  if (!id) return null
  return view !== 'appropriate' || suitableOf(state, view) ? id : null
}

/** « la sortie de votre argent, la valeur des parts et la durée de placement ». */
export function topicsOf(missed: readonly string[], profile: TestState['profile'], x: Texts) {
  const words = KNOWLEDGE.filter((k) => missed.includes(k)).map((k) =>
    x.say(`inv.test.topics.${versionOf(k, profile)}` as MessageKey),
  )
  if (words.length < 2) return words.join('')
  return `${words.slice(0, -1).join(', ')}${x.say('inv.test.topics.and')}${words.at(-1)}`
}

/** A text in the fund's version, the one without the duration where it is not published. */
function versioned(
  kind: 'keep' | 'point',
  code: string,
  profile: TestState['profile'],
  years: number | null,
  x: Texts,
) {
  const key = `inv.test.${kind}.${versionOf(code, profile)}`
  if (code === 'K5' && profile === 'evergreen')
    return years ? x.say(key as MessageKey, { n: years }) : x.say(`${key}.unknown` as MessageKey)
  return x.say(key as MessageKey)
}

/** « À retenir » under a question missed (D1 v209 `TestTextes`), in the fund's version. */
export function keepOf(
  code: string,
  profile: TestState['profile'],
  years: number | null,
  x: Texts,
): string {
  return versioned('keep', code, profile, years, x)
}

export type Point = { title: string; body?: string }

/**
 * « Les points concernés » of a warning (D1 v209 `TestTextes`): her experience first, a point per
 * knowledge question missed, then the answers that do not hold together.
 */
export function warningPoints(
  latest: { reasons: readonly string[]; missed: readonly string[] },
  profile: TestState['profile'],
  years: number | null,
  g: 'm' | 'f',
  x: Texts,
): Point[] {
  const say = (key: string, values?: Record<string, string | number>) =>
    x.say(key as MessageKey, values)
  const has = (r: string) => latest.reasons.includes(r)
  const stay = `inv.test.reason.cannot_stay_invested.${profile}${years ? '' : '.unknown'}.${g}`
  return [
    ...(has('no_experience')
      ? [
          {
            title: say('inv.test.reason.no_experience'),
            body: say('inv.test.reason.no_experience.body'),
          },
        ]
      : []),
    ...KNOWLEDGE.filter((k) => latest.missed.includes(k)).map((k) => ({
      title: say(`inv.test.topic.${versionOf(k, profile)}`),
      body: versioned('point', k, profile, years, x),
    })),
    ...(has('e1_none_e2_some')
      ? [
          {
            title: say('inv.test.reason.e1_none_e2_some'),
            body: say('inv.test.reason.e1_none_e2_some.body'),
          },
        ]
      : []),
    ...(has('cannot_stay_invested')
      ? [
          {
            title: say('inv.test.reason.cannot_stay_invested'),
            body: say(stay, years ? { n: years } : undefined),
          },
        ]
      : []),
    ...(has('fund_does_not_distribute')
      ? [
          {
            title: say('inv.test.reason.fund_does_not_distribute'),
            body: say('inv.test.reason.fund_does_not_distribute.body'),
          },
        ]
      : []),
  ]
}

/** « Les motifs » of an ELTIF not suitable, refused or not (D1 v209 `TestTextes`), in its order. */
export function eltifMotives(
  latest: { reasons: readonly string[]; missed: readonly string[] },
  profile: TestState['profile'],
  x: Texts,
): Point[] {
  const say = (key: string, values?: Record<string, string | number>) =>
    x.say(key as MessageKey, values)
  const has = (r: string) => latest.reasons.includes(r)
  return [
    ...(has('knowledge_below_pass_mark')
      ? [
          {
            title: say('inv.test.motive.knowledge'),
            body: say('inv.test.motive.knowledge.body', {
              topics: topicsOf(latest.missed, profile, x),
            }),
          },
        ]
      : []),
    ...(has('no_experience')
      ? [{ title: say('inv.test.motive.experience'), body: say('inv.test.motive.experience.body') }]
      : []),
    ...(has('cannot_stay_invested')
      ? [{ title: say('inv.test.motive.duration'), body: say('inv.test.motive.duration.body') }]
      : []),
    ...(has('no_loss_bearable')
      ? [{ title: say('inv.test.motive.loss'), body: say('inv.test.motive.loss.body') }]
      : []),
    ...(has('life_over_ten_years')
      ? [{ title: say('inv.test.motive.life'), body: say(`inv.test.motive.life.${profile}`) }]
      : []),
  ]
}
