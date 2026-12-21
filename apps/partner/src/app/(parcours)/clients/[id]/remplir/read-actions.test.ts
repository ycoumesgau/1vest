// PAR-24 (#933): the piece of a step read once filed, what the adviser's step receives of it.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({
  identityReading: vi.fn(),
  addressReading: vi.fn(),
  bankReading: vi.fn(),
}))
vi.mock('../../../../../lib/core', () => ({ partner: core }))

const { readStepPiece } = await import('./read-actions')

const FILE = '00000000-0000-4000-8000-0000000000f3'
const DOC = '00000000-0000-4000-8000-00000000f001'

beforeEach(() => vi.clearAllMocks())

describe('a step’s piece read', () => {
  it('asks the reading of its kind, and gives the values read, an unsure one as null', async () => {
    core.addressReading.mockResolvedValue({
      status: 200,
      body: { documentId: DOC, line1: '8 rue de l’Essai', city: ' ', type: null, read: 1 },
    })
    const answer = await readStepPiece({ fileId: FILE, piece: 'address', documentId: DOC })
    expect(core.addressReading).toHaveBeenCalledWith(FILE, { documentId: DOC })
    expect(core.identityReading).not.toHaveBeenCalled()
    expect(answer).toEqual({
      ok: true,
      values: { line1: '8 rue de l’Essai', city: null, type: null },
      count: 1,
    })
  })

  it('says the day’s share is spent, or that the reading did not happen', async () => {
    core.bankReading.mockResolvedValueOnce({ status: 429, body: {} })
    expect(await readStepPiece({ fileId: FILE, piece: 'bank', documentId: DOC })).toEqual({
      ok: false,
      unread: 'readings',
    })
    core.identityReading.mockResolvedValueOnce({ status: 503, body: {} })
    expect(await readStepPiece({ fileId: FILE, piece: 'identity', documentId: DOC })).toEqual({
      ok: false,
      unread: 'unavailable',
    })
    core.identityReading.mockRejectedValueOnce(new Error('down'))
    expect((await readStepPiece({ fileId: FILE, piece: 'identity', documentId: DOC })).ok).toBe(
      false,
    )
  })

  it('asks nothing of core for an id or a kind that is not one', async () => {
    for (const input of [
      { fileId: 'x', piece: 'bank', documentId: DOC },
      { fileId: FILE, piece: 'bank', documentId: '../x' },
      { fileId: FILE, piece: 'tax', documentId: DOC },
    ]) {
      expect((await readStepPiece(input)).ok).toBe(false)
    }
    expect(core.bankReading).not.toHaveBeenCalled()
    expect(core.identityReading).not.toHaveBeenCalled()
  })

  it('says which faces an identity piece shows, when core says it', async () => {
    core.identityReading.mockResolvedValue({
      status: 200,
      body: { documentId: DOC, number: 'DEMO1', sides: 'both', read: 1 },
    })
    const answer = await readStepPiece({ fileId: FILE, piece: 'identity', documentId: DOC })
    expect(answer).toEqual({ ok: true, values: { number: 'DEMO1' }, count: 1, sides: 'both' })
    core.identityReading.mockResolvedValue({
      status: 200,
      body: { documentId: DOC, number: 'DEMO1', sides: 'sideways', read: 1 },
    })
    expect(
      await readStepPiece({ fileId: FILE, piece: 'identity', documentId: DOC }),
    ).not.toHaveProperty('sides')
  })
})
