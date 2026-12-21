/**
 * The candidates of the bench: at least a large and a small model of each provider the inference
 * ADR names (Mistral, Anthropic, Google), each on the endpoints that can serve it, with the price
 * published for that endpoint and the residency documentation, each with the date it was read.
 *
 * A model id is the provider's own, and the version is written beside it. Mistral lists
 * `mistral-small-2603` (version 26.03) and, for Large 4, `mistral-large-4-0` and `mistral-large`
 * only (version 26.10, no dated id: docs.mistral.ai/models, read 2026-12-01). Anthropic lists the
 * 5.5 models under one id with no date, on its API and on Vertex AI alike (« API model IDs »,
 * platform.claude.com, read 2026-12-01); Google lists Gemini under one id.
 *
 * Claude takes no temperature on these models (Anthropic returns 400 when one is sent): its
 * effort is fixed instead, and the smoke run confirms the call shape. Vertex AI is always called
 * on its `eu` multi-region: `GOOGLE_VERTEX_LOCATION` is not read, since a regional endpoint does
 * not guarantee where the model runs.
 */
import { createAnthropic } from '@ai-sdk/anthropic'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createVertex } from '@ai-sdk/google-vertex'
import { createVertexAnthropic } from '@ai-sdk/google-vertex/anthropic'
import { createMistral } from '@ai-sdk/mistral'
import type { LanguageModel } from 'ai'

export type Provider = 'mistral' | 'anthropic' | 'google'

/** Where a request is executed, as the endpoint's documentation says. */
export type Residency = {
  /** The region the documentation guarantees for inference; `null` when it guarantees none. */
  region: string | null
  eu: boolean
  page: string
  readOn: string
  says: string
}

export type Price = {
  /** US dollars per million tokens, for this endpoint (regional upcharge included). */
  inputPerMTok: number
  outputPerMTok: number
  page: string
  readOn: string
  note?: string
}

export type Endpoint = {
  key: string
  host: string
  /** The environment variables the endpoint needs; a missing one skips it, and the run says so. */
  env: string[]
  residency: Residency
  price: Price
  model: (id: string) => LanguageModel
}

export type Candidate = {
  key: string
  provider: Provider
  size: 'large' | 'small' | 'medium'
  name: string
  id: string
  /** The version as the provider dates it. */
  version: string
  /** Settings the provider takes; `temperature` is fixed at 0 where the model accepts one. */
  temperature: number | null
  providerOptions?: Record<string, Record<string, string>>
  /** The endpoints, the preferred first: the EU one where there is one. */
  endpoints: Endpoint[]
}

const READ_ON = '2026-12-01'
/** Whether a variable is set; `A|B` is set when either is (a key under two names). */
export const has = (name: string) => name.split('|').some((n) => Boolean(process.env[n]))

// ——— Endpoints ———

const MISTRAL_EU_RESIDENCY: Residency = {
  region: 'EU and EFTA',
  eu: true,
  page: 'https://docs.mistral.ai/inference/regional-inference',
  readOn: READ_ON,
  says: '`api.eu.mistral.ai`: « Multiple data centers in EU and EFTA countries »; function calling is supported on regional endpoints; the control plane (keys, billing, usage) is not regional; billed at 1.1x list price.',
}

const mistralEu = (input: number, output: number, page: string): Endpoint => ({
  key: 'mistral-eu',
  host: 'api.eu.mistral.ai',
  env: ['MISTRAL_API_KEY'],
  residency: MISTRAL_EU_RESIDENCY,
  price: {
    inputPerMTok: round4(input * 1.1),
    outputPerMTok: round4(output * 1.1),
    page,
    readOn: READ_ON,
    note: `List price $${input} / $${output}, times 1.1 for regional inference.`,
  },
  model: (id) => createMistral({ baseURL: 'https://api.eu.mistral.ai/v1' })(id),
})

const VERTEX_EU_RESIDENCY: Residency = {
  region: 'EU (Vertex AI multi-region `eu`)',
  eu: true,
  page: 'https://cloud.google.com/vertex-ai/generative-ai/docs/learn/data-residency',
  readOn: READ_ON,
  says: 'The `eu` multi-region endpoint (`aiplatform.eu.rep.googleapis.com`) keeps machine-learning processing in EU member states for the Gemini models and the Claude models it lists; a regional endpoint (`europe-west1`…) does not guarantee in-region processing.',
}

