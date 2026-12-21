// INV-54 signed with Face ID: the portal refuses first an unread document or a confirmation that
// is not this order's, then sends `core` the phone's confirmation as is.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const readings = vi.fn()
const write = vi.fn()
const confirmation = vi.fn()
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/core', () => ({
  api: { readings: (id: string) => readings(id) },
  at: (parts: TemplateStringsArray, ...ids: string[]) =>
    parts.reduce((path, part, i) => path + (ids[i - 1] ?? '') + part, ''),
  write: (...a: unknown[]) => write(...a),
}))
vi.mock('@1vest/portal/native/server', () => ({
  faceIdConfirmation: (...a: unknown[]) => confirmation(...a),
}))

const { signWithFaceId } = await import('./face-id')

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const HOW = { method: 'face_id', deviceId: 'd', challenge: 'c', proof: 'p' }

beforeEach(() => {
  readings.mockReset().mockResolvedValue([{ readAt: '2026-12-01T10:00:00Z' }])
  write.mockReset().mockResolvedValue({ status: 200, body: {} })
  confirmation.mockReset().mockResolvedValue(HOW)
})

describe('INV-54 with Face ID, on the portal’s server', () => {
  it('signs with the confirmation of this order', async () => {
    expect(await signWithFaceId(ID, 'message', 'proof')).toEqual({ ok: true })
    expect(confirmation).toHaveBeenCalledWith(
      { purpose: 'sign', subscriptionId: ID },
      'message',
      'proof',
    )
    expect(write).toHaveBeenCalledWith(`subscriptions/${ID}/actions/sign`, HOW)
  })

  it('sends nothing while a document is unread, or without a confirmation', async () => {
    readings.mockResolvedValueOnce([{ readAt: null }])
    expect(await signWithFaceId(ID, 'm', 'p')).toEqual({ ok: false, status: 409 })
    readings.mockResolvedValueOnce(null)
    expect(await signWithFaceId(ID, 'm', 'p')).toEqual({ ok: false, status: 409 })
    confirmation.mockResolvedValueOnce(null)
    expect(await signWithFaceId(ID, 'm', 'p')).toEqual({ ok: false, status: 400 })
    expect(write).not.toHaveBeenCalled()
  })

  it('says core’s refusal', async () => {
    write.mockResolvedValueOnce({ status: 400, body: { fields: { proof: 'invalid' } } })
    expect(await signWithFaceId(ID, 'm', 'p')).toMatchObject({
      ok: false,
      status: 400,
      fields: { proof: 'invalid' },
    })
  })
})
