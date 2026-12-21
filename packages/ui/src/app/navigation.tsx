import {
  cloneElement,
  type ElementType,
  Fragment,
  isValidElement,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { BuilderFooterLine, type BuilderLinks } from '../business/credit-line'
import { cx, FirmLogo, fill, Icon, Logo, tx, type WithLocale } from '../core'
import { counted } from '../helpers'
import { HomeLink } from '../home-link'
import type { IconName } from '../icons'
import { type CountParts, type CountSpace, countLevel, countTotal, countWords } from './counts'
import { TabBarDrop } from './tabbar-drop'

/**
 * A navigation link. `as` lets a portal pass its router's link (Next's `Link`) without the kit
 * depending on it; a plain `<a>` otherwise.
 */
export type NavLink = {
  href: string
  label: string
  icon?: IconName
  current?: boolean
  /** Other sections whose pages belong to this entry (a request reached from its queue). */
  also?: string[]
  /**
   * What is left in this section (D0 v85), on TabBar's badge and SideNav's count: the total of
   * its tabs' counts, coloured by `level`. None at zero: green is never shown.
   */
  count?: number
  /**
   * What is left, by level (D0 v85, v89), instead of `count` and `level`: the count shows their
   * sum, in the colour of the most critical, and says each (« , 3 actions : 1 urgente, 2 à faire »).
   */
  parts?: CountParts
  /**
   * The most critical of what is left (D0 v85): `block` red, `todo` orange, `info` blue; none
   * for unread items (documents, messages), neutral.
   */
  level?: NavLevel
  /**
   * What the count says after the label, written by the screen, which knows what waits (D0 v89:
   * « , 1 action à faire : 1 souscription à signer »); the space's default words otherwise.
   */
  said?: string
  /** TabBar: something new with no useful number, a 10 px dot instead of the badge. */
  dot?: boolean
  /**
   * SideNav (D0 v47): the sub-entries right under this one, one level, no icon, always shown
   * while the menu is unfolded (« Rémunération » under « Cabinet »). A sub-entry reserved to a
   * role is left out for the others, never greyed.
   */
  sub?: NavLink[]
  /**
   * SideNav: a few words under the label, muted (D3 v111: « Changer de profil », then
   * « Démonstration », in the drawer's « Compte » as in AccountMenu's entries).
   */
  hint?: string
}
export type LinkAs = { linkAs?: ElementType }

/** The level of a section's count (D0 v85), the same as AppTabs' counts. */
export type NavLevel = 'block' | 'todo' | 'info'

// What a section's count holds: its parts, or its count at its level (unread without one).
const partsOf = (item: NavLink): CountParts =>
  item.parts ?? { [item.level ?? 'unread']: counted(item.count) }
// A count that counts something: whole and positive, or none.
const shown = (item: NavLink) => countTotal(partsOf(item))
const levelOf = (item: NavLink) => (item.parts ? countLevel(item.parts) : item.level)
// What it says after the label: the screen's words, or the space's (D0 v89).
const said = (item: NavLink, space: CountSpace | undefined, locale: WithLocale['locale']) =>
  item.said ?? countWords(partsOf(item), space, locale)

function NavAnchor({
  as: As = 'a',
  item,
  children,
  className,
  title,
}: {
  as?: ElementType
  item: NavLink
  children: ReactNode
  className?: string
  title?: string
}) {
  // An entry whose sub-entry is the current page is « true » (D0 v47: in bold), not « page ».
  const within = item.sub?.some((sub) => sub.current)
  return (
    <As
      href={item.href}
      aria-current={item.current ? 'page' : within ? 'true' : undefined}
      className={className}
      title={title}
    >
      {children}
    </As>
  )
}

/**
 * TabBar: the three to five destinations of the phone app, at the bottom of the screen. A tab's
 * `count` puts a badge on its icon, read with the label (« Documents, 2 non lus »); `dot` puts
 * the dot with no number (« Documents, du nouveau »). The badge always has a level (D0 v85):
 * each tab is a section of the menu, with SideNav's number and colour; `--neutral` for unread.
 */
export function TabBar({
  label,
  items,
  linkAs,
  space,
  float,
  locale,
}: {
  label: string
  items: NavLink[]
  /** Whose space: the counts' default words (D0 v89); the phone app is the investor's. */
  space?: CountSpace
  /**
   * The app's floating bar (D0 v107, `.iv-tabbar--float`): a pill over the content. The portal
   * in a browser keeps the flat one; in the app the shell's `data-os` floats it without this.
   */
  float?: boolean
} & LinkAs &
  WithLocale) {
  return (
    <nav className={float ? 'iv-tabbar iv-tabbar--float' : 'iv-tabbar'} aria-label={label}>
      <TabBarDrop current={items.find((item) => item.current)?.href} />
      {items.map((item) => (
        <NavAnchor key={item.href} as={linkAs} item={item}>
          <span className="iv-tabbar__icon">
            {item.icon && <Icon name={item.icon} />}
            {shown(item) ? (
              <span
                className={`iv-tabbar__badge iv-tabbar__badge--${levelOf(item) ?? 'neutral'}`}
                aria-hidden="true"
              >
                {shown(item) > 99 ? '99+' : shown(item)}
              </span>
            ) : item.dot ? (
              <span
                className={`iv-tabbar__badge iv-tabbar__badge--dot iv-tabbar__badge--${levelOf(item) ?? 'neutral'}`}
                aria-hidden="true"
              />
            ) : null}
          </span>
          <span className="iv-tabbar__label">
            {item.label}
            {shown(item) ? (
              <span className="iv-sr">{said(item, space, locale)}</span>
            ) : item.dot ? (
              <span className="iv-sr">{tx('ui.tabs.new', locale)}</span>
            ) : null}
          </span>
        </NavAnchor>
      ))}
    </nav>
  )
}

/**
 * NavBar: the top bar of a phone screen. `standard` (back, title, actions), `large` (a large
 * title under the actions) or `brand` (the logo, on the home screen).
 */
export function NavBar({
  variant = 'standard',
  title,
  leading,
  actions,
  search,
  locale,
}: {
  variant?: 'standard' | 'large' | 'brand'
  title?: ReactNode
  /** The back button, usually an IconButton `arrow-back` named « Retour ». */
  leading?: ReactNode
  actions?: ReactNode
  /** The search unfolded: the bar becomes the field (a SearchField), beside the back button. */
  search?: ReactNode
} & WithLocale) {
  if (search)
    return (
      <header className="iv-navbar iv-navbar--search">
        {leading}
        <div className="iv-navbar__search">{search}</div>
      </header>
    )
  return (
    <header className={cx('iv-navbar', variant !== 'standard' && `iv-navbar--${variant}`)}>
      {variant === 'brand' ? (
        <Logo onDark className="iv-navbar__logo" locale={locale} />
      ) : variant === 'standard' ? (
        leading
      ) : null}
      {variant === 'standard' && <h1 className="iv-navbar__title">{title}</h1>}
      {variant !== 'standard' && <span className="iv-navbar__spacer" />}
      {actions}
      {variant === 'large' && <h1 className="iv-navbar__title">{title}</h1>}
    </header>
  )
}

/**
 * SideNav: the sections of the app at desktop width, in groups (nine first-level entries at most,
 * as the guide says). With `onToggle` (D0 v14), a button right of the logo folds it to 72 px,
 * icons only: each entry's name stays in the page, names the link and shows as a tooltip on hover
 * and focus; a group title becomes a rule. CollapsibleWebShell holds the state. A column taller
 * than the window scrolls inside itself, folded or not: folded, the tooltip is fixed to the window
 * and CollapsibleWebShell places it beside the entry, so the scrolling column does not clip it.
 * `scope` holds the institutional mode's EntitySwitcher, under the logo (D0 v17); folded, it is
 * told so (`folded`). With `drawer`
 * (under 840 px, D0 v17) the menu is a modal dialog « Menu principal » that WebShell opens over the
 * page, and its top button closes it; there is no folded form.
 *
 * `bar` (D0 v56, v60, the partner space): the menu under WebShell's full-width bar, which holds
 * the logos and the toggle, so the column has no top line (no logo, no button). In the drawer its
 * top holds both brands, 1vest's logo, a rule and the firm's (`.iv-cobrand__logos`), then
 * « Fermer le menu »; `bar.search`, a SearchField, heads the entries under 600 px, where the
 * search leaves the bar (`div.iv-sidenav__search`, hidden by the sheet above). The firm's block
 * of D0 v52 is gone. Without `bar`, `search` is that field (D3 v109, the back office's phone: its
 * bar's search button opens the drawer on it).
 */
export function SideNav({
  id,
  label,
  groups,
  footer,
  scope,
  bar,
  search,
  collapsed,
  onToggle,
  drawer,
  linkAs,
  space,
  home,
  app,
  locale,
}: {
  /** The application's name beside the logo, as D3 draws « Back-office » (`iv-cobrand__app`). */
  app?: string
  /** Named by the toggle's `aria-controls`. */
  id?: string
  label: string
  /**
   * `lead` sits under a group's title, before its entries (D3 v111: the person, initials, name
   * and function, heading the drawer's « Compte »).
   */
  groups: { title?: string; items: NavLink[]; lead?: ReactNode }[]
  /** Under the entries (the account). */
  footer?: ReactNode
  /** The EntitySwitcher of the institutional mode, under the logo and before the entries. */
  scope?: ReactNode
  /** Under WebShell's `bar` (D0 v56): the firm, and the search field of the drawer. */
  bar?: { firm: { name: string; logo?: string }; search?: ReactNode }
  /** Without `bar`: the search field that heads the drawer (D3 v111). */
  search?: ReactNode
  /** Icons only; the logo goes, and no logo comes into the shell's top bar (D0 v66). */
  collapsed?: boolean
  /** Shows the toggle « Menu latéral ». */
  onToggle?: () => void
  /** The drawer under 840 px: a dialog, closed by its top button « Fermer le menu ». */
  drawer?: { onClose: () => void }
  /**
   * Whose space (D0 v89): the counts' default words, the client's by default; `office` for the
   * back office, where CheckList's words are said (« bloquant », never to a client).
   */
  space?: CountSpace
  /** Where the logo leads: the application's home (through `linkAs`); no link without it. */
  home?: string
} & LinkAs &
  WithLocale) {
  const mark = (
    <HomeLink href={home} as={linkAs}>
      <Logo className="iv-sidenav__logo" locale={locale} />
    </HomeLink>
  )
  const logo = app ? (
    <span className="iv-sidenav__brand">
      {mark}
      <span className="iv-cobrand__app">{app}</span>
    </span>
  ) : (
    mark
  )
  // One markup at every width (D0 v21): the column is a <div>, the modal dialog in the drawer,
  // and its entries are the navigation landmark, `nav.iv-sidenav__nav`, named by the portal.
  // ARIA in HTML allows no dialog role on a <nav>.
  return (
    <div
      id={id}
      className={cx('iv-sidenav iv-sidenav--kit', collapsed && !drawer && 'iv-sidenav--collapsed')}
      {...(drawer
        ? { role: 'dialog', 'aria-modal': true, 'aria-label': tx('ui.sidenav.drawer', locale) }
        : {})}
    >
      {drawer ? (
        <div className="iv-sidenav__top">
          {bar ? (
            <span className="iv-cobrand__logos">
              <HomeLink href={home} as={linkAs}>
                <Logo className="iv-cobrand__ez" locale={locale} />
              </HomeLink>
              <span className="iv-cobrand__sep" aria-hidden="true" />
              <FirmLogo name={bar.firm.name} src={bar.firm.logo} />
            </span>
          ) : (
            logo
          )}
          <button
            type="button"
            className="iv-iconbtn iv-sidenav__toggle"
            aria-label={tx('ui.sidenav.close', locale)}
            onClick={drawer.onClose}
          >
            <Icon name="close" />
          </button>
        </div>
      ) : bar ? null : onToggle ? (
        <div className="iv-sidenav__top">
          {logo}
          <button
            type="button"
            className="iv-iconbtn iv-sidenav__toggle"
            aria-label={tx('ui.sidenav.toggle', locale)}
            aria-expanded={!collapsed}
            aria-controls={id}
            title={tx(collapsed ? 'ui.sidenav.expand' : 'ui.sidenav.collapse', locale)}
            onClick={onToggle}
          >
            <Icon name={collapsed ? 'panel-open' : 'panel-close'} />
          </button>
        </div>
      ) : (
        !collapsed && logo
      )}
      {drawer && (bar ? bar.search : search) && (
        <div className="iv-sidenav__search">{bar ? bar.search : search}</div>
      )}
      {scope && (
        <div className="iv-sidenav__scope">
          {collapsed && !drawer && isValidElement<{ folded?: boolean }>(scope)
            ? cloneElement(scope, { folded: true })
            : scope}
        </div>
      )}
      <nav className="iv-sidenav__nav iv-sidenav__entries" aria-label={label}>
        {groups.map((group) => (
          <div key={group.title ?? group.items[0]?.href} className="iv-sidenav__section">
            {group.title && (
              <span className="iv-sidenav__group">
                <span>{group.title}</span>
              </span>
            )}
            {group.lead}
            {group.items.map((item) => (
              <Fragment key={item.href}>
                <NavAnchor as={linkAs} item={item}>
                  {item.icon && <Icon name={item.icon} />}
                  <span className="iv-sidenav__label">
                    {item.label}
                    {item.hint && <small>{item.hint}</small>}
                  </span>
                  {shown(item) > 0 && (
                    // D0 v85: what is left in the section, coloured by the most critical; a 10 px
                    // dot on the icon once folded, the number still in the link's name.
                    <span
                      className={cx(
                        'iv-sidenav__count',
                        levelOf(item) && `iv-sidenav__count--${levelOf(item)}`,
                      )}
                    >
                      <span aria-hidden="true">{shown(item) > 99 ? '99+' : shown(item)}</span>
                      <span className="iv-sr">{said(item, space, locale)}</span>
                    </span>
                  )}
                </NavAnchor>
                {item.sub?.map((sub) => (
                  <NavAnchor key={sub.href} as={linkAs} item={sub} className="iv-sidenav__sub">
                    <span className="iv-sidenav__label">
                      <span className="iv-sr">
                        {fill(tx('ui.sidenav.sub', locale), { entry: item.label })}
                      </span>
                      {sub.label}
                    </span>
                  </NavAnchor>
                ))}
              </Fragment>
            ))}
          </div>
        ))}
      </nav>
      {footer}
    </div>
  )
}

export type MenuEntry =
  | {
      label: string
      icon?: IconName
      onSelect?: () => void
      danger?: boolean
      /**
       * Shown but not available, with its reason in a few words (« Indisponible hors ligne »):
       * `aria-disabled`, so it stays reachable and its reason is read; it runs nothing. An action
       * that makes no sense here is left out of the menu instead.
       */
      disabled?: string
      /** The selection variant: an entry with `checked` is a choice, ticked when true. */
      checked?: boolean
      /** A legend under the label (« Demander à 1vest une dispense », INV-61). */
      hint?: string
    }
  | 'separator'

/**
 * Menu: the actions of one object, or a choice (`.iv-menu--select`: entries with `checked`, the
 * chosen one ticked). Arrow keys move between items (the consumer opens it).
 */
export function Menu({ label, items }: { label: string; items: MenuEntry[] }) {
  const select = items.some((item) => item !== 'separator' && item.checked !== undefined)
  return (
    // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the design system's menu is a list
    <ul className={cx('iv-menu', select && 'iv-menu--select')} role="menu" aria-label={label}>
      {items.map((item, i) => {
        if (item === 'separator')
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: separators have no identity
            // biome-ignore lint/a11y/useSemanticElements: a separator inside the menu list
            // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: a separator inside the menu list
            <li key={`sep-${i}`} role="separator" />
          )
        const text = (
          <span className="iv-menu__text">
            {item.label}
            {(item.disabled ?? item.hint) && <small>{item.disabled ?? item.hint}</small>}
          </span>
        )
        return (
          <li key={item.label} role="none">
            {item.checked === undefined ? (
              <button
                type="button"
                role="menuitem"
                aria-disabled={item.disabled ? true : undefined}
                className={cx(item.danger && 'is-danger')}
                onClick={item.disabled ? undefined : item.onSelect}
              >
                {item.icon && <Icon name={item.icon} size="sm" />}
                {text}
              </button>
            ) : (
              <button
                type="button"
                role="menuitemradio"
                aria-checked={item.checked}
                aria-disabled={item.disabled ? true : undefined}
                onClick={item.disabled ? undefined : item.onSelect}
              >
                {item.icon && <Icon name={item.icon} size="sm" />}
                {text}
                <Icon name="check" size="sm" />
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

const ellipsis = '…'

/** The pages shown: the first, the last, and the neighbours of the current one. */
export function pageWindow(current: number, total: number): (number | 'gap')[] {
  const pages = new Set([1, total, current - 1, current, current + 1])
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b)
  const out: (number | 'gap')[] = []
  for (const page of sorted) {
    const last = out[out.length - 1]
    if (typeof last === 'number' && page - last > 1) out.push('gap')
    out.push(page)
  }
  return out
}

/**
 * AppBreadcrumb (D0 v55): the spaces' breadcrumb, over the page's title. It starts at the side
 * menu's section (« Engagements › Assemblées et votes ») and ends on the current page, which is
 * never a link; the sheet draws the chevrons. Under 600 px it comes down to the link to the parent
 * page, after a chevron to the left, a 44 px target. A section's first page has none: the tabs and
 * the menu already say where one is (that rule and the phone's parent link alone are D0's
 * « lectures prudentes, à valider »). WebShell places it with the title (`crumb`). The site's
 * breadcrumb (`.iv-crumb`) stays on the site.
 */
export function AppBreadcrumb({
  items,
  current,
  linkAs: As = 'a',
  locale,
}: {
  /** The section, then the pages between it and the current one; none draws nothing, as a
   * section's first page has no breadcrumb. */
  items: { label: string; href: string }[]
  /** The current page's name. */
  current: string
  /** A router's link component, `a` by default. */
  linkAs?: ElementType
} & WithLocale) {
  // Under 600 px the sheet keeps only the parent page: without one, an empty landmark.
  if (items.length === 0) return null
  return (
    <nav className="iv-appcrumb" aria-label={tx('ui.appcrumb', locale)}>
      <ol>
        {items.map((item, index) => (
          // A section's address may be its first tab's: the position keeps the keys apart.
          // biome-ignore lint/suspicious/noArrayIndexKey: a breadcrumb's levels never move
          <li key={`${index}-${item.href}`}>
            <As href={item.href}>{item.label}</As>
          </li>
        ))}
        <li>
          <span aria-current="page">{current}</span>
        </li>
      </ol>
    </nav>
  )
}

/**
 * Pagination: previous, pages, next, and the range shown under it. The full form also holds
 * « Page 3 sur 12 » (`.iv-pagination--fluid`, D0 v17): under 600 px the sheet shows that in place
 * of the numbers, which no longer fit, so `aria-current` is read once at every width.
 */
export function Pagination({
  label,
  current,
  total,
  href,
  range,
  compact,
  linkAs: As = 'a',
  locale,
}: {
  label: string
  current: number
  total: number
  href: (page: number) => string
  /** « Documents 21 à 40 sur 234 ». */
  range?: ReactNode
  /** Previous, « Page 2 sur 12 », next: for a narrow panel or a secondary table. */
  compact?: boolean
} & LinkAs &
  WithLocale) {
  const pages = compact ? [] : pageWindow(current, total)
  // At the first or the last page the arrow stays, disabled (D0 v14): a link with no address,
  // `aria-disabled`, out of the tab order, that keeps its name.
  const arrow = (to: number, key: 'ui.pagination.previous' | 'ui.pagination.next') => {
    const icon = <Icon name={key === 'ui.pagination.next' ? 'chevron-right' : 'chevron-left'} />
    return (
      <li>
        {to >= 1 && to <= total ? (
          <As href={href(to)} aria-label={tx(key, locale)}>
            {icon}
          </As>
        ) : (
          // biome-ignore lint/a11y/useValidAnchor: D0 draws the unavailable arrow as a link with no address
          <a role="link" aria-disabled="true" aria-label={tx(key, locale)}>
            {icon}
          </a>
        )}
      </li>
    )
  }
  return (
    <>
      <nav aria-label={label}>
        <ul
          className={cx(
            'iv-pagination',
            compact ? 'iv-pagination--compact' : 'iv-pagination--fluid',
          )}
        >
          {arrow(current - 1, 'ui.pagination.previous')}
          {compact && (
            <li>
              <span className="iv-pagination__status" aria-current="page">
                {fill(tx('ui.pagination.status', locale), { n: current, total })}
              </span>
            </li>
          )}
          {pages.map((page, i) =>
            page === 'gap' ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: a gap is a position
              <li key={`gap-${i}`}>
                <span aria-hidden="true">{ellipsis}</span>
              </li>
            ) : (
              <li key={page}>
                <As
                  href={href(page)}
                  aria-current={page === current ? 'page' : undefined}
                  aria-label={fill(tx('ui.pagination.page', locale), { n: page })}
                >
                  {page}
                </As>
              </li>
            ),
          )}
          {!compact && (
            <li className="iv-pagination__pos">
              <span className="iv-pagination__status" aria-current="page">
                {fill(tx('ui.pagination.status', locale), { n: current, total })}
              </span>
            </li>
          )}
          {arrow(current + 1, 'ui.pagination.next')}
        </ul>
      </nav>
      {range && <p className="iv-t-footnote iv-muted">{range}</p>}
    </>
  )
}

/**
 * AppFooter: the legal mention R8 and the four legal links D0 fixes (« Mentions légales »,
 * « Données personnelles », « Accessibilité », « À propos de 1vest »), at the bottom of every
 * app page. The texts are the kit's; the portal gives the addresses. `center` for sign-in and
 * invitation pages, `surface` for a page made of one panel. D0 v30: `accessibility` is the level
 * of the last RGAA evaluation, one setting of the app, written in one of the law's three exact
 * mentions on the link (without an evaluation, « Accessibilité » alone, as the prototype);
 * `firm` is the firm's legal line under R8, in the partners' space only, from the firm's profile
 * (PAR-60), never typed in the page, and left out when the profile is incomplete.
 *
 * D0 v32: one column, the links first, then the mention on two balanced lines. D0 v33: a legal
 * link never leaves the page. With `onOpen`, a click on one of the four opens its text in a
 * SidePanel over the page (the consumer draws it, with the text from the CMS); each link keeps
 * its `href`, so the whole page still answers an address received by e-mail, and a click with a
 * modifier (a new tab, on purpose) goes there.
 */
export function AppFooter({
  variant = 'page',
  hrefs,
  accessibility,
  firm,
  onOpen,
  cookie,
  credit,
  linkAs: As = 'a',
  locale,
}: {
  variant?: 'page' | 'center' | 'surface'
  hrefs: { legal: string; privacy: string; accessibility: string; about: string }
  /** The conformity of the last RGAA evaluation: totally, partially or not conforming. */
  accessibility?: 'full' | 'partial' | 'none'
  /** « Hélianthe Patrimoine, conseiller en investissements financiers, immatriculé à l'ORIAS… ». */
  firm?: ReactNode
  /**
   * Opens the page's text in a SidePanel instead of leaving: the link's key. D0 v33 keeps the
   * reader in the page on every screen, so every portal's footer passes it; without it (a server
   * component) the links follow their address.
   */
  onOpen?: (page: 'legal' | 'privacy' | 'accessibility' | 'about') => void
  /**
   * The visit cookie's sentence under the legal notice (D0 v123): the home of the demonstration,
   * its entry page, which has no legal pages of its own.
   */
  cookie?: boolean
  /**
   * The builder's signature (D0 v167 `BuilderCredit`): the footer's last line, with the CMS's two
   * addresses; a link without an address is left out.
   */
  credit?: BuilderLinks
} & LinkAs &
  WithLocale) {
  const links = (['legal', 'privacy', 'accessibility', 'about'] as const).map((key) => ({
    key,
    href: hrefs[key],
    label:
      key === 'accessibility' && accessibility
        ? tx(`ui.footer.a11y.${accessibility}`, locale)
        : tx(`ui.footer.link.${key}`, locale),
    // The mention is not cut across two lines.
    wide: key === 'accessibility' && Boolean(accessibility),
  }))
  const legal = <p className="iv-appfooter__legal">{tx('ui.footer.legal', locale)}</p>
  // Only with `onOpen`: a server component passes no handler, and a function given to an element
  // there would fail the render.
  const open =
    onOpen &&
    ((key: (typeof links)[number]['key']) => (event: MouseEvent<HTMLElement>) => {
      if (event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      onOpen(key)
    })
  return (
    <footer className={cx('iv-appfooter', variant !== 'page' && `iv-appfooter--${variant}`)}>
      <nav aria-label={tx('ui.footer.nav', locale)}>
        <ul className="iv-appfooter__links">
          {links.map((link) => (
            <li key={link.key} className={link.wide ? 'iv-appfooter__wide' : undefined}>
              <As href={link.href} onClick={open?.(link.key)}>
                {link.label}
              </As>
            </li>
          ))}
        </ul>
      </nav>
      {firm ? (
        <div className="iv-appfooter__text">
          {legal}
          <p className="iv-appfooter__firm">{firm}</p>
        </div>
      ) : (
        legal
      )}
      {cookie && (
        <p className="iv-appfooter__cookie" id="cookie-de-visite">
          <b>{tx('ui.guide.cookie.title', locale)}</b>
          {tx('ui.guide.cookie.text', locale)}
        </p>
      )}
      {credit && <BuilderFooterLine links={credit} locale={locale} />}
    </footer>
  )
}

/**
 * Stepper (kit addition, asked by D3 for BO-71 and BO-81): the steps of a process across the
 * top of a page. The vertical rail of a journey stays JourneyShell's.
 */
export function Stepper({
  label,
  steps,
  current,
  locale,
}: {
  label: string
  /** A step's name, or its name and a line under it (« 24/11/2026 », « En cours »). */
  steps: (string | { label: string; detail?: ReactNode })[]
  /** Index of the current step, from 0; the steps before it are done. */
  current: number
} & WithLocale) {
  return (
    <ol className="iv-hsteps" aria-label={label}>
      {steps.map((entry, i) => {
        const step = typeof entry === 'string' ? { label: entry } : entry
        const state = i < current ? 'done' : i === current ? 'current' : 'todo'
        return (
          <li
            key={step.label}
            className={cx('iv-hsteps__step', state === 'done' && 'is-done')}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            <span className="iv-hsteps__dot" aria-hidden="true">
              {state === 'done' ? <Icon name="check" /> : i + 1}
            </span>
            <span className="iv-hsteps__label">
              {step.label}
              {state !== 'current' && (
                <span className="iv-sr">
                  {tx(state === 'done' ? 'ui.step.done' : 'ui.step.todo', locale)}
                </span>
              )}
              {step.detail && <small>{step.detail}</small>}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
