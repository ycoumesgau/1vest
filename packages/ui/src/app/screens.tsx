import {
  cloneElement,
  type ElementType,
  type FormEventHandler,
  type ReactElement,
  type ReactNode,
  useId,
} from 'react'
import { cx, FirmLogo, Icon, Logo, tx, type WithLocale } from '../core'
import { HomeLink } from '../home-link'
import type { IconName } from '../icons'
import { Button } from './actions'

/**
 * SignIn: the frame of a sign-in screen (logo, title, the method, the help links). The product
 * signs in by an e-mail code: the consumer puts the e-mail TextField then the OtpField (with its
 * `name`) inside; `divider` draws the « ou » between a main method and the fields. `wide`
 * (D0 v39, `.iv-signin--wide`, 600 px) is the welcome after the first sign-in (INV-04), when the
 * card holds a notice to read (a StatusBanner of information); the 400 px card stays the sign-in.
 * In a FieldGrid, first and last name stack in the 400 px card (the grid is under 496 px) and sit
 * side by side only in the wide card (D0 v42).
 */
export function SignIn({
  title,
  children,
  links,
  action,
  onSubmit,
  busy,
  wide,
  mark,
  className,
  linksEnd,
  locale,
}: {
  title: ReactNode
  /** A single help link, on the card's right edge (D0 v99, PAR-01 and BO-01). */
  linksEnd?: boolean
  /** The sign-in pages' card beside the demo profiles (D0 v99: `iv-signinpage__card`). */
  className?: string
  /**
   * What heads the card: the logo by default (D0); `null` where the page's bar already holds it
   * (D1 INV-01), or another mark, such as INV-02's illustration.
   */
  mark?: ReactNode
  /** The 600 px card, for a welcome that holds a notice (D0 v39). */
  wide?: boolean
  children: ReactNode
  /** Help links, each alone on its line: give each `Link` `alone` (a 44 px target on a phone). */
  links?: ReactNode
  /**
   * Where the form posts: an address, or a server action. Always by POST, so the e-mail and the
   * code never reach an address bar, a log or a Referer, even before the page is interactive.
   */
  action?: string | ((data: FormData) => void | Promise<void>)
  onSubmit?: FormEventHandler<HTMLFormElement>
  busy?: boolean
} & WithLocale) {
  const id = useId()
  return (
    <form
      className={cx('iv-signin', wide && 'iv-signin--wide', className)}
      aria-labelledby={id}
      aria-busy={busy || undefined}
      method="post"
      action={action}
      onSubmit={onSubmit}
      noValidate
    >
      {mark === undefined ? <Logo className="iv-signin__logo" locale={locale} /> : mark}
      <h1 className="iv-t-title-2" id={id}>
        {title}
      </h1>
      {children}
      {links && (
        <div className={cx('iv-signin__links', linksEnd && 'iv-signin__links--end')}>{links}</div>
      )}
    </form>
  )
}

/** The « ou » between two sign-in methods. */
export function SignInDivider({ locale }: WithLocale) {
  return <span className="iv-signin__or">{tx('ui.signin.or', locale)}</span>
}

/**
 * SkipLink: « Aller au contenu » (D0 v21), the first element of the page, before the shell and
 * before the demonstration banner, hidden until it has focus. It leads to the main region of
 * WebShell or AppShell (`mainId`, « contenu » by default). A portal's layout renders it first in
 * the body; WebShell renders it itself only in its framed form (gallery), as D0's preview draws it.
 */
export function SkipLink({ target = 'contenu', locale }: { target?: string } & WithLocale) {
  return (
    <a className="iv-skiplink" href={`#${target}`}>
      {tx('ui.webshell.skip', locale)}
    </a>
  )
}

/**
 * AppShell: a phone screen of the app: the top bar, the content with 16 px margins, the tab
 * bar. Safe areas are kept by the design system's classes. Its content is the skip link's target
 * (`mainId`), as in WebShell.
 */
export function AppShell({
  top,
  children,
  tabs,
  frame,
  mainId = 'contenu',
}: {
  top: ReactNode
  children: ReactNode
  tabs?: ReactNode
  /** Draws the phone's outline (gallery and prototypes only). */
  frame?: boolean
  /** The id of the content, which SkipLink leads to; a page showing several shells names each. */
  mainId?: string
}) {
  return (
    <div className={cx('iv-phone', !frame && 'iv-phone--bare')}>
      {top}
      <main className="iv-phone__content" id={mainId} tabIndex={-1}>
        {children}
      </main>
      {tabs}
    </div>
  )
}

