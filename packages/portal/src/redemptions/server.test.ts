import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { redemptionCalls } from './server'

// The portals' calls of the redemptions (lot 7, #439 step 2): what a browser sent reaches `core`
// only once read as an id, a day, a code or a count; anything else is not sent at all.

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'session-token' }) }),
  headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.9', 'user-agent': 'Mac OS X' }),
}))

const ID = '9d675f72-3fec-49c4-a04c-f4195305cee5'
const DAY = '2026-12-31'
let fetch: ReturnType<typeof vi.fn>
beforeEach(() => {
  fetch = vi.fn(async () => Response.json({ id: ID }, { status: 200 }))
  vi.stubGlobal('fetch', fetch)
  vi.stubEnv('CORE_URL', 'https://core.test')
  vi.stubEnv('PORTAL_KEY', 'k'.repeat(40))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const BAD_IDS = ['../funds', 'a/b', 'a?b', 'a#b', '..', '', 'x'.repeat(65), 42, null]
const askedUrl = () => String((fetch.mock.calls[0] as unknown as [string])[0])

describe('the ids, days and codes a browser sent', () => {
  it('sends nothing for an id that is not one segment', async () => {
    const investor = redemptionCalls('investor')
    const office = redemptionCalls('backoffice')
    for (const bad of BAD_IDS) {
      await investor.terms(bad, ID)
      await investor.terms(ID, bad)
      await investor.terms(ID, ID, bad)
      await investor.list(bad)
      await investor.detail(bad)
      await investor.cancel(bad)
      await investor.confirm(bad, '123456')
      await investor.askCode(ID, { requestId: bad })
      await investor.askCode(bad, { requestId: ID })
      await redemptionCalls('partner').send(bad)
      await office.fundRequests(bad)
      await office.preview(bad, DAY)
      await office.centralise(bad, DAY)
      await office.execute(bad)
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends nothing for a malformed day or code', async () => {
    const office = redemptionCalls('backoffice')
    for (const day of ['31/12/2026', '2026-12-31T00:00', '', 20261231]) {
      await office.preview(ID, day)
      await office.setCap(ID, day, 'motif')
      await office.removeCap(ID, day)
      await office.centralise(ID, day)
    }
    const investor = redemptionCalls('investor')
    const ask = { shareClassId: ID, kind: 'units', unitsScaled: 1_000 }
    for (const code of ['12345', '1234567', 'abcdef', 123456, '12 456']) {
      expect((await investor.confirm(ID, code)).ok).toBe(false)
      expect((await investor.ask(ID, ask, code)).ok).toBe(false)
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends nothing for a figure that is not a whole count, or an unknown kind', async () => {
    const investor = redemptionCalls('investor')
    const partner = redemptionCalls('partner')
    for (const ask of [
      { shareClassId: ID, kind: 'units', unitsScaled: 1.5 },
      { shareClassId: ID, kind: 'units', unitsScaled: -1 },
      { shareClassId: ID, kind: 'units', unitsScaled: 2 ** 60 },
      { shareClassId: ID, kind: 'units', unitsScaled: '10' },
      { shareClassId: ID, kind: 'amount', amount: Number.NaN },
      { shareClassId: ID, kind: 'amount' },
      { shareClassId: ID, kind: 'everything' },
      { shareClassId: '../x', kind: 'all' },
      null,
      'all',
    ]) {
      expect((await investor.ask(ID, ask, '123456')).ok).toBe(false)
      expect((await investor.askCode(ID, { ask })).ok).toBe(false)
      expect((await partner.prepare(ID, ask)).ok).toBe(false)
      expect((await partner.save(ID, ask)).ok).toBe(false)
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends no Face ID confirmation whose answer is not one (D1 v256 #641)', async () => {
    const investor = redemptionCalls('investor')
    const ask = { shareClassId: ID, kind: 'all' }
    const how = {
      method: 'face_id',
      deviceId: ID,
      challenge: 'c'.repeat(43),
      proof: 'p'.repeat(43),
    }
    for (const bad of [
      { ...how, method: 'email_code' },
      { ...how, deviceId: '' },
      { ...how, challenge: 42 },
      { ...how, proof: 'p'.repeat(101) },
      null,
      '123456',
    ]) {
      const h = bad as Parameters<typeof investor.askWithFaceId>[2]
      expect((await investor.askWithFaceId(ID, ask, h)).ok).toBe(false)
      expect((await investor.confirmWithFaceId(ID, h)).ok).toBe(false)
    }
    expect((await investor.askWithFaceId(ID, { ...ask, kind: 'x' }, how as never)).ok).toBe(false)
    // The holder and the request each one segment, never another route of `core`.
    for (const bad of BAD_IDS) {
      expect((await investor.askWithFaceId(bad, ask, how as never)).ok).toBe(false)
      expect((await investor.confirmWithFaceId(bad, how as never)).ok).toBe(false)
    }
    expect(fetch).not.toHaveBeenCalled()
    await investor.askWithFaceId(ID, { ...ask, extra: 1 }, { ...how, extra: 2 } as never)
    await investor.confirmWithFaceId(ID, how as never)
    const sent = fetch.mock.calls.map((c) => {
      const [url, init] = c as unknown as [string, RequestInit]
      return [url, JSON.parse(String(init.body))]
    })
    expect(sent).toEqual([
      [`https://core.test/v1/investor/holders/${ID}/redemption-requests`, { ...ask, ...how }],
      [`https://core.test/v1/investor/redemption-requests/${ID}/confirm`, how],
    ])
  })

  it('sends what is well formed, and only what `core` takes', async () => {
    const partner = redemptionCalls('partner')
    await partner.prepare(ID, { shareClassId: ID, kind: 'amount', amount: 500_000, extra: 'x' })
    expect(askedUrl()).toBe(`https://core.test/v1/partner/holders/${ID}/redemption-requests`)
    const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(JSON.parse(String(init.body))).toEqual({
      shareClassId: ID,
      kind: 'amount',
      amount: 500_000,
    })
  })
})

describe('what `core` answers', () => {
  it('throws on a failure of `core`, never reading it as a state', async () => {
    fetch.mockResolvedValue(new Response('', { status: 503 }))
    await expect(redemptionCalls('investor').detail(ID)).rejects.toThrow()
  })

  it('reads a refusal with the status `core` names', async () => {
    fetch.mockResolvedValue(
      Response.json({ error: 'wrong_status', status: 'centralised' }, { status: 409 }),
    )
    expect(await redemptionCalls('investor').cancel(ID)).toEqual({
      ok: false,
      status: 409,
      error: 'wrong_status',
      fields: undefined,
      current: 'centralised',
    })
  })
})
