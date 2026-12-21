'use client'

import type { Locale } from '@1vest/i18n'
import {
  BottomSheet,
  Button,
  IconButton,
  type RowGuard,
  RowPanel,
  throughGuard,
  type Unsaved,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useRef, useState, useSyncExternalStore } from 'react'

/** The phone's width (D2 v173 `PAR-26-suite` state 8): the drawer becomes a full-screen sheet. */
const PHONE = '(max-width: 599.98px)'
const subscribe = (done: () => void) => {
  const media = window.matchMedia(PHONE)
  media.addEventListener('change', done)
  return () => media.removeEventListener('change', done)
}
const usePhone = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE).matches,
    () => false,
  )

type Step = { label: string; href: string | null }

/**
 * « Aider le client » (D2 v173 `PAR-26-etats` state 2, `PAR-26-suite` states 3 and 8): a panel
 * over PAR-26's list, opened by the page's address; the previous and the next client in its
 * head, « Annuler » and the main action in its foot, which submits the server's form `form`.
 * Under 600 px, a full-screen sheet: the position and the arrows atop its content, the two
 * buttons stacked the whole width.
 *
 * `unsaved` (D2 v184 `PAR-26-aide` 18 f): what the drawer holds and has not saved asks
 * « Enregistrer vos modifications ? » before another client or a closing, by the arrows, the
 * head's buttons, Escape, the cross or the foot's « Annuler ». `send` is a main action the drawer
 * runs itself (no form submitted), its business its own.
 */
export function AidPanel({
  id,
  row,
  close,
  title,
  sub,
  position,
  previous,
  next,
  keysLabel,
  form,
  submit,
  cancel,
  nav,
  unsaved,
  send,
  hold,
  children,
  locale,
}: {
  id: string
  row: string
  /** The list without the panel. */
  close: string
  title: string
  sub: string
  /** « Client 4 sur 6 ». */
  position: string
  previous: Step
  next: Step
  keysLabel: string
  form: string
  /** The main action; none when the file could not be read. */
  submit: string | null
  cancel: string
  /** « Client 4 sur 6 » after the line's « what » on the phone. */
  nav: string
  unsaved?: Unsaved
  /**
   * The main action run here, in place of the form's submission, and whether it runs; held
   * (`aria-disabled`) with its reason under the buttons, or with a line under them (D2 v184 19 d).
   */
  send?: { busy: boolean; onClick: () => void; held?: boolean; note?: string | null }
  /**
   * The form's submission held (`aria-disabled`) with this reason under the buttons: a company's
   * new presidency not entered yet (D2 v216 `PAR-26-kbis` 2 b).
   */
  hold?: string | null
  children: ReactNode
  locale: Locale
}) {
  const router = useRouter()
  const phone = usePhone()
  const [busy, setBusy] = useState(false)
  // The panel's (or the sheet's) question, for the moves the drawer makes itself.
  const guard = useRef<RowGuard['current']>(null) as RowGuard
  const go = (href: string | null) =>
    href ? () => router.push(href, { scroll: false }) : undefined
  // Through the question on the phone: the arrows are the sheet's content.
  const goGuarded = (href: string | null) =>
    href ? () => throughGuard(guard, () => router.push(href, { scroll: false })) : undefined
  const onClose = () => router.push(close, { scroll: false })
  const cancelButton = (block: boolean) => (
    <Button
      key="cancel"
      variant="secondary"
      block={block}
      // « Annuler » of the foot asks too (D2 v184 18 f), where D0's drops at once.
      onClick={() => throughGuard(guard, onClose)}
    >
      {cancel}
    </Button>
  )
  const submitButton = (block: boolean) =>
    submit &&
    (send ? (
      <Button
        key="submit"
        variant="primary"
        block={block}
        busy={send.busy}
        aria-disabled={send.held ? true : undefined}
        aria-describedby={send.note ? `${id}-send-note` : undefined}
        onClick={send.held ? undefined : send.onClick}
      >
        {submit}
      </Button>
    ) : (
      <Button
        key="submit"
        variant="primary"
        block={block}
        type="submit"
        form={form}
        busy={busy}
        aria-disabled={hold ? true : undefined}
        aria-describedby={hold ? `${id}-send-note` : undefined}
        onClick={(event) => {
          if (hold) event.preventDefault()
          else setBusy(true)
        }}
      >
        {submit}
      </Button>
    ))
  // « Possible à partir du … », « Rappel déjà envoyé le … » under the buttons (19 d).
  const note = send ? send.note : hold
  const sendNote = note ? (
    <small id={`${id}-send-note`} className="iv-t-footnote iv-muted">
      {note}
    </small>
  ) : null
  if (phone) {
    return (
      <BottomSheet
        open
        size="full"
        onClose={onClose}
        {...(unsaved ? { unsaved } : {})}
        guard={guard}
        title={title}
        footer={
          // On the phone the primary comes first, in the document as on the screen (D0 v109).
          <div className="par-aid__foot">
            {submitButton(true)}
            {cancelButton(true)}
            {sendNote}
          </div>
        }
        locale={locale}
      >
        <div className="par-aid__nav">
          <span className="iv-t-footnote iv-muted">{nav}</span>
          <IconButton
            icon="chevron-up"
            label={previous.label}
            aria-disabled={previous.href ? undefined : true}
            onClick={goGuarded(previous.href)}
          />
          <IconButton
            icon="chevron-down"
            label={next.label}
            aria-disabled={next.href ? undefined : true}
            onClick={goGuarded(next.href)}
          />
        </div>
        {children}
      </BottomSheet>
    )
  }
  return (
    <RowPanel
      id={id}
      row={row}
      guard={guard}
      {...(unsaved ? { unsaved } : {})}
      open
      onClose={onClose}
      title={title}
      sub={sub}
      size="wide"
      position={position}
      previous={{ label: previous.label, onClick: go(previous.href) }}
      next={{ label: next.label, onClick: go(next.href) }}
      keysLabel={keysLabel}
      actions={
        sendNote ? (
          <div className="iv-vstack par-aid__actions">
            <div className="iv-hstack par-aid__buttons">
              {cancelButton(false)}
              {submitButton(false)}
            </div>
            {sendNote}
          </div>
        ) : (
          <>
            {cancelButton(false)}
            {submitButton(false)}
          </>
        )
      }
      locale={locale}
    >
      {children}
    </RowPanel>
  )
}
