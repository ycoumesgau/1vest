// « Déposer une autre facture » (D2 v153 `PAR-53-refus-etats`, state 3): what `core` answers to a
// deposit, as the dialog says it; a number already received is told apart from a missing one.
import { afterEach, describe, expect, it, vi } from 'vitest'

const deposit = vi.hoisted(() => vi.fn())
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('../../../lib/core', () => ({ partner: { depositInvoice: deposit } }))

const { depositInvoice } = await import('./billing-actions')
const S = '11111111-1111-4111-8111-111111111111'
const D = '22222222-2222-4222-8222-222222222222'
const input = { documentId: D, number: 'HP-2026-118', amount: 326_314 }

afterEach(() => vi.clearAllMocks())

describe('depositInvoice', () => {
  it('says a number already used apart from a missing one', async () => {
    deposit.mockResolvedValueOnce({ status: 400, body: { fields: { number: 'already_used' } } })
    expect(await depositInvoice(S, input)).toEqual({ ok: false, error: 'number_used' })
    deposit.mockResolvedValueOnce({ status: 400, body: { fields: { number: 'required' } } })
    expect(await depositInvoice(S, input)).toEqual({ ok: false, error: 'number' })
    deposit.mockResolvedValueOnce({ status: 200, body: {} })
    expect(await depositInvoice(S, input)).toEqual({ ok: true })
  })
})
