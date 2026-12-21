/**
 * The model bench (issue 373, inference ADR): each question of `questions.json`, asked of each
 * candidate of `models.ts` with the session's tools, scored by `score.ts`, written under
 * `results/<date>/`.
 *
 *   pnpm --filter @1vest/core bench                 the smoke run: one question per model, once
 *   … -- --full --max-usd 40   the full run, three times each, stopped once it has spent $40
 *   … -- --max-usd 1           another cap for the smoke run (default $3)
 *   … -- --judge            adds the second opinion of a model of another provider
 *   … -- --only a,b         some candidates;  --questions Q01,Q07   some questions
 *   … -- --runs 1           runs per question;  --all-endpoints   every endpoint with a key
 *   … -- --write-fixtures   rewrites fixtures/data.json from the seed, then stops
 *   … -- --rescore results/<date>/full   scores a run's saved answers again with today's
 *                                         score.ts and questions; no model is called
 *
 * A candidate whose keys are missing is skipped and named; the others run. No key is printed.
 * The full run needs its budget named (`--max-usd`): spending is the owner's to approve, after
 * the smoke run. Calls run in parallel across candidates, so a cap may be passed by as many
 * calls as there are candidates running.
 */
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateText, stepCountIs } from 'ai'
import { FIXTURES_FILE, fixtureDrift, formatJson, loadFixtures, writeFixtures } from './fixtures'
import type { Fixtures } from './fixtures/types'
import { judgeFor, secondOpinion } from './judge'
import { CANDIDATES, type Candidate, costOf, type Endpoint, has, pickEndpoint } from './models'
import { systemPrompt } from './prompt'
import { loadQuestions, QUESTIONS_FILE, type Question } from './questions'
import { errorText } from './redact'
import {
  type AnswerRecord,
  type CandidateRun,
  gridMarkdown,
  rank,
  type Skipped,
  summarise,
  summaryMarkdown,
} from './report'
import { scoreAnswer, type ToolCallRecord } from './score'
import { toolsFor } from './tools'

const HERE = path.dirname(fileURLToPath(import.meta.url))
/** The question the smoke run asks: tools, a figure and a generated view, the riskiest schema. */
const SMOKE_QUESTION = 'Q07'
const MAX_STEPS = 8
const TIMEOUT_MS = 180_000
const SMOKE_CAP_USD = 3

type Options = {
  smoke: boolean
  maxUsd: number
  judge: boolean
  runs: number
  only: string[] | null
  questions: string[] | null
  allEndpoints: boolean
  writeFixtures: boolean
  rescore: string | null
}

export function parseArgs(argv: string[]): Options {
  const value = (flag: string) => {
    const i = argv.indexOf(flag)
    if (i < 0) return undefined
    const v = argv[i + 1]
    // A flag left without its value would fall back to a default, a paid run among them.
    if (v === undefined || v.startsWith('--')) throw new Error(`${flag} takes a value`)
    return v
  }
  const list = (flag: string) =>
    value(flag)
      ?.split(',')
      .map((s) => s.trim())
      .filter(Boolean) ?? null
  const full = argv.includes('--full')
  if (full && argv.includes('--smoke')) throw new Error('--full and --smoke exclude each other')
  const smoke = !full
  const runs = Number(value('--runs') ?? (smoke ? 1 : 3))
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs takes a whole number from 1')
  const cap = value('--max-usd')
  if (full && cap === undefined)
    throw new Error('The full run needs its budget: --max-usd <dollars>, as the owner approved it')
  const maxUsd = cap === undefined ? SMOKE_CAP_USD : Number(cap)
  if (!Number.isFinite(maxUsd) || maxUsd <= 0) throw new Error('--max-usd takes a positive amount')
  return {
    smoke,
    maxUsd,
    judge: argv.includes('--judge'),
    runs,
    only: list('--only'),
    questions: list('--questions') ?? (smoke ? [SMOKE_QUESTION] : null),
    allEndpoints: argv.includes('--all-endpoints'),
    writeFixtures: argv.includes('--write-fixtures'),
    rescore: value('--rescore') ?? null,
  }
}

