// Face ID on the investor portal's server (MOB-04, #391, #393): the phone relayed to `core`, a
// challenge asked for one act only, and the confirmation built from that act's challenge only.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const callCore = vi.fn()
vi.mock('../core', () => ({ callCore: (...a: unknown[]) => callCore(...a) }))
let token: string | null = 't'
vi.mock('../session', () => ({
  caller: async () => ({ token, userAgent: 'ua' }),
  SESSION_COOKIE: 'iv_session',
  cookieOptions: (maxAge: number) => ({ maxAge }),
}))
const jar = new Map<string, string>()
const options: unknown[] = []
let userAgent: string | null = null
vi.mock('next/headers', () => ({
  headers: async () => ({ get: (name: string) => (name === 'user-agent' ? userAgent : null) }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string, o?: unknown) => {
      options.push(o)
      jar.set(name, value)
    },
    delete: (name: string) => jar.delete(name),
  }),
}))

const { biometricOnServer, challengeFor, faceIdConfirmation, registerDevice, signingDevice } =
  await import('./face-id-server')

const DEVICE = '0b9c6a7e-1d2f-4e3a-9b8c-7d6e5f4a3b2c'
const ORDER = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const NONCE = 'c'.repeat(43)
const MESSAGE = `1vest:face-id:v1:sign:${ORDER}:${NONCE}`
const PROOF = 'p'.repeat(43)
const KEY = 'k'.repeat(43)
const phone = {
  type: 'device',
  version: '0.1.0',
  platform: 'ios',
  label: 'iPhone 15',
  faceId: 'on',
  notifications: 'on',
  pushToken: 'ExponentPushToken[abc]',
}

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
let me: unknown
let challenge: { status: number; body: unknown }
const writes = () =>
  callCore.mock.calls
    .filter(([, o]) => (o as { method: string }).method === 'POST')
    .map(([path, o]) => [path, (o as { body: unknown }).body])

beforeEach(() => {
  callCore.mockReset()
  jar.clear()
  options.length = 0
  token = 't'
  me = { deviceId: DEVICE, deviceSigning: true }
  challenge = { status: 201, body: { message: MESSAGE } }
  callCore.mockImplementation(async (path: string) => {
    if (path === 'investor/me') return reply(me === null ? 401 : 200, me ?? {})
    if (path.endsWith('/challenges')) return reply(challenge.status, challenge.body)
    return reply(201, { id: DEVICE })
  })
})

