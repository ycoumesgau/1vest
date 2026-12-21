'use client'

import type { Locale } from '@1vest/i18n'
import {
  AppBreadcrumb,
  AppShell,
  Avatar,
  CollapsibleWebShell,
  fill,
  Icon,
  IconButton,
  InfoTip,
  Logo,
  NavBar,
  type NavLink,
  SearchField,
  sideNavMedia,
  TabBar,
  tx,
} from '@1vest/ui'
import NextLink from 'next/link'
import { usePathname } from 'next/navigation'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from 'react'
import { CompanionMount } from './assistant/chat'
import { AssistantProvider, type Copilot } from './assistant/provider'
import { liveDeps } from './assistant/video/livekit'
import { VIDEO_SESSION_ROUTE, VideoProvider } from './assistant/video/provider'
import { openProfileSwitch } from './client'
import { headOf, SIGNOUT_HREF, SWITCH_HREF } from './nav'
import { NavPending } from './nav-pending'
import { OfficeSearch } from './search-box'
import {
  CrumbContext,
  type Crumbs,
  TitleContext,
  type TitleTip,
  TitleTipContext,
  titleOf,
} from './title'

/** The account's entries in the drawer (issue #132), kept in `nav.ts` beside the menus that hold them. */
export { SIGNOUT_HREF, SWITCH_HREF }

/** Whether a media query holds; false on the server and until the page is loaded. */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (change) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', change)
      return () => list.removeEventListener('change', change)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

export type ShellGroup = { title?: string; items: NavLink[]; lead?: ReactNode }

/** A page's head as the shell draws it: its title, and the back link over it. */
export type ShellHead = {
  title: string
  /** The phone's navbar title, where the frame shortens it. */
  phone?: string
  /**
   * The link over the page. `close`: on the investor's phone bar, the close button « Fermer »
   * to the same address, where a page stands for a window (D1 v236 `MCalendrierAgenda*`).
   */
  back?: { href: string; label: string; close?: boolean; reduce?: string }
  /**
   * A line between the back link and the title, naming what the title belongs to (the entity of
   * a position, D1 v257 `PositionInstit`). On the phone the bar keeps its title, and the line
   * heads the content (v260 `MPositionInstit`).
   */
  overline?: string
  /**
   * A line under the title (a badge, what the page is, its save: D1 (suite) v61
   * `DossierEntiteHorsSouscription`). On the phone the bar keeps its title and `lead`, else this
   * line, heads the content (`MDossierEntiteHorsSouscription`).
   */
  meta?: ReactNode
  lead?: ReactNode
}

const OwnHead = createContext<(head: ShellHead | null) => void>(() => undefined)

/**
 * PageHead: a page whose title is data (a fund's name on its position, a document's title in the
 * reader) gives it to the shell's top bar, with the back link of its pattern unless it names one.
 * The server draws the pattern's title first; the page's replaces it before the first paint after
 * hydration, and the pattern's comes back when the page leaves.
 */
export function PageHead({
  title,
  back,
  overline,
  phone,
  meta,
  lead,
}: {
  title: string
  back?: ShellHead['back']
  overline?: string
  /** The phone's navbar title, where the frame shortens it (`ShellHead`). */
  phone?: string
  /** The line under the title, and what heads the content on the phone (`ShellHead`). */
  meta?: ReactNode
  lead?: ReactNode
}) {
  const set = useContext(OwnHead)
  const href = back?.href
  const label = back?.label
  const close = back?.close
  useLayoutEffect(() => {
    set({
      title,
      back: href && label ? { href, label, ...(close ? { close } : {}) } : undefined,
      ...(overline ? { overline } : {}),
      ...(phone ? { phone } : {}),
      ...(meta ? { meta } : {}),
      ...(lead ? { lead } : {}),
    })
    return () => set(null)
  }, [set, title, href, label, close, overline, phone, meta, lead])
  return null
}

