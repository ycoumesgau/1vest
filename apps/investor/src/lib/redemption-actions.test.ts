// INV-26 in the app (D1 v256 #641): the portal asks `core`'s challenge for the act a code would
// confirm, and sends `core` the phone's confirmation for that act only, in the body it reads.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const challenge = vi.fn()
const confirmation = vi.fn()
const askWithFaceId = vi.fn()
const confirmWithFaceId = vi.fn()
vi.mock('@1vest/portal/native/server', () => ({
  challengeFor: (...a: unknown[]) => challenge(...a),
  faceIdConfirmation: (...a: unknown[]) => confirmation(...a),
}))
vi.mock('@1vest/portal/redemptions/server', async (actual) => ({
  // Her figures are read again as the portal's client reads them.
  redemptionAsk: (await actual<typeof import('@1vest/portal/redemptions/server')>()).redemptionAsk,
  redemptionCalls: () => ({
    askWithFaceId: (...a: unknown[]) => askWithFaceId(...a),
    confirmWithFaceId: (...a: unknown[]) => confirmWithFaceId(...a),
  }),
}))

const { askRedemptionWithFaceId, confirmRedemptionWithFaceId, redemptionChallenge } = await import(
  './redemption-actions'
)

const HOLDER = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const CLASS = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const REQUEST = '9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b'
const HOW = { method: 'face_id', deviceId: 'd', challenge: 'c', proof: 'p' }

beforeEach(() => {
  challenge.mockReset().mockResolvedValue('message')
  confirmation.mockReset().mockResolvedValue(HOW)
  askWithFaceId.mockReset().mockResolvedValue({ ok: true, value: { id: 'r-9' } })
  confirmWithFaceId.mockReset().mockResolvedValue({ ok: true, value: { id: REQUEST } })
})

describe('a redemption’s challenge, on the portal’s server', () => {
  it('asks it for the request her adviser prepared, or her own by its figures', async () => {
    expect(await redemptionChallenge(HOLDER, { requestId: REQUEST })).toBe('message')
    expect(await redemptionChallenge(HOLDER, { ask: { shareClassId: CLASS, kind: 'all' } })).toBe(
      'message',
    )
    expect(challenge.mock.calls).toEqual([
      [{ purpose: 'redemption', holderId: HOLDER, requestId: REQUEST }],
      [{ purpose: 'redemption', holderId: HOLDER, ask: { shareClassId: CLASS, kind: 'all' } }],
    ])
  })

  it('asks nothing for figures that are not a request, or a value that is no act', async () => {
    for (const act of [{ ask: { shareClassId: CLASS, kind: 'x' } }, null, 'r', 42, {}]) {
      expect(await redemptionChallenge(HOLDER, act as never)).toBe(null)
    }
    expect(challenge).not.toHaveBeenCalled()
  })
})

describe('a redemption confirmed with Face ID, on the portal’s server', () => {
  it('sends her own request with the confirmation of its figures', async () => {
    const ask = { shareClassId: CLASS, kind: 'units', unitsScaled: 1_000 }
    expect(await askRedemptionWithFaceId(HOLDER, ask, 'message', 'proof')).toEqual({
      ok: true,
      id: 'r-9',
    })
    expect(confirmation).toHaveBeenCalledWith(
      { purpose: 'redemption', holderId: HOLDER, ask },
      'message',
      'proof',
    )
    expect(askWithFaceId).toHaveBeenCalledWith(HOLDER, ask, HOW)
  })

  it('confirms the request her adviser prepared with the confirmation of that request', async () => {
    expect(await confirmRedemptionWithFaceId(HOLDER, REQUEST, 'message', 'proof')).toEqual({
      ok: true,
      id: REQUEST,
    })
    expect(confirmation).toHaveBeenCalledWith(
      { purpose: 'redemption', holderId: HOLDER, requestId: REQUEST },
      'message',
      'proof',
    )
    expect(confirmWithFaceId).toHaveBeenCalledWith(REQUEST, HOW)
  })

  it('sends nothing without a confirmation of this act, or for figures that are none', async () => {
    confirmation.mockResolvedValue(null)
    const ask = { shareClassId: CLASS, kind: 'all' }
    expect((await askRedemptionWithFaceId(HOLDER, ask, 'm', 'p')).ok).toBe(false)
    expect((await confirmRedemptionWithFaceId(HOLDER, REQUEST, 'm', 'p')).ok).toBe(false)
    confirmation.mockResolvedValue(HOW)
    expect((await askRedemptionWithFaceId(HOLDER, { kind: 'all' }, 'm', 'p')).ok).toBe(false)
    expect(askWithFaceId).not.toHaveBeenCalled()
    expect(confirmWithFaceId).not.toHaveBeenCalled()
  })
})