/** The partner space's bar (D0 v56): its firm, its search, and the menu's toggle. */
export type WebShellBar = {
  /** The firm's logo after 1vest's and a rule, as in CoBrandHeader; its name without a logo. */
  firm: { name: string; logo?: string }
  /**
   * The search (« Rechercher un client »), first at the bar's end: it takes
   * `.iv-webshell__search`, which the sheet takes out of the bar under 600 px (D0 v89); the bell
   * and the account stay.
   */
  search: ReactElement<{ className?: string }>
  /** Folds the menu at desktop width (CollapsibleWebShell); without it, no toggle. */
  onToggle?: () => void
  /** The menu's id, which the toggle controls. */
  menuId?: string
  /** The search field (SearchField) that heads the drawer under 600 px (D0 v60). */
  searchField?: ReactNode
}

/**
 * WebShell: a desktop page of a portal: the side navigation, a 64 px top bar (the titles, search,
 * account) and the content, at most `content-max` wide. The titles (D0 v55, v57) are
 * `div.iv-webshell__titles`: the AppBreadcrumb (`crumb`) over the page's `h1`, in `title-2` on
 * every page and `headline` under 600 px. With `drawer` (under 840 px, D0 v17, v57) the menu
 * leaves the page: the top bar holds « Menu » then the titles, the logo heads the drawer, and the
 * open menu covers the page under a scrim while the rest of the shell is `inert`.
 * CollapsibleWebShell holds the state and the keyboard. Page tabs (AppTabsNav) go first in the
 * content, which the sheet sets across its grid, under the titles.
 *
 * `bar` is the partner space's shell (D0 v56, `.iv-webshell--bar`): the space has two brands, so a
 * bar across the window holds the menu's toggle, 1vest's logo, a rule, the firm's logo and
 * « Espace partenaires », then `__end`: the search first, then `topActions` (notifications,
 * account). Under it, `div.iv-webshell__row` holds the menu without its top line (SideNav `bar`)
 * and the main area, whose top holds only the titles. Folding the menu moves neither the bar nor
 * its button. Under 840 px the toggle opens the drawer (« Menu »), the logos stay in the bar, the
 * titles head the content, 16 px from the edge; under 600 px « Espace partenaires » and the
 * search leave the bar, and the search field heads the drawer (D0 v60). The bar stays at the top
 * of the window and the menu under it (D0 v61, the sheet's). The menu stays in the
 * row at every width: the sheet takes it out of the page there.
 */
