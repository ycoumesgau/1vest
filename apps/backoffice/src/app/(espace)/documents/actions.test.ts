import { beforeEach, describe, expect, it, vi } from 'vitest'

// « Retirer le document » (D3 v202 #865): `core`'s answer to the withdrawal, as the dialog says
// it. `core`, Next's redirect and cache are stood in for.
const core = vi.hoisted(() => ({ write: vi.fn() }))
vi.mock('../../../lib/core', () => core)
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }))
vi.mock('next/cache', () => cache)
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))

const { readDocument, withdrawDocument } = await import('./actions')

const answer = (status: number, body: unknown = {}) =>
  core.write.mockResolvedValue({ status, body })

describe('withdrawDocument', () => {
  beforeEach(() => {
    core.write.mockReset()
    cache.revalidatePath.mockReset()
  })

  it('withdraws with the reason, then refreshes the list', async () => {
    answer(200)
    expect(await withdrawDocument('d 2', 'Doublon')).toEqual({ ok: true })
    expect(core.write).toHaveBeenCalledWith('documents/d%202', { reason: 'Doublon' }, 'DELETE')
    expect(cache.revalidatePath).toHaveBeenCalledWith('/documents')
  })

  it('says each refusal by its cause, and changes nothing on screen', async () => {
    const cases: [number, unknown, string][] = [
      [400, { fields: { reason: 'too_long' } }, 'too_long'],
      [400, { fields: { reason: 'required' } }, 'required'],
      [403, {}, 'right'],
      [404, {}, 'gone'],
      [409, {}, 'failed'],
      [500, {}, 'failed'],
    ]
    for (const [status, body, error] of cases) {
      answer(status, body)
      expect(await withdrawDocument('d2', 'Doublon')).toEqual({ error })
    }
    expect(cache.revalidatePath).not.toHaveBeenCalled()
  })

  it('sends a signed-out session to sign in', async () => {
    answer(401)
    await expect(withdrawDocument('d2', 'Doublon')).rejects.toThrow('redirect /connexion')
  })
})

describe('readDocument', () => {
  beforeEach(() => core.write.mockReset())

  it('tells a PDF locked by a password from one it cannot read (D3 v203 state 1)', async () => {
    answer(400, { fields: { file: 'locked' } })
    expect(await readDocument('k1')).toEqual({ error: 'locked' })
    answer(400, { fields: { file: 'unreadable' } })
    expect(await readDocument('k1')).toEqual({ error: 'content' })
    answer(429, { error: 'daily_cap' })
    expect(await readDocument('k1')).toEqual({ error: 'daily_cap' })
    answer(503)
    expect(await readDocument('k1')).toEqual({ error: 'unavailable' })
  })
})
