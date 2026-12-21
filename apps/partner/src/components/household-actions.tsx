'use client'

import type { Locale } from '@1vest/i18n'
import { Badge, type BadgeTone, Button, Icon, type IconName } from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'
import { remindFile } from '../app/(espace)/clients/foyers/actions'

export type HelpItem = {
  href: string
  icon: IconName
  title: string
  meta: string
  badge: { tone: BadgeTone; label: string } | null
  /** Shown greyed, with why in `meta`: nothing to update here now (D2 v197 2 b, #897). */
  disabled?: boolean
}

/**
 * « Aider à mettre à jour » on a household's file (D2 v151 `PAR-21-foyer-etats` state 12): a menu
 * « Quel dossier ? » of the subscribers' files, those waiting first. A household with a single
 * subscriber opens its file directly (D2 v151). The menu's keys: arrows, Home, End; Escape gives
 * the focus back to the button.
 */
export function HelpUpdate({
  items,
  single,
  labels,
}: {
  items: HelpItem[]
  single: boolean
  labels: { button: string; menu: string; which: string }
  locale: Locale
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    const away = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return
      if (event instanceof MouseEvent && box.current?.contains(event.target as Node)) return
      setOpen(false)
      if (event instanceof KeyboardEvent) button.current?.focus()
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', away)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', away)
    }
  }, [open])
  useEffect(() => {
    if (open) box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [open])
  const only = single && items.length === 1 && !items[0]?.disabled ? items[0] : undefined
  // The button only when at least one file of the household can be updated (D2 v197 2 b).
  if (!items.some((item) => !item.disabled)) return null
  const move = (event: React.KeyboardEvent<HTMLUListElement>) => {
    const all = [
      ...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
    ] as HTMLElement[]
    const at = all.indexOf(document.activeElement as HTMLElement)
    const to =
      event.key === 'ArrowDown'
        ? (at + 1) % all.length
        : event.key === 'ArrowUp'
          ? (at - 1 + all.length) % all.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? all.length - 1
              : -1
    if (to < 0) return
    event.preventDefault()
    all[to]?.focus()
  }
  if (only) {
    return (
      <NextLink className="iv-button iv-button--secondary" href={only.href}>
        {labels.button}
      </NextLink>
    )
  }
  return (
    <div className="par-more par-help" ref={box}>
      <button
        ref={button}
        type="button"
        className="iv-button iv-button--secondary"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        {labels.button}
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size="sm" />
      </button>
      {open && (
        <ul
          className="iv-menu par-more__menu par-help__menu"
          id={id}
          // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the design system's menu is a list
          role="menu"
          aria-label={labels.menu}
          onKeyDown={move}
        >
          <li role="none" className="iv-menu__group">
            {labels.which}
          </li>
          {items.map((item) => (
            <li role="none" key={item.href}>
              {item.disabled ? (
                <span role="menuitem" className="par-help__item" aria-disabled="true" tabIndex={-1}>
                  <Icon name={item.icon} />
                  <span className="iv-menu__text par-help__text">
                    <span>{item.title}</span>
                    <small>{item.meta}</small>
                  </span>
                  {item.badge && <Badge tone={item.badge.tone}>{item.badge.label}</Badge>}
                </span>
              ) : (
                <NextLink role="menuitem" className="par-help__item" href={item.href}>
                  <Icon name={item.icon} />
                  <span className="iv-menu__text par-help__text">
                    <span>{item.title}</span>
                    <small>{item.meta}</small>
                  </span>
                  {item.badge && <Badge tone={item.badge.tone}>{item.badge.label}</Badge>}
                </NextLink>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * « Relancer Olivier Santerre », or « Renvoyer l'invitation à … », in PAR-21's « Ce qui est
 * attendu » (D2 v148 PAR-21-foyer), on a household's page or a client's own.
 */
export function RemindButton({
  holderId,
  householdId,
  clientId,
  label,
  failed,
  held,
}: {
  holderId: string
  householdId?: string
  /** A client's page the reminder is asked from, when it is not the holder's own (a company's). */
  clientId?: string
  label: string
  failed: string
  /** The 48 hours not passed (PAR-26 « w48 »): the button is held, its note beside. */
  held?: { note: string; id: string } | null
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        busy={busy}
        disabled={!!held}
        aria-describedby={held ? held.id : undefined}
        className="par-nowrap"
        onClick={async () => {
          setBusy(true)
          setError(false)
          const answer: { ok: boolean; later?: true } = await remindFile({
            holderId,
            ...(householdId ? { householdId } : {}),
            ...(clientId ? { clientId } : {}),
          }).catch(() => ({ ok: false }))
          setBusy(false)
          // Reminded meanwhile by someone else: the page, read again, holds the button.
          if (answer.ok || answer.later) router.refresh()
          else setError(true)
        }}
      >
        {label}
      </Button>
      {held && (
        <small id={held.id} className="par-household__held">
          {held.note}
        </small>
      )}
      {error && (
        <span className="iv-field__error" role="alert">
          {failed}
        </span>
      )}
    </>
  )
}
