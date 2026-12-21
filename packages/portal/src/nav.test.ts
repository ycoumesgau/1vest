import { describe, expect, it } from 'vitest'
import type { Me } from './core'
import { HEADS, headOf, INVESTOR_TABS, MENUS, menuOf, titlesOf } from './nav'
import { marked, withAccount } from './shell'

const me = (over: Partial<Me> = {}): Me => ({
  user: { id: 'u', displayName: 'X', locale: 'fr', audience: 'investor' },
  grants: [],
  firms: [],
  staffRoles: [],
  ...over,
})
const hrefs = (groups: { items: { href: string }[] }[]) =>
  groups.flatMap((g) => g.items.map((i) => i.href))

describe("the portals' menus", () => {
  it("show the institutional mode's entries only with a grant on a client group (D1 Navigation)", () => {
    const retail = hrefs(
      menuOf('investor', me({ grants: [{ scope: 'holder', targetId: 'h', role: 'owner' }] })),
    )
    const lp = hrefs(
      menuOf('investor', me({ grants: [{ scope: 'client_group', targetId: 'g', role: 'lp' }] })),
    )
    const shown = (hrefs: string[]) =>
      ['/engagements', '/entites', '/equipe'].map((h) => hrefs.includes(h))
    expect(shown(retail)).toEqual([false, false, false])
    expect(shown(lp)).toEqual([true, true, true])
    // D1 v249 `Navigation`: « Entités » between « Assistante » and « Équipe et droits ».
    expect(lp.indexOf('/entites')).toBe(lp.indexOf('/assistante') + 1)
    expect(lp.indexOf('/equipe')).toBe(lp.indexOf('/entites') + 1)
  })

  it('give an LP team one « Portefeuille », to INV-24’s overview (D1 v286)', () => {
    const lp = menuOf(
      'investor',
      me({ grants: [{ scope: 'client_group', targetId: 'g', role: 'lp' }] }),
    ).flatMap((g) => g.items)
    const portfolio = lp.filter((i) => i.label === 'portal.nav.investor.portfolio')
    expect(portfolio.map((i) => [i.href, i.section, i.also])).toEqual([
      ['/engagements', 'commitments', ['/portefeuille']],
    ])
    expect(lp.filter((i) => i.href === '/portefeuille')).toEqual([])
    expect(titlesOf('investor')['/engagements']).toBe('portal.nav.investor.portfolio')
    // A retail investor's menu is the one written, unchanged but the LP's way left out.
    const retail = menuOf(
      'investor',
      me({ grants: [{ scope: 'holder', targetId: 'h', role: 'owner' }] }),
    )
    // Written out, not derived from MENUS: an edit of the retail entries turns this red.
    expect(
      retail.flatMap((g) => g.items).map((i) => [i.href, i.label, i.section, i.also, 'lp' in i]),
    ).toEqual([
      ['/', 'portal.nav.investor.home', undefined, ['/groupe'], false],
      ['/portefeuille', 'portal.nav.investor.portfolio', 'portfolio', undefined, false],
      ['/souscrire', 'portal.nav.investor.subscribe', undefined, undefined, false],
      ['/documents', 'portal.nav.investor.documents', 'documents', undefined, false],
      ['/assistante', 'portal.nav.investor.assistant', undefined, undefined, false],
      ['/profil', 'portal.nav.investor.profile', undefined, undefined, false],
    ])
  })

  it("show the back office's entries by role, as D3's BYROLE does", () => {
    const of = (role: Me['staffRoles'][number]) =>
      hrefs(menuOf('backoffice', me({ staffRoles: [role] })))
    expect(of('sales')).toEqual([
      '/',
      '/souscriptions',
      '/investisseurs',
      '/partenaires',
      '/fonds',
      '/copilote',
    ])
    expect(of('compliance')).toEqual([
      '/',
      '/souscriptions',
      '/investisseurs',
      '/conformite',
      '/fonds',
      '/administration',
      '/copilote',
    ])
    expect(of('admin')).toEqual(hrefs(MENUS.backoffice))
  })

  it('give every page of the menu, and every other page, its title', () => {
    for (const audience of ['investor', 'partner', 'backoffice'] as const) {
      const titles = titlesOf(audience)
      const missing = [
        ...hrefs(MENUS[audience]),
        '/notifications',
        '/profil',
        '/profil/securite',
      ].filter((href) => !titles[href])
      expect([audience, missing]).toEqual([audience, []])
    }
    // The menu names a page first: the partner's « Profil et préférences ».
    expect(titlesOf('partner')['/profil']).toBe('portal.nav.partner.settings')
  })

  it("hold the investor's five phone tabs among its menu (D1 MNav)", () => {
    const menu = hrefs(MENUS.investor)
    expect([INVESTOR_TABS.length, INVESTOR_TABS.every((tab) => menu.includes(tab))]).toEqual([
      5,
      true,
    ])
  })
})

