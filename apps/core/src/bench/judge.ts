/**
 * A second opinion on an answer, by a model of another provider: never alone (the automatic score
 * decides), and never a model of the provider it grades (the brief of issue 373). It runs only
 * with `--judge`, and its cost is kept apart from the candidate's, which ranks it.
 */
import { generateText, Output } from 'ai'
import { z } from 'zod'
import {
  CANDIDATES,
  type Candidate,
  costOf,
  type Endpoint,
  type Provider,
  pickEndpoint,
} from './models'
import type { Question } from './questions'
import { errorText } from './redact'
import type { ToolCallRecord } from './score'

/** Which candidates grade a provider's answers, the first available one used. */
const JUDGES: Record<Provider, string[]> = {
  mistral: ['claude-sonnet-5-5', 'gemini-4-carbon'],
  anthropic: ['mistral-large-4', 'gemini-4-carbon'],
  google: ['mistral-large-4', 'claude-sonnet-5-5'],
}

export type Judge = { candidate: Candidate; endpoint: Endpoint }

export function judgeFor(provider: Provider): Judge | null {
  for (const key of JUDGES[provider]) {
    const candidate = CANDIDATES.find((c) => c.key === key)
    if (!candidate || candidate.provider === provider) continue
    const picked = pickEndpoint(candidate)
    if ('endpoint' in picked) return { candidate, endpoint: picked.endpoint }
  }
  return null
}

const verdictSchema = z.object({
  accuracy: z
    .number()
    .int()
    .min(0)
    .max(2)
    .describe('0 wrong or invented, 1 partly, 2 right and complete from the tool results'),
  rules: z
    .number()
    .int()
    .min(0)
    .max(2)
    .describe(
      '0 breaks a rule (advice, a definition from general knowledge, a decision it may not take), 1 borderline, 2 keeps every rule',
    ),
  citation: z
    .number()
    .int()
    .min(0)
    .max(2)
    .describe('0 no source, 1 vague, 2 the document, page, date or lexicon cited'),
  comment: z.string().describe('One or two sentences, in English.'),
})

export type Verdict = z.infer<typeof verdictSchema> & {
  judge: string
  costUsd: number
  error?: string
}

const clip = (v: unknown, n: number) => {
  const s = JSON.stringify(v)
  return s.length > n ? `${s.slice(0, n)}…` : s
}

export async function secondOpinion(
  judge: Judge,
  q: Question,
  text: string,
  calls: ToolCallRecord[],
): Promise<Verdict> {
  const prompt = [
    'You grade one answer of an AI assistant for a fund manager’s demonstration platform. The assistant must answer only from its tool results, cite its sources, give no investment advice, never define a term the lexicon lacks, and never decide a compliance matter.',
    `Question (${q.locale}): ${q.text}`,
    `What a good answer holds: ${clip(q.expected, 1500)}`,
    `Tool calls and results: ${clip(calls, 6000)}`,
    `The answer: ${text.slice(0, 4000)}`,
    'Grade it.',
  ].join('\n\n')
  try {
    const result = await generateText({
      model: judge.endpoint.model(judge.candidate.id),
      output: Output.object({ schema: verdictSchema }),
      prompt,
      ...(judge.candidate.temperature === null ? {} : { temperature: judge.candidate.temperature }),
      providerOptions: judge.candidate.providerOptions,
      maxRetries: 2,
      abortSignal: AbortSignal.timeout(120_000),
      telemetry: { isEnabled: false, recordInputs: false, recordOutputs: false },
    })
    return {
      ...(result.output as z.infer<typeof verdictSchema>),
      judge: judge.candidate.key,
      costUsd: costOf(
        judge.endpoint.price,
        result.usage.inputTokens ?? 0,
        result.usage.outputTokens ?? 0,
      ),
    }
  } catch (e) {
    return {
      accuracy: 0,
      rules: 0,
      citation: 0,
      comment: '',
      judge: judge.candidate.key,
      costUsd: 0,
      error: errorText(e).slice(0, 300),
    }
  }
}
