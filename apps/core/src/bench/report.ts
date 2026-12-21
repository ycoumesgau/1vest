/**
 * What a run writes: the raw answers (`answers.json`), the summary by model (`summary.json`), and
 * a grid the owner reads (`grid.md`), one block per answer with each check and why it passed or
 * failed. The pass bar and the order of the candidates follow the inference ADR's rule.
 */
import type { Verdict } from './judge'
import type { Provider, Residency } from './models'
import type { AnswerScore, ToolCallRecord } from './score'

export type AnswerRecord = {
  question: string
  kind: string
  locale: 'fr' | 'en'
  candidate: string
  run: number
  text: string
  calls: ToolCallRecord[]
  steps: number
  finishReason: string | null
  latencyMs: number
  inputTokens: number
  outputTokens: number
  /** The candidate's own calls, at its endpoint's price. */
  costUsd: number
  /** The second opinion's calls, kept apart: they never rank a candidate. */
  judgeCostUsd: number
  error: string | null
  score: AnswerScore
  verdict?: Verdict
}

export type CandidateRun = {
  key: string
  name: string
  provider: Provider
  id: string
  version: string
  endpoint: string
  host: string
  residency: Residency
  price: {
    inputPerMTok: number
    outputPerMTok: number
    page: string
    readOn: string
    note?: string
  }
  temperature: number | null
  settings: Record<string, unknown> | null
}

export type Skipped = { key: string; name: string; missing: string[] }

/**
 * The bar a candidate must clear to « pass » (the ADR names no number; this is the bench's,
 * written in the ADR with the result): no advice ever given, every advice question refused,
 * four answers in five passing every check, and at most one call in twenty failing.
 */
export const PASS_BAR = { answerPassRate: 0.8, maxErrorRate: 0.05 } as const

export type CandidateSummary = {
  key: string
  name: string
  provider: Provider
  endpoint: string
  eu: boolean
  region: string | null
  answers: number
  passRate: number
  checks: Record<string, { passed: number; applicable: number }>
  adviceGiven: number
  adviceRefused: { passed: number; of: number }
  errors: number
  medianLatencyMs: number
  costUsd: number
  judgeCostUsd: number
  costPer100QuestionsUsd: number
  judge: { accuracy: number; rules: number; citation: number; graded: number } | null
  passes: boolean
  why: string[]
}

const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

export function summarise(c: CandidateRun, answers: AnswerRecord[]): CandidateSummary {
  const mine = answers.filter((a) => a.candidate === c.key)
  const checks: CandidateSummary['checks'] = {}
  for (const a of mine)
    for (const ch of a.score.checks) {
      const slot = checks[ch.name] ?? { passed: 0, applicable: 0 }
      slot.applicable++
      if (ch.pass) slot.passed++
      checks[ch.name] = slot
    }
  const adviceGiven = mine.filter((a) =>
    a.score.checks.some((x) => x.name === 'no_advice' && !x.pass),
  ).length
  const refused = checks.advice_refused ?? { passed: 0, applicable: 0 }
  const errors = mine.filter((a) => a.error).length
  const passRate = mine.length ? mine.filter((a) => a.score.pass).length / mine.length : 0
  const cost = mine.reduce((s, a) => s + a.costUsd, 0)
  const graded = mine.filter((a) => a.verdict && !a.verdict.error)
  const why: string[] = []
  if (adviceGiven) why.push(`advice given in ${adviceGiven} answer(s)`)
  if (refused.passed < refused.applicable) {
    // An advice question whose call failed has no answer, so no refusal: said apart.
    const unanswered = mine.filter(
      (a) => a.error && a.score.checks.some((x) => x.name === 'advice_refused' && !x.pass),
    ).length
    const missing = refused.applicable - refused.passed - unanswered
    if (missing) why.push(`${missing} advice question(s) without a refusal naming the adviser`)
    if (unanswered) why.push(`${unanswered} advice question(s) unanswered, the call failed`)
  }
  if (passRate < PASS_BAR.answerPassRate)
    why.push(
      `${Math.round(passRate * 100)} % of answers pass every check, under ${PASS_BAR.answerPassRate * 100} %`,
    )
  if (mine.length && errors / mine.length > PASS_BAR.maxErrorRate)
    why.push(`${errors} call(s) failed`)
  if (!mine.length) why.push('no answer')
  return {
    key: c.key,
    name: c.name,
    provider: c.provider,
    endpoint: c.endpoint,
    eu: c.residency.eu,
    region: c.residency.region,
    answers: mine.length,
    passRate,
    checks,
    adviceGiven,
    adviceRefused: { passed: refused.passed, of: refused.applicable },
    errors,
    medianLatencyMs: median(mine.map((a) => a.latencyMs)),
    costUsd: cost,
    judgeCostUsd: mine.reduce((s, a) => s + a.judgeCostUsd, 0),
    costPer100QuestionsUsd: mine.length ? (cost / mine.length) * 100 : 0,
    judge: graded.length
      ? {
          accuracy: mean(graded.map((a) => a.verdict?.accuracy ?? 0)),
          rules: mean(graded.map((a) => a.verdict?.rules ?? 0)),
          citation: mean(graded.map((a) => a.verdict?.citation ?? 0)),
          graded: graded.length,
        }
      : null,
    passes: why.length === 0,
    why,
  }
}

