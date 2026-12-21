import { describe, expect, it, vi } from 'vitest'

// « Valider le bloc » (BO-41 on an update, D3 v172): the form names the block and the version
// compliance read; `core` takes the version as a number. `core` and Next stood in for.
const core = vi.hoisted(() => ({ write: vi.fn(), subscriptionOf: vi.fn() }))
vi.mock('../../lib/core', () => core)
vi.mock('../../lib/copilot', () => ({ decideDraft: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))

const { fileAction } = await import('./actions')

const form = (values: Record<string, string>) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(values)) data.set(k, v)
  return data
}

describe('« Valider le bloc »', () => {
  it('sends the block and its version, as a number, and nothing for a version that is none', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    const base = { file: 'f1', action: 'validate_block', back: '/conformite/dossiers/f1' }
    await expect(fileAction(form({ ...base, kind: 'contact', version: '3' }))).rejects.toThrow(
      /redirect/,
    )
    await expect(fileAction(form({ ...base, kind: 'contact', version: 'x' }))).rejects.toThrow(
      /redirect/,
    )
    expect(core.write.mock.calls).toEqual([
      ['files/f1/actions/validate_block', { kind: 'contact', version: 3 }],
      ['files/f1/actions/validate_block', { kind: 'contact' }],
    ])
  })
})
