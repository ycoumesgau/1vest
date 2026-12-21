'use client'

import type { Locale } from '@1vest/i18n'
import { Dialog, firstField, Icon, RowPanel, SidePanel } from '@1vest/ui'
import { useRouter, useSearchParams } from 'next/navigation'
import { type ReactNode, useEffect, useState } from 'react'

/**
 * A panel or a dialog opened by the page's address (`?reassigner=…`, `?refuser=1`): the server
 * renders its form, closing goes back to the page without it. A form laid over the page, never
 * under a table (owner's rule of 28/11 on D3).
 */
const submitForm = (form: string) =>
  (document.getElementById(form) as HTMLFormElement | null)?.requestSubmit()

/**
 * Submits the form, and says whether it went: a form that checks its fields before it sends
 * (BO-94's panels, D3 v190) marks itself `data-refused` in its `submit` handler when it keeps
 * them, and the panel then stays ready rather than busy.
 */
const sendForm = (form: string) => {
  const element = document.getElementById(form) as HTMLFormElement | null
  if (!element) return false
  delete element.dataset.refused
  element.requestSubmit()
  return element.dataset.refused === undefined
}

export function UrlPanel({
  close,
  title,
  sub,
  form,
  submit,
  actions,
  wide,
  clear,
  quietCancel,
  needs,
  hold,
  between,
  reason,
  busy: busyText,
  children,
  locale,
}: {
  /** Where closing leads: the page without the panel. */
  close: string
  title: string
  sub?: string
  /** The id of the form the main action submits. */
  form: string
  /** The main action's label; without it the foot holds `actions`, or nothing. */
  submit?: string
  /** Buttons of the foot that submit the form themselves (BO-80: « Renvoyer », « Garder »). */
  actions?: ReactNode
  wide?: boolean
  /**
   * The panel starts an action from the page, which stays readable and usable beside it (D0 v117,
   * BO-44): no scrim, under the demo banner, the modal sheet under 600 px; its « Annuler » only
   * closes, so it is tertiary, at the foot's end with the main action.
   */
  clear?: boolean
  /**
   * « Annuler » tertiary on a panel with its scrim, where the design draws it so (D3 v189 BO-94's
   * panels): it only closes, nothing typed is kept.
   */
  quietCancel?: boolean
  /**
   * The fields the form needs filled (D3 v145 `BO-61-part`: no KID, no class): until each holds a
   * value the main action is held (`aria-disabled`). A field a script fills says so by a `change`
   * on the form.
   */
  needs?: readonly string[]
  /** The main action is held whatever the fields hold: a limit reached (D3 v187 `BO-44-direct-etats`). */
  hold?: boolean
  /**
   * A secondary action between « Annuler » and the main one, and why the main one is held, read
   * by screen readers (D3 v225 `BO-42-signalement-personne-suite` 3: « Demander une pièce »
   * while « Corriger » is held, « Aucune pièce sur laquelle corriger. »).
   */
  between?: ReactNode
  reason?: string
  /**
   * While the main action runs (D3 v172 `BO-44-etats` state 3): its label, and a note said aloud
   * after the content (`{{time}}`, the hour it started). The content is marked `data-busy`, so a
   * screen can hide what the note replaces.
   */
  busy?: { label: string; note?: string }
  children: ReactNode
  locale: Locale
}) {
  const router = useRouter()
  // Busy until the answer changes the address (« Réessayer » after a failure, the result): the
  // panel is the same one at the new address, ready again.
  const address = useSearchParams().toString()
  const [busyAt, setBusyAt] = useState<string | null>(null)
  const busy = busyAt === address
  const [since, setSince] = useState('')
  const [missing, setHeld] = useState(Boolean(needs?.length))
  const held = missing || hold === true
  const watched = needs?.join(' ')
  // The panel's layer mounts its content after this effect first runs: the form is found at
  // each event, from the document.
  useEffect(() => {
    if (!watched) return
    const check = (event?: Event) => {
      const element = document.getElementById(form) as HTMLFormElement | null
      if (!element) return
      if (event && !(event.target instanceof Node && element.contains(event.target))) return
      setHeld(
        watched.split(' ').some((name) => {
          const field = element.elements.namedItem(name) as HTMLInputElement | null
          return !field?.value.trim()
        }),
      )
    }
    check()
    document.addEventListener('input', check, true)
    document.addEventListener('change', check, true)
    return () => {
      document.removeEventListener('input', check, true)
      document.removeEventListener('change', check, true)
    }
  }, [form, watched])
  return (
    <SidePanel
      open
      onClose={() => router.push(close, { scroll: false })}
      title={title}
      sub={sub}
      size={wide ? 'wide' : undefined}
      clear={clear}
      start={firstField}
      actions={submit ? undefined : actions}
      submit={
        submit
          ? {
              label: busy && busyText ? busyText.label : submit,
              busy,
              disabled: held || undefined,
              cancel: clear || quietCancel ? 'tertiary' : undefined,
              between,
              reason: held ? reason : undefined,
              onClick: () => {
                if (held || !sendForm(form)) return
                setBusyAt(address)
                setSince(
                  new Intl.DateTimeFormat(locale, {
                    hour: '2-digit',
                    minute: '2-digit',
                    timeZone: 'Europe/Paris',
                  }).format(new Date()),
                )
              },
            }
          : undefined
      }
      locale={locale}
    >
      {busyText?.note ? (
        <>
          <div className="bo-busyable" data-busy={busy || undefined}>
            {children}
          </div>
          <div role="status" className="bo-busynote">
            {busy && (
              <p className="iv-note">
                <Icon name="clock" />
                <span>{busyText.note.replace('{{time}}', since)}</span>
              </p>
            )}
          </div>
        </>
      ) : (
        children
      )}
    </SidePanel>
  )
}

