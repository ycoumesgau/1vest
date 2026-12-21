import { describe, expect, it, vi } from 'vitest'
import type { Subscription } from '../../../lib/core'

// `core`'s reads stood in for, and counted: a holder with a file in review.
const holderOf = vi.fn(async (_id: string) => ({ file: { id: 'file-1', status: 'in_review' } }))
const fileOf = vi.fn(async (_id: string) => null)
vi.mock('../../../lib/core', () => ({
  holderOf: (id: string) => holderOf(id),
  fileOf: (id: string) => fileOf(id),
  funds: async () => new Map(),
  subscriptionOf: async () => null,
}))
vi.mock('../../../lib/subjects', () => ({
  nameOfHolder: async (_id: string, given?: string) => given ?? '',
  adviserOf: async () => ({ name: null, firm: null }),
}))

const { bareLineOf, lineOf, withFile } = await import('./rows')

const order = {
  id: 'sub-1',
  holderId: 'holder-1',
  holderName: 'Camille Vasseur',
  fundId: 'fund-1',
  shareClassId: 'class-1',
  statusChangedAt: '2026-12-01T10:00:00Z',
  fileGate: null,
} as unknown as Subscription

describe("BO-20's lines", () => {
  it('read no holder nor file for the filters and the board', async () => {
    holderOf.mockClear()
    fileOf.mockClear()
    const line = await bareLineOf(order)
    expect(line.name).toBe('Camille Vasseur')
    expect(line.fileStatus).toBeNull()
    expect(holderOf).not.toHaveBeenCalled()
    expect(fileOf).not.toHaveBeenCalled()
  })

  it("add the file's gate to a line of the page shown, as the full line has it", async () => {
    holderOf.mockClear()
    const gated = await withFile(await bareLineOf(order))
    expect(holderOf).toHaveBeenCalledTimes(1)
    expect(fileOf).toHaveBeenCalledWith('file-1')
    expect(gated.fileStatus).not.toBeNull()
    expect(gated).toEqual(await lineOf(order))
  })
})
