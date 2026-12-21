// D0 v56 and v60: the partner space's shell, a bar across the window, as the server renders it;
// the copied sheet's rules that place it. The DOM wiring is in `bar.dom.test.tsx`.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SideNav } from './app/navigation'
import { WebShell } from './app/screens'

const sheet = readFileSync(join(__dirname, '../design-system/components/bundle.css'), 'utf8')
const firm = { name: 'Hélianthe Patrimoine', logo: '/h.svg' }
const groups = [{ items: [{ href: '#clients', label: 'Clients', current: true }] }]
// React adds a preload link for the firm's image; the logos are data URIs.
const markup = (node: Parameters<typeof renderToStaticMarkup>[0]) =>
  renderToStaticMarkup(node)
    .replace(/<link rel="preload"[^>]*>/g, '')
    .replace(/src="data:[^"]*"/g, 'src="…"')
const shell = (more: Partial<Parameters<typeof WebShell>[0]> = {}) =>
  markup(
    <WebShell
      nav={<SideNav id="m" label="Navigation principale" groups={groups} bar={{ firm }} />}
      title="Clients"
      bar={{ firm, search: <button type="button" id="search" />, menuId: 'm' }}
      topActions={<button type="button" id="bell" />}
      {...more}
    >
      {null}
    </WebShell>,
  )
const bar = (html: string) =>
  /<header class="iv-webshell__bar"[^>]*>(.*?)<\/header>/.exec(html)?.[1]

