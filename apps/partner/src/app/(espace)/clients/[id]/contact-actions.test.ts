// « Renvoyer l'invitation » in PAR-21's « Contact » block (D2 v178 state 15 a): the action checks
// the id before it reaches core, and says what core answered: sent, held by the 48 hours, refused.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({ resendInvitation: vi.fn() }))
vi.mock('../../../../lib/core', () => ({ partner: core }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const { resendInvitation } = await import('./contact-actions')
const HOLDER = '0b6c3c2e-6f64-4c43-9a4f-3f1c2b9d7e10'

beforeEach(() => vi.clearAllMocks())

describe('resendInvitation', () => {
  it('sends nothing to core for an id that is not one', async () => {
    expect(await resendInvitation('../holders/x')).toEqual({ ok: false, error: 'failed' })
    expect(core.resendInvitation.mock.calls.length).toBe(0)
  })

  it('says it went, or when it may go', async () => {
    core.resendInvitation.mockResolvedValueOnce({ status: 200, body: { sent: true, nextAt: null } })
    expect(await resendInvitation(HOLDER)).toEqual({ ok: true })
    expect(core.resendInvitation.mock.calls[0]?.[0]).toBe(HOLDER)
    core.resendInvitation.mockResolvedValueOnce({
      status: 200,
      body: { sent: false, nextAt: '2026-12-08T09:12:00.000Z' },
    })
    expect(await resendInvitation(HOLDER)).toEqual({
      ok: false,
      error: 'later',
      nextAt: '2026-12-08T09:12:00.000Z',
    })
  })

  it('fails on a refusal of core (no invitation open, a client who signs in)', async () => {
    core.resendInvitation.mockResolvedValueOnce({
      status: 409,
      body: { error: 'wrong_status', status: 'has_account' },
    })
    expect(await resendInvitation(HOLDER)).toEqual({ ok: false, error: 'failed', status: 409 })
  })
})
