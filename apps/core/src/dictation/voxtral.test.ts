import { describe, expect, it, vi } from 'vitest'

// What the route asks of the AI SDK: no telemetry, one retry, a bounded time (dictation ADR).
const seen: Record<string, unknown>[] = []
vi.mock('ai', () => ({
  transcribe: async (options: Record<string, unknown>) => {
    seen.push(options)
    return { text: ' Bonjour ' }
  },
}))

const { transcribePhrase } = await import('./voxtral')

describe('the call to the provider', () => {
  it('records nothing through the AI SDK, retries once, and is bounded in time', async () => {
    const result = await transcribePhrase(new Uint8Array(4), { apiKey: 'k'.repeat(32) })
    expect(result).toEqual({ ok: true, text: 'Bonjour' })
    const [options] = seen
    expect(options?.telemetry).toEqual({
      isEnabled: false,
      recordInputs: false,
      recordOutputs: false,
    })
    expect(options?.maxRetries).toBe(1)
    expect(options?.abortSignal instanceof AbortSignal).toBe(true)
  })
})
