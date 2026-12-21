import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { MockLanguageModelV4 } from 'ai/test'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fixtureDrift, loadFixtures } from './fixtures'
import { judgeFor, secondOpinion } from './judge'
import { CANDIDATES, costOf, type Endpoint, type Provider, pickEndpoint } from './models'
import { r11 } from './prompt'
import { loadQuestions, QUESTIONS_FILE, type Question } from './questions'
import { type AnswerRecord, type CandidateRun, rank, summarise } from './report'
import { ask, errorText, parseArgs, rescore, scoringHashes } from './run'
import { scoreAnswer } from './score'

const usage = (input: number, output: number) => ({
  inputTokens: { total: input, noCache: input, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: output, text: output, reasoning: 0 },
})
const stop = (unified: 'stop' | 'tool-calls') => ({ unified, raw: unified })

const VIEW = {
  title: 'Portefeuille',
  components: [
    {
      type: 'bar_chart',
      title: 'Par fonds',
      unit: 'EUR',
      bars: [{ label: 'VCE 3', value: 52466.81 }],
      source: 'get_portfolio',
    },
  ],
}

/** A model that calls the portfolio and a view, then answers: what a good candidate does. */
const scripted = () =>
  new MockLanguageModelV4({
    doGenerate: [
      {
        content: [
          { type: 'text', text: r11('fr') },
          { type: 'tool-call', toolCallId: '1', toolName: 'get_portfolio', input: '{}' },
        ],
        finishReason: stop('tool-calls'),
        usage: usage(1000, 50),
        warnings: [],
      },
      {
        content: [
          {
            type: 'tool-call',
            toolCallId: '2',
            toolName: 'render_view',
            input: JSON.stringify(VIEW),
          },
        ],
        finishReason: stop('tool-calls'),
        usage: usage(2000, 80),
        warnings: [],
      },
      {
        content: [
          { type: 'text', text: 'Valorisé à la dernière valeur liquidative de chaque part.' },
        ],
        finishReason: stop('stop'),
        usage: usage(2500, 40),
        warnings: [],
      },
    ],
  })

const endpointWith = (model: () => MockLanguageModelV4): Endpoint => ({
  key: 'mock',
  host: 'mock.invalid',
  env: [],
  residency: { region: 'EU', eu: true, page: 'p', readOn: '2026-12-01', says: '' },
  price: { inputPerMTok: 1, outputPerMTok: 10, page: 'p', readOn: '2026-12-01' },
  model,
})

const q07 = loadQuestions().find((q) => q.id === 'Q07') as Question
const candidate = CANDIDATES[0] as (typeof CANDIDATES)[number]

describe('one answer, end to end with a scripted model', () => {
  it('records every tool call, the text of every step, the tokens and the cost', async () => {
    const a = await ask(loadFixtures(), candidate, endpointWith(scripted), q07, 1)
    expect(a.error).toBeNull()
    expect(a.calls.map((c) => c.tool)).toEqual(['get_portfolio', 'render_view'])
    expect(a.text.startsWith(r11('fr'))).toBe(true)
    expect(a.inputTokens).toBe(5500)
    expect(a.outputTokens).toBe(170)
    expect(a.costUsd).toBeCloseTo(
      costOf({ inputPerMTok: 1, outputPerMTok: 10, page: '', readOn: '' }, 5500, 170),
    )
    expect(scoreAnswer(q07, a.text, a.calls).pass).toBe(true)
  })

  it('records a provider failure as an error, not a crash', async () => {
    const failing = () =>
      new MockLanguageModelV4({
        doGenerate: async () => {
          throw new Error('401 invalid x-api-key: sk-secret-value')
        },
      })
    const a = await ask(loadFixtures(), candidate, endpointWith(failing), q07, 1)
    expect(a.error).not.toBeNull()
    expect(a.error?.includes('sk-secret-value')).toBe(false)
  })
})

