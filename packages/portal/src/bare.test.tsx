import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PublicFrame, SpaceLayout } from './server'

// The space with no navigation (D1 v257 `GroupeSansEntite`): the head with the account, the
// content the app gives in place of the menu and the page, and the footer.
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (name === 'iv_session' ? { value: 'tok' } : undefined),
  }),
  headers: async () => new Headers(),
}))
// What the head hands the kit's AccountMenu: its entries, and whether a bell is asked for.
const seen: { entries: unknown[]; notifications?: unknown }[] = []
vi.mock('@1vest/ui', async (original) => {
  const kit = (await original()) as typeof import('@1vest/ui')
  return {
    ...kit,
    AccountMenu: (props: Parameters<typeof kit.AccountMenu>[0]) => {
      seen.push(props)
      return kit.AccountMenu(props)
    },
  }
})
vi.mock('next/navigation', () => ({
  redirect: () => {
    throw new Error('redirect')
  },
  useRouter: () => ({ refresh: () => {} }),
  usePathname: () => '/',
}))

const me = {
  user: {
    id: 'u1',
    displayName: 'Lionel Faverolle',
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
    // Notifications of the space the person read: none is shown in this state.
    if (url.endsWith('/v1/investor/counts')) return Response.json({ sections: {}, unread: 3 })
    return Response.json({})
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const render = async (bare?: string) =>
  renderToStaticMarkup(
    await SpaceLayout({
      audience: 'investor',
      bare: bare === undefined ? undefined : <p id="fin">{bare}</p>,
      children: <p id="page">la page</p>,
    }),
  )

describe('the space with no navigation', () => {
  it('shows the content given, the head with the account and the footer, no menu nor page', async () => {
    const html = await render('plus d’accès')
    expect(html.includes('<p id="fin">plus d’accès</p>')).toBe(true)
    expect(html.includes('id="page"')).toBe(false)
    expect(html.includes('class="iv-cobrand"')).toBe(true)
    expect(html.includes('<span class="iv-sr">Compte de Lionel Faverolle</span>')).toBe(true)
    expect(html.includes('iv-sidenav')).toBe(false)
    expect(html.includes('<footer')).toBe(true)
    // No bell (D1 v263, #688): its notifications are of a space the person no longer reads.
    expect(html.includes('aria-label="Notifications')).toBe(false)
    expect(html.includes('iv-iconbtn')).toBe(false)
  })

  it('gives the account menu the demo’s entries only, and no notifications (#688)', async () => {
    seen.length = 0
    await render('plus d’accès')
    const props = seen.at(-1)
    expect(props !== undefined && !('notifications' in props)).toBe(true)
    const labels = (props?.entries ?? []).flatMap((e) =>
      typeof e === 'object' && e !== null && 'label' in e ? [(e as { label: string }).label] : [],
    )
    expect(labels).toEqual(['Changer de profil', 'Se déconnecter'])
  })
})

describe('the head of /application (PublicFrame with its own name)', () => {
  it('says « Application mobile » in place of the space (#1107, D1 suite v41)', async () => {
    const html = renderToStaticMarkup(
      await PublicFrame({
        audience: 'investor',
        back: '/application',
        app: 'Application mobile',
        children: <p>application</p>,
      }),
    )
    expect(html.includes('<span class="iv-cobrand__app">Application mobile</span>')).toBe(true)
  })
})

describe('the head of « Bienvenue » (PublicFrame with the account)', () => {
  const frame = async (bell?: boolean) =>
    renderToStaticMarkup(
      await PublicFrame({
        audience: 'investor',
        back: '/bienvenue',
        account: true,
        ...(bell === undefined ? {} : { bell }),
        children: <p>bienvenue</p>,
      }),
    )
  it('keeps its bell by default, and the account alone with `bell={false}` (#688)', async () => {
    expect((await frame()).includes('iv-iconbtn')).toBe(true)
    const alone = await frame(false)
    expect(alone.includes('iv-iconbtn')).toBe(false)
    expect(alone.includes('<span class="iv-sr">Compte de Lionel Faverolle</span>')).toBe(true)
    const props = seen.at(-1)
    const labels = (props?.entries ?? []).flatMap((e) =>
      typeof e === 'object' && e !== null && 'label' in e ? [(e as { label: string }).label] : [],
    )
    expect(labels.length).toBe(4)
  })
})