describe("the shell's menu", () => {
  const groups = [
    {
      items: [
        { href: '/', label: 'Accueil' },
        {
          href: '/cabinet',
          label: 'Cabinet',
          sub: [{ href: '/cabinet/remuneration', label: 'R' }],
        },
      ],
    },
    { title: 'Compte', items: [{ href: '/profil', label: 'Profil' }] },
  ]
  const current = (path: string) =>
    marked(groups, path)
      .flatMap((g) => g.items.flatMap((i) => [i, ...(i.sub ?? [])]))
      .filter((i) => i.current)
      .map((i) => i.href)

  it('marks the most precise entry of the path as the current one, and the home only at the home', () => {
    expect(current('/')).toEqual(['/'])
    expect(current('/cabinet')).toEqual(['/cabinet'])
    expect(current('/cabinet/remuneration')).toEqual(['/cabinet/remuneration'])
    expect(current('/cabinet/membres')).toEqual(['/cabinet'])
    expect(current('/cabinetx')).toEqual([])
    expect(current('/notifications')).toEqual([])
  })

  it('marks an entry current on the other sections it holds, as the queue holds its requests', () => {
    const queue = [{ items: [{ href: '/', label: 'File', also: ['/mises-en-relation'] }] }]
    const on = (path: string) => (marked(queue, path)[0]?.items[0]?.current ?? false) === true
    expect([
      on('/'),
      on('/mises-en-relation/r-1'),
      on('/mises-en-relationx'),
      on('/fonds'),
    ]).toEqual([true, true, false, false])
  })

  it('keeps « File de travail » current on the requests opened from the queue (BO-25, BO-26)', () => {
    const on = (path: string) =>
      marked(MENUS.backoffice, path)
        .flatMap((g) => g.items)
        .some((i) => i.href === '/' && i.current === true)
    expect([on('/mises-en-relation/r-1'), on('/demandes-de-contact/t-1')]).toEqual([true, true])
  })

  it("puts the account's entries into the drawer's « Compte » group once, or adds the group", () => {
    const account = {
      title: 'Compte',
      items: [
        { href: '/profil', label: 'Profil' },
        { href: '#se-deconnecter', label: 'Se déconnecter' },
      ],
    }
    const merged = withAccount(groups, account)
    expect([merged.length, hrefs(merged.filter((g) => g.title === 'Compte'))]).toEqual([
      2,
      ['/profil', '#se-deconnecter'],
    ])
    expect(withAccount([groups[0] as (typeof groups)[0]], account).length).toBe(2)
  })
})

describe('the head of a page one level down', () => {
  const heads = HEADS.investor ?? {}
  it('names a tab of Portefeuille by its section, with no way back, and a position by itself', () => {
    for (const tab of ['/portefeuille/operations', '/portefeuille/calendrier'])
      expect(headOf(heads, tab)).toEqual({
        title: 'portal.nav.investor.portfolio',
        back: undefined,
      })
    expect(headOf(heads, '/portefeuille/pos-1')).toEqual({
      title: 'inv.head.position',
      back: { href: '/portefeuille', label: 'portal.nav.investor.portfolio' },
    })
  })

  it('leads from « Mon dossier investisseur » back to « Profil » (D1 v219 `Dossier`)', () => {
    expect(headOf(heads, '/profil/dossier')).toEqual({
      title: 'inv.head.dossier',
      back: { href: '/profil', label: 'portal.page.profile' },
    })
  })

  it('leads from the pages of « Votre espace » back to « Profil » (D1 v219, v224)', () => {
    const pages: [string, string][] = [
      ['/profil/conseiller', 'inv.head.adviser'],
      ['/profil/securite', 'portal.page.security'],
      ['/profil/informations-legales', 'inv.head.legal'],
    ]
    for (const [path, title] of pages)
      expect(headOf(heads, path)).toEqual({
        title,
        back: { href: '/profil', label: 'portal.page.profile' },
      })
  })

  it('leads from INV-106 « Mise à jour » back to the file (D1 v219 `Dossier`)', () => {
    expect(headOf(heads, '/profil/dossier/mise-a-jour')).toEqual({
      title: 'inv.head.update',
      phone: 'inv.head.update.phone',
      back: { href: '/profil/dossier', label: 'inv.head.dossier' },
    })
    // The phone's shorter title (D1 v228 `MMiseAJour`) is this page's alone.
    expect(headOf(heads, '/profil/dossier')).not.toHaveProperty('phone')
  })
})