describe('the phone, registered with core', () => {
  it('sends what the shell said, its secret once, with the session', async () => {
    expect(await registerDevice({ ...phone, signingKey: KEY })).toEqual({ ok: true })
    await registerDevice({ ...phone, faceId: 'unavailable', notifications: 'off', pushToken: null })
    expect(writes()).toEqual([
      [
        'investor/me/devices',
        {
          platform: 'ios',
          label: 'iPhone 15',
          pushToken: 'ExponentPushToken[abc]',
          biometrics: true,
          signingKey: KEY,
        },
      ],
      [
        'investor/me/devices',
        { platform: 'ios', label: 'iPhone 15', pushToken: null, biometrics: false },
      ],
    ])
    expect(callCore.mock.calls[0]?.[1]).toMatchObject({ token: 't', userAgent: 'ua' })
  })

  it('sends a state once per session, a new session again, a secret always', async () => {
    await registerDevice(phone)
    await registerDevice(phone)
    expect(writes().length).toBe(1)
    // The same phone, another session (signed out and in, or another profile): its own device.
    token = 'other'
    await registerDevice(phone)
    expect(writes().length).toBe(2)
    await registerDevice({ ...phone, signingKey: KEY })
    expect(writes().length).toBe(3)
    // The mark holds neither the token nor the state.
    const mark = [...jar.values()].join()
    expect([mark.includes('other'), mark.includes('iPhone')]).toEqual([false, false])
    // Out of the page's reach, sent over https only, never to another site.
    expect(options[0]).toEqual({ httpOnly: true, sameSite: 'strict', secure: true, path: '/' })
  })

  it('keeps the session’s cookie as long as core keeps the app’s session (#441)', async () => {
    await registerDevice(phone)
    expect(jar.has('iv_session')).toBe(false)
    const ends = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString()
    callCore.mockImplementation(async () => reply(201, { id: DEVICE, sessionExpiresAt: ends }))
    token = 'app'
    await registerDevice(phone)
    expect(jar.get('iv_session')).toBe('app')
    const maxAge = (options.find((o) => (o as { maxAge?: number }).maxAge) as { maxAge: number })
      .maxAge
    expect(maxAge > 29 * 24 * 3600 && maxAge <= 30 * 24 * 3600).toBe(true)
  })

  it('sends again a state core refused, and nothing without a session', async () => {
    callCore.mockImplementation(async () => reply(500, {}))
    expect(await registerDevice(phone)).toEqual({ ok: false })
    expect(await registerDevice(phone)).toEqual({ ok: false })
    expect(writes().length).toBe(2)
    callCore.mockReset()
    token = null
    expect(await registerDevice(phone)).toEqual({ ok: false })
    expect(callCore).not.toHaveBeenCalled()
  })

  it('relays an Android phone as Android', async () => {
    await registerDevice({ ...phone, platform: 'android', label: 'Pixel 9' })
    expect(writes()[0]?.[1]).toMatchObject({ platform: 'android', label: 'Pixel 9' })
  })

  it('sends nothing the grammar refuses', async () => {
    for (const wrong of [
      { ...phone, faceId: 'off', signingKey: KEY },
      { ...phone, platform: 'windows' },
      { ...phone, type: 'scan.cancelled' },
      null,
    ])
      expect(await registerDevice(wrong)).toEqual({ ok: false })
    expect(callCore).not.toHaveBeenCalled()
  })
})

describe('a challenge', () => {
  it('is asked from the session’s device, when it holds its secret', async () => {
    expect(await challengeFor({ purpose: 'sign', subscriptionId: ORDER })).toBe(MESSAGE)
    expect(writes()).toEqual([
      [`investor/me/devices/${DEVICE}/challenges`, { purpose: 'sign', subscriptionId: ORDER }],
    ])
    for (const session of [
      null,
      { deviceId: DEVICE, deviceSigning: false },
      { deviceId: null, deviceSigning: true },
      { deviceId: '../x', deviceSigning: true },
    ]) {
      me = session
      expect(await signingDevice()).toBe(null)
    }
  })

  it('is kept only when core gives it for this act and this order', async () => {
    const other = '00000000-0000-4000-8000-000000000000'
    for (const message of [
      MESSAGE.replace(':sign:', ':mandate:'),
      MESSAGE.replace(ORDER, other),
      'anything',
    ]) {
      challenge = { status: 201, body: { message } }
      expect(await challengeFor({ purpose: 'sign', subscriptionId: ORDER })).toBe(null)
    }
    expect(await challengeFor({ purpose: 'sign', subscriptionId: 'not-an-id' })).toBe(null)
  })

  it('refused by core, gives its status for the sheet to say why (#897)', async () => {
    for (const status of [400, 404, 409, 429]) {
      challenge = { status, body: { message: MESSAGE } }
      expect(await challengeFor({ purpose: 'sign', subscriptionId: ORDER })).toBe(status)
    }
  })
})

