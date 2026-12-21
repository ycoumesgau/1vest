import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: each write is recorded, and answers what the test set per path.
const writes: { path: string; body: unknown }[] = []
const answers = new Map<string, number>()
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  holderId: async () => 'h-1',
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return { status: answers.get(path) ?? 200, body: {} }
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))

const { answerInvitation, askAnotherAdviser } = await import('./actions')

beforeEach(() => {
  writes.length = 0
  answers.clear()
})

describe('INV-03 « Un conseiller vous invite » as sent to core', () => {
  it('accepts the invitation by its id, and shows her direct orders only when she chose to', async () => {
    expect(await answerInvitation('inv-1', 'accept')).toEqual({ ok: true })
    expect(writes).toStrictEqual([{ path: 'invitations/accept', body: { invitationId: 'inv-1' } }])
    writes.length = 0
    expect(await answerInvitation('inv-1', 'accept', true)).toEqual({ ok: true })
    expect(writes).toStrictEqual([
      { path: 'invitations/accept', body: { invitationId: 'inv-1' } },
      { path: 'holders/h-1/actions/show-direct-orders', body: { shown: true } },
    ])
  })

  it('shows nothing to a firm whose invitation core refused', async () => {
    answers.set('invitations/accept', 409)
    // Its status goes back to the screen, which says why (#897 lot E).
    expect(await answerInvitation('inv-1', 'accept', true)).toEqual({ ok: false, status: 409 })
    expect(writes.map((w) => w.path)).toEqual(['invitations/accept'])
  })

  it('declines it, and sends nothing for an id that is not one', async () => {
    expect(await answerInvitation('inv-1', 'decline')).toEqual({ ok: true })
    expect(writes).toStrictEqual([{ path: 'invitations/inv-1/actions/decline', body: {} }])
    expect(await answerInvitation('../x', 'decline')).toEqual({ ok: false })
    answers.set('invitations/inv-1/actions/decline', 404)
    expect(await answerInvitation('inv-1', 'decline')).toEqual({ ok: false, status: 404 })
    expect(writes.length).toBe(2)
  })

  it('sends nothing for an answer or a switch the page does not send', async () => {
    const call = answerInvitation as (...args: unknown[]) => Promise<{ ok: boolean }>
    expect(await call('inv-1', 'maybe')).toEqual({ ok: false })
    expect(await call('inv-1', 'accept', 'false')).toEqual({ ok: false })
    expect(await call(['inv-1'], 'decline')).toEqual({ ok: false })
    expect(writes).toEqual([])
  })

  it('asks for another adviser on her request, and says back the address 1vest writes to', async () => {
    expect(await askAnotherAdviser('req-1', 'ines@exemple.fr')).toEqual({
      ok: true,
      to: 'ines@exemple.fr',
    })
    expect(writes).toStrictEqual([{ path: 'adviser-requests/req-1/actions/another', body: {} }])
    answers.set('adviser-requests/req-1/actions/another', 409)
    expect(await askAnotherAdviser('req-1', 'ines@exemple.fr')).toEqual({ ok: false, status: 409 })
    expect(await askAnotherAdviser('../x', 'ines@exemple.fr')).toEqual({ ok: false })
    expect(writes.length).toBe(2)
  })
})