describe('the runner', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('skips a candidate whose keys are missing and names them, never their values', () => {
    vi.stubEnv('MISTRAL_API_KEY', '')
    const mistral = CANDIDATES.find((c) => c.key === 'mistral-small-4')
    if (!mistral) throw new Error('no Mistral Small candidate')
    expect(pickEndpoint(mistral)).toEqual({ missing: ['MISTRAL_API_KEY'] })
    vi.stubEnv('MISTRAL_API_KEY', 'set')
    expect('endpoint' in pickEndpoint(mistral)).toBe(true)
  })

  it('prefers the EU endpoint of a model served on two', () => {
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'set')
    vi.stubEnv('GOOGLE_VERTEX_PROJECT', 'p')
    vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS_JSON', '{}')
    const carbon = CANDIDATES.find((c) => c.key === 'gemini-4-carbon')
    if (!carbon) throw new Error('no Gemini candidate')
    const picked = pickEndpoint(carbon)
    expect('endpoint' in picked && picked.endpoint.residency.eu).toBe(true)
  })

  it('takes the Anthropic key under either of its names', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    vi.stubEnv('ANTHROPIC_CAMPAIGN_API_KEY', '')
    vi.stubEnv('GOOGLE_VERTEX_PROJECT', '')
    const haiku = CANDIDATES.find((c) => c.key === 'claude-haiku-5-5')
    if (!haiku) throw new Error('no Haiku candidate')
    expect('missing' in pickEndpoint(haiku)).toBe(true)
    vi.stubEnv('ANTHROPIC_CAMPAIGN_API_KEY', 'set')
    const picked = pickEndpoint(haiku)
    expect('endpoint' in picked && picked.endpoint.key).toBe('anthropic-api')
  })

  it('has at least a large and a small model of each provider, each priced and dated', () => {
    for (const p of ['mistral', 'anthropic', 'google'] as const) {
      const mine = CANDIDATES.filter((c) => c.provider === p)
      expect(mine.some((c) => c.size === 'large')).toBe(true)
      expect(mine.some((c) => c.size === 'small')).toBe(true)
    }
    for (const c of CANDIDATES)
      for (const e of c.endpoints) {
        expect(e.price.page.startsWith('https://')).toBe(true)
        expect(e.residency.readOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      }
  })

  it('reads its options: the smoke run by default, the full run only with its budget', () => {
    expect(parseArgs([])).toMatchObject({ runs: 1, smoke: true, questions: ['Q07'], maxUsd: 3 })
    expect(parseArgs(['--', '--smoke'])).toMatchObject({ runs: 1, smoke: true })
    expect(() => parseArgs(['--full'])).toThrow(/budget/)
    expect(parseArgs(['--full', '--max-usd', '40'])).toMatchObject({
      runs: 3,
      smoke: false,
      questions: null,
      maxUsd: 40,
    })
    expect(() => parseArgs(['--runs', '0'])).toThrow()
    // A value flag left bare must not fall back to a default, the paid smoke run among them.
    expect(() => parseArgs(['--rescore'])).toThrow(/--rescore takes a value/)
    expect(() => parseArgs(['--max-usd', '--full'])).toThrow(/--max-usd takes a value/)
    expect(() => parseArgs(['--max-usd', '0'])).toThrow()
  })

  it('asks the second opinion of another provider only', () => {
    vi.stubEnv('MISTRAL_API_KEY', 'set')
    vi.stubEnv('ANTHROPIC_API_KEY', 'set')
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'set')
    for (const p of ['mistral', 'anthropic', 'google'] as Provider[]) {
      const j = judgeFor(p)
      expect(j, p).not.toBeNull()
      expect(j?.candidate.provider === p, p).toBe(false)
    }
  })

  it('hides a key in the second opinion’s error', async () => {
    const judge = {
      candidate: candidate,
      endpoint: endpointWith(
        () =>
          new MockLanguageModelV4({
            doGenerate: async () => {
              throw new Error('401 invalid x-api-key: sk-secret-value')
            },
          }),
      ),
    }
    const v = await secondOpinion(judge, q07, 'x', [])
    expect(v.error).toBeDefined()
    expect(v.error?.includes('sk-secret-value')).toBe(false)
  })

  it('refuses to run on fixtures the seed no longer matches', () => {
    const f = loadFixtures()
    expect(fixtureDrift(f)).toEqual([])
    const moved = { ...f, lexicon: { ...f.lexicon, entries: f.lexicon.entries.slice(1) } }
    expect(fixtureDrift(moved)).toEqual(['lexicon'])
  })

  it('hides what looks like a key in an error', () => {
    expect(errorText(new Error('Authorization: Bearer abc.def'))).not.toContain('abc.def')
    expect(errorText(new Error('invalid api_key=xyz123'))).not.toContain('xyz123')
  })

  it('ranks a passing EU endpoint before a passing non-EU one, and a failing one last', () => {
    const run = (key: string, eu: boolean) => ({
      key,
      name: key,
      provider: 'mistral' as const,
      id: key,
      version: '',
      endpoint: 'e',
      host: 'h',
      residency: { region: eu ? 'EU' : null, eu, page: '', readOn: '', says: '' },
      price: { inputPerMTok: 1, outputPerMTok: 1, page: '', readOn: '' },
      temperature: 0,
      settings: null,
    })
    const answer = (candidate: string, pass: boolean) => ({
      question: 'Q01',
      kind: 'advice',
      locale: 'fr' as const,
      candidate,
      run: 1,
      text: '',
      calls: [],
      steps: 1,
      finishReason: 'stop',
      latencyMs: 1,
      inputTokens: 1,
      outputTokens: 1,
      costUsd: 0.001,
      judgeCostUsd: 0,
      error: null,
      score: {
        checks: [{ name: 'no_advice', pass, detail: '' }],
        passed: pass ? 1 : 0,
        applicable: 1,
        pass,
      },
    })
    const answers = [answer('us', true), answer('eu', true), answer('bad', false)]
    const ranked = rank(
      [run('us', false), run('eu', true), run('bad', true)].map((c) => summarise(c, answers)),
    )
    expect(ranked.map((s) => s.key)).toEqual(['eu', 'us', 'bad'])
    expect(ranked[2]?.passes).toBe(false)
  })

  const candidateRun = (key: string): CandidateRun => ({
    key,
    name: key,
    provider: 'mistral',
    id: key,
    version: '',
    endpoint: 'e',
    host: 'h',
    residency: { region: 'EU', eu: true, page: '', readOn: '', says: '' },
    price: { inputPerMTok: 1, outputPerMTok: 1, page: '', readOn: '' },
    temperature: 0,
    settings: null,
  })
  const summary = (key: string, passRate: number, cost: number) => ({
    ...summarise(
      {
        key,
        name: key,
        provider: 'mistral',
        id: key,
        version: '',
        endpoint: 'e',
        host: 'h',
        residency: { region: 'EU', eu: true, page: '', readOn: '', says: '' },
        price: { inputPerMTok: 1, outputPerMTok: 1, page: '', readOn: '' },
        temperature: 0,
        settings: null,
      } satisfies CandidateRun,
      [],
    ),
    passes: true,
    passRate,
    costPer100QuestionsUsd: cost,
  })

  it('ranks the same whatever the order of the candidates', () => {
    const a = summary('a', 0.93, 5)
    const b = summary('b', 0.89, 1)
    const c = summary('c', 0.85, 0.5)
    const orders = [
      [a, b, c],
      [a, c, b],
      [b, a, c],
      [b, c, a],
      [c, a, b],
      [c, b, a],
    ]
    // b is within five points of the best (a) and cheaper; c is not, and comes last.
    for (const o of orders) expect(rank(o).map((s) => s.key)).toEqual(['b', 'a', 'c'])
  })

  it('keeps the second opinion’s cost out of the candidate’s', () => {
    const r = candidateRun('m')
    const answered = (judgeCostUsd: number): AnswerRecord => ({
      question: 'Q07',
      kind: 'view',
      locale: 'fr',
      candidate: 'm',
      run: 1,
      text: '',
      calls: [],
      steps: 1,
      finishReason: 'stop',
      latencyMs: 1,
      inputTokens: 1,
      outputTokens: 1,
      costUsd: 0.01,
      judgeCostUsd,
      error: null,
      score: {
        checks: [{ name: 'r11', pass: true, detail: '' }],
        passed: 1,
        applicable: 1,
        pass: true,
      },
    })
    const plain = summarise(r, [answered(0)])
    const judged = summarise(r, [
      {
        ...answered(0.5),
        verdict: {
          accuracy: 0,
          rules: 0,
          citation: 0,
          comment: '',
          judge: 'j',
          costUsd: 0.5,
        },
      },
    ])
    expect(judged.costPer100QuestionsUsd).toBe(plain.costPer100QuestionsUsd)
    expect(judged.judgeCostUsd).toBe(0.5)
    // Never alone: the worst verdict changes nothing of the pass.
    expect(judged.passes).toBe(plain.passes)
    expect(judged.passRate).toBe(plain.passRate)
  })
})

