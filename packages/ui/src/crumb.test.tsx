// D0 v55: page tabs as links and the spaces' breadcrumb, with the title in the top bar.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppBreadcrumb } from './app/navigation'
import { WebShell } from './app/screens'
import { CollapsibleWebShell } from './app/shell'
import { AppTabs, AppTabsNav } from './app/tabs'

const sheet = readFileSync(join(__dirname, '../design-system/components/bundle.css'), 'utf8')
const items = [
  { href: '#engagements', label: 'Engagements' },
  { href: '#assemblees', label: 'Assemblées et votes' },
]
const crumb = <AppBreadcrumb items={items} current="Assemblée du 12/03/2027" />
const drawer = { open: false, menuId: 'menu', onOpen: () => undefined }
/**
 * The declarations a selector gets in a stylesheet, inside `media` or at the top level: the
 * stylesheet read as rules, so a check holds the selector that is rendered, not a nearby string.
 * Selectors and media queries are compared without their optional spaces (the copied sheet is
 * minified).
 */
const tight = (text: string) =>
  text
    .trim()
    .replace(/\s*([>+~:(),])\s*/g, '$1')
    .replace(/\s+/g, ' ')
function declarations(css: string, selector: string, media?: string): Record<string, string> {
  const found: Record<string, string> = {}
  const walk = (text: string, inMedia: string | undefined) => {
    let at = 0
    while (at < text.length) {
      const open = text.indexOf('{', at)
      if (open < 0) return
      let depth = 1
      let close = open + 1
      for (; close < text.length && depth > 0; close += 1) {
        if (text[close] === '{') depth += 1
        else if (text[close] === '}') depth -= 1
      }
      const prelude = text.slice(at, open).trim()
      const body = text.slice(open + 1, close - 1)
      if (prelude.startsWith('@media')) walk(body, tight(prelude.slice(6)))
      else if (
        inMedia === (media === undefined ? undefined : tight(media)) &&
        prelude.split(',').map(tight).includes(tight(selector))
      ) {
        for (const line of body.split(';')) {
          const colon = line.indexOf(':')
          if (colon > 0) found[line.slice(0, colon).trim()] = line.slice(colon + 1).trim()
        }
      }
      at = close
    }
  }
  walk(css.replace(/\/\*[\s\S]*?\*\//g, ''), undefined)
  return found
}

/** A router's link. */
const Link = ({ href, children }: { href: string; children: string }) => (
  <a href={href} data-router="">
    {children}
  </a>
)
const header = (html: string) => /<header[^>]*>(.*?)<\/header>/.exec(html)?.[1] ?? ''

describe('AppBreadcrumb (D0 v55)', () => {
  it('a named list of links ending on the current page, which is never a link', () => {
    expect(renderToStaticMarkup(crumb)).toBe(
      '<nav class="iv-appcrumb" aria-label="Fil d’Ariane"><ol>' +
        '<li><a href="#engagements">Engagements</a></li>' +
        '<li><a href="#assemblees">Assemblées et votes</a></li>' +
        '<li><span aria-current="page">Assemblée du 12/03/2027</span></li></ol></nav>',
    )
    expect(
      renderToStaticMarkup(
        <AppBreadcrumb items={items.slice(0, 1)} current="Page" locale="en" />,
      ).includes('aria-label="Breadcrumb"'),
    ).toBe(true)
  })

  it('draws nothing without a level above the current page', () => {
    expect(renderToStaticMarkup(<AppBreadcrumb items={[]} current="Portefeuille" />)).toBe('')
  })

  it('takes a router’s link', () => {
    const html = renderToStaticMarkup(<AppBreadcrumb items={items} current="A" linkAs={Link} />)
    expect(html.includes('<a href="#engagements" data-router="">Engagements</a>')).toBe(true)
  })

  it('under 600 px, the copied sheet keeps the parent page alone, a 44 px target', () => {
    const compact = sheet.slice(sheet.indexOf('@media (max-width:599.98px)'))
    expect(compact.includes('.iv-appcrumb li:not(:nth-last-child(2)){display:none}')).toBe(true)
    expect(compact.includes('.iv-appcrumb li:nth-last-child(2) a{display:inline-flex')).toBe(true)
    expect(compact.includes('min-height:44px')).toBe(true)
  })
  it('its links are 24 px high, over the sheet’s 22 (WCAG 2.2, 2.5.8; the sheet, D0 v57)', () => {
    // The sheet's rules for the selector, read in order: the last one wins, as in the cascade.
    const link = declarations(sheet, '.iv-appcrumb a')
    expect([link['min-height'], link.padding]).toEqual(['24px', '3px 0'])
  })
})

describe('WebShell with a breadcrumb (D0 v55)', () => {
  it('puts the crumb over the title in the top bar, buttons after', () => {
    const html = renderToStaticMarkup(
      <WebShell nav={null} title="Assemblée" crumb={crumb} topActions={<button type="button" />}>
        {null}
      </WebShell>,
    )
    expect(
      header(html).startsWith('<div class="iv-webshell__titles"><nav class="iv-appcrumb"'),
    ).toBe(true)
    expect(
      header(html).endsWith(
        // D0 v85: the actions in the bar's end, the reference of AccountMenu's popups.
        '<h1 class="iv-t-title-2">Assemblée</h1></div><div class="iv-webshell__end"><button type="button"></button></div>',
      ),
    ).toBe(true)
  })

  it('CollapsibleWebShell passes it on: the server renders it in the top bar', () => {
    const html = renderToStaticMarkup(
      <CollapsibleWebShell
        nav={{ label: 'Navigation', groups: [] }}
        title="Assemblée"
        crumb={crumb}
      >
        {null}
      </CollapsibleWebShell>,
    )
    expect(
      header(html).startsWith('<div class="iv-webshell__titles"><nav class="iv-appcrumb"'),
    ).toBe(true)
  })

  it('without one, the same titles block holds the title alone (D0 v57)', () => {
    const html = renderToStaticMarkup(
      <WebShell nav={null} title="Portefeuille">
        {null}
      </WebShell>,
    )
    expect(header(html)).toBe(
      '<div class="iv-webshell__titles"><h1 class="iv-t-title-2">Portefeuille</h1></div>',
    )
  })

  it('in the drawer, « Menu » then the titles, crumb or not; the logo heads the drawer (D0 v57)', () => {
    for (const withCrumb of [crumb, undefined]) {
      const html = renderToStaticMarkup(
        <WebShell nav={null} title="Assemblée" crumb={withCrumb} drawer={drawer}>
          {null}
        </WebShell>,
      )
      const top = header(html)
      expect(top.includes('iv-webshell__logo')).toBe(false)
      expect(/iv-webshell__menu.*<\/button><div class="iv-webshell__titles">/.test(top)).toBe(true)
      expect(top.includes('<h1 class="iv-t-title-2">Assemblée</h1></div>')).toBe(true)
      // One h1 on the page: the content holds none.
      expect(html.match(/<h1/g)?.length).toBe(1)
    }
  })

  it('folded, the top bar holds no logo: the titles open it (D0 v66)', () => {
    const top = header(
      renderToStaticMarkup(
        <WebShell nav={null} title="Assemblée" crumb={crumb} collapsed>
          {null}
        </WebShell>,
      ),
    )
    expect(top.includes('iv-webshell__logo')).toBe(false)
    expect(top.includes('<img')).toBe(false)
    expect(top.startsWith('<div class="iv-webshell__titles">')).toBe(true)
  })

  it('the title in title-2 on every page, headline under 600 px; page tabs across the grid, under the titles', () => {
    const desktop = '600 1.375rem/1.273 var(--font-display)'
    const phone = '600 1.0625rem/1.294 var(--font-text)'
    expect(declarations(sheet, '.iv-webshell__titles > h1').font).toBe(desktop)
    expect(declarations(sheet, '.iv-webshell__titles > h1', '(max-width: 599.98px)').font).toBe(
      phone,
    )
    // The gallery's 390 px frames, as the sheet doubles its compact rules.
    expect(declarations(sheet, '.iv-compact .iv-webshell__titles > h1').font).toBe(phone)
    expect(declarations(sheet, '.iv-webshell__body > .iv-apptabs--nav')).toEqual({
      'grid-column': '1/-1',
      width: 'auto',
      'margin-inline': '-16px',
    })
    // The row meets the titles: the body's top padding taken back (D0 v58).
    expect(declarations(sheet, '.iv-webshell__body > .iv-apptabs--nav:first-child')).toEqual({
      'margin-top': '-24px',
    })
    expect(
      declarations(sheet, '.iv-webshell--drawer .iv-webshell__body > .iv-apptabs--nav:first-child'),
    ).toEqual({ 'margin-top': '-16px' })
  })
})

describe('AppTabsNav (D0 v55)', () => {
  const tabs = [
    { href: '#vue', label: 'Vue d’ensemble' },
    { href: '#operations', label: 'Opérations', count: 2 },
    { href: '#calendrier', label: 'Calendrier', current: true },
  ]

  it('a navigation named by its section, of links; the page shown is the current one', () => {
    const html = renderToStaticMarkup(<AppTabsNav label="Portefeuille" tabs={tabs} />)
    expect(
      html.startsWith('<nav class="iv-apptabs iv-apptabs--nav" aria-label="Portefeuille">'),
    ).toBe(true)
    expect(html.includes('<a class="iv-apptab" href="#calendrier" aria-current="page">')).toBe(true)
    expect(html.match(/aria-current/g)?.length).toBe(1)
    // Links, not a tab list: no roles, no tab stops taken away.
    expect(/role=|tabindex|aria-selected/.test(html)).toBe(false)
    // What waits for the person, said in full (D0 v57).
    expect(html.includes('<span class="iv-sr">, 2 non lus</span>')).toBe(true)
  })

  it('the copied sheet marks the current page as an open tab, without underline', () => {
    expect(sheet.includes('a.iv-apptab{text-decoration:none}')).toBe(true)
    expect(sheet.includes('.iv-apptab[aria-current="page"]::after{')).toBe(true)
    expect(sheet.includes('.iv-compact .iv-apptabs--nav .iv-apptab{min-height:44px}')).toBe(true)
  })
})

describe('AppTabsNav takes a router’s link', () => {
  it('every tab is the router’s link', () => {
    const html = renderToStaticMarkup(
      <AppTabsNav label="Portefeuille" tabs={[{ href: '#vue', label: 'Vue' }]} linkAs={Link} />,
    )
    expect(html.includes('href="#vue" data-router=""')).toBe(true)
  })
})

describe('AppTabs’ count, said in full', () => {
  const tabs = (count: number) => [
    { id: 'a', label: 'Documents', count, panel: null },
    { id: 'b', label: 'Historique', panel: null },
  ]
  const render = (count: number, locale?: 'en') =>
    renderToStaticMarkup(
      <AppTabs
        label="Dossier"
        value="a"
        onChange={() => undefined}
        tabs={tabs(count)}
        locale={locale}
      />,
    )
  it('none at zero, one in the singular, then the plural', () => {
    expect(render(0).includes('iv-apptab__count')).toBe(false)
    expect(render(1).includes('<span class="iv-sr">, 1 non lu</span>')).toBe(true)
    expect(render(1, 'en').includes('<span class="iv-sr">, 1 unread</span>')).toBe(true)
    expect(render(3).includes('<span class="iv-sr">, 3 non lus</span>')).toBe(true)
    expect(render(Number.NaN).includes('iv-apptab__count')).toBe(false)
  })

  it('a page tab says what it counts when the screen says it (D0 v57)', () => {
    const html = renderToStaticMarkup(
      <AppTabsNav
        label="Engagements"
        tabs={[
          { href: '#votes', label: 'Assemblées et votes', count: 2, said: ', 2 votes à exprimer' },
        ]}
      />,
    )
    expect(html.includes('<span class="iv-sr">, 2 votes à exprimer</span>')).toBe(true)
    expect(html.includes('non lus')).toBe(false)
  })
})