export function WebShell({
  nav,
  title,
  crumb,
  meta,
  topActions,
  children,
  aside,
  frame,
  collapsed,
  drawer,
  adaptive,
  bar,
  brand,
  footer,
  home,
  linkAs,
  mainId = 'contenu',
  locale,
}: {
  nav: ReactNode
  title: ReactNode
  /** AppBreadcrumb, over the title (D0 v55); none on a section's first page. */
  crumb?: ReactNode
  /**
   * A line under the title, naming the page's state: a badge, what it is, its save (D1 (suite) v61
   * `DossierEntiteHorsSouscription`, an entity's file in the space).
   */
  meta?: ReactNode
  topActions?: ReactNode
  children: ReactNode
  /** The side panel of a detail page. */
  aside?: ReactNode
  /** Draws the preview's outline (gallery only); a portal page fills the window. */
  frame?: boolean
  /**
   * The side menu is folded (D0 v14). The plain shell itself does not change: its top bar holds
   * the page's title only, and the menu's logo comes back unfolded (D0 v66). The bar shell's
   * toggle reads it (« Déplier le menu »).
   */
  collapsed?: boolean
  /** The menu as a drawer: `menuId` names the menu the « Menu » button controls. */
  drawer?: { open: boolean; menuId: string; onOpen: () => void }
  /**
   * The shell turns into a drawer under 840 px once loaded (CollapsibleWebShell): until then the
   * column stays out of the flow there, so a phone never gets the desktop column.
   */
  adaptive?: boolean
  /**
   * The id of the main region, `main.iv-webshell__body`, which the skip link « Aller au contenu »
   * leads to past the menu and the top bar (D0 v21, target corrected for v22): one shell per page,
   * so the default serves a portal; a page showing several shells names each.
   */
  mainId?: string
  /** The partner space's full-width bar (D0 v56). */
  bar?: WebShellBar
  /**
   * The application's name (« Back-office », D3 v111): with `drawer` and no `bar`, the top bar
   * holds « Menu », 1vest's logo and this name, then its actions; the titles leave it for the
   * head of the content (`div.iv-webshell__titles`, first in `main`), as under the partner bar.
   */
  brand?: string
  /** Where the logo leads (through `linkAs`): the application's home. */
  home?: string
  linkAs?: ElementType
  /**
   * AppFooter, under the content and across the main area (D1, D2, D3 `Pied`): the frames put it
   * after `main`, at the bottom of the column, never in the content's grid.
   */
  footer?: ReactNode
} & WithLocale) {
  const inert = drawer?.open || undefined
  const titles = (
    <div className="iv-webshell__titles">
      {crumb}
      <h1 className="iv-t-title-2">{title}</h1>
      {meta}
    </div>
  )
  // Under 840 px with a `brand`, the bar names the application and the titles head the content.
  const branded = Boolean(drawer && brand && !bar)
  const body = (
    <div className={cx('iv-webshell__content', aside !== undefined && 'has-aside')}>
      <main className="iv-webshell__body" id={mainId} tabIndex={-1}>
        {branded && titles}
        {children}
      </main>
      {aside && <aside className="iv-webshell__aside">{aside}</aside>}
    </div>
  )
  if (bar) {
    const main = (
      <div className="iv-webshell__main" inert={inert}>
        {/* One banner per page: the bar is it, so the titles' top is a plain block. */}
        <div className="iv-webshell__top">{titles}</div>
        {body}
        {footer}
      </div>
    )
    return (
      <div
        className={cx(
          'iv-webshell iv-webshell--bar',
          !frame && 'iv-webshell--page',
          adaptive && 'iv-webshell--adaptive',
          drawer && 'iv-webshell--drawer',
          drawer?.open && 'is-open',
        )}
      >
        {frame && (
          <a className="iv-skiplink" href={`#${mainId}`} inert={inert}>
            {tx('ui.webshell.skip', locale)}
          </a>
        )}
        <header className="iv-webshell__bar" inert={inert}>
          {drawer ? (
            <button
              type="button"
              id={`${drawer.menuId}-open`}
              className="iv-iconbtn iv-webshell__toggle"
              aria-label={tx('ui.sidenav.open', locale)}
              aria-haspopup="dialog"
              aria-expanded={drawer.open}
              aria-controls={drawer.menuId}
              onClick={drawer.onOpen}
            >
              <Icon name="menu" />
            </button>
          ) : (
            bar.onToggle && (
              <button
                type="button"
                className="iv-iconbtn iv-webshell__toggle"
                aria-label={tx('ui.sidenav.toggle', locale)}
                aria-expanded={!collapsed}
                aria-controls={bar.menuId}
                title={tx(collapsed ? 'ui.sidenav.expand' : 'ui.sidenav.collapse', locale)}
                onClick={bar.onToggle}
              >
                <Icon name={collapsed ? 'panel-open' : 'panel-close'} />
              </button>
            )
          )}
          <span className="iv-cobrand__logos">
            <HomeLink href={home} as={linkAs}>
              <Logo className="iv-cobrand__ez" locale={locale} />
            </HomeLink>
            <span className="iv-cobrand__sep" aria-hidden="true" />
            <FirmLogo name={bar.firm.name} src={bar.firm.logo} />
          </span>
          <div className="iv-webshell__end">
            {cloneElement(bar.search, {
              className: cx(bar.search.props.className, 'iv-webshell__search'),
            })}
            {topActions}
          </div>
        </header>
        {drawer && <div className="iv-webshell__scrim" />}
        <div className="iv-webshell__row">
          {nav}
          {main}
        </div>
      </div>
    )
  }
  return (
    <div
      className={cx(
        'iv-webshell',
        !frame && 'iv-webshell--page',
        adaptive && 'iv-webshell--adaptive',
        drawer && 'iv-webshell--drawer',
        drawer?.open && 'is-open',
      )}
    >
      {/* Framed (gallery), the shell draws its own skip link, clipped until focused, as D0's
          preview does; on a page the layout renders SkipLink first, before the banner. */}
      {frame && (
        <a className="iv-skiplink" href={`#${mainId}`} inert={inert}>
          {tx('ui.webshell.skip', locale)}
        </a>
      )}
      {nav}
      {drawer && <div className="iv-webshell__scrim" />}
      <div className="iv-webshell__main" inert={inert}>
        <header className="iv-webshell__top">
          {drawer && (
            <button
              type="button"
              id={`${drawer.menuId}-open`}
              className="iv-iconbtn iv-webshell__menu"
              aria-label={tx('ui.sidenav.open', locale)}
              aria-haspopup="dialog"
              aria-expanded={drawer.open}
              aria-controls={drawer.menuId}
              onClick={drawer.onOpen}
            >
              <Icon name="menu" />
            </button>
          )}
          {branded ? (
            <span className="iv-webshell__brand">
              <HomeLink href={home} as={linkAs}>
                <Logo className="iv-webshell__logo" locale={locale} />
              </HomeLink>
              <span className="iv-cobrand__app">{brand}</span>
            </span>
          ) : (
            titles
          )}
          {/* D0 v85: the end of the top bar, the reference of AccountMenu's popups. */}
          {topActions && <div className="iv-webshell__end">{topActions}</div>}
        </header>
        {body}
        {footer}
      </div>
    </div>
  )
}