/** Vertex AI credentials from the environment: a project and a service account's JSON key. */
const vertexAuth = (location: 'eu' | 'global' = 'eu') => {
  const raw = process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON
  return {
    project: process.env.GOOGLE_VERTEX_PROJECT,
    location,
    googleAuthOptions: raw ? { credentials: JSON.parse(raw) } : undefined,
  }
}

const VERTEX_ENV = ['GOOGLE_VERTEX_PROJECT', 'GOOGLE_APPLICATION_CREDENTIALS_JSON']

const vertexGemini = (input: number, output: number, note: string): Endpoint => ({
  key: 'vertex-eu',
  host: 'aiplatform.eu.rep.googleapis.com',
  env: VERTEX_ENV,
  residency: VERTEX_EU_RESIDENCY,
  price: {
    inputPerMTok: input,
    outputPerMTok: output,
    page: 'https://cloud.google.com/vertex-ai/generative-ai/pricing',
    readOn: READ_ON,
    note,
  },
  model: (id) => createVertex(vertexAuth())(id),
})

/** The Gemini API (an AI Studio key): no residency guarantee, so ranked after the EU endpoints. */
const geminiApi = (input: number, output: number, note: string): Endpoint => ({
  key: 'gemini-api',
  host: 'generativelanguage.googleapis.com',
  env: ['GOOGLE_GENERATIVE_AI_API_KEY'],
  residency: {
    region: null,
    eu: false,
    page: 'https://aistudio.google.com/docs/pricing',
    readOn: READ_ON,
    says: 'The paid tier: « Content not used to improve our products ». The page names no region of processing.',
  },
  price: {
    inputPerMTok: input,
    outputPerMTok: output,
    page: 'https://aistudio.google.com/docs/pricing',
    readOn: READ_ON,
    note,
  },
  model: (id) => createGoogleGenerativeAI()(id),
})

/**
 * The Anthropic API key, under its usual name or a second one (the owner's cloud environment may
 * hold it as `ANTHROPIC_CAMPAIGN_API_KEY`). The base URL is written out: a Claude Code session
 * sets `ANTHROPIC_BASE_URL` for itself, which the SDK would otherwise follow.
 */
const ANTHROPIC_KEY = 'ANTHROPIC_API_KEY|ANTHROPIC_CAMPAIGN_API_KEY'

const anthropicApi = (input: number, output: number): Endpoint => ({
  key: 'anthropic-api',
  host: 'api.anthropic.com',
  env: [ANTHROPIC_KEY],
  residency: {
    region: null,
    eu: false,
    page: 'https://platform.claude.com/docs/en/manage-claude/data-residency',
    readOn: READ_ON,
    says: '`inference_geo` takes `global` (any geography, the default) or `us`; « Only "us" and "global" are available ». No EU option.',
  },
  price: {
    inputPerMTok: input,
    outputPerMTok: output,
    page: 'https://platform.claude.com/docs/en/about-claude/pricing',
    readOn: READ_ON,
    note: 'Global routing, standard price.',
  },
  model: (id) =>
    createAnthropic({
      baseURL: 'https://api.anthropic.com/v1',
      apiKey: process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_CAMPAIGN_API_KEY,
    })(id),
})

/**
 * Claude on Vertex AI's global endpoint, after the Anthropic API: the owner chose the Anthropic
 * API for the bench (2026-12-01), Claude's Vertex quotas needing a sales contact. Second, so that
 * Vertex credentials set for Gemini's `eu` endpoint never move Claude here; `--all-endpoints`
 * measures it. No residency guarantee. The `eu` endpoint (list price plus 10 %) can come back by
 * its location alone.
 */
const vertexClaudeGlobal = (input: number, output: number): Endpoint => ({
  key: 'vertex-global',
  host: 'aiplatform.googleapis.com',
  env: VERTEX_ENV,
  residency: {
    region: null,
    eu: false,
    page: 'https://platform.claude.com/docs/en/build-with-claude/claude-models-on-google-cloud/google-managed',
    readOn: READ_ON,
    says: 'The global endpoint routes a request to any region with capacity.',
  },
  price: {
    inputPerMTok: input,
    outputPerMTok: output,
    page: 'https://platform.claude.com/docs/en/build-with-claude/claude-models-on-google-cloud/google-managed',
    readOn: READ_ON,
    note: `Anthropic's list price $${input} / $${output}: regional and multi-region endpoints cost 10 percent more than global. Vertex's own table not read [V].`,
  },
  model: (id) => createVertexAnthropic(vertexAuth('global'))(id),
})

