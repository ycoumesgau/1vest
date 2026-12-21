import { beforeEach, describe, expect, it, vi } from 'vitest'

// INV-68's writes: a reading, the code, the signature of the commitment (`sign_institutional`);
// the portal refuses first what it knows is not ready, and `core`'s answer comes back as it is.

const calls = vi.hoisted(() => [] as { path: string; body: unknown }[])
const answer = vi.hoisted(() => ({ status: 200, body: {} as Record<string, unknown> }))
const state = vi.hoisted(() => ({
  issued: true,
  readings: [{ readAt: '2026-12-16T09:00:00Z' }] as { readAt: string | null }[] | null,
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
vi.mock('@1vest/portal/native/server', () => ({
  faceIdConfirmation: async () => ({
    method: 'face_id',
    deviceId: 'd',
    challenge: 'c',
    proof: 'p',
  }),
}))
vi.mock('@/lib/code-issued', () => ({
  markIssued: vi.fn(),
  wasIssued: async () => state.issued,
}))
vi.mock('@/lib/core', async (load) => {
  const real = await load<typeof import('@/lib/core')>()
  return {
    ...real,
    api: { ...real.api, readings: async () => state.readings },
    write: async (path: string, body: unknown) => {
      calls.push({ path, body })
      return { status: answer.status, body: answer.body }
    },
  }
})
const { recordReading, requestCode, sign, signWithFaceId } = await import('./actions')

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
beforeEach(() => {
  calls.length = 0
  answer.status = 200
  answer.body = {}
  state.issued = true
  state.readings = [{ readAt: '2026-12-16T09:00:00Z' }]
})

describe('INV-68, the writes', () => {
  it('records a reading, its end only when read', async () => {
    expect(await recordReading(ID, 'subscription_form', 'v1', 3, false)).toEqual({ ok: true })
    expect(await recordReading(ID, 'subscription_form', 'v1', 9, true)).toEqual({ ok: true })
    expect(calls).toEqual([
      {
        path: `subscriptions/${ID}/readings`,
        body: { category: 'subscription_form', version: 'v1', page: 3 },
      },
      {
        path: `subscriptions/${ID}/readings`,
        body: { category: 'subscription_form', version: 'v1', page: 9, done: true },
      },
    ])
  })

  it('sends no reading the step does not know', async () => {
    expect((await recordReading(ID, 'prospectus', 'v1', 1, false)).ok).toBe(false)
    expect((await recordReading(ID, 'kid', 42 as unknown as string, 1, false)).ok).toBe(false)
    expect((await recordReading(ID, 'kid', 'v1', -1, false)).ok).toBe(false)
    expect(calls).toEqual([])
  })

  it('asks the code, and gives back where it went', async () => {
    answer.status = 201
    answer.body = { to: 'a•••••@exemple.fr' }
    expect(await requestCode(ID)).toEqual({ ok: true, to: 'a•••••@exemple.fr' })
    expect(calls[0]?.path).toBe(`subscriptions/${ID}/signature-code`)
  })

  it('signs the commitment for the entity with the code', async () => {
    expect(await sign(ID, '123456')).toEqual({ ok: true })
    expect(calls).toEqual([
      {
        path: `subscriptions/${ID}/actions/sign_institutional`,
        body: { method: 'email_code', code: '123456' },
      },
    ])
  })

  it('signs nothing without a code sent, a code of six digits, or every document read', async () => {
    expect((await sign(ID, '12345')).ok).toBe(false)
    expect((await sign(ID, 123456 as unknown as string)).ok).toBe(false)
    state.issued = false
    expect((await sign(ID, '123456')).ok).toBe(false)
    state.issued = true
    state.readings = [{ readAt: null }]
    expect((await sign(ID, '123456')).ok).toBe(false)
    expect((await signWithFaceId(ID, 'm', 'p')).ok).toBe(false)
    state.readings = []
    expect((await sign(ID, '123456')).ok).toBe(false)
    expect(calls).toEqual([])
  })

  it('signs with Face ID through the same action', async () => {
    expect(await signWithFaceId(ID, 'm', 'p')).toEqual({ ok: true })
    expect(calls[0]?.path).toBe(`subscriptions/${ID}/actions/sign_institutional`)
  })

  it('gives back core’s refusal as it is', async () => {
    answer.status = 400
    answer.body = { error: 'invalid', fields: { code: 'expired' } }
    expect(await sign(ID, '123456')).toEqual({
      ok: false,
      status: 400,
      error: 'invalid',
      gate: undefined,
      fields: { code: 'expired' },
    })
  })
})