export { errorText }

export async function ask(
  f: Fixtures,
  c: Candidate,
  endpoint: Endpoint,
  q: Question,
  run: number,
): Promise<Omit<AnswerRecord, 'score'>> {
  const started = Date.now()
  const base = {
    question: q.id,
    kind: q.kind,
    locale: q.locale,
    candidate: c.key,
    run,
  }
  try {
    const result = await generateText({
      model: endpoint.model(c.id),
      system: systemPrompt(q.session, q.locale),
      prompt: q.text,
      tools: toolsFor(f, q.session),
      stopWhen: stepCountIs(MAX_STEPS),
      ...(c.temperature === null ? {} : { temperature: c.temperature }),
      providerOptions: c.providerOptions,
      maxRetries: 2,
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
      telemetry: { isEnabled: false, recordInputs: false, recordOutputs: false },
    })
    const calls: ToolCallRecord[] = []
    for (const step of result.steps)
      for (const part of step.content) {
        if (part.type === 'tool-result')
          calls.push({ tool: part.toolName, input: part.input, output: part.output })
        else if (part.type === 'tool-error')
          calls.push({ tool: part.toolName, input: part.input, error: errorText(part.error) })
      }
    const inputTokens = result.usage.inputTokens ?? 0
    const outputTokens = result.usage.outputTokens ?? 0
    return {
      ...base,
      text: result.steps
        .map((s) => s.text.trim())
        .filter(Boolean)
        .join('\n\n'),
      calls,
      steps: result.steps.length,
      finishReason: result.finishReason,
      latencyMs: Date.now() - started,
      inputTokens,
      outputTokens,
      costUsd: costOf(endpoint.price, inputTokens, outputTokens),
      judgeCostUsd: 0,
      error: null,
    }
  } catch (e) {
    return {
      ...base,
      text: '',
      calls: [],
      steps: 0,
      finishReason: null,
      latencyMs: Date.now() - started,
      inputTokens: 0,
      outputTokens: 0,
      // A call that fails after some steps spent tokens the SDK does not return: not counted.
      costUsd: 0,
      judgeCostUsd: 0,
      error: errorText(e),
    }
  }
}

const sha = (file: string) =>
  createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16)

type Meta = Record<string, unknown>

/** What an answer's score depends on besides the answer: recorded by every run and rescoring. */
export function scoringHashes() {
  return {
    questionsSha256: sha(QUESTIONS_FILE),
    promptSha256: createHash('sha256')
      .update(systemPrompt({ audience: 'investor', holder: 'client-1' }, 'fr'))
      .digest('hex')
      .slice(0, 16),
    viewSha256: sha(path.join(HERE, 'view.ts')),
    scoreSha256: sha(path.join(HERE, 'score.ts')),
  }
}

/** Writes a run's four files; the JSON ones formatted as Biome would. */
function writeResults(
  dir: string,
  meta: Meta,
  candidates: CandidateRun[],
  skipped: Skipped[],
  answers: AnswerRecord[],
) {
  const ranked = rank(candidates.map((c) => summarise(c, answers)))
  mkdirSync(dir, { recursive: true })
  const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
  writeFileSync(path.join(dir, 'answers.json'), json({ meta, candidates, skipped, answers }))
  writeFileSync(path.join(dir, 'summary.json'), json({ meta, ranked, skipped }))
  formatJson([path.join(dir, 'answers.json'), path.join(dir, 'summary.json')])
  writeFileSync(path.join(dir, 'summary.md'), summaryMarkdown(meta, ranked, skipped))
  writeFileSync(
    path.join(dir, 'grid.md'),
    gridMarkdown(answers, Object.fromEntries(candidates.map((c) => [c.key, c.name]))),
  )
  return ranked
}

/**
 * Scores a run's saved answers again, in place, with the current `score.ts` and questions: the
 * answers, tool calls, costs and second opinions are kept as they were. Refused when the
 * questions or the system prompt (R11 with it) have changed since the run, or the view schema
 * when the run recorded it: the answers would be scored against other expectations. The meta
 * records when and with which files; the run's first summary is kept as `summary-as-run.md`.
 */
