import type { ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { PortfolioNav } from './portfolio-nav'

// Portefeuille's « Opérations » tab counts the orders to sign and the redemption requests to
// confirm, with the menu's words once a request waits (D1 v276 `NavigationRachatEtats`, #774).
const state = vi.hoisted(() => ({
  subscriptions: [] as { status: string }[],
  counts: null as null | { sections: Record<string, { kinds: Record<string, number> }> },
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
vi.mock('@/lib/core', () => ({
  api: {
    subscriptions: async () => state.subscriptions,
    counts: async () => state.counts,
  },
}))

type Tab = { href: string; count?: number; todo?: boolean; said?: string }
const operations = async () => {
  const nav = (await PortfolioNav({ current: 'overview' })) as ReactElement<{ tabs: Tab[] }>
  return nav.props.tabs.find((t) => t.href === '/portefeuille/operations')
}
const waiting = (n: number) => ({
  sections: { portfolio: { kinds: { 'redemption.awaiting_confirmation': n } } },
})

describe('Portefeuille’s « Opérations » tab', () => {
  it('counts a redemption request to confirm, with the menu’s words', async () => {
    state.subscriptions = []
    state.counts = waiting(1)
    expect(await operations()).toMatchObject({
      count: 1,
      todo: true,
      said: ', 1 action à faire : 1 demande de rachat à confirmer',
    })
  })

  it('adds it to the orders to sign, subscriptions first', async () => {
    state.subscriptions = [{ status: 'awaiting_signature' }, { status: 'under_review' }]
    state.counts = waiting(2)
    expect(await operations()).toMatchObject({
      count: 3,
      said: ', 3 actions à faire : 1 souscription à signer, 2 demandes de rachat à confirmer',
    })
  })

  it('keeps its words for orders to sign alone, and counts nothing without the counts', async () => {
    state.subscriptions = [{ status: 'awaiting_signature' }]
    state.counts = null
    expect(await operations()).toMatchObject({ count: 1, said: ', une souscription à signer' })
    // An answer without sections counts no request either.
    state.counts = {} as never
    expect(await operations()).toMatchObject({ count: 1, said: ', une souscription à signer' })
    state.subscriptions = []
    const tab = await operations()
    expect(tab?.count).toBe(undefined)
    expect(tab?.said).toBe(undefined)
  })
})