// The section of a path: `/cabinet/remuneration` is in « Cabinet », `/` only at `/`.
const within = (path: string, href: string) =>
  href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`)

export function marked(groups: ShellGroup[], path: string): ShellGroup[] {
  // The most precise entry is the current one: a sub-entry over its section.
  const all = groups.flatMap((g) => g.items.flatMap((i) => [i, ...(i.sub ?? [])]))
  const best = all
    .filter((i) => within(path, i.href) || (i.also ?? []).some((also) => within(path, also)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href
  const mark = (item: NavLink): NavLink => ({
    ...item,
    current: item.href === best,
    sub: item.sub?.map(mark),
  })
  return groups.map((g) => ({ ...g, items: g.items.map(mark) }))
}

/** The drawer's menu: the account's entries join a « Compte » group, or make one. */
export function withAccount(groups: ShellGroup[], account: ShellGroup): ShellGroup[] {
  const same = groups.find((g) => g.title === account.title)
  if (!same) return [...groups, account]
  const known = new Set(same.items.map((i) => i.href))
  return groups.map((g) =>
    g === same
      ? { ...g, items: [...g.items, ...account.items.filter((i) => !known.has(i.href))] }
      : g,
  )
}

/**
 * The shell of a portal's signed-in pages (issue #135), from its canvas: CollapsibleWebShell with
 * its SideNav, the partners' full-width bar (D2), the back office's search in the top bar (D3),
 * on a phone a search button that opens the drawer on the same field (D3 v109),
 * and the investor's phone app under 840 px, AppShell with its tab bar (D1 `MNav`). The title of
 * the top bar is the page's, by its path. The account's entries join the drawer under 840 px,
 * where the account button leaves the bar (issue #132).
 */
export function PortalShell(props: ShellProps) {
  // The conversation with Claire is the shell's, so that it follows the person from page to page
  // (#436, D0 v52 AssistantCompanion).
  return (
    <AssistantProvider
      audience={props.audience}
      locale={props.locale}
      name={props.name}
      copilot={props.copilot}
    >
      {props.audience === 'investor' ? (
        // The video call with Claire (INV-91, #395): the investor's only, as `core`'s route.
        <VideoProvider deps={videoDeps} who={props.name}>
          <ShellBody {...props} />
        </VideoProvider>
      ) : (
        <ShellBody {...props} />
      )}
      {/* D0 v148 NavPending: a click on a link is seen at once, the page loading or not. */}
      <NavPending locale={props.locale} />
    </AssistantProvider>
  )
}

/** The call's LiveKit side, made once for the page's life. */
const videoDeps = () => liveDeps(VIDEO_SESSION_ROUTE)

type ShellProps = Parameters<typeof ShellBody>[0]

function ShellBody({
  audience,
  groups,
  accountGroup,
  tabs,
  titles,
  heads = {},
  account,
  name,
  place,
  firm,
  scope,
  footer,
  locale,
  children,
}: {
  audience: 'investor' | 'partner' | 'backoffice'
  /** The back office's copilot, by the person's role (the assistant's provider reads it). */
  copilot?: Copilot
  groups: ShellGroup[]
  /** « Compte » in the drawer: Profil, Sécurité et préférences, Changer de profil, Se déconnecter. */
  accountGroup: ShellGroup
  /** The investor's phone tabs. */
  tabs?: NavLink[]
  titles: Record<string, string>
  /** The heads of the pages one level down, by path pattern (`nav.ts`, `HEADS`). */
  heads?: Record<string, ShellHead>
  account: ReactNode
  name: string
  /** Under the name: the person's function (« Middle office »), at the head of the drawer's
   * « Compte » in the back office (D3 v111). */
  place?: ReactNode
  firm?: { name: string; logo?: string }
  /** The institutional mode's perimeter (D0 v17 EntitySwitcher, D1 v257 and v261 `Navigation`):
   * under the logo, before the entries. */
  scope?: ReactNode
  footer: ReactNode
  locale: Locale
  children: ReactNode
}) {
  const path = usePathname() ?? '/'
  const [own, setOwn] = useState<ShellHead | null>(null)
  // A page names itself by its head (`PageHead`, title and back link) or by its title alone
  // (`PageTitle`); both land in the one head the shell draws.
  const setTitle = useCallback(
    (title: string | null) => setOwn(title === null ? null : { title }),
    [],
  )
  const pattern = headOf(heads, path)
  const head: ShellHead = own
    ? {
        title: own.title,
        back: own.back ?? pattern?.back,
        overline: own.overline,
        ...(own.phone ? { phone: own.phone } : {}),
        meta: own.meta,
        lead: own.lead,
      }
    : (pattern ?? { title: titleOf(titles, path) })
  const title = head.title
  const back = head.back
  const [crumbs, setCrumbs] = useState<Crumbs | null>(null)
  const [tip, setTip] = useState<TitleTip | null>(null)
  const drawer = useMedia(sideNavMedia.drawer)
  const [query, setQuery] = useState('')
  // The drawer's « Changer de profil » and « Se déconnecter » are links the shell acts on.
  useEffect(() => {
    const act = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a')
      const href = link?.getAttribute('href')
      if (href === SWITCH_HREF) {
        event.preventDefault()
        openProfileSwitch()
      } else if (href === SIGNOUT_HREF) {
        event.preventDefault()
        document.querySelector<HTMLFormElement>('form[data-signout]')?.requestSubmit()
      }
    }
    document.addEventListener('click', act)
    return () => document.removeEventListener('click', act)
  }, [])
  const signOut = <form data-signout method="post" action="/auth/deconnexion" hidden />

  if (audience === 'investor' && drawer && tabs) {
    return (
      <OwnHead.Provider value={setOwn}>
        <AppShell
          top={
            <NavBar
              title={head.phone ?? title}
              leading={
                back?.reduce ? (
                  <NextLink className="iv-iconbtn" href={back.href} aria-label={back.reduce}>
                    <Icon name="fullscreen-exit" />
                  </NextLink>
                ) : back?.close ? (
                  <NextLink
                    className="iv-iconbtn"
                    href={back.href}
                    aria-label={tx('ui.close', locale)}
                  >
                    <Icon name="close" />
                  </NextLink>
                ) : back ? (
                  <NextLink className="iv-iconbtn" href={back.href}>
                    <Icon name="chevron-left" />
                    <span className="iv-sr">
                      {fill(tx('portal.back', locale), { page: back.label })}
                    </span>
                  </NextLink>
                ) : (
                  <NextLink href="/" className="iv-homelink">
                    <Logo className="iv-portal-navlogo" locale={locale} />
                  </NextLink>
                )
              }
              actions={
                <>
                  {account}
                  <NextLink className="iv-iconbtn" href="/profil">
                    <Avatar name={name} size="sm" decorative />
                    {/* Named by its content, as the kit's account button: the initials are seen,
                      so an aria-label that does not hold them would not match (WCAG 2.5.3). */}
                    <span className="iv-sr">{fill(tx('ui.account.button', locale), { name })}</span>
                  </NextLink>
                </>
              }
              locale={locale}
            />
          }
          // A page that « Réduire » leaves is full screen: no tab bar (D1 v239 `MAssistantVideo`).
          tabs={
            back?.reduce ? undefined : (
              <TabBar
                label={tx('ui.sidenav.drawer', locale)}
                items={marked([{ items: tabs }], path)[0]?.items ?? []}
                linkAs={NextLink}
                locale={locale}
              />
            )
          }
        >
          {/* On the phone the bar holds the title; the overline heads the content (D1 v260
              `MPositionInstit`). */}
          {head.overline && <p className="iv-t-footnote iv-muted">{head.overline}</p>}
          {head.lead ?? head.meta}
          <TitleContext.Provider value={setTitle}>{children}</TitleContext.Provider>
          {footer}
          {signOut}
          <CompanionMount />
        </AppShell>
      </OwnHead.Provider>
    )
  }

  // D3 v111: the back office's drawer heads « Compte » with the person, as AccountMenu's head.
  const drawerAccount =
    audience === 'backoffice'
      ? {
          ...accountGroup,
          lead: (
            <div className="iv-sidenav__who">
              <Avatar name={name} size="sm" decorative />
              <span>
                <b>{name}</b>
                {place && <small>{place}</small>}
              </span>
            </div>
          ),
        }
      : accountGroup
  const nav = marked(drawer ? withAccount(groups, drawerAccount) : groups, path)
  const searchLabel = tx(
    audience === 'partner' ? 'portal.nav.partner.search' : 'portal.nav.backoffice.search.label',
    locale,
  )
  return (
    <OwnHead.Provider value={setOwn}>
      <CollapsibleWebShell
        nav={{
          label: tx('portal.nav.label', locale),
          groups: nav,
          scope,
          linkAs: NextLink,
          home: '/',
          space: audience === 'backoffice' ? 'office' : 'client',
        }}
        bar={
          audience === 'partner' && firm
            ? {
                firm,
                search: <IconButton icon="search" label={searchLabel} />,
                searchField: <SearchField label={searchLabel} value={query} onChange={setQuery} />,
              }
            : undefined
        }
        search={
          audience === 'backoffice'
            ? {
                label: searchLabel,
                field: (
                  <OfficeSearch
                    phone
                    label={searchLabel}
                    placeholder={tx('portal.nav.backoffice.search', locale)}
                    locale={locale}
                  />
                ),
              }
            : undefined
        }
        title={
          tip ? (
            <>
              {title}
              <InfoTip label={tip.label} text={tip.text} />
            </>
          ) : (
            title
          )
        }
        meta={head.meta}
        crumb={
          <>
            {crumbs ? (
              <AppBreadcrumb
                items={crumbs.items}
                current={crumbs.current ?? title}
                linkAs={NextLink}
                locale={locale}
              />
            ) : (
              back && (
                <NextLink className="iv-link iv-link--back" href={back.href}>
                  <Icon name="chevron-left" />
                  {back.label}
                </NextLink>
              )
            )}
            {head.overline && <p className="iv-t-footnote iv-muted">{head.overline}</p>}
          </>
        }
        footer={footer}
        topActions={
          audience === 'backoffice' ? (
            <>
              <OfficeSearch
                className="iv-portal-search"
                label={searchLabel}
                placeholder={tx('portal.nav.backoffice.search', locale)}
                locale={locale}
              />
              {account}
            </>
          ) : (
            account
          )
        }
        locale={locale}
      >
        <TitleContext.Provider value={setTitle}>
          <TitleTipContext.Provider value={setTip}>
            <CrumbContext.Provider value={setCrumbs}>{children}</CrumbContext.Provider>
          </TitleTipContext.Provider>
        </TitleContext.Provider>
        {signOut}
        <CompanionMount />
      </CollapsibleWebShell>
    </OwnHead.Provider>
  )
}
