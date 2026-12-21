import { describe, expect, it, vi } from 'vitest'

// `core` stood in for: each write is recorded.
const writes: { path: string; body: unknown; method?: string }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 204, body: {} }
vi.mock('@/lib/core', async () => ({
  at: (parts: TemplateStringsArray, ...ids: string[]) =>
    parts.reduce((path, part, i) => path + (i > 0 ? ids[i - 1] : '') + part, ''),
  write: async (path: string, body: unknown, method?: string) => {
    writes.push({ path, body, method })
    return answer
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('@/lib/code-issued', () => ({}))

const { deleteDraft } = await import('./actions')

describe('INV-34 « Supprimer ce brouillon » as sent to core (D1 v236 `SuiviBrouillonSupprimer`)', () => {
  it('deletes the draft, and keeps core’s refusal of one she may not delete', async () => {
    expect(await deleteDraft('o1')).toEqual({ ok: true })
    expect(writes).toEqual([{ path: 'subscriptions/o1', body: undefined, method: 'DELETE' }])
    answer = { status: 409, body: { error: 'not_a_draft' } }
    expect(await deleteDraft('o1')).toMatchObject({ ok: false, status: 409 })
  })
})
