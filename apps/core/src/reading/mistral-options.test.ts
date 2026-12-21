import { describe, expect, it, vi } from 'vitest'

// What the reading asks of the AI SDK: no telemetry, one retry, a bounded time, a bounded scan
// (paper-form ADR, as the dictation's).
const seen: Record<string, unknown>[] = []
vi.mock('ai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('ai')>()),
  generateText: async (options: Record<string, unknown>) => {
    seen.push(options)
    return { output: { holder: null, iban: null, signed: null, signedOn: null } }
  },
}))

const { mistralPaperEngine } = await import('./mistral')

describe('the call to the provider', () => {
  it('records nothing through the AI SDK, retries once, and is bounded in time and pages', async () => {
    const engine = mistralPaperEngine({ apiKey: 'k'.repeat(32) })
    await engine.mandate({ bytes: Buffer.from('%PDF-1.7\n'), mimeType: 'application/pdf' })
    const [options] = seen
    expect(options?.telemetry).toEqual({
      isEnabled: false,
      recordInputs: false,
      recordOutputs: false,
    })
    expect(options?.maxRetries).toBe(1)
    expect(options?.abortSignal instanceof AbortSignal).toBe(true)
    expect(options?.providerOptions).toEqual({ mistral: { documentPageLimit: 8 } })
  })
})