export type AppLockKind = 'lock' | 'failures' | 'faceid' | 'notifications' | 'update'

const appLock: Record<
  AppLockKind,
  { icon: IconName; secondary?: 'ui.applock.lock.code' | 'ui.applock.later'; profile?: boolean }
> = {
  lock: { icon: 'face', secondary: 'ui.applock.lock.code' },
  failures: { icon: 'lock' },
  faceid: { icon: 'face', secondary: 'ui.applock.later', profile: true },
  notifications: { icon: 'notifications', secondary: 'ui.applock.later', profile: true },
  update: { icon: 'download' },
}

/**
 * AppLock (D0 v23, MOB-01, MOB-02): the full screens of the mobile app that show no data. The lock
 * (Face ID, or a code), after three failures (the code by e-mail only), the two requests (Face ID
 * after the first sign-in, notifications after the first file sent: « Plus tard » is never asked
 * again, the profile changes it), the version too old (« Mettez à jour », nothing else), and
 * `cover`, the logo alone in the app switcher. One question per screen; the system's request opens
 * only after the « yes » given here. The anti-fraud reminder (R12) stays at the foot of the lock.
 */
export function AppLock({
  kind,
  cover,
  onAction,
  onSecondary,
  locale,
}: {
  kind?: AppLockKind
  /** The app switcher's cover: the logo alone. */
  cover?: boolean
  onAction?: () => void
  /** « Se connecter avec un code » on the lock, « Plus tard » on a request. */
  onSecondary?: () => void
} & WithLocale) {
  if (cover || !kind)
    return (
      <div className="iv-applock iv-applock--cover">
        <div className="iv-applock__main">
          <Logo className="iv-applock__logo" locale={locale} />
        </div>
      </div>
    )
  const screen = appLock[kind]
  return (
    <div className="iv-applock">
      <Logo className="iv-applock__logo" locale={locale} />
      <div className="iv-applock__main">
        <span className="iv-applock__icon">
          <Icon name={screen.icon} />
        </span>
        <h2 className="iv-applock__title">{tx(`ui.applock.${kind}.title`, locale)}</h2>
        <p>{tx(`ui.applock.${kind}.text`, locale)}</p>
        <div className="iv-applock__actions">
          <Button size="lg" onClick={onAction}>
            {tx(`ui.applock.${kind}.action`, locale)}
          </Button>
          {screen.secondary && (
            <Button variant="tertiary" onClick={onSecondary}>
              {tx(screen.secondary, locale)}
            </Button>
          )}
        </div>
        {screen.profile && <p className="iv-t-footnote">{tx('ui.applock.profile', locale)}</p>}
      </div>
      {(kind === 'lock' || kind === 'failures') && (
        <p className="iv-applock__legal">{tx('ui.applock.legal', locale)}</p>
      )}
    </div>
  )
}