export function UrlDialog({
  close,
  title,
  form,
  submit,
  cancel,
  danger,
  alert,
  wide,
  needs,
  blocked,
  closeOnly,
  className,
  children,
  locale,
}: {
  close: string
  title: string
  form: string
  submit: string
  cancel: string
  danger?: boolean
  /** A confirmation that is no danger (D3 v190 BO-94 « Retirer … ? »): an alert, its primary button. */
  alert?: boolean
  wide?: boolean
  /**
   * A required field of the form (D3 v98 `BO-25-relation-clore`): while it is empty, the submit
   * is held and the body says what is missing, as `SendWhenReady` does under a form.
   */
  needs?: { name: string; missing: string }
  /**
   * Why the submit waits whatever is typed (D3 v191 `BO-41-refus-motifs-etats`, state 3: the
   * list of shared reasons not read): the submit is held and the note says why.
   */
  blocked?: string
  /**
   * Nothing to send, only « Fermer » (D3 v211 `BO-21-papier-dossier-refuse-enregistrer`): `cancel`
   * is the one button, primary as drawn; `form` and `submit` are not used.
   */
  closeOnly?: boolean
  /** A class on the dialog's box (D0 v120 `PresenterCode`: `iv-presenter`). */
  className?: string
  children: ReactNode
  locale: Locale
}) {
  const router = useRouter()
  const [empty, setEmpty] = useState(Boolean(needs))
  const watched = needs?.name
  // The dialog's layer mounts its content after this effect first runs, so the form is found at
  // each event, from the document, rather than once.
  useEffect(() => {
    if (!watched) return
    const check = (event?: Event) => {
      const element = document.getElementById(form) as HTMLFormElement | null
      if (!element) return
      if (event && !(event.target instanceof Node && element.contains(event.target))) return
      const field = element.elements.namedItem(watched) as HTMLInputElement | null
      setEmpty(!field?.value.trim())
    }
    check()
    document.addEventListener('input', check, true)
    document.addEventListener('change', check, true)
    return () => {
      document.removeEventListener('input', check, true)
      document.removeEventListener('change', check, true)
    }
  }, [form, watched])
  const missingId = `${form}-manque`
  const held = Boolean(blocked) || Boolean(needs && empty)
  const why = blocked ?? needs?.missing
  const back = () => router.push(close, { scroll: false })
  // Sent once: the form is outside the button (`form=`), so its submit event says it left. It
  // is sending until the answer changes the address.
  const address = useSearchParams().toString()
  const [sentFrom, setSentFrom] = useState<string | null>(null)
  const sending = sentFrom === address
  useEffect(() => {
    const sent = (event: Event) => {
      if (event.target instanceof HTMLElement && event.target.id === form) setSentFrom(address)
    }
    document.addEventListener('submit', sent, true)
    return () => document.removeEventListener('submit', sent, true)
  }, [form, address])
  // An answer at the same address (the same refusal twice) does not change it: ready again soon.
  useEffect(() => {
    if (sentFrom === null) return
    const ready = setTimeout(() => setSentFrom(null), 8000)
    return () => clearTimeout(ready)
  }, [sentFrom])
  return (
    <Dialog
      open
      onClose={back}
      title={title}
      wide={wide}
      stack={needs ? true : undefined}
      role={danger || alert ? 'alertdialog' : 'dialog'}
      className={className}
      locale={locale}
      actions={
        closeOnly ? (
          <button type="button" className="iv-button iv-button--primary" onClick={back}>
            {cancel}
          </button>
        ) : (
          <>
            <button type="button" className="iv-button iv-button--tertiary" onClick={back}>
              {cancel}
            </button>
            <button
              type="submit"
              form={form}
              className={`iv-button ${danger ? 'iv-button--danger' : 'iv-button--primary'}`}
              aria-busy={sending || undefined}
              aria-disabled={sending || held || undefined}
              aria-describedby={held ? missingId : undefined}
              onClick={(event) => {
                if (sending || held) event.preventDefault()
              }}
            >
              {submit}
            </button>
          </>
        )
      }
    >
      {children}
      {held && why && (
        <p className="iv-note" id={missingId}>
          <Icon name="info" />
          <span>{why}</span>
        </p>
      )}
    </Dialog>
  )
}

