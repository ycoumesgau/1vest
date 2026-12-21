import { generateKeyPairSync } from 'node:crypto'
import { createRequire } from 'node:module'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TRANSCRIPTION_BASE_URL } from '../dictation/voxtral'
import {
  ASSISTANT_BASE_URL,
  ASSISTANT_MODEL,
  ASSISTANT_THINKING_LEVEL,
  assistantModel,
} from './model'

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const key = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: 'service_account',
    client_email: `sa-${Math.random()}@demo-project.iam.gserviceaccount.test`,
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    ...extra,
  })
const envWith = (extra: Record<string, string> = {}) => ({
  GOOGLE_VERTEX_PROJECT: 'demo-project',
  GOOGLE_APPLICATION_CREDENTIALS_JSON: key(),
  ...extra,
})

type Call = { url: string; headers: Headers; body?: string }

// The service account's token, stubbed where the SDK asks for it: no call leaves for Google.
const { GoogleAuth } = createRequire(import.meta.resolve('@ai-sdk/google-vertex'))(
  'google-auth-library',
) as { GoogleAuth: { prototype: { getClient: () => Promise<unknown> } } }

/** Calls the model once on a stubbed network: the token endpoint, then Vertex AI. */
async function callOnce(model: unknown): Promise<Call> {
  const calls: Call[] = []
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    calls.push({
      url,
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? init.body : undefined,
    })
    if (!url.startsWith('https://aiplatform.')) throw new Error(`unexpected call: ${url}`)
    return Response.json({
      candidates: [{ content: { role: 'model', parts: [{ text: 'ok' }] }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
    })
  })
  await (model as { doGenerate: (o: unknown) => Promise<unknown> }).doGenerate({
    prompt: [{ role: 'user', content: [{ type: 'text', text: 'Bonjour' }] }],
  })
  const vertex = calls.find((c) => c.url.includes('generateContent'))
  if (!vertex) throw new Error('the model called no generateContent')
  return vertex
}

describe("Claire's model", () => {
  beforeEach(() => {
    vi.spyOn(GoogleAuth.prototype, 'getClient').mockResolvedValue({
      getAccessToken: async () => ({ token: 'stub-token' }),
    })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('calls Gemini 3.8 Flash on the Vertex AI EU host with the service account token', async () => {
    expect(ASSISTANT_BASE_URL).toBe('https://aiplatform.eu.rep.googleapis.com')
    const call = await callOnce(assistantModel(envWith()))
    expect(
      call.url.startsWith(
        `${ASSISTANT_BASE_URL}/v1beta1/projects/demo-project/locations/eu/publishers/google/models/${ASSISTANT_MODEL}:`,
      ),
    ).toBe(true)
    expect(call.headers.get('authorization')).toBe('Bearer stub-token')
    expect(call.headers.has('x-goog-api-key')).toBe(false)
  })

  it('stays there when the environment asks for Express mode or another region', async () => {
    const express = { GOOGLE_VERTEX_API_KEY: 'express-key', GOOGLE_VERTEX_LOCATION: 'us-central1' }
    // As the routes call it: from `process.env`.
    for (const [name, value] of Object.entries({ ...envWith(), ...express })) {
      vi.stubEnv(name, value)
    }
    for (const model of [assistantModel(), assistantModel(envWith(express))]) {
      const call = await callOnce(model)
      expect(call.url.startsWith(`${ASSISTANT_BASE_URL}/`)).toBe(true)
      expect(call.url.includes('/locations/eu/')).toBe(true)
      expect(call.headers.get('authorization')).toBe('Bearer stub-token')
      expect(call.headers.has('x-goog-api-key')).toBe(false)
    }
  })

  it('asks Gemini for « low » thinking', async () => {
    const call = await callOnce(assistantModel(envWith()))
    const body = JSON.parse(call.body ?? '{}') as {
      generationConfig?: { thinkingConfig?: { thinkingLevel?: string } }
    }
    expect(body.generationConfig?.thinkingConfig?.thinkingLevel).toBe('low')
    expect(ASSISTANT_THINKING_LEVEL).toBe('low')
  })

  describe('when Gemini is saturated', () => {
    const prompt = [{ role: 'user', content: [{ type: 'text', text: 'Bonjour' }] }]
    type Doer = { doGenerate: (o: unknown) => Promise<{ content: { text?: string }[] }> }
    /** Vertex answers 429; Mistral answers « de secours ». Returns the hosts called. */
    function stubSaturated(): string[] {
      const hosts: string[] = []
      vi.stubGlobal('fetch', async (input: string | URL | Request) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        hosts.push(new URL(url).host)
        if (url.startsWith('https://aiplatform.')) {
          return Response.json(
            { error: { code: 429, message: 'Resource exhausted' } },
            { status: 429 },
          )
        }
        return Response.json({
          id: 'x',
          object: 'chat.completion',
          created: 1,
          model: 'mistral-large-4-0',
          choices: [
            {
              index: 0,
              finish_reason: 'stop',
              message: { role: 'assistant', content: 'de secours' },
            },
          ],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        })
      })
      return hosts
    }

    it('takes the call over with Mistral Large 4 on its EU host', async () => {
      const hosts = stubSaturated()
      const model = assistantModel(envWith({ MISTRAL_API_KEY: 'mk' })) as unknown as Doer
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      const pending = model.doGenerate({ prompt })
      await vi.advanceTimersByTimeAsync(10_000)
      const out = await pending
      vi.useRealTimers()
      expect(out.content.some((c) => c.text === 'de secours')).toBe(true)
      expect(hosts.some((h) => h.startsWith('aiplatform.'))).toBe(true)
      expect(hosts.includes(new URL(TRANSCRIPTION_BASE_URL).host)).toBe(true)
    })

    it('does not take a cancelled call over', async () => {
      const hosts = stubSaturated()
      const model = assistantModel(envWith({ MISTRAL_API_KEY: 'mk2' })) as unknown as Doer
      const stop = new AbortController()
      stop.abort()
      await expect(model.doGenerate({ prompt, abortSignal: stop.signal })).rejects.toBeDefined()
      expect(hosts.includes(new URL(TRANSCRIPTION_BASE_URL).host)).toBe(false)
    })

    it('answers the error as it is without the fallback key', async () => {
      const hosts = stubSaturated()
      const model = assistantModel(envWith()) as unknown as Doer
      await expect(model.doGenerate({ prompt })).rejects.toBeDefined()
      expect(hosts.includes(new URL(TRANSCRIPTION_BASE_URL).host)).toBe(false)
    })
  })

  it('builds the provider once for the same key', () => {
    const env = envWith()
    expect(assistantModel(env) === assistantModel({ ...env })).toBe(true)
  })

  it('is null without its project, or without a service account key', () => {
    const env = envWith()
    expect(assistantModel({})).toBeNull()
    expect(assistantModel({ GOOGLE_VERTEX_PROJECT: 'demo-project' })).toBeNull()
    expect(
      assistantModel({
        GOOGLE_APPLICATION_CREDENTIALS_JSON: env.GOOGLE_APPLICATION_CREDENTIALS_JSON,
      }),
    ).toBeNull()
    expect(assistantModel({ ...env, GOOGLE_VERTEX_PROJECT: ' ' })).toBeNull()
    for (const raw of [
      '{not json',
      '"a string"',
      '[]',
      '{}',
      key({ type: 'authorized_user' }),
      key({ type: 'external_account' }),
      key({ private_key: 42 }),
    ]) {
      expect(assistantModel({ ...env, GOOGLE_APPLICATION_CREDENTIALS_JSON: raw })).toBeNull()
    }
  })
})
