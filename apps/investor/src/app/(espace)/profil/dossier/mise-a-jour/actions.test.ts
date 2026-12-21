import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: what is written is recorded, and answers what the test set.
const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 200, body: {} }
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  holderId: async () => 'h-1',
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return answer
  },
  api: {},
}))

const { cancelUpdate, discardBlock, openUpdate, renewIdentity } = await import('./actions')

beforeEach(() => {
  writes.length = 0
  answer = { status: 200, body: {} }
})

describe('INV-101’s « Modifier » on a file « À jour » (#920 lot 5)', () => {
  it('opens the update for her situation, in one call of `core`', async () => {
    expect(await openUpdate('f-1', 'wealth_and_source_of_funds')).toEqual({ ok: true })
    expect(writes).toEqual([
      { path: 'files/f-1/actions/open_update', body: { block: 'wealth_and_source_of_funds' } },
    ])
  })

  it('gives a refusal’s status, so that the screen says it by its class', async () => {
    answer = { status: 409, body: {} }
    expect(await openUpdate('f-1', 'wealth_and_source_of_funds')).toEqual({
      ok: false,
      status: 409,
    })
  })

  it('sends nothing for a file id or a block it does not take', async () => {
    expect(await openUpdate('../f', 'wealth_and_source_of_funds')).toEqual({ ok: false })
    expect(await openUpdate('f-1', 'identity' as unknown as 'wealth_and_source_of_funds')).toEqual({
      ok: false,
    })
    expect(writes).toEqual([])
  })

  it('« Remplacer la pièce » opens the update for her piece (#920 lot 1)', async () => {
    expect(await renewIdentity('f-1')).toEqual({ ok: true })
    expect(writes).toEqual([{ path: 'files/f-1/actions/renew_identity', body: {} }])
  })
})

describe('the way out of an update she opened (#974)', () => {
  it('« Annuler la modification » is one call of `core`, its refusal given by its status', async () => {
    expect(await cancelUpdate('f-1')).toEqual({ ok: true })
    answer = { status: 409, body: {} }
    expect(await cancelUpdate('f-1')).toEqual({ ok: false, status: 409 })
    expect(await cancelUpdate('../f')).toEqual({ ok: false })
    expect(writes).toEqual([
      { path: 'files/f-1/actions/cancel_update', body: {} },
      { path: 'files/f-1/actions/cancel_update', body: {} },
    ])
  })

  it('« Annuler mes changements » puts back her situation, and nothing else', async () => {
    expect(await discardBlock('f-1', 'wealth_and_source_of_funds')).toEqual({ ok: true })
    expect(await discardBlock('../f', 'wealth_and_source_of_funds')).toEqual({ ok: false })
    expect(await discardBlock('f-1', 'contact' as unknown as 'wealth_and_source_of_funds')).toEqual(
      { ok: false },
    )
    expect(writes).toEqual([
      { path: 'files/f-1/actions/discard_block', body: { kind: 'wealth_and_source_of_funds' } },
    ])
  })
})
