import { setReplacements, t } from '@1vest/i18n'
import { CoBrandHeader } from '@1vest/ui'
import type { ReactElement, ReactNode } from 'react'
import { prerender } from 'react-dom/static'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Backoffice, {
  generateMetadata as backofficeTitle,
} from '../../../apps/backoffice/src/app/layout'
import Investor, { generateMetadata as investorTitle } from '../../../apps/investor/src/app/layout'
import Partner, { generateMetadata as partnerTitle } from '../../../apps/partner/src/app/layout'
import { JourneyLayout, PortalBody } from './server'
import { ReplacedTexts } from './texts-client'

// A request with no cookie: the visitor is signed out, and the portal reads nothing from core.
// A journey's test gives it a session.
const request = vi.hoisted(() => ({
  session: undefined as string | undefined,
  host: undefined as string | undefined,
  path: undefined as string | undefined,
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === 'iv_session' && request.session ? { value: request.session } : undefined,
  }),
  headers: async () =>
    new Headers({
      ...(request.host ? { host: request.host } : {}),
      ...(request.path ? { 'x-iv-path': request.path } : {}),
    }),
}))

/** The root layout's HTML, its server components awaited as Next renders them. */
async function html(Layout: (props: { children: ReactNode }) => ReactNode) {
  const element = Layout({ children: <main>page</main> }) as ReactElement<{ children: ReactNode }>
  const { prelude } = await prerender(element)
  return new Response(prelude).text()
}

// R10 (brand guide): the demonstration banner on every screen. The three portals carry it in
// their root layout, the one place every page passes through, right after the skip link (#45),
// the first stop of the keyboard.
// D0 v149: « Accueil de la démo » in the banner, to the demonstration's home, but on the home's
// own site.
describe('the banner’s « Accueil de la démo »', () => {
  const links = (page: string) =>
    [...page.matchAll(/<a class="iv-demobanner__switch iv-demobanner__home" href="([^"]+)"/g)].map(
      (m) => m[1],
    )
  const on = async (host: string, path: string) => {
    request.host = host
    request.path = path
    return links(await html(Investor))
  }
  afterEach(() => {
    request.host = undefined
    request.path = undefined
    vi.unstubAllEnvs()
  })

  it('leads each portal’s pages to the home, once, before « Parcours guidés » when signed out', async () => {
    vi.stubEnv('INVESTOR_URL', 'https://investor.1vest.app')
    request.host = 'partner.1vest.app'
    request.path = '/'
    expect(links(await html(Partner))).toEqual(['https://1vest.app'])
    expect(await on('investor.1vest.app', '/')).toEqual(['https://1vest.app'])
  })

  it('is absent on the home itself, and kept on the guide’s pages beside it', async () => {
    vi.stubEnv('INVESTOR_URL', 'https://investor.1vest.app')
    expect(await on('1vest.app', '/')).toEqual([])
    expect(await on('1vest.app', '/en')).toEqual([])
    expect(await on('1vest.app', '/parcours/vu')).toEqual(['https://1vest.app'])
    expect(await on('1vest.app', '/confidentialite')).toEqual(['https://1vest.app'])
  })

  it('leads a preview to the investor portal’s own /demo, absent there only', async () => {
    vi.stubEnv('INVESTOR_URL', 'https://investor-x.vercel.app')
    expect(await on('investor-x.vercel.app', '/')).toEqual(['https://investor-x.vercel.app/demo'])
    expect(await on('investor-x.vercel.app', '/demo')).toEqual([])
    expect(await on('investor-x.vercel.app', '/demo/en')).toEqual([])
    expect(await on('investor-x.vercel.app', '/parcours/vu')).toEqual([
      'https://investor-x.vercel.app/demo',
    ])
  })
})

describe("the portals' root layouts", () => {
  const layouts = { investor: Investor, partner: Partner, backoffice: Backoffice }
  for (const [name, Layout] of Object.entries(layouts))
    it(`${name}: the skip link, then the whole banner, open the body, on the kit's root class`, async () => {
      const page = await html(Layout)
      const body = page.slice(page.indexOf('<body'))
      expect(body.startsWith('<body class="iv-app"><a class="iv-skiplink" href="#contenu"')).toBe(
        true,
      )
      const afterSkip = body.slice(body.indexOf('</a>') + 4)
      expect(afterSkip.startsWith('<div class="iv-demobanner"')).toBe(true)
      // The whole of R10, in the banner, before the page.
      const banner = afterSkip.slice(0, afterSkip.indexOf('<main>')).replace(/<[^>]*>/g, '')
      expect(banner.includes(t('demo.banner', 'fr'))).toBe(true)
    })
})

// Foundations 2: the texts the builders replaced reach the server's HTML and, under the body, the
// page's client components (`ReplacedTexts`), the same set.
describe('the replaced texts in a root layout', () => {
  it('reads them in the HTML and hands them to the client components', async () => {
    const replaced = {
      fr: {
        'demo.banner': 'Démonstration, rien n’est réel.',
        'app.investor.name': 'Espace',
        'app.partner.name': 'Cabinet',
        'app.backoffice.name': 'Bureau',
      },
    }
    setReplacements(replaced)
    try {
      // Each portal's title is read at each render, never once when its module loads.
      const titles = [await investorTitle(), await partnerTitle(), await backofficeTitle()]
      expect(titles.map((m) => m.title)).toEqual(['Espace', 'Cabinet', 'Bureau'])
      expect((await html(Investor)).includes('Démonstration, rien n’est réel.')).toBe(true)
      type Node = ReactElement<{ children: ReactNode; texts?: unknown }>
      const page = (await PortalBody({ audience: 'investor', children: null })) as Node
      const wrap = (page.props.children as Node).props.children as Node
      expect([wrap.type === ReplacedTexts, wrap.props.texts]).toEqual([
        true,
        { fr: replaced.fr, en: {} },
      ])
    } finally {
      setReplacements({})
    }
  })
})

// D1 v236 `Vehicule` and the tunnel's frames after it (v247 to v249): an LP's tunnel names its
// fund in the head, where the retail journey names the app (#573, #721 point 4).
describe("a journey's head", () => {
  afterEach(() => {
    request.session = undefined
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  const headOf = async (app?: string) => {
    request.session = 'tok'
    vi.stubEnv('CORE_URL', 'http://core.test')
    vi.stubGlobal('fetch', async (url: string) =>
      url.endsWith('/me')
        ? Response.json({
            user: {
              id: 'u1',
              displayName: 'Hugues Montclar',
              locale: 'fr',
              audience: 'investor',
              noticeAcceptedAt: '2026-11-29T09:00:00.000Z',
            },
            grants: [],
            firms: [],
            staffRoles: [],
          })
        : Response.json({}),
    )
    type Node = ReactElement<{ children: ReactNode; app?: string }>
    const shell = (await JourneyLayout({ audience: 'investor', app, children: null })) as Node
    const parts = (shell.props.children as Node).props.children as Node[]
    const head = parts.find((p) => p?.type === CoBrandHeader)
    return head?.props.app
  }

  it('names the fund it is given, and the app without one', async () => {
    expect(await headOf('1vest Scale-up Fund IV')).toBe('1vest Scale-up Fund IV')
    expect(await headOf()).toBe(t('app.investor.name', 'fr'))
  })
})
