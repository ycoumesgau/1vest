import type { ReactElement, ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

// The signed-in pages' layout hands the shell the institutional perimeter `groupScope` gives
// (D1 v261 `Navigation`), and nothing when it gives none; an access that ended, the space with no
// navigation in place of every page (D1 v257 `GroupeSansEntite`, #647).

const ended = {
  group: { id: 'g1', name: 'Groupe Montclar' },
  endedAt: '2027-03-31',
  revoked: false,
  endsAt: '2027-03-31',
  setBy: 'Hugues Montclar',
  revokedBy: null,
  admins: ['Hugues Montclar'],
}
const state = { scope: null as ReactNode, ended: null as typeof ended | null }
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
  SpaceLayout: () => null,
}))
vi.mock('@1vest/portal/native/mount', () => ({
  ShellSignedIn: () => <span id="natif" />,
}))
vi.mock('@/components/group-scope', () => ({ groupScope: async () => state.scope }))
vi.mock('@/lib/group', async (actual) => ({
  ...(await actual<typeof import('@/lib/group')>()),
  endedAccess: async () => state.ended,
}))
vi.mock('@/lib/core', async (actual) => {
  const real = await actual<typeof import('@/lib/core')>()
  return { ...real, api: { ...real.api, glossary: async () => [] } }
})
vi.mock('@/lib/face-id-actions', () => ({ relayDevice: vi.fn() }))
const { default: Layout } = await import('./(espace)/layout')

const propsOf = async () =>
  ((await Layout({ children: null })) as ReactElement<{ scope?: ReactNode; bare?: ReactNode }>)
    .props
const scopeOf = async () => (await propsOf()).scope

describe('the space’s perimeter', () => {
  it('reaches the shell', async () => {
    state.scope = <span id="perimetre" />
    expect(await scopeOf()).toBe(state.scope)
  })

  it('is absent outside the institutional mode', async () => {
    state.scope = null
    expect(await scopeOf()).toBe(undefined)
  })
})

describe('an access that ended', () => {
  it('replaces the pages with its screen, the app still told the session is signed in', async () => {
    state.ended = ended
    const bare = (await propsOf()).bare
    const { renderToStaticMarkup } = await import('react-dom/server')
    expect(renderToStaticMarkup(bare as ReactElement).startsWith('<span id="natif"></span>')).toBe(
      true,
    )
    expect(
      renderToStaticMarkup(bare as ReactElement).includes(
        'Vous n’avez plus accès au Groupe Montclar',
      ),
    ).toBe(true)
  })

  it('leaves them when the read gives none', async () => {
    state.ended = null
    expect((await propsOf()).bare).toBe(undefined)
  })
})
