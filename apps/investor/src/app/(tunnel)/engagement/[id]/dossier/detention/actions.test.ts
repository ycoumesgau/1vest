import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: what is written is recorded, and answers what the test set.
const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 200, body: {} }
vi.mock('@/lib/core', async (load) => {
  const real = await load<typeof import('@/lib/core')>()
  return {
    ...real,
    write: async (path: string, body: unknown) => {
      writes.push({ path, body })
      return answer
    },
  }
})
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const { reportLink } = await import('./actions')
const SUB = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const LINK = '0b8e6f1c-2d3a-4b5c-9d6e-7f8a9b0c1d2e'
const DOC = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f'

beforeEach(() => {
  writes.length = 0
  answer = { status: 200, body: {} }
})

describe('« Envoyer le signalement » on a read link (v50 11 d, #1217)', () => {
  it('sends the one choice as core’s list, the text trimmed, the piece joined', async () => {
    expect(
      await reportLink(SUB, LINK, { inexact: 'percent', text: ' 55 %. ', documentId: DOC }),
    ).toEqual({ ok: true })
    expect(writes).toEqual([
      {
        path: `subscriptions/${SUB}/entity-file/ownership/links/${LINK}/report`,
        body: { inexact: ['percent'], text: '55 %.', documentId: DOC },
      },
    ])
  })

  it('refuses before core what core would refuse: no text, an unknown choice or link', async () => {
    expect(await reportLink(SUB, LINK, { inexact: 'percent', text: '  ' })).toEqual({
      ok: false,
      status: 400,
      fields: { text: 'required' },
    })
    expect((await reportLink(SUB, LINK, { inexact: 'percent', text: 'x'.repeat(2001) })).ok).toBe(
      false,
    )
    expect((await reportLink(SUB, LINK, { inexact: 'all' as never, text: 'x' })).ok).toBe(false)
    expect((await reportLink(SUB, '../x', { inexact: 'who', text: 'x' })).ok).toBe(false)
    expect(writes).toEqual([])
  })
})
