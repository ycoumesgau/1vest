'use client'

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from 'react'
import { Button, IconButton } from '../app/actions'
import { Avatar } from '../app/feedback'
import { fill, Icon, tx, type WithLocale } from '../core'
import { counted, sideNavMedia } from '../helpers'
import type { IconName } from '../icons'
import { useMedia } from '../layer'
import type { IlluState } from './brand'
import { Notification } from './brand'

/** An entry of the account menu: a link, with its icon and a precision (« Démonstration »). */
export type AccountEntry =
  | { label: string; icon: IconName; href: string; hint?: string; onSelect?: () => void }
  | 'separator'

/** A notification of the panel: what happened, and the screen it leads to. */
export type PanelNotification = {
  id: string
  href: string
  text: ReactNode
  /** « Aujourd'hui à 09:12 ». */
  when: ReactNode
  read?: boolean
  state?: IlluState
  illustration?: ReactNode
}

// The ids of the bell, the account button and their popups. No wrapper holds them: the bell and
// the button are children of `.iv-webshell__end`, as in D0's markup.
const parts = (id: string) => ({
  bell: `${id}-bell`,
  account: `${id}-account`,
  menu: `${id}-menu`,
  panel: `${id}-panel`,
  title: `${id}-title`,
})
type Part = keyof ReturnType<typeof parts>
const items = (id: string) => [
  ...(document.getElementById(parts(id).menu)?.querySelectorAll<HTMLElement>('[role="menuitem"]') ??
    []),
]

/**
 * AccountMenu (D0 v85): at the end of the desktop top bar (`.iv-webshell__end`, the reference of
 * position), the bell and the account button. The bell opens the notifications panel, a
 * non-modal dialog: the focus goes to its title, Escape or a press outside closes it and gives
 * the focus back to the bell. Its count is neutral, the unread notifications (« 99+ » at most),
 * never red: a notification is not an action. The initials open the account menu, the ARIA menu
 * button: Enter, Space or Down open it on the first entry, Up on the last; the arrows move;
 * Escape closes it and gives the focus back; Tab closes it. Opening one closes the other. Opening
 * the panel marks nothing read; « Tout marquer comme lu » settles notifications, never actions,
 * and gives the focus to the panel's title. Under 840 px (the menu in a drawer) there is neither
 * panel nor menu: the bell is a link to the notifications screen (`notificationsHref`), and the
 * account button leaves the bar; the screen puts the account's entries in the drawer, under
 * « Compte » (D0 v85). Without `notifications` (#688, D1 v263 `GroupeSansEntite`, v284
 * `BienvenueInstit`): no bell and no panel, and the account button stays at every width, the
 * drawer's included.
 */