/** A row's neighbours, all four or none (#513). */
export type UrlRowNav =
  | {
      position: string
      /** The neighbouring rows: their label and address, none at the ends. */
      previous: { label: string; href: string | null }
      next: { label: string; href: string | null }
      keysLabel: string
    }
  /** No row to walk: an entry that adds one (#513, D3 v151 `BO-63-ajouter`), or a lone row. */
  | { position?: undefined; previous?: undefined; next?: undefined; keysLabel?: undefined }

/**
 * A table's row in a RowPanel opened by the address (`?ordre=…`, D0 v58): over the table, which
 * stays readable; previous and next lead to the neighbouring rows' addresses. Without them, the
 * panel of an entry that adds a row (#513).
 */
export function UrlRowPanel({
  id,
  row,
  close,
  title,
  sub,
  position,
  previous,
  next,
  keysLabel,
  of,
  actions,
  form,
  wide,
  children,
  locale,
}: {
  id: string
  row: string
  close: string
  title: string
  sub?: string
  /** A list of control lines rather than a table (BO-21). */
  of?: 'table' | 'list'
  actions?: ReactNode
  /** The panel's form: an entry typed in it is not left in silence (D0 v62). */
  form?: string
  wide?: boolean
  children: ReactNode
  locale: Locale
} & UrlRowNav) {
  const router = useRouter()
  const go = (href: string | null) =>
    href ? () => router.push(href, { scroll: false }) : undefined
  // Typed in the form and not sent: another row or closing asks first. « Enregistrer » sends the
  // form, whose answer takes the page where it goes; « Abandonner » lets the move go on.
  const [typed, setTyped] = useState(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new row starts with nothing typed
  useEffect(() => setTyped(false), [row])
  const unsaved =
    form && typed
      ? {
          onSave: () => {
            submitForm(form)
            return new Promise<boolean>(() => {})
          },
          onDiscard: () => setTyped(false),
        }
      : undefined
  const common = {
    id,
    row,
    open: true,
    onClose: () => router.push(close, { scroll: false }),
    title,
    sub,
    size: wide ? ('wide' as const) : undefined,
    of,
    actions,
    unsaved,
    locale,
    children: (
      <div className="bo-contents" onInput={() => setTyped(true)}>
        {children}
      </div>
    ),
  }
  return previous && next && position !== undefined && keysLabel !== undefined ? (
    <RowPanel
      {...common}
      position={position}
      previous={{ label: previous.label, onClick: go(previous.href) }}
      next={{ label: next.label, onClick: go(next.href) }}
      keysLabel={keysLabel}
    />
  ) : (
    <RowPanel {...common} />
  )
}
