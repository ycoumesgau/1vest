import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for (lot 3's account routes): each write is recorded, and answers what the
// test set.
const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 201, body: {} }
vi.mock('@/lib/core', () => ({
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return answer
  },
}))

const { askEmailCode, confirmEmail } = await import('./actions')

beforeEach(() => {
  writes.length = 0
  answer = { status: 201, body: {} }
})

describe('INV-100 the change of e-mail address, as sent to core', () => {
  it('asks for a code at the new address, trimmed', async () => {
    answer = { status: 201, body: { to: 'c•••@exemple.org', expiresAt: '2026-11-30T19:30:00Z' } }
    expect(await askEmailCode(' c.vasseur@exemple.org ')).toEqual({ ok: true })
    expect(writes).toEqual([{ path: 'me/email-change', body: { email: 'c.vasseur@exemple.org' } }])
  })

  it('names each refusal of core: incomplete, the same, taken, a demo profile, a limit', async () => {
    const cases: [number, Record<string, unknown>, string][] = [
      [400, { error: 'invalid', fields: { email: 'invalid' } }, 'invalid'],
      [400, { error: 'invalid', fields: { email: 'same' } }, 'same'],
      [409, { error: 'wrong_status', current: 'email_taken' }, 'taken'],
      [409, { error: 'wrong_status', current: 'demo_profile' }, 'demo'],
      [429, { error: 'too_many_requests' }, 'hour'],
      [429, { error: 'daily_cap', feature: 'outside_emails' }, 'today'],
      [429, {}, 'failed'],
      [500, {}, 'failed'],
    ]
    for (const [status, body, error] of cases) {
      answer = { status, body }
      expect(await askEmailCode('c.vasseur@exemple.org')).toEqual({ ok: false, error })
    }
  })

  it('confirms with six digits only, and reads the code’s refusals', async () => {
    expect(await confirmEmail('12a456')).toEqual({ ok: false, code: 'invalid' })
    expect(writes).toEqual([])
    answer = { status: 200, body: { email: 'c.vasseur@exemple.org' } }
    expect(await confirmEmail('471903')).toEqual({ ok: true, email: 'c.vasseur@exemple.org' })
    expect(writes).toEqual([{ path: 'me/email-change/confirm', body: { code: '471903' } }])
    for (const code of ['invalid', 'attempts', 'expired']) {
      answer = { status: 400, body: { error: 'invalid', fields: { code } } }
      expect(await confirmEmail('471903')).toEqual({ ok: false, code })
    }
    answer = { status: 409, body: { error: 'wrong_status', current: 'email_taken' } }
    expect(await confirmEmail('471903')).toEqual({ ok: false, code: 'taken' })
    answer = { status: 500, body: {} }
    expect(await confirmEmail('471903')).toEqual({ ok: false })
  })
})
