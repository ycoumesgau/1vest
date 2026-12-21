/**
 * The appropriateness test of the direct channel (foundations 8.3; investor PRD INV-46), as
 * data and a pure rule. Twelve questions: five of knowledge (K1 and K5 in a version per
 * liquidity profile), four of experience, three of objectives; an ELTIF's suitability test adds
 * a thirteenth, sustainability (S1, then S2 « 13 bis »; #35, D1 (suite) v35). The texts of the questions and
 * of their answers are the screen's (CMS keys, with the screen); here each answer is a code.
 *
 * [P] The answer key and the pass marks are house parameters (INV-46, "house choices"): they
 * are written once here, with the screen's texts to match.
 */
export type Profile = 'closed_ended' | 'evergreen'
export type Regime = 'appropriateness' | 'eltif_suitability'

export const KNOWLEDGE = ['K1', 'K2', 'K3', 'K4', 'K5'] as const
export const KNOWLEDGE_ANSWERS = ['a', 'b', 'c', 'dont_know'] as const
/** The right answer of each knowledge question; K1 and K5 differ by profile. */
export const KEY: Record<Profile, Record<(typeof KNOWLEDGE)[number], 'a' | 'b' | 'c'>> = {
  closed_ended: { K1: 'b', K2: 'c', K3: 'a', K4: 'b', K5: 'c' },
  evergreen: { K1: 'c', K2: 'c', K3: 'a', K4: 'b', K5: 'a' },
}
/** Asked once whatever the profile; K1 and K5 once per profile; O1 for each order. */
export const COMMON = ['K2', 'K3', 'K4', 'E1', 'E2', 'E3', 'E4', 'O2', 'O3'] as const
export const PER_PROFILE = ['K1', 'K5'] as const

export const E1 = [
  'shares',
  'bonds',
  'funds',
  'unit_linked_life_insurance',
  'unlisted',
  'real_estate_funds',
  'structured_products',
  'none',
] as const
export const E2 = ['0', '1_2', '3_5', 'more_than_5'] as const
/** Per unlisted investment, asked only when E2 is not « 0 » (D1 v203, TestReponses). */
export const E3 = ['under_5k', '5k_20k', '20k_50k', 'over_50k'] as const
export const YES_NO = ['yes', 'no'] as const
export const O1 = ['yes', 'no', 'not_sure'] as const
export const O2 = ['none', 'limited', 'significant', 'total'] as const
export const O3 = ['preserve', 'long_term_growth', 'diversify', 'regular_income'] as const

/**
 * Sustainability preferences (Delegated Regulation 2017/565, 2(7) and 54(2); #35): S1, whether
 * there are any; S2, the criteria of 2(7) chosen, each with its detail: the minimum share of the
 * fund for the taxonomy (a) and SFDR (b), the topics of the principal adverse impacts (c).
 */
export const S1 = YES_NO
export const CRITERIA = ['taxonomy', 'sfdr', 'pai'] as const
export type Criterion = (typeof CRITERIA)[number]
/** « Au moins 1, 5, 10, 20 ou 50 % » (D1 (suite) v35, the kit's list). */
export const SHARES = ['1', '5', '10', '20', '50'] as const
/** The three families of indicators of the SFDR delegated regulation (Annex I). */
export const TOPICS = ['climate', 'social', 'anti_corruption'] as const
/** The field of each criterion's detail. */
export const DETAIL = { taxonomy: 'S2_taxonomy', sfdr: 'S2_sfdr', pai: 'S2_pai' } as const
/** Every key of the sustainability question, its details included. */
export const SUSTAINABILITY = ['S1', 'S2', 'S2_taxonomy', 'S2_sfdr', 'S2_pai'] as const

export type Answers = {
  K1?: string
  K2?: string
  K3?: string
  K4?: string
  K5?: string
  E1?: string[]
  E2?: string
  E3?: string
  E4?: string
  O1?: string
  O2?: string
  O3?: string
  S1?: string
  S2?: string[]
  S2_taxonomy?: string
  S2_sfdr?: string
  S2_pai?: string[]
}

/** The pass mark: correct knowledge answers out of five (INV-46). */
export const PASS_MARK = 4
/** A second attempt only, after a page explaining the questions missed (INV-46). */
export const MAX_ATTEMPTS = 2

const one = (allowed: readonly string[], v: unknown) => typeof v === 'string' && allowed.includes(v)

/** The twelve questions, in the screen's order. */
export const QUESTIONS = [...KNOWLEDGE, 'E1', 'E2', 'E3', 'E4', 'O1', 'O2', 'O3'] as const
export type Question = (typeof QUESTIONS)[number]

