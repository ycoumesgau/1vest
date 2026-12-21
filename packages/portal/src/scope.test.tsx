import type { ReactElement, ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SpaceLayout } from './server'

// The layout of a portal's space hands its shell the perimeter the app gives it (D1 v261).
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (name === 'iv_session' ? { value: 'tok' } : undefined),
  }),
  headers: async () => new Headers(),
}))

const me = {
  user: {
    id: 'u1',
    displayName: 'Delphine Arnaud-Sarrazin',
    locale: 'fr',
    audience: 'investor',
    noticeAcceptedAt: '2026-11-29T09:00:00.000Z',
  },
  grants: [],
  firms: [],
  staffRoles: [],
}
beforeEach(() => {
  vi.stubEnv('CORE_URL', 'http://core.test')
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/v1/investor/me')) return Response.json(me)
    if (url.endsWith('/v1/investor/counts')) return Response.json({ sections: {}, unread: 0 })
    return Response.json({})
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const shellOf = async (scope?: ReactNode) => {
  const layout = (await SpaceLayout({
    audience: 'investor',
    scope,
    children: null,
  })) as ReactElement<{
    children: ReactElement<{ scope?: ReactNode }>
  }>
  return layout.props.children
}

describe('the space’s perimeter', () => {
  it('reaches the shell as the app gave it', async () => {
    const scope = <span id="perimetre" />
    expect((await shellOf(scope)).props.scope).toBe(scope)
  })

  it('is absent when the app gives none', async () => {
    expect((await shellOf()).props.scope).toBe(undefined)
  })
})