describe('WebShell with the partner space’s bar (D0 v56)', () => {
  it('the bar: 1vest, a rule, the firm, the space’s name, then the search and the account', () => {
    const html = shell()
    expect(html.startsWith('<div class="iv-webshell iv-webshell--bar iv-webshell--page">')).toBe(
      true,
    )
    expect(bar(html)).toBe(
      '<span class="iv-cobrand__logos">' +
        '<img src="…" alt="1vest" class="iv-logo-light iv-cobrand__ez"/>' +
        '<img src="…" alt="1vest" class="iv-logo-dark iv-cobrand__ez"/>' +
        '<span class="iv-cobrand__sep" aria-hidden="true"></span>' +
        '<span class="iv-firmlogo"><img alt="Hélianthe Patrimoine" src="/h.svg"/></span></span>' +
        '<div class="iv-webshell__end"><button type="button" id="search" class="iv-webshell__search"></button><button type="button" id="bell"></button></div>',
    )
    expect(
      markup(
        <WebShell nav={null} title="T" bar={{ firm, search: <button type="button" /> }} locale="en">
          {null}
        </WebShell>,
      ).includes('iv-cobrand__app'),
    ).toBe(false)
  })

  it('under it, the row: the menu without its top line, then the page, whose top holds the titles alone', () => {
    const html = shell()
    expect(
      html.includes(
        '</header><div class="iv-webshell__row"><div id="m" class="iv-sidenav iv-sidenav--kit"><nav class="iv-sidenav__nav iv-sidenav__entries"',
      ),
    ).toBe(true)
    expect(
      html.includes(
        '<div class="iv-webshell__top"><div class="iv-webshell__titles"><h1 class="iv-t-title-2">Clients</h1></div></div>',
      ),
    ).toBe(true)
    expect(html.match(/<h1/g)?.length).toBe(1)
    // One banner: the bar. The titles' top is a plain block.
    expect(html.match(/<header/g)?.length).toBe(1)
  })

  it('the toggle is the bar’s, named « Menu latéral »; folded, no logo comes into the page’s top', () => {
    const open = shell({
      bar: { firm, search: <i />, menuId: 'm', onToggle: () => undefined },
    })
    expect(
      bar(open)?.startsWith(
        '<button type="button" class="iv-iconbtn iv-webshell__toggle" aria-label="Menu latéral" aria-expanded="true" aria-controls="m" title="Replier le menu">',
      ),
    ).toBe(true)
    const folded = shell({
      collapsed: true,
      bar: { firm, search: <i />, menuId: 'm', onToggle: () => undefined },
    })
    // D0 v66: the bar does not change when the menu folds, but for its toggle.
    const others = (html: string) =>
      bar(html)?.replace(/^<button[^>]*iv-webshell__toggle[\s\S]*?<\/button>/, '')
    expect(others(open)?.match(/class="iv-logo-(?:light|dark) iv-cobrand__ez"/g)?.length).toBe(2)
    expect(
      others(open)?.includes('<span class="iv-firmlogo"><img alt="Hélianthe Patrimoine"'),
    ).toBe(true)
    expect(others(open)?.includes('iv-cobrand__app')).toBe(false)
    expect(others(folded)).toBe(others(open))
    expect(folded.includes('iv-webshell--collapsed')).toBe(false)
    expect(folded.includes('aria-expanded="false"')).toBe(true)
    expect(folded.includes('iv-webshell__logo')).toBe(false)
    // Without `onToggle`, no toggle.
    expect(shell().includes('iv-webshell__toggle')).toBe(false)
  })

  it('in the drawer, the bar’s first button opens the menu, which stays in the row; the scrim before it', () => {
    const html = shell({ drawer: { open: false, menuId: 'm', onOpen: () => undefined } })
    expect(
      bar(html)?.startsWith(
        '<button type="button" id="m-open" class="iv-iconbtn iv-webshell__toggle" aria-label="Menu" aria-haspopup="dialog" aria-expanded="false" aria-controls="m">',
      ),
    ).toBe(true)
    expect(
      html.includes(
        '</header><div class="iv-webshell__scrim"></div><div class="iv-webshell__row"><div id="m"',
      ),
    ).toBe(true)
    // No « Menu » of the other spaces in the page's top.
    expect(html.includes('iv-webshell__menu')).toBe(false)
  })

  it('the copied sheet takes the menu out of the row in the drawer, titles 16 px from the edge (D0 v60, v61)', () => {
    const rule = (selector: string) => {
      const at = sheet.indexOf(`${selector}{`)
      return at < 0 ? undefined : sheet.slice(at + selector.length + 1, sheet.indexOf('}', at))
    }
    expect(
      rule('.iv-webshell--drawer .iv-webshell__row>.iv-sidenav')?.includes(
        'transform:translateX(-100%)',
      ),
    ).toBe(true)
    expect(rule('.iv-webshell--drawer.is-open .iv-webshell__row>.iv-sidenav')).toBe(
      'transform:none;visibility:visible;transition-delay:0s',
    )
    expect(rule('.iv-webshell--bar.iv-webshell--drawer .iv-webshell__top')).toBe(
      'padding:16px 16px 0',
    )
    expect(rule('.iv-sidenav__search')).toBe('display:none;padding:4px 12px 8px')
    expect(sheet.includes('.iv-sidenav__firm')).toBe(false)
    // D0 v61: the bar stays at the top of the window, the menu under it on the height left, and
    // what sticks stops under the bar.
    expect(rule('.iv-webshell--bar .iv-webshell__bar')).toBe('position:sticky;top:0;z-index:4')
    expect(rule('.iv-webshell--bar:not(.iv-webshell--drawer) .iv-webshell__row>.iv-sidenav')).toBe(
      'position:sticky;top:64px;height:var(--iv-shell-menu-h,calc(100dvh - 64px));overflow-y:auto;overscroll-behavior:contain',
    )
    expect(sheet.includes('.iv-webshell--bar{--iv-sticky-top:64px}')).toBe(true)
    // The drawer's 1vest logo by its class, both files; under 600 px only the search leaves.
    expect(rule('.iv-sidenav__top .iv-cobrand__logos>.iv-cobrand__ez')).toBe(
      'width:auto;height:18px',
    )
    // D0 v89: the search by its class, so that a bar without one keeps its bell.
    expect(sheet.includes('.iv-webshell__end>.iv-webshell__search{display:none}')).toBe(true)
    expect(sheet.includes('.iv-iconbtn:first-child{display:none}')).toBe(false)
  })

  it('kit.css: a portal page holds the row’s menu as the shell’s, a preview the menu’s own height, the firm’s logo plated in the dark', () => {
    const kit = readFileSync(join(__dirname, '../styles/kit.css'), 'utf8')
    // Sticky beside the page, fixed in the drawer, out of the flow under 840 px until loaded.
    for (const rule of [
      '.iv-webshell--page > .iv-sidenav,\n.iv-webshell--page .iv-webshell__row > .iv-sidenav {\n  position: sticky;',
      '.iv-webshell--page.iv-webshell--drawer > .iv-sidenav,\n.iv-webshell--page.iv-webshell--drawer .iv-webshell__row > .iv-sidenav {\n  position: fixed;',
      '.iv-webshell--bar:not(.iv-webshell--page) {\n  --iv-shell-menu-h: auto;',
      // In the dark theme, the firm's logo on its white plate, as the sheet's `--plate`.
      '[data-theme="dark"] .iv-webshell__bar > .iv-cobrand__logos > .iv-firmlogo,\n[data-theme="dark"] .iv-sidenav__top > .iv-cobrand__logos > .iv-firmlogo {\n  padding: 3px 8px;\n  border-radius: var(--radius-4);\n  background: var(--white);',
      ':root:not([data-theme]) .iv-webshell__bar > .iv-cobrand__logos > .iv-firmlogo,\n  :root:not([data-theme]) .iv-sidenav__top > .iv-cobrand__logos > .iv-firmlogo {\n    padding: 3px 8px;\n    border-radius: var(--radius-4);\n    background: var(--white);',
    ])
      expect(kit.includes(rule)).toBe(true)
  })
})

describe('SideNav with its toggle (D0 v14, v66)', () => {
  const nav = (collapsed: boolean) =>
    markup(
      <SideNav
        id="m"
        label="Navigation principale"
        groups={groups}
        collapsed={collapsed}
        onToggle={() => undefined}
      />,
    )
  it('unfolded, the logo opens the top line before the toggle; folded, the menu folds and the sheet hides it', () => {
    const top = (html: string) => /<div class="iv-sidenav__top">(.*?)<\/div>/.exec(html)?.[1] ?? ''
    expect(/^<img[^>]*iv-sidenav__logo/.test(top(nav(false)))).toBe(true)
    expect(top(nav(false)).includes('iv-sidenav__toggle')).toBe(true)
    expect(nav(false).includes('iv-sidenav--collapsed')).toBe(false)
    expect(nav(true).includes('iv-sidenav iv-sidenav--kit iv-sidenav--collapsed')).toBe(true)
    expect(
      sheet.includes(
        '.iv-sidenav--collapsed .iv-sidenav__top>:not(.iv-sidenav__toggle){display:none}',
      ),
    ).toBe(true)
  })
})
