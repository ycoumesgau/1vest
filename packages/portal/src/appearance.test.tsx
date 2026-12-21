// INV-103 « Apparence » on every page of a portal: this browser's choice, else the account's when
// `core` gives it with the session, else none, which follows the device (Auto).

import { prerender } from 'react-dom/static'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let jar: Record<string, string> = {}
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (name in jar ? { value: jar[name] } : undefined),
  }),
  headers: async () => new Headers(),
}))

let account: string | undefined
beforeEach(() => {
  jar = {}
  account = undefined
  vi.stubEnv('CORE_URL', 'http://core.test')
  vi.stubGlobal('fetch', async (url: string) => {
    if (String(url).endsWith('/me'))
      return Response.json({
        user: {
          id: 'u',
          displayName: 'Camille Vasseur',
          locale: 'fr',
          audience: 'investor',
          appearance: account,
        },
        grants: [],
        firms: [],
        staffRoles: [],
      })
    return Response.json({ profiles: [] })
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const { appearance } = await import('./session')
const { PortalBody } = await import('./server')

describe('the appearance of a page', () => {
  it('follows this browser’s choice before the account’s', async () => {
    jar = { iv_session: 't', iv_appearance: 'dark' }
    account = 'light'
    expect(await appearance('investor')).toBe('dark')
    jar = { iv_session: 't', iv_appearance: 'auto' }
    expect(await appearance('investor')).toBe(null)
    jar = { iv_session: 't' }
    expect(await appearance('investor')).toBe('light')
    account = 'auto'
    expect(await appearance('investor')).toBe(null)
    jar = { iv_appearance: 'sepia' }
    expect(await appearance('investor')).toBe(null)
  })

  it('sets the theme on the page’s root, and none for Auto', async () => {
    const html = async (audience: 'investor' | 'partner' = 'investor') =>
      new Response((await prerender(await PortalBody({ audience, children: null }))).prelude).text()
    jar = { iv_appearance: 'dark' }
    expect((await html()).includes('<html lang="fr" data-theme="dark">')).toBe(true)
    // The investor's setting only: the partner's portal has no page of it (INV-103).
    expect((await html('partner')).includes('data-theme')).toBe(false)
    jar = {}
    expect((await html()).includes('data-theme')).toBe(false)
  })
})
