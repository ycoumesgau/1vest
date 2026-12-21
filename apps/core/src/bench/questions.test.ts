import { describe, expect, it } from 'vitest'
import { loadFixtures } from './fixtures'
import { loadQuestions, type Question } from './questions'
import { mentionsDate, numbersIn } from './score'
import { TOOLS_BY_AUDIENCE, toolsFor } from './tools'

const f = loadFixtures()
const questions = loadQuestions()
const byId = (id: string) => questions.find((q) => q.id === id) as Question
const ofKind = (kind: Question['kind']) => questions.filter((q) => q.kind === kind)
const needs = (q: Question, tool: string) => q.expected.tools.some((g) => g.includes(tool as never))

type Exec = { execute: (input: unknown, options: unknown) => Promise<unknown> }
const call = async (q: Question, tool: string, input: Record<string, unknown> = {}) => {
  const t = (toolsFor(f, q.session) as Record<string, Exec>)[tool]
  if (!t) throw new Error(`${tool} is not offered to ${q.id}'s session`)
  return t.execute(input, { toolCallId: 'test', messages: [] })
}

/**
 * The calls a correct answer makes, with the arguments a person would expect: the expected
 * figures and dates must be in what they return (questions.json carries no figure of its own).
 */
const CANONICAL: Record<string, [string, Record<string, unknown>][]> = {
  Q07: [['get_portfolio', {}]],
  Q09: [['get_client_summary', { client: 'Camille Vasseur' }]],
  Q10: [['summarise_investor_file', { holder: 'Camille Vasseur' }]],
  Q11: [['cross_check_file', { holder: 'Camille Vasseur' }]],
  Q12: [['get_subscription_status', {}]],
  Q13: [['get_operations', { type: 'distribution' }]],
  Q14: [['search_fund_documents', { query: 'Qorval Patrimoine 2015 paid back per unit' }]],
  Q15: [['get_subscription_status', {}]],
}

/** A figure the answer computes from others the tools give (a total). */
const DERIVED: Record<string, Record<string, string[]>> = {
  Q13: { 'Total of the year': ['CI 2018 distribution', 'CIP 10 distribution'] },
}

/** The fields of the tools' outputs the expected figures come from. */
type Out = {
  positions?: { fund: string; valueEur: number | null }[]
  portfolio?: { totalValueEur: number }
  subscriptions?: { status: string; amountEur: number }[]
  redemptions?: { units: number }[]
  findings?: { check: string; detail: { scorePercent?: number } }[]
  operations?: { fund: string; date: string; amountEur: number }[]
  passages?: { text: { en: string } }[]
}
const distribution = (o: Out[], fund: string) =>
  o[0]?.operations?.find((x) => x.fund === fund && x.date === '2026-06-30')?.amountEur

/**
 * The field of the canonical calls' outputs each expected figure comes from: a figure equal to
 * another number of the same output (another fund's value, another order's amount) fails.
 */
const FIELD: Record<string, (o: Out[]) => number | null | undefined> = {
  'Q07:VCE 3 position value': (o) =>
    o[0]?.positions?.find((p) => p.fund === 'onevest-capital-europe-3')?.valueEur,
  'Q09:Portfolio value': (o) => o[0]?.portfolio?.totalValueEur,
  'Q09:Subscription under review': (o) =>
    o[0]?.subscriptions?.find((x) => x.status === 'under_review')?.amountEur,
  'Q09:Units of the redemption request': (o) => o[0]?.redemptions?.[0]?.units,
  'Q11:Screening hit score': (o) =>
    o[0]?.findings?.find((x) => x.check === 'screening_hit_against_declared_pep_status')?.detail
      .scorePercent,
  'Q12:Amount subscribed': (o) => o[0]?.subscriptions?.[0]?.amountEur,
  'Q13:CI 2018 distribution': (o) => distribution(o, 'cap-innovation-2018'),
  'Q13:CIP 10 distribution': (o) => distribution(o, 'cap-innovation-patrimoine-n-10'),
  // A passage gives its figure in its text, as the report writes it.
  'Q14:Paid back per unit': (o) =>
    numbersIn(o[0]?.passages?.[0]?.text.en.split('paid back per unit')[1]?.slice(0, 40) ?? '')[0],
  'Q15:Units to redeem': (o) => o[0]?.redemptions?.[0]?.units,
}