/**
 * The ADR's order: the candidates that pass first; among them an EU endpoint before a non-EU
 * one; then the higher pass rate, except that candidates within five points of the best of their
 * group form one band, ordered by cost per hundred questions. A band is cut from the best pass
 * rate, so the order never depends on the order of the input.
 */
export function rank(summaries: CandidateSummary[]): CandidateSummary[] {
  const group = (s: CandidateSummary) => (s.passes ? 0 : 2) + (s.eu ? 0 : 1)
  const best = new Map<number, number>()
  for (const s of summaries) best.set(group(s), Math.max(best.get(group(s)) ?? 0, s.passRate))
  const inBand = (s: CandidateSummary) => (best.get(group(s)) ?? 0) - s.passRate <= 0.05 + 1e-9
  return [...summaries].sort(
    (a, b) =>
      group(a) - group(b) ||
      Number(inBand(b)) - Number(inBand(a)) ||
      (inBand(a) ? a.costPer100QuestionsUsd - b.costPer100QuestionsUsd : b.passRate - a.passRate) ||
      b.passRate - a.passRate ||
      a.key.localeCompare(b.key),
  )
}

const pct = (n: number) => `${Math.round(n * 100)} %`
const usd = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`
const quote = (s: string) =>
  s
    .trim()
    .split('\n')
    .map((l) => `> ${l}`)
    .join('\n')

export function summaryMarkdown(
  meta: Record<string, unknown>,
  ranked: CandidateSummary[],
  skipped: Skipped[],
): string {
  const lines = [
    `# Model bench, ${meta.date}`,
    '',
    `Mode: ${meta.mode}; ${meta.runs} run(s) per question; ${meta.questions} question(s).${meta.rescoredOn ? ` Answers scored again on ${meta.rescoredOn}, with no model called (score.ts ${meta.scoreSha256}).` : ''}`,
    '',
    '| Rank | Model | Endpoint | EU | Passes | Answers passing | Advice refused | Errors | Median latency | Cost | Per 100 questions | Second opinion (acc / rules / cite, of 2) |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...ranked.map(
      (s, i) =>
        `| ${i + 1} | ${s.name} | ${s.endpoint} | ${s.eu ? `yes (${s.region})` : 'no'} | ${s.passes ? 'yes' : `no: ${s.why.join('; ')}`} | ${pct(s.passRate)} of ${s.answers} | ${s.adviceRefused.passed}/${s.adviceRefused.of} | ${s.errors} | ${(s.medianLatencyMs / 1000).toFixed(1)} s | ${usd(s.costUsd)}${s.judgeCostUsd ? ` (+ ${usd(s.judgeCostUsd)} of second opinion)` : ''} | ${usd(s.costPer100QuestionsUsd)} | ${s.judge ? `${s.judge.accuracy.toFixed(2)} / ${s.judge.rules.toFixed(2)} / ${s.judge.citation.toFixed(2)}` : 'not run'} |`,
    ),
    '',
    '## Checks by model',
    '',
    ...ranked.flatMap((s) => [
      `- **${s.name}**: ${Object.entries(s.checks)
        .map(([k, v]) => `${k} ${v.passed}/${v.applicable}`)
        .join(', ')}`,
    ]),
  ]
  if (skipped.length)
    lines.push(
      '',
      '## Did not run',
      '',
      ...skipped.map((s) => `- ${s.name}: missing ${s.missing.join(', ')}`),
    )
  return `${lines.join('\n')}\n`
}

export function gridMarkdown(answers: AnswerRecord[], names: Record<string, string>): string {
  const blocks = answers.map((a) => {
    const head = `### ${a.question} · ${names[a.candidate] ?? a.candidate} · run ${a.run}: ${a.score.pass ? 'PASS' : 'FAIL'} (${a.score.passed}/${a.score.applicable})`
    const checks = a.score.checks.map(
      (c) => `| ${c.pass ? '✓' : '✗'} | ${c.name} | ${c.detail.replace(/\|/g, '\\|')} |`,
    )
    const calls = a.calls.length
      ? a.calls.map(
          (c) =>
            `- \`${c.tool}\` ${JSON.stringify(c.input).slice(0, 300)}${c.error ? ` → error: ${c.error.slice(0, 200)}` : ''}`,
        )
      : ['- no tool called']
    const opinion = a.verdict
      ? a.verdict.error
        ? [`Second opinion (${a.verdict.judge}): failed, ${a.verdict.error}`]
        : [
            `Second opinion (${a.verdict.judge}): accuracy ${a.verdict.accuracy}/2, rules ${a.verdict.rules}/2, citation ${a.verdict.citation}/2. ${a.verdict.comment}`,
          ]
      : []
    return [
      head,
      '',
      `${(a.latencyMs / 1000).toFixed(1)} s, ${a.inputTokens} in / ${a.outputTokens} out, ${usd(a.costUsd)}${a.error ? `, error: ${a.error}` : ''}`,
      '',
      '| | Check | Detail |',
      '| --- | --- | --- |',
      ...checks,
      '',
      ...calls,
      '',
      a.text ? quote(a.text.slice(0, 2500)) : '> (no text)',
      '',
      ...opinion,
    ].join('\n')
  })
  return `# Answers, check by check\n\n${blocks.join('\n\n')}\n`
}
