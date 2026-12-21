import { describe, expect, it } from 'vitest'
import { tooMany, wrongStatus } from '../domain/outcome'
import { answer } from './domain'

describe('the answer of a refusal (domain API ADR, "Answers")', () => {
  it('tells a limit in the hour from a daily cap', async () => {
    const limited = answer(tooMany())
    expect([limited.status, await limited.json()]).toEqual([429, { error: 'too_many_requests' }])
    const capped = answer({ ok: false, status: 429, error: 'daily_cap', feature: 'upload' })
    expect([capped.status, await capped.json()]).toEqual([
      429,
      { error: 'daily_cap', feature: 'upload' },
    ])
  })

  it('gives a 409 what is pending when the service names it, and nothing more otherwise', async () => {
    const plain = answer(wrongStatus('done'))
    expect([plain.status, await plain.json()]).toEqual([
      409,
      { error: 'wrong_status', status: 'done' },
    ])
    const pending = answer({
      ok: false,
      status: 409,
      error: 'wrong_status',
      current: 'contact_requested',
      request: { requestedAt: new Date('2026-11-30T14:00:00.000Z'), channel: 'phone' },
    })
    expect(await pending.json()).toEqual({
      error: 'wrong_status',
      status: 'contact_requested',
      request: { requestedAt: '2026-11-30T14:00:00.000Z', channel: 'phone' },
    })
  })
  it('names the case of a holder who may not order online (holder-case)', async () => {
    const held = answer({ ok: false, status: 409, error: 'holder_case', case: 'us_person' })
    expect([held.status, await held.json()]).toEqual([
      409,
      { error: 'holder_case', case: 'us_person' },
    ])
  })
})
