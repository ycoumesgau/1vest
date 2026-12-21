// INV-57's mandate and INV-48's file confirmed with Face ID (#455): the portal sends `core` the
// phone's confirmation for this act only, in the body `core` reads, and says the mandate's
// reference and the day of its debit once signed.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const write = vi.fn()
const payments = vi.fn()
const confirmation = vi.fn()
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/core', () => ({
  api: { payments: (id: string) => payments(id) },
  at: (parts: TemplateStringsArray, ...ids: string[]) =>
    parts.reduce((path, part, i) => path + (ids[i - 1] ?? '') + part, ''),
  ID: /^[A-Za-z0-9_-]+$/,
  write: (...a: unknown[]) => write(...a),
}))
vi.mock('@/lib/text', () => ({
  sayer: async () => ({ l: 'fr', day: (at: string) => at.split('-').reverse().join('/') }),
}))
vi.mock('@1vest/portal/native/server', () => ({
  faceIdConfirmation: (...a: unknown[]) => confirmation(...a),
}))

const { confirmFileWithFaceId, payByDebitWithFaceId } = await import('./face-id-acts')

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const HOW = { method: 'face_id', deviceId: 'd', challenge: 'c', proof: 'p' }

beforeEach(() => {
  write.mockReset().mockResolvedValue({
    status: 200,
    body: { paymentMethod: { mandate: { reference: 'MANDAT-DEMO-2026-00041' } } },
  })
  // A debit sent back before, the transfer still expected, then the debit just planned: only the
  // expected debit gives the day.
  payments.mockReset().mockResolvedValue([
    { method: 'direct_debit', status: 'returned', plannedOn: '2026-11-20' },
    { method: 'transfer', status: 'expected', plannedOn: '2026-11-25' },
    { method: 'direct_debit', status: 'expected', plannedOn: '2026-12-01' },
  ])
  confirmation.mockReset().mockResolvedValue(HOW)
})

describe('INV-57’s mandate with Face ID, on the portal’s server', () => {
  it('signs the mandate with the confirmation of this order, then says its reference and day', async () => {
    expect(await payByDebitWithFaceId(ID, 'message', 'proof')).toEqual({
      ok: true,
      reference: 'MANDAT-DEMO-2026-00041',
      debitOn: 'Mardi 01/12/2026',
    })
    expect(confirmation).toHaveBeenCalledWith(
      { purpose: 'mandate', subscriptionId: ID },
      'message',
      'proof',
    )
    expect(write).toHaveBeenCalledWith(`subscriptions/${ID}/payment-method`, {
      method: 'direct_debit',
      signedWith: 'face_id',
      deviceId: 'd',
      challenge: 'c',
      proof: 'p',
    })
  })

  it('sends nothing without a confirmation, and says core’s refusal', async () => {
    confirmation.mockResolvedValueOnce(null)
    expect(await payByDebitWithFaceId(ID, 'm', 'p')).toEqual({ ok: false, status: 400 })
    expect(write).not.toHaveBeenCalled()
    write.mockResolvedValueOnce({ status: 400, body: { fields: { proof: 'invalid' } } })
    expect(await payByDebitWithFaceId(ID, 'm', 'p')).toMatchObject({
      ok: false,
      status: 400,
      fields: { proof: 'invalid' },
    })
    expect(payments).not.toHaveBeenCalled()
  })

  it('says the mandate signed when the read of its debit fails afterwards', async () => {
    payments.mockRejectedValueOnce(new Error('core answered 503 to a read'))
    expect(await payByDebitWithFaceId(ID, 'm', 'p')).toEqual({
      ok: true,
      reference: 'MANDAT-DEMO-2026-00041',
    })
    expect(write).toHaveBeenCalledTimes(1)
  })
})

describe('INV-48’s file with Face ID, on the portal’s server', () => {
  it('confirms the file with the confirmation of this file', async () => {
    expect(await confirmFileWithFaceId(ID, 'message', 'proof')).toEqual({ ok: true })
    expect(confirmation).toHaveBeenCalledWith(
      { purpose: 'file', investorFileId: ID },
      'message',
      'proof',
    )
    expect(write).toHaveBeenCalledWith(`files/${ID}/actions/confirm`, HOW)
  })

  it('sends nothing for an id of the wrong form or without a confirmation', async () => {
    expect(await confirmFileWithFaceId('a/b', 'm', 'p')).toEqual({ ok: false, status: 400 })
    confirmation.mockResolvedValueOnce(null)
    expect(await confirmFileWithFaceId(ID, 'm', 'p')).toEqual({ ok: false, status: 400 })
    expect(write).not.toHaveBeenCalled()
  })
})
