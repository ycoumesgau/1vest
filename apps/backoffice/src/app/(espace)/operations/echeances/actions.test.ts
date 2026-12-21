import { beforeEach, describe, expect, it, vi } from 'vitest'

// BO-82's writes (D3 v145 `BO-82-*`): what each form sends `core`, and what it says back.
const write = vi.fn()
const preview = vi.fn()
vi.mock('../../../../lib/core', () => ({ write: (...a: unknown[]) => write(...a) }))
vi.mock('../../../../lib/event-reads', () => ({
  eventAudience: async (q: unknown) => q,
  eventPreview: (...a: unknown[]) => preview(...a),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))

const { announce, audienceOf, cancelEvent, confirm, previewOf } = await import('./actions')

const FUND = '11111111-1111-4111-8111-111111111111'
const CLASS = '22222222-2222-4222-8222-222222222222'
const EVENT = '33333333-3333-4333-8333-333333333333'
const form = (fields: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}
beforeEach(() => {
  write.mockReset()
  preview.mockReset()
})

describe('announce', () => {
  it('sends the day as ISO and the amount as core reads it, then opens the event', async () => {
    write.mockResolvedValue({ status: 201, body: { id: EVENT } })
    await expect(
      announce(
        null,
        form({ kind: 'distribution', fund: FUND, class: CLASS, due: '15/12/2026', amount: '50,5' }),
      ),
    ).rejects.toThrow(`redirect /operations/echeances/${EVENT}?fait=event.announced`)
    expect(write).toHaveBeenCalledWith('fund-events', {
      fundId: FUND,
      shareClassId: CLASS,
      kind: 'distribution',
      dueDate: '2026-12-15',
      amount: { basis: 'per_unit', perUnit: '50.5' },
    })
  })
  it('sends a call without a class, and an optional notice by its id', async () => {
    write.mockResolvedValue({ status: 201, body: { id: EVENT } })
    await announce(
      null,
      form({ kind: 'capital_call', fund: FUND, class: CLASS, due: '15/12/2026', notice: 'd-1' }),
    ).catch(() => {})
    expect(write.mock.calls[0]?.[1]).toEqual({
      fundId: FUND,
      kind: 'capital_call',
      dueDate: '2026-12-15',
      noticeDocumentId: 'd-1',
    })
  })
  it('refuses a day the calendar lacks, or an amount it cannot read, before core', async () => {
    expect(
      await announce(null, form({ kind: 'distribution', fund: FUND, due: '31/02/2027' })),
    ).toEqual({ error: 'invalid.dueDate.invalid' })
    expect(
      await announce(
        null,
        form({ kind: 'capital_call', fund: FUND, due: '15/12/2026', amount: '120' }),
      ),
    ).toEqual({ error: 'invalid.amount.commitmentShareBp.invalid' })
    expect(write).not.toHaveBeenCalled()
  })
  it("says core's refusal beside the form", async () => {
    write.mockResolvedValue({ status: 400, body: { error: 'invalid', field: 'dueDate' } })
    const r = await announce(null, form({ kind: 'assembly', fund: FUND, due: '15/12/2026' }))
    expect(r?.error.startsWith('invalid')).toBe(true)
  })
})

describe('confirm and preview', () => {
  it('asks the preview with the amount as core reads it', async () => {
    preview.mockResolvedValue({ status: 200, body: { lines: [], holders: 0, total: 0 } })
    await previewOf(EVENT, 'capital_call', '12,5')
    expect(preview).toHaveBeenCalledWith(EVENT, { commitmentShareBp: '1250' })
    expect(await previewOf(EVENT, 'distribution', 'abc')).toEqual({ error: 'amount' })
  })
  it('confirms with the amount and the notice', async () => {
    write.mockResolvedValue({ status: 200, body: {} })
    await expect(
      confirm(null, form({ event: EVENT, kind: 'distribution', amount: '2', notice: 'd-2' })),
    ).rejects.toThrow('fait=event.confirmed')
    expect(write).toHaveBeenCalledWith(`fund-events/${EVENT}/confirm`, {
      amount: { basis: 'per_unit', perUnit: '2' },
      noticeDocumentId: 'd-2',
    })
  })
})

describe('the writes on one event', () => {
  it('sends the reason of a cancellation, and says a refusal on the page', async () => {
    write.mockResolvedValue({ status: 409, body: { error: 'conflict', reason: 'payments_moved' } })
    await expect(cancelEvent(form({ event: EVENT, reason: ' Report ' }))).rejects.toThrow('erreur=')
    expect(write).toHaveBeenCalledWith(`fund-events/${EVENT}/cancel`, { reason: 'Report' })
  })
  it('reads the audience of a class, but never of a call', async () => {
    expect(await audienceOf(FUND, CLASS, 'distribution')).toEqual({
      fundId: FUND,
      kind: 'distribution',
      shareClassId: CLASS,
    })
    expect(await audienceOf(FUND, CLASS, 'capital_call')).toEqual({
      fundId: FUND,
      kind: 'capital_call',
    })
    expect(await audienceOf('x', '', 'distribution')).toBe(null)
  })
})
