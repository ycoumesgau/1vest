// #897 lot E: a refusal of `core` on the order's journey comes back as its class (`changed` for a
// 409, `forbidden` for a 403), which the form says in place of « Réessayez dans un instant »; a
// fault of `core` keeps the form's own text (`failed`).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({
  subscription: vi.fn(),
  timelineRead: vi.fn(),
  fill: vi.fn(),
  act: vi.fn(),
  createDraft: vi.fn(),
}))
vi.mock('../../../lib/core', () => ({ partner: core }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))

const { attestOrder, saveAmount, sendBack, sendToClient, startOrder } = await import('./actions')

const form = (values: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(values)) f.set(k, v)
  return f
}

beforeEach(() => vi.clearAllMocks())

describe('the order’s journey refused by core', () => {
  it('says the class of the refusal at each step, and « failed » for a fault', async () => {
    for (const [status, error] of [
      [409, 'changed'],
      [403, 'forbidden'],
      [503, 'failed'],
    ] as const) {
      core.createDraft.mockResolvedValue({ status, body: {} })
      expect(await startOrder(null, form({ client: 'h1', shareClass: 'c1' }))).toEqual({ error })
      core.fill.mockResolvedValue({ status, body: {} })
      expect(await saveAmount(null, form({ id: 'o1', amount: '5000' }))).toEqual({ error })
      core.act.mockResolvedValue({ status, body: {} })
      expect(await sendToClient(null, form({ id: 'o1' }))).toEqual({ error })
      expect(await sendBack(null, form({ id: 'o1', reason: 'Le montant.' }))).toEqual({ error })
    }
  })

  it('says the order moved when it no longer offers the attestation, without writing', async () => {
    core.subscription.mockResolvedValue({ id: 'o1', status: 'cancelled', actions: [] })
    core.timelineRead.mockResolvedValue([])
    const attest = form({
      id: 'o1',
      holderId: 'h1',
      assessed: 'on',
      suitable: 'on',
      delivered: 'on',
      solicitation: 'no',
      reportKey: 'holders/h1/k',
      reportType: 'application/pdf',
      reportTitle: 'adequation.pdf',
    })
    expect(await attestOrder(null, attest)).toEqual({
      error: 'changed',
    })
    expect(core.fill).not.toHaveBeenCalled()
  })
})