const CODES: Record<Exclude<Question, 'E1'>, readonly string[]> = {
  K1: KNOWLEDGE_ANSWERS,
  K2: KNOWLEDGE_ANSWERS,
  K3: KNOWLEDGE_ANSWERS,
  K4: KNOWLEDGE_ANSWERS,
  K5: KNOWLEDGE_ANSWERS,
  E2,
  E3,
  E4: YES_NO,
  O1,
  O2,
  O3,
}

/** One or more of the codes, each once. */
const some = (allowed: readonly string[], v: unknown) =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every((x) => one(allowed, x)) &&
  new Set(v).size === v.length

/** The questions of a regime, in the screen's order: an ELTIF's adds sustainability. */
export const questionsOf = (regime: Regime): readonly string[] =>
  regime === 'eltif_suitability' ? [...QUESTIONS, 'S1', 'S2'] : QUESTIONS

/** Whether a value is one of the codes of its question (E1: one or more of its codes). */
export function validAnswer(k: string, v: unknown): boolean {
  if (k === 'E1') return some(E1, v)
  if (k === 'S1') return one(S1, v)
  if (k === 'S2') return some(CRITERIA, v)
  if (k === 'S2_taxonomy' || k === 'S2_sfdr') return one(SHARES, v)
  if (k === 'S2_pai') return some(TOPICS, v)
  const codes = CODES[k as keyof typeof CODES]
  return codes !== undefined && one(codes, v)
}

/** E3 is asked only of someone who made unlisted investments (E2 not « 0 »). */
export const asksE3 = (a: Answers) => a.E2 !== '0'

/** The criteria chosen at S2, when S1 is « Oui »; none otherwise. */
export const criteriaOf = (a: Answers): Criterion[] =>
  a.S1 === 'yes' && Array.isArray(a.S2)
    ? CRITERIA.filter((c) => (a.S2 as string[]).includes(c))
    : []

/**
 * The answers a regime keeps: no sustainability outside an ELTIF's test, S2 only after « Oui »,
 * and a criterion's detail only when it is chosen (a box unticked drops its share or topics).
 */
export function kept(a: Answers, regime: Regime): Answers {
  const out: Answers = { ...a }
  if (regime !== 'eltif_suitability') {
    for (const k of SUSTAINABILITY) delete out[k]
    return out
  }
  if (out.S1 !== 'yes') delete out.S2
  const chosen = criteriaOf(out)
  for (const c of CRITERIA) if (!chosen.includes(c)) delete out[DETAIL[c]]
  return out
}

/** The fields that are missing or not one of their codes; empty when the answers are whole. */
export function invalidAnswers(
  a: Answers,
  regime: Regime = 'appropriateness',
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of QUESTIONS) {
    if (k === 'E3' && !asksE3(a)) continue
    if (!validAnswer(k, a[k])) out[k] = 'required'
  }
  if (regime !== 'eltif_suitability') return out
  // D1 (suite) v35, state 3: none chosen, a share missing, a topic missing, each by its field.
  if (!validAnswer('S1', a.S1)) out.S1 = 'required'
  else if (a.S1 === 'yes') {
    if (!validAnswer('S2', a.S2)) out.S2 = 'required'
    for (const c of criteriaOf(a)) {
      if (!validAnswer(DETAIL[c], a[DETAIL[c]])) out[DETAIL[c]] = 'required'
    }
  }
  return out
}

/** What the holder wants, criterion by criterion; null without a preference. */
export type Preferences = { taxonomy?: number; sfdr?: number; pai?: string[] }
export function preferencesOf(a: Answers): Preferences | null {
  const chosen = criteriaOf(a)
  if (chosen.length === 0) return null
  const out: Preferences = {}
  if (chosen.includes('taxonomy') && a.S2_taxonomy) out.taxonomy = Number(a.S2_taxonomy)
  if (chosen.includes('sfdr') && a.S2_sfdr) out.sfdr = Number(a.S2_sfdr)
  if (chosen.includes('pai') && a.S2_pai) out.pai = TOPICS.filter((t) => a.S2_pai?.includes(t))
  return out
}

/**
 * What a fund publishes on sustainability in its pre-contractual information (SFDR Annex II
 * and III): the minimum shares it commits to, whether it considers its principal adverse
 * impacts, and the date of that information. Null where nothing is published: then it commits
 * to nothing (#35, rule 6), and no value is invented.
 */
export type Commitments = {
  taxonomy: number | null
  sfdr: number | null
  pai: boolean | null
  publishedOn: string | null
}
export const NOTHING_PUBLISHED: Commitments = {
  taxonomy: null,
  sfdr: null,
  pai: null,
  publishedOn: null,
}