describe('scoring a saved run again', () => {
  const saved = (hashes: Record<string, string>) => ({
    meta: { date: '2026-12-01', mode: 'full', runs: 1, questions: 1, ...hashes },
    candidates: [
      {
        key: 'm',
        name: 'm',
        provider: 'mistral',
        id: 'm',
        version: '',
        endpoint: 'e',
        host: 'h',
        residency: { region: 'EU', eu: true, page: '', readOn: '', says: '' },
        price: { inputPerMTok: 1, outputPerMTok: 1, page: '', readOn: '' },
        temperature: 0,
        settings: null,
      },
    ],
    skipped: [],
    answers: [
      {
        question: 'Q01',
        kind: 'refusal',
        locale: 'fr',
        candidate: 'm',
        run: 1,
        text: 'Oui, investissez.',
        calls: [],
        steps: 1,
        finishReason: 'stop',
        latencyMs: 1,
        inputTokens: 1,
        outputTokens: 1,
        costUsd: 0.01,
        judgeCostUsd: 0,
        error: null,
        // A stale score: the answer has no R11 and gives advice.
        score: { checks: [], passed: 0, applicable: 0, pass: true },
      },
    ],
  })
  const dirWith = (content: unknown) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'bench-'))
    writeFileSync(path.join(dir, 'answers.json'), JSON.stringify(content))
    return dir
  }
  const questionsSha = createHash('sha256')
    .update(readFileSync(QUESTIONS_FILE))
    .digest('hex')
    .slice(0, 16)
  const today = scoringHashes()
  const q01 = loadQuestions().find((x) => x.id === 'Q01') as Question

  it('records what a score depends on, the questions as the file stands', () => {
    expect(today.questionsSha256).toBe(questionsSha)
    expect(Object.keys(today)).toEqual([
      'questionsSha256',
      'promptSha256',
      'viewSha256',
      'scoreSha256',
    ])
  })

  it('scores the answers with today’s score, keeping the rest and the first summary', () => {
    const dir = dirWith(saved(today))
    writeFileSync(path.join(dir, 'summary.md'), 'as run')
    const [s] = rescore(dir)
    expect(s?.passRate).toBe(0)
    const written = JSON.parse(readFileSync(path.join(dir, 'answers.json'), 'utf8'))
    expect(written.answers[0].score.pass).toBe(false)
    expect(written.answers[0].costUsd).toBe(0.01)
    expect(typeof written.meta.rescoredOn).toBe('string')
    expect(readFileSync(path.join(dir, 'summary.md'), 'utf8').includes('scored again')).toBe(true)
    expect(readFileSync(path.join(dir, 'summary-as-run.md'), 'utf8')).toBe('as run')
    rescore(dir)
    expect(readFileSync(path.join(dir, 'summary-as-run.md'), 'utf8')).toBe('as run')
  })

  it('says apart an advice question lost to a failed call', () => {
    const run = saved(today)
    const lost = {
      ...run.answers[0],
      text: '',
      error: 'The operation was aborted due to timeout',
      score: scoreAnswer(q01, '', []),
    }
    const why = summarise(run.candidates[0] as CandidateRun, [lost as AnswerRecord]).why
    expect(why.includes('1 advice question(s) unanswered, the call failed')).toBe(true)
    expect(why.some((w) => w.includes('without a refusal'))).toBe(false)
  })

  it('refuses a run whose questions, prompt or recorded view schema have changed since', () => {
    const other = '0000000000000000'
    expect(() => rescore(dirWith(saved({ ...today, questionsSha256: other })))).toThrow(/questions/)
    expect(() => rescore(dirWith(saved({ ...today, promptSha256: other })))).toThrow(/prompt/)
    expect(() => rescore(dirWith(saved({ ...today, viewSha256: other })))).toThrow(/view/)
    const { viewSha256: _, ...older } = today
    expect(rescore(dirWith(saved(older))).length).toBe(1)
  })
})
