'use client'

import {
  type ElementType,
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { AiTag } from '../business/institutional'
import { cx, Icon, tx, type WithLocale } from '../core'
import { dialogSheetMedia } from '../helpers'
import type { IconName } from '../icons'
import { useMedia } from '../layer'

/** One action of a page's head: a link that looks like a button (`iv-button`). */
export type PageAction = {
  label: string
  href: string
  /** The page's main action (`iv-button--primary`); secondary otherwise. */
  primary?: boolean
  /** Passed to the link (`next/link`'s `scroll={false}` for a panel opened by the address). */
  scroll?: boolean
  /** The entry's icon in a Menu (D3 v111 `BO-21-papier-390-actions`); none in the row. */
  icon?: IconName
  /**
   * An action that opens the assistant under another name (« Copilote »): the AI tag before its
   * label, in the row and in the folded menu, in place of an icon (D0 v105
   * `Button-etiquette-IA-en-tete`). Its accessible name becomes « IA Copilote ».
   */
  ai?: boolean
  /**
   * Whether the panel it opens on the page is open: `aria-expanded` on the row's link, and the
   * selected background (D0 v105). The panel stays opened and closed by the address.
   */
  expanded?: boolean
}

/** An entry of « Autres actions », as the kit Menu has them: a link, or one shown unavailable. */
export type PageMenuItem = Omit<PageAction, 'href' | 'primary' | 'expanded'> & {
  /** The link's address. An entry with `unavailable` runs nothing, its address unused. */
  href?: string
  /** A destructive entry (the kit Menu's `danger`, « Annuler »). */
  danger?: boolean
  /**
   * Shown but not available, with its reason in a few words (« Bulletin papier déposé »), as the
   * kit Menu's `disabled`: `aria-disabled`, still reachable so that its reason is read.
   */
  unavailable?: string
}

/** An entry of « Autres actions », or the kit Menu's separator. */
export type PageMenuEntry = PageMenuItem | 'separator'

const entries = (root: HTMLElement | null) => [
  ...(root?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
]
const toggleOf = (root: HTMLElement | null) =>
  root?.querySelector<HTMLElement>('.iv-pageactions__toggle')
/** The Menu hangs from the button's end edge, or its start edge when the button sits on the
 * screen's start half (a head with no back link), so it never leaves the screen. */
const sideOf = (root: HTMLElement | null): 'start' | 'end' => {
  if (!root) return 'end'
  const box = root.getBoundingClientRect()
  if (box.width === 0) return 'end'
  const middle = box.left + box.width / 2
  const rtl = getComputedStyle(root).direction === 'rtl'
  const onStart = rtl ? middle > window.innerWidth / 2 : middle < window.innerWidth / 2
  return onStart ? 'start' : 'end'
}

/** The ARIA menu button of a page's head, its Menu built as the kit's (`.iv-menu`). */
function Fold({
  name,
  items,
  linkAs: As,
  locale,
}: {
  name: string
  items: PageMenuEntry[]
  linkAs: ElementType
  locale: WithLocale['locale']
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState<'first' | 'last'>('first')
  const [side, setSide] = useState<'start' | 'end'>('end')
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const all = entries(root.current)
    ;(from === 'last' ? all[all.length - 1] : all[0])?.focus()
    // `pointerdown`: a tap on a phone, where a tap on plain content may send no mouse event.
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const within = root.current?.contains(document.activeElement)
      setOpen(false)
      if (!within) return
      event.preventDefault()
      toggleOf(root.current)?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
    }
  }, [open, from])
  const show = (at: 'first' | 'last') => {
    setFrom(at)
    setSide(sideOf(root.current))
    setOpen(true)
  }
  const onToggleKey = (event: ReactKeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      show(event.key === 'ArrowUp' ? 'last' : 'first')
    }
  }
  const onMenuKey = (event: ReactKeyboardEvent) => {
    const all = entries(root.current)
    const at = all.indexOf(document.activeElement as HTMLElement)
    const go = (i: number) => {
      event.preventDefault()
      all[(i + all.length) % all.length]?.focus()
    }
    if (event.key === 'ArrowDown') go(at + 1)
    else if (event.key === 'ArrowUp') go(at - 1)
    else if (event.key === 'Home') go(0)
    else if (event.key === 'End') go(all.length - 1)
    else if (event.key === 'Tab') setOpen(false)
  }
  // The ARIA menu button: the chosen entry leaves with the menu, the focus goes back to the button
  // (a dialog the entry opens by the address then gives it back there).
  const chosen = () => {
    toggleOf(root.current)?.focus()
    setOpen(false)
  }
  const entry = (action: PageMenuItem) => {
    const text = (
      <span className="iv-menu__text">
        {action.label}
        {action.unavailable && <small>{action.unavailable}</small>}
      </span>
    )
    const icon = action.ai ? (
      <AiTag locale={locale} />
    ) : (
      action.icon && <Icon name={action.icon} size="sm" />
    )
    if (action.unavailable || !action.href)
      return (
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          aria-disabled
          className={cx(action.danger && 'is-danger')}
        >
          {icon}
          {text}
        </button>
      )
    return (
      <As
        href={action.href}
        {...(action.scroll === undefined ? {} : { scroll: action.scroll })}
        role="menuitem"
        tabIndex={-1}
        className={cx(action.danger && 'is-danger')}
        onClick={chosen}
      >
        {icon}
        {text}
      </As>
    )
  }
  return (
    <div className="iv-pageactions__fold" ref={root}>
      <button
        type="button"
        className="iv-button iv-button--secondary iv-button--sm iv-pageactions__toggle"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        onClick={() => (open ? setOpen(false) : show('first'))}
        onKeyDown={onToggleKey}
      >
        {name}
        <Icon name="chevron-down" size="sm" />
      </button>
      {open && (
        <ul
          id={`${id}-menu`}
          className={cx(
            'iv-menu iv-pageactions__menu',
            side === 'start' && 'iv-pageactions__menu--start',
          )}
          // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the design system's menu is a list
          role="menu"
          aria-label={name}
          onKeyDown={onMenuKey}
        >
          {items.map((item, i) =>
            item === 'separator' ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: separators have no identity
              // biome-ignore lint/a11y/useSemanticElements: a separator inside the menu list
              // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: a separator inside the menu list
              <li key={`sep-${i}`} role="separator" />
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: a head action and an entry of « Autres actions » may share a label
              <li key={`${i}-${item.label}`} role="none">
                {entry(item)}
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  )
}

/**
 * PageActions (D3 v109 `BO-21-papier-390`, v111 `-actions`): the actions of a page's head, beside
 * its back link. From 600 px they are a row of buttons, in their order, then, with `more`, an
 * « Autres actions » menu button. Under 600 px all of them fold into one « Actions » menu button
 * (secondary, small, chevron down), the head's actions first, then those of `more`, in the
 * desktop order. Each menu is the ARIA menu button with the kit Menu's entries (an unavailable
 * entry with its reason, a destructive one, a separator): Enter, Space or Down open it on the
 * first entry, Up on the last; the arrows, Home and End move; Escape closes it and gives the
 * focus back; Tab or a press outside closes it. With nothing to show, nothing.
 */
export function PageActions({
  actions,
  more = [],
  label,
  moreLabel,
  linkAs = 'a',
  locale,
}: {
  actions: PageAction[]
  /** The entries of « Autres actions », in their order. */
  more?: PageMenuEntry[]
  /** The fold's name, « Actions » by default. */
  label?: string
  /** The name of the desk's menu of `more`, « Autres actions » by default. */
  moreLabel?: string
  linkAs?: ElementType
} & WithLocale) {
  const folded = useMedia(dialogSheetMedia)
  const others = more.some((item) => item !== 'separator')
  if (actions.length === 0 && !others) return null
  if (folded)
    // Keyed apart from the row: widened or narrowed, the menu starts again closed.
    return (
      <div key="folded" className="iv-pageactions iv-pageactions--folded">
        <Fold
          name={label ?? tx('ui.pageactions', locale)}
          items={[...actions, ...more]}
          linkAs={linkAs}
          locale={locale}
        />
      </div>
    )
  const As = linkAs
  return (
    <div key="row" className="iv-pageactions">
      {actions.map((action) => (
        <As
          key={action.label}
          href={action.href}
          {...(action.scroll === undefined ? {} : { scroll: action.scroll })}
          {...(action.expanded === undefined ? {} : { 'aria-expanded': action.expanded })}
          className={cx(
            'iv-button',
            action.primary ? 'iv-button--primary' : 'iv-button--secondary',
          )}
        >
          {action.ai && <AiTag locale={locale} />}
          {action.label}
        </As>
      ))}
      {others && (
        <Fold
          name={moreLabel ?? tx('ui.pageactions.more', locale)}
          items={more}
          linkAs={linkAs}
          locale={locale}
        />
      )}
    </div>
  )
}
