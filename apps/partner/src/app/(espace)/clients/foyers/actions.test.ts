// PAR-21's « Relancer »: success only when `core` sent the reminder, and the page read again.
import { describe, expect, it, vi } from 'vitest'

const remindFile = vi.hoisted(() => vi.fn())
const householdReviews = vi.hoisted(() => vi.fn())
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('../../../../lib/core', () => ({ partner: { remindFile, householdReviews } }))

const { remindFile: remind, recordHouseholdReview } = await import('./actions')

const HOLDER = '00000000-0000-4000-8000-000000000001'
const HOUSEHOLD = '00000000-0000-4000-8000-000000000002'

describe('« Relancer » on PAR-21-foyer', () => {
  it('reports a reminder sent, and none when someone reminded within 48 hours', async () => {
    remindFile.mockResolvedValueOnce({
      status: 200,
      body: { sent: true, nextAt: '2026-12-07T09:00:00.000Z' },
    })
    expect(await remind({ holderId: HOLDER, householdId: HOUSEHOLD })).toEqual({ ok: true })
    remindFile.mockResolvedValueOnce({
      status: 200,
      body: { sent: false, nextAt: '2026-12-07T09:00:00.000Z' },
    })
    // Held meanwhile: nothing went, and the page, read again, holds the button.
    expect(await remind({ holderId: HOLDER, householdId: HOUSEHOLD })).toEqual({
      ok: false,
      later: true,
    })
  })

  it('reads again the page it was asked from: the household, or the client alone', async () => {
    const { revalidatePath } = await import('next/cache')
    remindFile.mockResolvedValue({
      status: 200,
      body: { sent: true, nextAt: '2026-12-07T09:00:00.000Z' },
    })
    await remind({ holderId: HOLDER, householdId: HOUSEHOLD })
    expect(revalidatePath).toHaveBeenLastCalledWith(`/clients/foyers/${HOUSEHOLD}`, 'layout')
    await remind({ holderId: HOLDER })
    expect(revalidatePath).toHaveBeenLastCalledWith(`/clients/${HOLDER}`, 'layout')
    // A company's reminder asked from the page of the client who signs for it: hers.
    await remind({ holderId: HOLDER, clientId: HOUSEHOLD })
    expect(revalidatePath).toHaveBeenLastCalledWith(`/clients/${HOUSEHOLD}`, 'layout')
    // A household or a client that is not an id: nothing asked of `core`.
    remindFile.mockClear()
    expect(await remind({ holderId: HOLDER, householdId: 'x' })).toEqual({ ok: false })
    expect(await remind({ holderId: HOLDER, clientId: 'x' })).toEqual({ ok: false })
    expect(remindFile).not.toHaveBeenCalled()
  })
})

describe('« Enregistrer une revue annuelle » from a « Point annuel »', () => {
  const review = {
    householdId: HOUSEHOLD,
    personIds: [HOLDER],
    reviewedOn: '2026-11-27',
    outcome: 'done' as const,
    channel: 'meeting' as const,
    paths: [],
  }

  it('passes the pack it is recorded from, and drops one that is not an id', async () => {
    householdReviews.mockResolvedValue({ status: 200, body: { recorded: 1 } })
    const PACK = '00000000-0000-4000-8000-000000000003'
    await recordHouseholdReview({ ...review, meetingPackId: PACK })
    await recordHouseholdReview({ ...review, meetingPackId: 'nope' })
    expect(householdReviews.mock.calls.map((c) => c[1].meetingPackId)).toEqual([PACK, undefined])
  })
})
