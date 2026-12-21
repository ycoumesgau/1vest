import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core`, the drafts' client and Next stood in for: a request sent from BO-24 with the copilot's
// draft still offered dismisses it (BO-46: each suggestion is accepted or dismissed, and logged).
const core = vi.hoisted(() => ({ write: vi.fn(), subscriptionOf: vi.fn() }))
vi.mock('../../lib/core', () => core)
const drafts = vi.hoisted(() => ({ decideDraft: vi.fn(async () => true) }))
vi.mock('../../lib/copilot', () => drafts)
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))

const { fileAction, subscriptionAction } = await import('./actions')

const ID = '11111111-2222-4333-8444-555555555555'
const form = (values: Record<string, string>) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(values)) data.set(k, v)
  return data
}
const request = {
  action: 'request_info',
  back: '/x/demande',
  subject: '12. Données saisies',
  message: 'Bonjour',
}

beforeEach(() => {
  core.write.mockReset()
  drafts.decideDraft.mockClear()
})

describe('a request sent while the copilot’s draft is still offered', () => {
  it('dismisses the draft once the request is sent, on a subscription and on a file', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    await expect(
      subscriptionAction(form({ ...request, subscription: 's1', draft: ID })),
    ).rejects.toThrow(/redirect/)
    await expect(fileAction(form({ ...request, file: 'f1', draft: ID }))).rejects.toThrow(
      /redirect/,
    )
    expect(drafts.decideDraft.mock.calls).toEqual([
      [ID, 'dismiss'],
      [ID, 'dismiss'],
    ])
  })
  it('leaves it offered when `core` refused the request, and asks nothing without a draft', async () => {
    core.write.mockResolvedValue({ status: 422, body: { error: 'invalid', fields: {} } })
    await expect(
      subscriptionAction(form({ ...request, subscription: 's1', draft: ID })),
    ).rejects.toThrow(/redirect/)
    core.write.mockResolvedValue({ status: 200, body: {} })
    await expect(subscriptionAction(form({ ...request, subscription: 's1' }))).rejects.toThrow(
      /redirect/,
    )
    expect(drafts.decideDraft).not.toHaveBeenCalled()
  })
})