export function AccountMenu({
  name,
  place,
  entries,
  notifications,
  notificationsHref,
  allHref,
  onMarkAllRead,
  unreadCount,
  locale,
}: {
  /** « Camille Vasseur ». */
  name: string
  /** Under the name: « Espace investisseur », « Conseiller, Cabinet Hélianthe », « Conformité ». */
  place: ReactNode
  entries: AccountEntry[]
  /** Newest first; unread ones are shown first, under « Non lues ». Without it, no bell. */
  notifications?: PanelNotification[]
  /** The notifications screen, where the bell leads under 840 px. */
  notificationsHref?: string
  /**
   * The panel's foot, « Voir toutes les notifications », to that screen (D3 v238
   * `BO-10-notifications`); without it, no foot.
   */
  allHref?: string
  onMarkAllRead?: () => void
  /** The server's count of unread notifications, when the panel shows only the latest ones. */
  unreadCount?: number
} & WithLocale) {
  const id = useId()
  const ids = parts(id)
  const [open, setOpen] = useState<'menu' | 'panel' | null>(null)
  // Where the menu opens: on its first entry, or its last (Up).
  const [from, setFrom] = useState<'first' | 'last'>('first')
  const bell = notifications !== undefined
  const unread = (notifications ?? []).filter((n) => !n.read)
  const read = (notifications ?? []).filter((n) => n.read)
  const count = counted(unreadCount ?? unread.length)
  const drawer = useMedia(sideNavMedia.drawer)
  // Narrowed to a drawer while one is open: neither stays (without a bell, the menu stays).
  useEffect(() => {
    if (drawer && bell) setOpen(null)
  }, [drawer, bell])

  useEffect(() => {
    const node = (key: Part) => document.getElementById(parts(id)[key])
    if (!open) return
    if (open === 'menu') {
      const all = items(id)
      ;(from === 'last' ? all[all.length - 1] : all[0])?.focus()
    } else node('title')?.focus()
    const outside = (event: MouseEvent) => {
      const at = event.target as Node
      const mine = (['bell', 'account', 'menu', 'panel'] as const).some((key) =>
        node(key)?.contains(at),
      )
      if (mine) return
      // The panel gives the focus back to the bell (D0); the press still goes where it was made.
      if (open === 'panel') node('bell')?.focus()
      setOpen(null)
    }
    const key = (event: KeyboardEvent) => {
      // An Escape a field already used (a search that clears itself) is that field's.
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const within = (['bell', 'account', 'menu', 'panel'] as const).some((key) =>
        node(key)?.contains(document.activeElement),
      )
      setOpen(null)
      // From a field elsewhere (the panel is not modal), Escape closes and leaves the focus there.
      if (!within) return
      // Used: a panel that hears Escape on the page leaves it (`freeKey`).
      event.preventDefault()
      node(open === 'panel' ? 'bell' : 'account')?.focus()
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', key)
    }
  }, [open, from, id])

  const onAccountKey = (event: ReactKeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setFrom(event.key === 'ArrowUp' ? 'last' : 'first')
      setOpen('menu')
    }
  }
  const onMenuKey = (event: ReactKeyboardEvent) => {
    const all = items(id)
    const at = all.indexOf(document.activeElement as HTMLElement)
    const go = (i: number) => {
      event.preventDefault()
      all[(i + all.length) % all.length]?.focus()
    }
    if (event.key === 'ArrowDown') go(at + 1)
    else if (event.key === 'ArrowUp') go(at - 1)
    else if (event.key === 'Home') go(0)
    else if (event.key === 'End') go(all.length - 1)
    else if (event.key === 'Tab') setOpen(null)
  }

  // The name holds what the badge shows (WCAG 2.5.3): « 99+ » is said « plus de 99 ».
  const bellLabel =
    count > 99
      ? tx('ui.account.bell.over', locale)
      : count > 0
        ? fill(tx(count === 1 ? 'ui.account.bell.one' : 'ui.account.bell.many', locale), { count })
        : tx('ui.account.bell', locale)
  const row = (n: PanelNotification) => (
    <Notification
      key={n.id}
      href={n.href}
      when={n.when}
      read={n.read}
      state={n.state}
      illustration={n.illustration}
      inPanel
      locale={locale}
    >
      {n.text}
    </Notification>
  )
  if (drawer && bell)
    return (
      <a id={ids.bell} className="iv-iconbtn" href={notificationsHref} aria-label={bellLabel}>
        <Icon name="notifications" />
        {count > 0 && (
          <span className="iv-iconbtn__badge iv-iconbtn__badge--neutral" aria-hidden="true">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </a>
    )
  return (
    <>
      {bell && (
        <IconButton
          id={ids.bell}
          icon="notifications"
          label={bellLabel}
          badge={count}
          aria-haspopup="dialog"
          aria-expanded={open === 'panel'}
          aria-controls={open === 'panel' ? ids.panel : undefined}
          onClick={() => setOpen(open === 'panel' ? null : 'panel')}
        />
      )}
      <button
        id={ids.account}
        type="button"
        className="iv-accountbtn"
        aria-haspopup="menu"
        aria-expanded={open === 'menu'}
        aria-controls={open === 'menu' ? ids.menu : undefined}
        onClick={() => {
          setFrom('first')
          setOpen(open === 'menu' ? null : 'menu')
        }}
        onKeyDown={onAccountKey}
      >
        <Avatar name={name} size="sm" decorative />
        {/* Named by its content, not aria-label: the initials are seen, so a name that does not
            hold them would not match what is seen (WCAG 2.5.3); the avatar is decorative (D0). */}
        <span className="iv-sr">{fill(tx('ui.account.button', locale), { name })}</span>
      </button>
      {open === 'menu' && (
        <div className="iv-accountmenu" id={ids.menu}>
          <div className="iv-accountmenu__head">
            <Avatar name={name} decorative />
            <span className="iv-accountmenu__who">
              <b>{name}</b>
              <small>{place}</small>
            </span>
          </div>
          <ul
            className="iv-menu"
            // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the design system's menu is a list
            role="menu"
            aria-label={tx('ui.account.menu', locale)}
            onKeyDown={onMenuKey}
          >
            {entries.map((entry, i) =>
              entry === 'separator' ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: separators have no identity
                // biome-ignore lint/a11y/useSemanticElements: a separator inside the menu list
                // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: a separator inside the menu list
                <li key={`sep-${i}`} role="separator" />
              ) : (
                <li key={entry.label} role="none">
                  <a
                    role="menuitem"
                    href={entry.href}
                    tabIndex={-1}
                    onClick={() => {
                      entry.onSelect?.()
                      setOpen(null)
                    }}
                  >
                    <Icon name={entry.icon} />
                    {entry.hint ? (
                      <span className="iv-menu__text">
                        {entry.label}
                        <small>{entry.hint}</small>
                      </span>
                    ) : (
                      entry.label
                    )}
                  </a>
                </li>
              ),
            )}
          </ul>
        </div>
      )}
      {open === 'panel' && bell && (
        <div className="iv-notifpanel" id={ids.panel} role="dialog" aria-labelledby={ids.title}>
          <div className="iv-notifpanel__head">
            <h2 className="iv-t-headline" id={ids.title} tabIndex={-1}>
              {tx('ui.account.panel', locale)}
            </h2>
            {count > 0 && onMarkAllRead && (
              <Button
                variant="tertiary"
                size="sm"
                onClick={() => {
                  onMarkAllRead()
                  // The button leaves with the last unread one: the focus stays in the panel.
                  document.getElementById(ids.title)?.focus()
                }}
              >
                {tx('ui.account.markAll', locale)}
              </Button>
            )}
          </div>
          {(notifications ?? []).length === 0 ? (
            <p className="iv-notifpanel__empty">{tx('ui.account.empty', locale)}</p>
          ) : (
            <div className="iv-notifpanel__list">
              {unread.length > 0 && (
                <p className="iv-notifpanel__group">{tx('ui.account.unread', locale)}</p>
              )}
              {unread.map(row)}
              {read.length > 0 && (
                <p className="iv-notifpanel__group">{tx('ui.account.read', locale)}</p>
              )}
              {read.map(row)}
            </div>
          )}
          {allHref && (
            <p className="iv-notifpanel__foot">
              <a className="iv-link" href={allHref}>
                {tx('ui.account.all', locale)}
              </a>
            </p>
          )}
        </div>
      )}
    </>
  )
}
