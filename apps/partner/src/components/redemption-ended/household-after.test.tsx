// A household's tab lays what the page gives over its members' tabs: an ended request's panel
// (D2 v182 `PAR-21-rachat-fin`), given the members' holders.
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
}))
vi.mock('next/link', () => ({ default: ({ children }: { children: ReactNode }) => children }))
vi.mock('../../lib/core', () => ({
  partner: {
    household: async () => ({
      subscribers: [
        { holderId: 'h-a', name: 'Thibault Lescure' },
        { holderId: 'h-b', name: 'Hélène Lescure' },
      ],
    }),
  },
}))

const { HouseholdTab } = await import('../household-tabs')

describe('HouseholdTab', () => {
  it('ends with what `after` gives for its members', async () => {
    const seen: string[][] = []
    const node = (await HouseholdTab({
      id: 'm-lescure',
      locale: 'fr',
      tab: 'portefeuille',
      render: () => null,
      after: (ids) => {
        seen.push(ids)
        return <aside id="over" />
      },
    })) as ReactElement<{ children: unknown[] }>
    expect(seen).toEqual([['h-a', 'h-b']])
    const last = node.props.children.at(-1)
    expect(isValidElement(last) && (last.props as { id?: string }).id).toBe('over')
  })
})
