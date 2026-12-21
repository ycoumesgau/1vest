import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Vehicle } from '@/lib/tunnel'

// INV-60's « Continuer » refused: the step read again says why (D1 v271 `VehiculeEtats`).

const core = vi.hoisted(() => ({
  status: 409,
  after: null as Vehicle | null | Error,
}))
const revalidatePath = vi.hoisted(() => vi.fn())
vi.mock('next/cache', () => ({ revalidatePath }))
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
vi.mock('@/lib/tunnel', async (load) => {
  const real = await load<typeof import('@/lib/tunnel')>()
  return {
    ...real,
    chooseVehicle: async () => ({ status: core.status, body: {} }),
    readVehicle: async () => {
      if (core.after instanceof Error) throw core.after
      return core.after
    },
  }
})
const { choose } = await import('./actions')

const nb = ' '
const vehicle = (over: Partial<Vehicle>): Vehicle => ({
  subscriptionId: 's-1',
  chosen: null,
  chosenAt: null,
  chosenBy: null,
  chosenByYou: false,
  choosing: true,
  entities: [{ holderId: 'h-sc', name: 'SC Montclar Patrimoine' } as Vehicle['entities'][number]],
  ...over,
})
const go = () => choose('s-1', 'h-sas', 'holding')

beforeEach(() => {
  core.status = 409
  core.after = null
})

describe('INV-60, why a choice was refused', () => {
  it('names who chose first, what and when', async () => {
    core.after = vehicle({
      choosing: false,
      chosen: 'h-sc',
      chosenBy: 'Lionel Faverolle',
      chosenAt: '2026-12-06T08:52:00Z',
    })
    expect(await go()).toEqual({
      ok: false,
      why: 'taken',
      body: `Lionel${nb}Faverolle a choisi SC Montclar Patrimoine à${nb}09:52, juste avant vous. Votre choix reste affiché, mais il n’est pas enregistré. Pour en changer, voyez avec Lionel${nb}Faverolle.`,
    })
  })

  it('says the right was lost when the step is no longer the reader’s', async () => {
    core.after = null
    expect(await go()).toEqual({ ok: false, why: 'lost' })
    core.after = vehicle({ choosing: false })
    expect(await go()).toEqual({ ok: false, why: 'lost' })
  })

  it('lets the reader try again otherwise', async () => {
    core.after = vehicle({})
    expect(await go()).toEqual({ ok: false, why: 'failed' })
    // Chosen, but nothing to name: no sentence with a hole.
    core.after = vehicle({ choosing: false, chosen: 'h-sc', chosenBy: null, chosenAt: null })
    expect(await go()).toEqual({ ok: false, why: 'failed' })
    core.after = new Error('core answered 503 to a read')
    expect(await go()).toEqual({ ok: false, why: 'failed' })
    core.status = 503
    core.after = null
    expect(await go()).toEqual({ ok: false, why: 'failed' })
    expect(await choose('s-1', 'h-sas', 'not-a-kind')).toEqual({ ok: false, why: 'failed' })
  })

  it('reads nothing again after a refusal that is not of the order', async () => {
    core.after = vehicle({ choosing: false })
    for (const status of [400, 401, 503]) {
      core.status = status
      expect(await go()).toEqual({ ok: false, why: 'failed' })
    }
  })

  it('never says the reader chose just before themself', async () => {
    const own = { choosing: false, chosenByYou: true, chosenBy: 'Paul Estève' }
    core.after = vehicle({ ...own, chosen: 'h-sas', chosenAt: '2026-12-06T08:52:00Z' })
    revalidatePath.mockClear()
    expect(await go()).toEqual({ ok: true })
    expect(revalidatePath).toHaveBeenCalledWith('/engagement/s-1', 'layout')
    core.after = vehicle({ ...own, chosen: 'h-sc', chosenAt: '2026-12-06T08:52:00Z' })
    expect(await go()).toEqual({ ok: false, why: 'failed' })
  })

  it('names no entity it cannot read', async () => {
    core.after = vehicle({
      choosing: false,
      chosen: 'h-other',
      chosenBy: 'Lionel Faverolle',
      chosenAt: '2026-12-06T08:52:00Z',
    })
    expect(await go()).toEqual({ ok: false, why: 'failed' })
  })

  it('goes on once saved', async () => {
    core.status = 201
    expect(await go()).toEqual({ ok: true })
  })
})
