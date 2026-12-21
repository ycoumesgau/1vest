import type { NavLink } from '@1vest/ui'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SpaceLayout } from '../server'

// The investor's menu and tab bar say what « Portefeuille »'s count holds (D1 v276
// `NavigationRachatEtats`, `Navigation`, `MNav`; #774); the partner's keep the kit's words.
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (name === 'iv_session' ? { value: 'tok' } : undefined),
  }),
  headers: async () => new Headers(),
}))

const meOf = (audience: 'investor' | 'partner', lp = false) => ({
  user: {
    id: 'u1',
    displayName: 'Camille Vasseur',
    locale: 'fr',
    audience,
    noticeAcceptedAt: '2026-11-29T09:00:00.000Z',
  },
  grants: lp ? [{ scope: 'client_group', role: 'signatory', clientGroupId: 'g1' }] : [],
  firms: [],
  staffRoles: [],
})
const section = (kinds: Record<string, number>) => ({
  block: 0,
  todo: Object.values(kinds).reduce((a, b) => a + b, 0),
  info: 0,
  unread: 0,
  kinds,
})
const KINDS = { 'subscription.awaiting_signature': 1, 'redemption.awaiting_confirmation': 1 }

beforeEach(() => vi.stubEnv('CORE_URL', 'http://core.test'))
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const shellOf = async (
  audience: 'investor' | 'partner',
  sections: Record<string, unknown>,
  lp = false,
) => {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith(`/v1/${audience}/me`)) return Response.json(meOf(audience, lp))
    if (url.endsWith(`/v1/${audience}/counts`)) return Response.json({ sections, unread: 0 })
    return Response.json({})
  })
  const layout = (await SpaceLayout({ audience, children: null })) as ReactElement<{
    children: ReactElement<{ groups: { items: NavLink[] }[]; tabs?: NavLink[] }>
  }>
  return layout.props.children.props
}

describe('what the investor’s « Portefeuille » says', () => {
  it('names the subscription to sign and the redemption request to confirm, menu and tabs', async () => {
    const shell = await shellOf('investor', { portfolio: section(KINDS) })
    const words = ', 2 actions à faire : 1 souscription à signer, 1 demande de rachat à confirmer'
    const menu = shell.groups.flatMap((g) => g.items).find((i) => i.href === '/portefeuille')
    expect(menu?.said).toBe(words)
    expect(menu?.parts).toEqual({ block: 0, todo: 2, info: 0, unread: 0 })
    expect(shell.tabs?.find((i) => i.href === '/portefeuille')?.said).toBe(words)
  })

  it('leaves the kit’s words to another section, and to another kind', async () => {
    const shell = await shellOf('investor', {
      portfolio: section({ 'subscription.draft': 1 }),
      documents: section(KINDS),
    })
    const items = shell.groups.flatMap((g) => g.items)
    expect(items.find((i) => i.href === '/portefeuille')?.said).toBe(undefined)
    expect(items.find((i) => i.href === '/documents')?.said).toBe(undefined)
  })

  it('is the investor’s only', async () => {
    const shell = await shellOf('partner', { subscriptions: section(KINDS) })
    const saids = shell.groups.flatMap((g) => g.items).map((i) => i.said)
    expect(saids.every((s) => s === undefined)).toBe(true)
  })
})

describe('what an LP team’s « Portefeuille » says (D1 v286 `Navigation`, `MNav`)', () => {
  it('names the calls to pay, in the menu and in the phone’s tab bar', async () => {
    const shell = await shellOf(
      'investor',
      { commitments: section({ 'capital_call.to_pay': 1 }) },
      true,
    )
    const words = ', 1 action à faire : 1 appel de fonds à payer'
    const menu = shell.groups.flatMap((g) => g.items).find((i) => i.href === '/engagements')
    expect(menu?.said).toBe(words)
    const tab = shell.tabs?.find((i) => i.href === '/engagements')
    expect(Boolean(tab)).toBe(true)
    expect(tab?.said).toBe(words)
  })

  it('adds what `core` still counts under « portfolio » for the team’s holders', async () => {
    const shell = await shellOf(
      'investor',
      {
        commitments: section({ 'capital_call.to_pay': 1 }),
        portfolio: section({ 'redemption.awaiting_confirmation': 1 }),
      },
      true,
    )
    const menu = shell.groups.flatMap((g) => g.items).find((i) => i.href === '/engagements')
    expect(menu?.parts).toEqual({ block: 0, todo: 2, info: 0, unread: 0 })
    expect(menu?.said).toBe(
      ', 2 actions à faire : 1 demande de rachat à confirmer, 1 appel de fonds à payer',
    )
  })
})
