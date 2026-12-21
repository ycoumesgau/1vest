import { beforeEach, describe, expect, it, vi } from 'vitest'

// INV-67's writes: only what the phase knows leaves the portal, to the route `core` serves, and
// `core`'s refusal comes back as it is.

const calls = vi.hoisted(() => [] as { path: string; body: unknown; method?: string }[])
const answer = vi.hoisted(() => ({ status: 200, body: {} as Record<string, unknown> }))
const revalidatePath = vi.hoisted(() => vi.fn())
vi.mock('next/cache', () => ({ revalidatePath }))
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
vi.mock('@/lib/core', async (load) => {
  const real = await load<typeof import('@/lib/core')>()
  return {
    ...real,
    write: async (path: string, body: unknown, method?: string) => {
      calls.push({ path, body, method })
      return { status: answer.status, body: answer.body }
    },
  }
})
const { acceptGroup, confirmAmount, openDocument, saveAmount, unconfirmAmount } = await import(
  './actions'
)

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'

beforeEach(() => {
  calls.length = 0
  answer.status = 200
  answer.body = {}
  revalidatePath.mockReset()
})

describe('INV-67, the writes', () => {
  it('records a document opened, in its version', async () => {
    expect(await openDocument(ID, 'kid', '2026-02-01')).toEqual({ ok: true })
    expect(calls).toEqual([
      {
        path: `subscriptions/${ID}/fund-documents`,
        body: { category: 'kid', version: '2026-02-01' },
        method: undefined,
      },
    ])
    expect(revalidatePath).toHaveBeenCalledWith(`/engagement/${ID}`, 'layout')
  })

  it('accepts one group on behalf of the entity', async () => {
    expect(await acceptGroup(ID, 'documents')).toEqual({ ok: true })
    expect(calls).toEqual([
      {
        path: `subscriptions/${ID}/declarations`,
        body: { groups: ['documents'] },
        method: undefined,
      },
    ])
  })

  it('sets the amount in cents, by PUT', async () => {
    expect(await saveAmount(ID, 500_000_000)).toEqual({ ok: true })
    expect(calls).toEqual([
      {
        path: `subscriptions/${ID}/commitment-amount`,
        body: { amount: 500_000_000 },
        method: 'PUT',
      },
    ])
  })

  it('confirms 1vest’s amount by PUT, and withdraws it by DELETE (#721 point 26)', async () => {
    expect(await confirmAmount(ID, 500_000_000)).toEqual({ ok: true })
    expect(await unconfirmAmount(ID)).toEqual({ ok: true })
    expect(calls).toEqual([
      {
        path: `subscriptions/${ID}/commitment-amount`,
        body: { amount: 500_000_000 },
        method: 'PUT',
      },
      {
        path: `subscriptions/${ID}/commitment-amount/confirmation`,
        body: undefined,
        method: 'DELETE',
      },
    ])
    expect(revalidatePath).toHaveBeenCalledWith(`/engagement/${ID}`, 'layout')
  })

  it('sends nothing the phase does not know', async () => {
    expect((await openDocument(ID, 'prospectus', 'v')).ok).toBe(false)
    expect((await openDocument(ID, 'kid', '  ')).ok).toBe(false)
    // A server action is a public endpoint: a value that is not a string is refused, not thrown.
    expect((await openDocument(ID, 'kid', 42 as unknown as string)).ok).toBe(false)
    expect((await acceptGroup(ID, 'solicitation')).ok).toBe(false)
    expect(await saveAmount(ID, 12.5)).toEqual({
      ok: false,
      status: 400,
      fields: { amount: 'invalid' },
    })
    expect((await saveAmount(ID, 0)).ok).toBe(false)
    expect(calls).toEqual([])
  })

  it('gives back core’s refusal as it is', async () => {
    answer.status = 400
    answer.body = { error: 'invalid', fields: { amount: 'below_minimum' } }
    expect(await saveAmount(ID, 100)).toEqual({
      ok: false,
      status: 400,
      error: 'invalid',
      gate: undefined,
      fields: { amount: 'below_minimum' },
    })
    answer.status = 409
    answer.body = { error: 'gate_closed', gate: 'signatures' }
    expect(await saveAmount(ID, 100)).toMatchObject({ ok: false, status: 409, gate: 'signatures' })
  })
})