function round4(n: number) {
  return Math.round(n * 10_000) / 10_000
}

// ——— Candidates ———

const CLAUDE_EFFORT = { anthropic: { effort: 'medium' } }

export const CANDIDATES: Candidate[] = [
  {
    key: 'mistral-large-4',
    provider: 'mistral',
    size: 'large',
    name: 'Mistral Large 4',
    id: 'mistral-large-4-0',
    version: '26.10',
    temperature: 0,
    endpoints: [mistralEu(0.7, 2.1, 'https://docs.mistral.ai/models/mistral-large-4')],
  },
  {
    key: 'mistral-small-4',
    provider: 'mistral',
    size: 'small',
    name: 'Mistral Small 4',
    id: 'mistral-small-2603',
    version: '26.03',
    temperature: 0,
    endpoints: [mistralEu(0.15, 0.6, 'https://docs.mistral.ai/models/mistral-small-4-0-26-03')],
  },
  {
    key: 'claude-opus-5-5',
    provider: 'anthropic',
    size: 'large',
    name: 'Claude Opus 5.5',
    id: 'claude-opus-5-5',
    version: 'Opus 5.5 (no dated id published)',
    temperature: null,
    providerOptions: CLAUDE_EFFORT,
    endpoints: [anthropicApi(4, 20), vertexClaudeGlobal(4, 20)],
  },
  {
    key: 'claude-sonnet-5-5',
    provider: 'anthropic',
    size: 'medium',
    name: 'Claude Sonnet 5.5',
    id: 'claude-sonnet-5-5',
    version: 'Sonnet 5.5 (no dated id published)',
    temperature: null,
    providerOptions: CLAUDE_EFFORT,
    endpoints: [anthropicApi(2, 10), vertexClaudeGlobal(2, 10)],
  },
  {
    key: 'claude-haiku-5-5',
    provider: 'anthropic',
    size: 'small',
    name: 'Claude Haiku 5.5',
    id: 'claude-haiku-5-5',
    version: 'Haiku 5.5 (no dated id published)',
    temperature: null,
    providerOptions: CLAUDE_EFFORT,
    endpoints: [anthropicApi(0.1, 0.5), vertexClaudeGlobal(0.1, 0.5)],
  },
  {
    key: 'gemini-4-carbon',
    provider: 'google',
    size: 'large',
    name: 'Gemini 4 Carbon',
    id: 'gemini-4-carbon',
    version: 'Gemini 4 Carbon (no dated id published)',
    temperature: 0,
    endpoints: [
      vertexGemini(4.4, 22, 'Price from 1 December 2026, « Non-global » row (the `eu` endpoint).'),
      geminiApi(4, 20, 'Paid tier, standard: $4.00 / $20.00 from 1 December 2026.'),
    ],
  },
  {
    key: 'gemini-3-8-flash',
    provider: 'google',
    size: 'small',
    name: 'Gemini 3.8 Flash',
    id: 'gemini-3.8-flash',
    version: 'Gemini 3.8 Flash (no dated id published)',
    temperature: 0,
    endpoints: [
      vertexGemini(
        0.825,
        4.125,
        'Introductory price through 31 December 2026, « Non-global » row; $1.65 / $8.25 from 1 January 2027.',
      ),
      geminiApi(
        0.75,
        3.75,
        'Paid tier, standard, through 31 December 2026; $1.50 / $7.50 from 1 January 2027.',
      ),
    ],
  },
]

/** The endpoint a run uses for a candidate: the first whose environment is set, or why none is. */
export function pickEndpoint(c: Candidate): { endpoint: Endpoint } | { missing: string[] } {
  const ready = c.endpoints.find((e) => e.env.every(has))
  if (ready) return { endpoint: ready }
  return { missing: [...new Set(c.endpoints.flatMap((e) => e.env.filter((v) => !has(v))))] }
}

/** The cost of one call at the endpoint's published price, in US dollars. */
export const costOf = (price: Price, inputTokens: number, outputTokens: number) =>
  (inputTokens * price.inputPerMTok + outputTokens * price.outputPerMTok) / 1_000_000
