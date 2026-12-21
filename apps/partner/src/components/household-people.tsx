'use client'

import type { Locale } from '@1vest/i18n'
import {
  Button,
  Check,
  ChoiceGroup,
  Dialog,
  IconButton,
  Menu,
  type MenuEntry,
  Toast,
  Toasts,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { leaveHousehold, nameMainContact } from '../app/(espace)/clients/foyers/actions'

/** A line of « Ce qui change »: its bold head, then the rest of the sentence. */
export type Line = { strong?: string; rest: string }

export type MemberActions = {
  householdId: string
  personId: string
  name: string
  /** « Voir sa fiche »: their own file, when they subscribe in their own name. */
  href: string | null
  /** « Nommer contact principal », absent for the main contact. */
  canBeMain: boolean
  /** « Sortir du foyer », absent in a household of one (D2 v150 state 7). */
  leave: {
    title: string
    body: string
    /** The main contact leaving names the next one first (state 9). */
    main: { text: string; legend: string; others: { personId: string; name: string }[] } | null
    lines: Line[]
    done: string
  } | null
  labels: {
    actions: string
    see: string
    main: string
    leave: string
    cancel: string
    submit: string
    failed: string
    mainDone: string
  }
}

/**
 * The menu of a line of « Personnes du foyer » (D2 v150 states 7 to 9): « Voir sa fiche »,
 * « Nommer contact principal », « Sortir du foyer » and its window.
 */
export function MemberMenu({ actions: a, locale }: { actions: MemberActions; locale: Locale }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [dialog, setDialog] = useState(false)
  const [next, setNext] = useState<string | null>(a.leave?.main?.others[0]?.personId ?? null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return
      if (event instanceof MouseEvent && box.current?.contains(event.target as Node)) return
      setOpen(false)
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

  const items: MenuEntry[] = [
    ...(a.href
      ? [
          {
            label: a.labels.see,
            onSelect: () => {
              setOpen(false)
              router.push(a.href as string)
            },
          },
        ]
      : []),
    ...(a.canBeMain
      ? [
          {
            label: a.labels.main,
            onSelect: async () => {
              setOpen(false)
              // Once at a time: the menu's button says it is working until core answers.
              if (busy) return
              setBusy(true)
              const answer = await nameMainContact({
                householdId: a.householdId,
                personId: a.personId,
              }).catch(() => null)
              setBusy(false)
              if (answer?.ok) {
                setToast(a.labels.mainDone)
                router.refresh()
              } else setToast(a.labels.failed)
            },
          },
        ]
      : []),
    ...(a.leave
      ? [
          {
            label: a.labels.leave,
            onSelect: () => {
              setOpen(false)
              setFailed(false)
              setDialog(true)
            },
          },
        ]
      : []),
  ]
  if (items.length === 0) return null

  const leave = async () => {
    if (a.leave?.main && !next) return
    setBusy(true)
    const answer = await leaveHousehold({
      householdId: a.householdId,
      personId: a.personId,
      ...(a.leave?.main && next ? { mainContactPersonId: next } : {}),
    }).catch(() => null)
    setBusy(false)
    if (!answer?.ok) {
      setFailed(true)
      return
    }
    setDialog(false)
    setToast(a.leave?.done ?? null)
    router.refresh()
  }

  return (
    <div className="par-more" ref={box}>
      <IconButton
        icon="more"
        label={a.labels.actions}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-busy={busy && !dialog ? true : undefined}
        disabled={busy && !dialog}
        onClick={() => setOpen((o) => !o)}
      />
      {open && (
        <div className="par-more__menu">
          <Menu label={a.labels.actions} items={items} />
        </div>
      )}
      {a.leave && (
        <Dialog
          open={dialog}
          onClose={() => setDialog(false)}
          title={a.leave.title}
          actions={
            <>
              <Button variant="secondary" onClick={() => setDialog(false)}>
                {a.labels.cancel}
              </Button>
              <Button variant="primary" busy={busy} onClick={() => void leave()}>
                {a.labels.submit}
              </Button>
            </>
          }
          locale={locale}
        >
          <p>{a.leave.main ? a.leave.main.text : a.leave.body}</p>
          {a.leave.main && (
            <ChoiceGroup legend={a.leave.main.legend}>
              {a.leave.main.others.map((o) => (
                <Check
                  key={o.personId}
                  type="radio"
                  name={`main-${a.personId}`}
                  label={o.name}
                  checked={next === o.personId}
                  onChange={() => setNext(o.personId)}
                />
              ))}
            </ChoiceGroup>
          )}
          <ul className="par-household__changes">
            {a.leave.lines.map((l) => (
              <li key={`${l.strong ?? ''}${l.rest}`}>
                {l.strong && <b>{l.strong}</b>}
                {l.rest}
              </li>
            ))}
          </ul>
          {failed && (
            <p className="iv-field__error" role="alert">
              {a.labels.failed}
            </p>
          )}
        </Dialog>
      )}
      {toast && (
        <Toasts>
          <Toast onClose={() => setToast(null)} locale={locale}>
            {toast}
          </Toast>
        </Toasts>
      )}
    </div>
  )
}
