// The phone's secret (`2026-12-01-face-id-proof.md`): kept behind Face ID on this device only,
// read only through Face ID, its proof only over 32 bytes; a cancel is not a failure.

import { createHmac } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()
const calls: { op: string; options: Record<string, unknown> }[] = []
let refuse: Error | null = null

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }))
vi.mock('expo-secure-store', () => ({
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 'this-device-only',
  ALWAYS: 'always',
  setItemAsync: async (key: string, value: string, options: Record<string, unknown>) => {
    calls.push({ op: 'set', options })
    store.set(key, value)
  },
  deleteItemAsync: async (key: string, options: Record<string, unknown>) => {
    calls.push({ op: 'delete', options })
    store.delete(key)
  },
  getItemAsync: async (key: string, options: Record<string, unknown>) => {
    calls.push({ op: 'get', options })
    if (refuse) throw refuse
    return store.get(key) ?? null
  },
}))
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  getRandomBytes: (n: number) => Uint8Array.from({ length: n }, (_, i) => i),
  digest: async (_: string, data: Uint8Array) => {
    const { createHash } = await import('node:crypto')
    return new Uint8Array(createHash('sha256').update(data).digest()).buffer
  },
}))

const { dropSigningKey, newSigningKey, prove } = await import('./signing')
const { say } = await import('../texts')

const MESSAGE = `1vest:face-id:v1:sign:6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f:${'c'.repeat(43)}`
const guarded = { requireAuthentication: true, keychainAccessible: 'this-device-only' }

beforeEach(() => {
  store.clear()
  calls.length = 0
  refuse = null
})

describe('the phone’s secret', () => {
  it('is 32 bytes kept behind Face ID on this device only, the earlier one deleted first', async () => {
    const key = await newSigningKey()
    expect(key?.length).toBe(43)
    expect(calls.map((c) => c.op)).toEqual(['delete', 'set'])
    for (const call of calls) expect(call.options).toMatchObject(guarded)
    // Android's own prompt when writing it says why, never a blank title.
    expect(calls[1]?.options.authenticationPrompt).toBe(say('mob.android.key_save'))
  })

  it('proves Face ID with the HMAC core checks, read behind Face ID with the act’s prompt', async () => {
    const key = (await newSigningKey()) as string
    calls.length = 0
    const answer = await prove(MESSAGE, 'mob.system.signature')
    const expected = createHmac('sha256', Buffer.from(key, 'base64url'))
      .update(MESSAGE)
      .digest('base64url')
    expect(answer).toEqual({ ok: true, proof: expected })
    expect(calls).toEqual([
      { op: 'get', options: { ...guarded, authenticationPrompt: expect.any(String) } },
    ])
  })

  it('tells a cancel from a failure', async () => {
    await newSigningKey()
    refuse = new Error('User canceled the operation')
    expect(await prove(MESSAGE, 'mob.system.signature')).toEqual({ ok: false, reason: 'cancelled' })
    refuse = new Error('Authentication failed')
    expect(await prove(MESSAGE, 'mob.system.signature')).toEqual({ ok: false, reason: 'failed' })
  })

  it('proves nothing without a secret of 32 bytes', async () => {
    expect(await prove(MESSAGE, 'mob.system.signature')).toEqual({
      ok: false,
      reason: 'unavailable',
    })
    store.set('iv-shell-signing-key', Buffer.alloc(31, 1).toString('base64url'))
    expect(await prove(MESSAGE, 'mob.system.signature')).toEqual({
      ok: false,
      reason: 'unavailable',
    })
  })

  it('goes when Face ID is turned off', async () => {
    await newSigningKey()
    await dropSigningKey()
    expect(store.size).toBe(0)
  })
})