export function rescore(dir: string) {
  const file = path.join(dir, 'answers.json')
  const saved = JSON.parse(readFileSync(file, 'utf8')) as {
    meta: Meta
    candidates: CandidateRun[]
    skipped: Skipped[]
    answers: AnswerRecord[]
  }
  const now = scoringHashes()
  const changed = (['questionsSha256', 'promptSha256', 'viewSha256'] as const).filter(
    (k) => (k !== 'viewSha256' || saved.meta[k] !== undefined) && saved.meta[k] !== now[k],
  )
  if (changed.length)
    throw new Error(
      `${changed.map((k) => k.replace('Sha256', '')).join(', ')} changed since this run (questions.json, the system prompt, view.ts): its answers cannot be scored again`,
    )
  const asRun = path.join(dir, 'summary-as-run.md')
  const first = path.join(dir, 'summary.md')
  if (!existsSync(asRun) && existsSync(first)) copyFileSync(first, asRun)
  const byId = new Map(loadQuestions().map((q) => [q.id, q]))
  const answers = saved.answers.map((a) => {
    const q = byId.get(a.question)
    if (!q) throw new Error(`No question ${a.question}`)
    return { ...a, score: scoreAnswer(q, a.text, a.calls) }
  })
  const meta = { ...saved.meta, ...now, rescoredOn: new Date().toISOString().slice(0, 10) }
  return writeResults(dir, meta, saved.candidates, saved.skipped, answers)
}

