import { describe, expect, it, vi } from 'vitest'

// INV-34 never draws an institutional order in the retail steps: its tracking opens its tunnel.
const order = { channel: 'institutional' }
vi.mock('@/lib/order', () => ({
  loadOrder: async () => ({
    sub: { id: 'o1', ...order },
    fund: null,
    shareClass: null,
    timeline: [],
    owner: null,
    prepared: false,
  }),
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
vi.mock('@/lib/tunnel', () => ({ institutionalPath: async () => '/engagement/o1/engagement' }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`)
  },
  notFound: () => {
    throw new Error('notFound')
  },
}))

const { default: Tracking } = await import('./page')

describe('INV-34 for an institutional order', () => {
  it('opens its tunnel where it stands, never the retail steps', async () => {
    await expect(Tracking({ params: Promise.resolve({ id: 'o1' }) })).rejects.toThrow(
      'redirect:/engagement/o1/engagement',
    )
  })
})
