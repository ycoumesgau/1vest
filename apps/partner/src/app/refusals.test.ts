// #897 lot E: the adviser's other writes give `core`'s refusal back (a 403, 409, 404 or 429 as its
// class or its status), so the screen says why in place of « Réessayez »; a fault of `core` keeps
// the screen's own text (`failed`, or a status the refusal texts do not read).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({
  updateFirm: vi.fn(),
  inviteAdviser: vi.fn(),
  manageInvitation: vi.fn(),
  removeMember: vi.fn(),
  assignReferents: vi.fn(),
  depositInvoice: vi.fn(),
  changeBillingAccount: vi.fn(),
  readFirmRib: vi.fn(),
  signOutOthers: vi.fn(),
  signOutSession: vi.fn(),
  setPreferences: vi.fn(),
  answerSpot: vi.fn(),
  recordReviews: vi.fn(),
  signAttestation: vi.fn(),
  correctAttestation: vi.fn(),
  createClient: vi.fn(),
}))
const cancel = vi.hoisted(() => vi.fn())
vi.mock('../lib/core', () => ({ partner: core }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: async () => ({ set: vi.fn() }) }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/redemptions/server', () => ({
  redemptionCalls: () => ({ cancel, save: vi.fn(), prepare: vi.fn(), send: vi.fn() }),
}))

const {
  assignReferents,
  inviteAdviser,
  manageInvitation,
  removeMember,
  saveFirmField,
  saveVatRegime,
} = await import('./(espace)/cabinet/actions')
const { confirmAccount, depositInvoice, readRib } = await import(
  './(espace)/cabinet/billing-actions'
)
const { saveContact, signOutDevice, signOutOthers } = await import('./(espace)/profil/actions')
const { answerSpotRequest } = await import('../components/spot-actions')
const { correctAttestation, recordReviews, signAttestation } = await import(
  './(parcours)/attestation/actions'
)
const { createClient } = await import('./(parcours)/clients/actions')
const { withdrawRedemptionDraft } = await import('./(parcours)/clients/[id]/rachat/actions')

const ID = '11111111-1111-4111-8111-111111111111'
const D = '22222222-2222-4222-8222-222222222222'

beforeEach(() => vi.clearAllMocks())

describe('the adviser’s other writes refused by core', () => {
  it('the firm’s fields and its VAT regime give the status back', async () => {
    core.updateFirm.mockResolvedValueOnce({ status: 403, body: {} })
    expect(await saveFirmField('regulatoryNumber', 'X')).toEqual({
      ok: false,
      error: undefined,
      status: 403,
    })
    core.updateFirm.mockResolvedValueOnce({ status: 403, body: {} })
    expect(await saveVatRegime('franchise')).toEqual({ ok: false, status: 403 })
  })

  it('the firm’s team: an invitation, its resend, a member removed say a refusal', async () => {
    core.inviteAdviser.mockResolvedValueOnce({ status: 403, body: {} })
    expect(await inviteAdviser('Ana', 'ana@example.org', 'adviser', 'fr')).toEqual({
      ok: false,
      error: 'forbidden',
    })
    core.manageInvitation.mockResolvedValueOnce({ status: 409, body: {} })
    expect(await manageInvitation(ID, 'resend')).toEqual({ ok: false, status: 409 })
    core.removeMember.mockResolvedValueOnce({ status: 409, body: { current: 'last_firm_head' } })
    expect(await removeMember(ID, {})).toEqual({ ok: false, error: 'last_head' })
    core.removeMember.mockResolvedValueOnce({ status: 404, body: {} })
    expect(await removeMember(ID, {})).toEqual({ ok: false, error: 'gone' })
    core.assignReferents.mockResolvedValueOnce({ status: 403, body: {} })
    expect(await assignReferents({ [ID]: D })).toEqual({ ok: false, status: 403 })
  })

  it('the invoice, the new account and the RIB say a refusal’s class', async () => {
    core.depositInvoice.mockResolvedValueOnce({ status: 403, body: {} })
    expect(await depositInvoice(ID, { documentId: D, number: 'N', amount: 1 })).toEqual({
      ok: false,
      error: 'forbidden',
    })
    core.depositInvoice.mockResolvedValueOnce({ status: 500, body: {} })
    expect(await depositInvoice(ID, { documentId: D, number: 'N', amount: 1 })).toEqual({
      ok: false,
      error: 'failed',
    })
    core.changeBillingAccount.mockResolvedValueOnce({ status: 404, body: {} })
    expect(await confirmAccount({ documentId: D, iban: 'FR', code: '123456' })).toEqual({
      ok: false,
      error: 'gone',
    })
    core.readFirmRib.mockResolvedValueOnce({ status: 403, body: {} })
    expect(await readRib({ key: 'k', mimeType: 'application/pdf', title: 't' } as never)).toEqual({
      ok: false,
      error: 'forbidden',
    })
  })

  it('signing devices out and the contact details give the status back', async () => {
    core.signOutOthers.mockResolvedValueOnce({ status: 409, body: {} })
    expect(await signOutOthers()).toEqual({ ok: false, status: 409 })
    core.signOutSession.mockResolvedValueOnce({ status: 404, body: {} })
    expect(await signOutDevice(ID)).toEqual({ ok: false, status: 404 })
    core.setPreferences.mockResolvedValueOnce({ status: 403, body: {} })
    expect(await saveContact('', '')).toEqual({ ok: false, status: 403 })
  })

  it('a spot request’s answer, a redemption draft withdrawn give the status back', async () => {
    core.answerSpot.mockResolvedValueOnce({ status: 409, body: {} })
    expect(
      await answerSpotRequest({
        requestId: ID,
        kind: 'message',
        body: 'b',
        document: null,
        paths: [],
      }),
    ).toEqual({ ok: false, status: 409 })
    cancel.mockResolvedValueOnce({ ok: false, status: 403 })
    expect(await withdrawRedemptionDraft(ID)).toEqual({ ok: false, status: 403 })
  })

  it('the annual attestation’s reviews, signature and correction say a refusal’s class', async () => {
    core.recordReviews.mockResolvedValueOnce({ status: 403, body: {} })
    expect(
      await recordReviews({
        year: 2026,
        households: [{ id: ID }],
        reviewedOn: '2026-12-01',
        outcome: 'done',
        channel: 'meeting',
      }),
    ).toEqual({ ok: false, error: 'forbidden' })
    core.signAttestation.mockResolvedValueOnce({ status: 409, body: {} })
    expect(await signAttestation(2026, '123456')).toEqual({ ok: false, error: 'changed' })
    core.correctAttestation.mockResolvedValueOnce({ status: 429, body: {} })
    expect(await correctAttestation(2026, 'why')).toEqual({ ok: false, error: 'limit' })
  })

  it('a new client refused by core says its class', async () => {
    core.createClient.mockResolvedValueOnce({ status: 403, body: {} })
    const form = new FormData()
    form.set('mobilePhone', '+33612345678')
    expect(await createClient(null, form)).toEqual({ error: 'forbidden' })
  })
})