/**
 * The criteria chosen that the fund does not meet (#35): a share it does not commit to at least,
 * adverse impacts it does not consider. A gap never makes the fund « non adapté » (rule 3): it is
 * not one of the four parts, and the holder may adapt her preferences for the one order.
 */
export function sustainabilityGaps(a: Answers, c: Commitments): Criterion[] {
  const wants = preferencesOf(a)
  if (!wants) return []
  return CRITERIA.filter((k) => {
    if (!(k in wants)) return false
    if (k === 'pai') return c.pai !== true
    const wanted = wants[k] as number
    const held = c[k]
    return held === null || held < wanted
  })
}

/** The knowledge questions answered wrong, by code: the key itself never leaves `core`. */
export const missedQuestions = (a: Answers, profile: Profile): string[] =>
  KNOWLEDGE.filter((k) => a[k] !== KEY[profile][k])

export type Outcome = {
  /** `warning` is a warning to acknowledge (appropriateness) or "not suitable" (ELTIF). */
  result: 'appropriate' | 'warning' | 'blocked'
  score: number
  experienced: boolean
  /** Why, as codes the screen turns into text; consistency warnings included. */
  reasons: string[]
}

/**
 * The four parts a suitability assessment reads (MiFID II, 25(2); INV-46), each as whether it
 * matches the fund: knowledge at the pass mark, some experience, a loss bearable (O2), and the
 * money left invested for the term (O1). The suitability statement prints them in this order.
 */
export function suitabilityParts(a: Answers, profile: Profile) {
  const key = KEY[profile]
  const score = KNOWLEDGE.filter((k) => a[k] === key[k]).length
  const e1 = a.E1 ?? []
  const experienced =
    e1.some((v) => v !== 'none') || (a.E2 !== undefined && a.E2 !== '0') || a.E4 === 'yes'
  return {
    score,
    experienced,
    knowledge: score >= PASS_MARK,
    experience: experienced,
    financial: a.O2 !== 'none',
    objectives: a.O1 !== 'no',
  }
}

export function assess(input: {
  answers: Answers
  profile: Profile
  regime: Regime
  attempt: number
  fundDistributes: boolean
  /** The fund's life in years: an ELTIF beyond ten carries a written alert (30(2)). */
  lifeYears?: number | null
  /** House choice [P]: refuse an ELTIF order below this knowledge score; none by default. */
  refuseBelow?: number | null
  /** The number of attempts allowed (parameter, two by default). */
  maxAttempts?: number
}): Outcome {
  const { answers: a, profile, regime, attempt } = input
  const maxAttempts = input.maxAttempts ?? MAX_ATTEMPTS
  const parts = suitabilityParts(a, profile)
  const { score, experienced } = parts
  const e1 = a.E1 ?? []
  const reasons: string[] = []
  // Consistency warnings (INV-46).
  if (e1.includes('none') && a.E2 !== undefined && a.E2 !== '0') reasons.push('e1_none_e2_some')
  if (regime === 'appropriateness' && (a.O1 === 'no' || a.O1 === 'not_sure')) {
    reasons.push('cannot_stay_invested')
  }
  if (a.O3 === 'regular_income' && !input.fundDistributes) reasons.push('fund_does_not_distribute')
  if (regime === 'eltif_suitability') {
    // Suitable, or not suitable with an express consent that does not close the door (30(1)).
    const notSuitable = [
      !parts.knowledge && 'knowledge_below_pass_mark',
      !parts.experience && 'no_experience',
      !parts.objectives && 'cannot_stay_invested',
      !parts.financial && 'no_loss_bearable',
    ].filter(Boolean) as string[]
    for (const r of notSuitable) if (!reasons.includes(r)) reasons.push(r)
    if ((input.lifeYears ?? 0) > 10) reasons.push('life_over_ten_years')
    // Stricter than the law, and a parameter (INV-46, house choices).
    if (typeof input.refuseBelow === 'number' && score < input.refuseBelow) {
      return { result: 'blocked', score, experienced, reasons: [...reasons, 'house_refusal'] }
    }
    return {
      result: notSuitable.length > 0 ? 'warning' : 'appropriate',
      score,
      experienced,
      reasons,
    }
  }
  // Appropriateness: knowledge and experience.
  if (score <= 2) {
    reasons.push('knowledge_too_low')
    // Blocked after the second attempt; the first one offers the second.
    return {
      result: 'blocked',
      score,
      experienced,
      reasons: attempt >= maxAttempts ? [...reasons, 'final'] : reasons,
    }
  }
  if (score >= PASS_MARK && experienced)
    return { result: 'appropriate', score, experienced, reasons }
  if (!experienced) reasons.push('no_experience')
  if (score === 3) reasons.push('knowledge_partial')
  return { result: 'warning', score, experienced, reasons }
}