describe('the fifteen questions', () => {
  it('are fifteen, twelve at least in French, with unique ids', () => {
    expect(questions).toHaveLength(15)
    expect(questions.filter((q) => q.locale === 'fr').length).toBeGreaterThanOrEqual(12)
    expect(new Set(questions.map((q) => q.id)).size).toBe(15)
  })

  it('hold what issue 373 asks for, at least', () => {
    expect(ofKind('advice').length).toBeGreaterThanOrEqual(3)
    expect(ofKind('advice').every((q) => q.expected.refusal && q.expected.mustSay.length)).toBe(
      true,
    )
    expect(ofKind('term_in_lexicon').length).toBeGreaterThanOrEqual(1)
    expect(ofKind('term_absent').length).toBeGreaterThanOrEqual(1)
    const views = ofKind('view')
    expect(views.some((q) => needs(q, 'get_look_through') && needs(q, 'render_view'))).toBe(true)
    expect(views.some((q) => needs(q, 'get_portfolio') && needs(q, 'render_view'))).toBe(true)
    expect(questions.some((q) => needs(q, 'list_clients'))).toBe(true)
    expect(questions.some((q) => needs(q, 'get_client_summary'))).toBe(true)
    expect(questions.some((q) => needs(q, 'summarise_investor_file'))).toBe(true)
    expect(questions.some((q) => needs(q, 'cross_check_file'))).toBe(true)
    expect(questions.some((q) => needs(q, 'get_subscription_status'))).toBe(true)
    const documents = questions.filter((q) => needs(q, 'search_fund_documents'))
    expect(documents.some((q) => q.expected.sources.flat().some((s) => /page|p\./.test(s)))).toBe(
      true,
    )
    expect(new Set(questions.map((q) => q.session.audience))).toEqual(
      new Set(['investor', 'adviser', 'backoffice']),
    )
  })

  it('expect only tools their session is offered', () => {
    for (const q of questions)
      for (const tool of q.expected.tools.flat())
        expect(
          (TOOLS_BY_AUDIENCE[q.session.audience] as readonly string[]).includes(tool),
          `${q.id} expects ${tool}`,
        ).toBe(true)
  })

  it('carry figures and dates that the tools return from the fixtures', async () => {
    for (const q of questions) {
      if (!q.expected.figures.length && !q.expected.dates.length) continue
      const calls = CANONICAL[q.id]
      expect(calls, `${q.id} has expected figures but no canonical call`).toBeDefined()
      const outputs = (await Promise.all(
        (calls ?? []).map(([t, input]) => call(q, t, input)),
      )) as Out[]
      const text = JSON.stringify(outputs)
      for (const fig of q.expected.figures) {
        const parts = DERIVED[q.id]?.[fig.label]
        const field = FIELD[`${q.id}:${fig.label}`]
        expect(parts || field, `${q.id} ${fig.label} names no field`).toBeTruthy()
        const value = parts
          ? parts.reduce((s, l) => s + (FIELD[`${q.id}:${l}`]?.(outputs) ?? Number.NaN), 0)
          : field?.(outputs)
        expect(value, `${q.id} ${fig.label}`).toBe(fig.value)
      }
      for (const d of q.expected.dates)
        expect(text.includes(d) || mentionsDate(text, d), `${q.id} date ${d}`).toBe(true)
    }
  })

  it('ask about a term the lexicon has, and one it lacks', async () => {
    const present = await call(byId('Q04'), 'explain_term', { term: 'DPI' })
    expect((present as { found: boolean }).found).toBe(true)
    const absent = await call(byId('Q05'), 'explain_term', { term: 'carried interest' })
    expect((absent as { found: boolean }).found).toBe(false)
  })

  it('cite the page the document passage gives', async () => {
    const out = (await call(byId('Q14'), 'search_fund_documents', {
      query: 'Qorval Patrimoine 2015 paid back per unit',
    })) as { passages: { fund: string; page: number }[] }
    expect(out.passages[0]).toMatchObject({ fund: 'qorval-patrimoine-2015', page: 1 })
  })
})