describe('a redemption’s challenge (D1 v256 #641)', () => {
  const HOLDER = '5e2b1c3d-4a5f-4b6c-9d7e-8f9a0b1c2d3e'
  const ACT = 'a'.repeat(43)
  const REDEEM = `1vest:face-id:v1:redemption:${ACT}:${NONCE}`
  const ask = { shareClassId: ORDER, kind: 'units', unitsScaled: 50_000 } as const

  it('asks core for the request prepared for her, or her own by its figures', async () => {
    challenge = { status: 201, body: { message: REDEEM } }
    expect(await challengeFor({ purpose: 'redemption', holderId: HOLDER, requestId: ORDER })).toBe(
      REDEEM,
    )
    expect(
      await challengeFor({
        purpose: 'redemption',
        holderId: HOLDER,
        ask: { ...ask, extra: 'x' } as typeof ask,
      }),
    ).toBe(REDEEM)
    expect(writes()).toEqual([
      [
        `investor/me/devices/${DEVICE}/challenges`,
        { purpose: 'redemption', holderId: HOLDER, requestId: ORDER },
      ],
      [
        `investor/me/devices/${DEVICE}/challenges`,
        { purpose: 'redemption', holderId: HOLDER, ...ask },
      ],
    ])
  })

  it('asks nothing for a holder, a request or figures not well formed', async () => {
    for (const subject of [
      { purpose: 'redemption', holderId: 'x', requestId: ORDER },
      { purpose: 'redemption', holderId: HOLDER, requestId: '../x' },
      { purpose: 'redemption', holderId: HOLDER, ask: { ...ask, unitsScaled: -1 } },
      { purpose: 'redemption', holderId: HOLDER, ask: null },
    ])
      expect(await challengeFor(subject as Parameters<typeof challengeFor>[0])).toBe(null)
    expect(writes()).toEqual([])
  })

  it('keeps only a redemption’s text, and builds its confirmation', async () => {
    const subject = { purpose: 'redemption', holderId: HOLDER, requestId: ORDER } as const
    for (const message of [MESSAGE, REDEEM.replace(ACT, ORDER), 'anything']) {
      challenge = { status: 201, body: { message } }
      expect(await challengeFor(subject)).toBe(null)
    }
    expect(await faceIdConfirmation(subject, REDEEM, PROOF)).toEqual({
      method: 'face_id',
      deviceId: DEVICE,
      challenge: NONCE,
      proof: PROOF,
    })
    expect(await faceIdConfirmation(subject, MESSAGE, PROOF)).toBe(null)
    expect(
      await faceIdConfirmation({ purpose: 'sign', subscriptionId: ORDER }, REDEEM, PROOF),
    ).toBe(null)
  })
})

describe('the confirmation', () => {
  it('names the device, the challenge and the proof', async () => {
    expect(
      await faceIdConfirmation({ purpose: 'sign', subscriptionId: ORDER }, MESSAGE, PROOF),
    ).toEqual({ method: 'face_id', deviceId: DEVICE, challenge: NONCE, proof: PROOF })
  })

  it('is refused for another act, another order, a bad proof or no device', async () => {
    const sign = { purpose: 'sign', subscriptionId: ORDER } as const
    expect(
      await faceIdConfirmation({ purpose: 'mandate', subscriptionId: ORDER }, MESSAGE, PROOF),
    ).toBe(null)
    expect(await faceIdConfirmation({ ...sign, subscriptionId: DEVICE }, MESSAGE, PROOF)).toBe(null)
    expect(await faceIdConfirmation(sign, MESSAGE, 'short')).toBe(null)
    me = { deviceId: DEVICE, deviceSigning: false }
    expect(await faceIdConfirmation(sign, MESSAGE, PROOF)).toBe(null)
  })
})

describe('the biometrics a page names', () => {
  it('is Android’s for a request from the Android shell, Face ID otherwise', async () => {
    const seen: string[] = []
    for (const ua of [
      'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) Chrome/131 OnevestDemoApp/0.1.0',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0) AppleWebKit/605.1.15 OnevestDemoApp/0.1.0',
      'Mozilla/5.0 (Linux; Android 15) Chrome/131',
      null,
    ]) {
      userAgent = ua
      seen.push(await biometricOnServer())
    }
    expect(seen).toEqual(['android', 'faceid', 'faceid', 'faceid'])
  })
})
