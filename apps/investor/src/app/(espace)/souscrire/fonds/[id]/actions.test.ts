import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: the draft written is recorded and answers what the test set.
const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 201, body: {} }
let holder: string | null = 'h-camille'
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  holderId: async () => holder,
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return answer
  },
}))
const redirected: string[] = []
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    redirected.push(path)
    throw new Error('NEXT_REDIRECT')
  },
}))

const { startInstitutional, startSubscription } = await import('./actions')

beforeEach(() => {
  writes.length = 0
  redirected.length = 0
  holder = 'h-camille'
})

describe('INV-31 « Souscrire »', () => {
  it('opens a draft of the session’s holder in the class, then the journey’s first step', async () => {
    answer = { status: 201, body: { id: 's-1' } }
    await expect(startSubscription('c-a', null)).rejects.toThrow('NEXT_REDIRECT')
    expect(writes).toEqual([
      { path: 'subscriptions', body: { holderId: 'h-camille', shareClassId: 'c-a' } },
    ])
    expect(redirected).toEqual(['/souscrire/s-1/informations'])
  })

  it('keeps core’s refusal for the page to say, and goes nowhere', async () => {
    answer = { status: 422, body: { fields: { shareClassId: 'adviser_only' } } }
    expect(await startSubscription('c-a', null)).toEqual({
      ok: false,
      status: 422,
      error: undefined,
      gate: undefined,
      fields: { shareClassId: 'adviser_only' },
    })
    expect(redirected).toEqual([])
  })

  it('says a draft written without its id is a failure, never a success', async () => {
    answer = { status: 201, body: {} }
    expect(await startSubscription('c-a', null)).toEqual({ ok: false, status: 502 })
    answer = { status: 201, body: { id: '../../connexion' } }
    expect(await startSubscription('c-a', null)).toEqual({ ok: false, status: 502 })
    expect(redirected).toEqual([])
  })

  it('writes nothing for a session with no holder', async () => {
    holder = null
    expect(await startSubscription('c-a', null)).toEqual({ ok: false, status: 403 })
    expect(writes).toEqual([])
  })
})

describe('« Souscrire » of an LP team member', () => {
  it('opens a subscription of the group in the class, then the tunnel’s vehicle phase', async () => {
    answer = { status: 201, body: { id: 's-2' } }
    await expect(startInstitutional('g-1', 'f-1', 'c-a', null)).rejects.toThrow('NEXT_REDIRECT')
    expect(writes).toEqual([
      {
        path: 'subscriptions',
        body: { clientGroupId: 'g-1', fundId: 'f-1', shareClassId: 'c-a' },
      },
    ])
    expect(redirected).toEqual(['/engagement/s-2/entite'])
  })

  it('keeps core’s refusal, and never follows an id of another form', async () => {
    answer = { status: 403, body: {} }
    expect(await startInstitutional('g-1', 'f-1', 'c-a', null)).toMatchObject({
      ok: false,
      status: 403,
    })
    answer = { status: 201, body: { id: '../../connexion' } }
    expect(await startInstitutional('g-1', 'f-1', 'c-a', null)).toEqual({ ok: false, status: 502 })
    expect(redirected).toEqual([])
  })
})