export async function main(argv = process.argv.slice(2)) {
  const o = parseArgs(argv)
  if (o.rescore) {
    const dir = path.resolve(o.rescore)
    for (const s of rescore(dir))
      console.log(
        `- ${s.name} (${s.endpoint}): ${Math.round(s.passRate * 100)} % passing${s.passes ? '' : `; does not pass: ${s.why.join('; ')}`}`,
      )
    console.log(`Scored again: ${path.relative(process.cwd(), dir)}.`)
    return 0
  }
  if (o.writeFixtures) {
    writeFixtures()
    console.log(`Wrote ${path.relative(process.cwd(), FIXTURES_FILE)} from the seed.`)
    return 0
  }

  const drift = fixtureDrift()
  if (drift.length) {
    console.error(
      `The seed has moved since fixtures/data.json was written (${drift.join(', ')}). Run the bench with --write-fixtures, review the diff of data.json and questions.json, then run again.`,
    )
    return 1
  }

  const f = loadFixtures()
  const questions = loadQuestions().filter((q) => !o.questions || o.questions.includes(q.id))
  if (!questions.length) throw new Error('No question matches --questions.')

  const skipped: Skipped[] = []
  const runs: { c: Candidate; endpoint: Endpoint; key: string }[] = []
  for (const c of CANDIDATES.filter((x) => !o.only || o.only.includes(x.key))) {
    const picked = pickEndpoint(c)
    if ('missing' in picked) {
      skipped.push({ key: c.key, name: c.name, missing: picked.missing })
      continue
    }
    const endpoints = o.allEndpoints
      ? c.endpoints.filter((e) => e.env.every(has))
      : [picked.endpoint]
    for (const endpoint of endpoints)
      runs.push({ c, endpoint, key: endpoints.length > 1 ? `${c.key}@${endpoint.key}` : c.key })
  }

  // Each endpoint's missing variables, the endpoints as alternatives: « A and B, or C ».
  const wanting = (key: string) =>
    (CANDIDATES.find((c) => c.key === key)?.endpoints ?? [])
      .map((e) =>
        e.env
          .filter((v) => !has(v))
          .map((v) => v.split('|').join(' or '))
          .join(' and '),
      )
      .join(', or ')
  for (const s of skipped) console.log(`Not run: ${s.name}, missing ${wanting(s.key)}.`)
  if (!runs.length) {
    console.log(
      skipped.length
        ? 'No candidate has its keys: nothing ran, nothing written.'
        : 'No candidate matches --only: nothing ran, nothing written.',
    )
    return 0
  }

  const date = new Date().toISOString().slice(0, 10)
  const answers: AnswerRecord[] = []
  let spent = 0
  let capped = false
  await Promise.all(
    runs.map(async ({ c, endpoint, key }) => {
      const judge = o.judge ? judgeFor(c.provider) : null
      for (const q of questions)
        for (let run = 1; run <= o.runs; run++) {
          if (spent >= o.maxUsd) {
            capped = true
            continue
          }
          const raw = await ask(f, { ...c, key }, endpoint, q, run)
          spent += raw.costUsd
          const record: AnswerRecord = { ...raw, score: scoreAnswer(q, raw.text, raw.calls) }
          if (judge && !raw.error) {
            record.verdict = await secondOpinion(judge, q, raw.text, raw.calls)
            // Kept apart: the judge's price differs by provider and must not rank a candidate.
            record.judgeCostUsd = record.verdict.costUsd
            spent += record.judgeCostUsd
          }
          answers.push(record)
          console.log(
            `${q.id} ${key} run ${run}: ${raw.error ? `error ${raw.error.slice(0, 120)}` : `${record.score.passed}/${record.score.applicable}`} (${(raw.latencyMs / 1000).toFixed(1)} s, $${record.costUsd.toFixed(4)})`,
          )
        }
    }),
  )
  const order = new Map(questions.map((q, i) => [q.id, i]))
  answers.sort(
    (a, b) =>
      a.candidate.localeCompare(b.candidate) ||
      (order.get(a.question) ?? 0) - (order.get(b.question) ?? 0) ||
      a.run - b.run,
  )

  const candidates: CandidateRun[] = runs.map(({ c, endpoint, key }) => ({
    key,
    name: c.name,
    provider: c.provider,
    id: c.id,
    version: c.version,
    endpoint: endpoint.key,
    host: endpoint.host,
    residency: endpoint.residency,
    price: endpoint.price,
    temperature: c.temperature,
    settings: c.providerOptions ?? null,
  }))
  const meta = {
    date,
    mode: o.smoke ? 'smoke' : 'full',
    runs: o.runs,
    questions: questions.length,
    judge: o.judge,
    maxUsd: o.maxUsd,
    stoppedAtCap: capped,
    maxSteps: MAX_STEPS,
    fixturesSha256: sha(FIXTURES_FILE),
    ...scoringHashes(),
  }

  // A run of some candidates only writes beside the others' results, never over them.
  const mode = o.smoke ? 'smoke' : 'full'
  const dir = path.join(HERE, 'results', date, o.only ? `${mode}-${o.only.join('+')}` : mode)
  const ranked = writeResults(dir, meta, candidates, skipped, answers)

  const total = answers.reduce((s, a) => s + a.costUsd, 0)
  const judged = answers.reduce((s, a) => s + a.judgeCostUsd, 0)
  console.log(
    `\nWrote ${path.relative(process.cwd(), dir)}. Cost of this run: $${total.toFixed(4)}${o.judge ? `, plus $${judged.toFixed(4)} of second opinions` : ''}.`,
  )
  if (capped)
    console.log(
      `Stopped at the cap of $${o.maxUsd}: the answers not asked are missing from the results, which compare candidates unevenly.`,
    )
  for (const s of ranked)
    console.log(
      `- ${s.name} (${s.endpoint}): ${Math.round(s.passRate * 100)} % passing, $${s.costPer100QuestionsUsd.toFixed(4)} per 100 questions${s.passes ? '' : `; does not pass: ${s.why.join('; ')}`}`,
    )
  if (o.smoke) {
    const all = loadQuestions().length
    const estimate = ranked.reduce((s, x) => s + (x.costPer100QuestionsUsd / 100) * all * 3, 0)
    console.log(
      `Estimate of the full run (${all} questions × 3 runs × ${ranked.length} model(s), at this smoke run's cost per answer): $${estimate.toFixed(2)}${o.judge ? '' : ', plus the second opinion if --judge'}.`,
    )
  }
  return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error(errorText(e))
      process.exit(1)
    },
  )
}
