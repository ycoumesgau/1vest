// PAR-20-relation (D2 v123): « Envoyer l'invitation », « Renvoyer » and « Annuler ».
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({ inviteFromRequest: vi.fn(), invitationAction: vi.fn() }))
vi.mock('../../../../lib/core', () => ({ partner: core }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const { actOnInvitation, inviteFromRequest } = await import('./actions')

function form(values: Record<string, string>) {
  const f = new FormData()
  for (const [k, v] of Object.entries(values)) f.set(k, v)
  return f
}

beforeEach(() => vi.clearAllMocks())

describe('PAR-20-relation, « Envoyer l’invitation »', () => {
  it('asks for a message, and sends nothing without one', async () => {
    expect(await inviteFromRequest(null, form({ requestId: 'r1', message: '  ' }))).toEqual({
      fields: { message: 'required' },
    })
    expect(core.inviteFromRequest).not.toHaveBeenCalled()
  })

  it('invites with the referent and the message, in her language', async () => {
    core.inviteFromRequest.mockResolvedValue({ status: 201, body: { invitationId: 'i1' } })
    const sent = form({ requestId: 'r1', referent: 'u1', message: ' Bonjour ', locale: 'en' })
    expect(await inviteFromRequest(null, sent)).toEqual({ done: 'sent' })
    expect(core.inviteFromRequest).toHaveBeenCalledWith('r1', {
      referentAdviserId: 'u1',
      message: 'Bonjour',
      locale: 'en',
    })
  })

  it('gives back what core refused, and a failure otherwise', async () => {
    core.inviteFromRequest.mockResolvedValue({ status: 400, body: { fields: { message: 'x' } } })
    expect(await inviteFromRequest(null, form({ requestId: 'r1', message: 'a' }))).toEqual({
      fields: { message: 'x' },
    })
    core.inviteFromRequest.mockResolvedValue({ status: 409, body: {} })
    expect(await inviteFromRequest(null, form({ requestId: 'r1', message: 'a' }))).toEqual({
      error: 'changed',
    })
  })

  it('says a failure when core refuses a field the adviser cannot correct here', async () => {
    core.inviteFromRequest.mockResolvedValue({
      status: 400,
      body: { fields: { referentAdviserId: 'not_in_firm' } },
    })
    expect(await inviteFromRequest(null, form({ requestId: 'r1', message: 'a' }))).toEqual({
      error: 'failed',
    })
  })
})

describe('PAR-20-relation, the invitation sent', () => {
  it('resends or revokes it, and says when it failed', async () => {
    core.invitationAction.mockResolvedValue({ status: 200, body: {} })
    expect(await actOnInvitation(null, form({ invitationId: 'i1', action: 'resend' }))).toEqual({
      done: 'resent',
    })
    expect(core.invitationAction).toHaveBeenLastCalledWith('i1', 'resend')
    expect(await actOnInvitation(null, form({ invitationId: 'i1', action: 'revoke' }))).toEqual({
      done: 'revoked',
    })
    expect(core.invitationAction).toHaveBeenLastCalledWith('i1', 'revoke')
    core.invitationAction.mockResolvedValue({ status: 404, body: {} })
    expect(await actOnInvitation(null, form({ invitationId: 'i1', action: 'resend' }))).toEqual({
      error: 'gone',
    })
  })
})
