'use client'

import type { Locale } from '@1vest/i18n'
import {
  AppTabsNav,
  type Deal,
  Icon,
  Pagination,
  PipelineBoard,
  SegmentedControl,
  Select,
  type TabMark,
  TextField,
} from '@1vest/ui'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useFormStatus } from 'react-dom'

/**
 * The view of a list held in the page's address (`?vue=…`): a segmented control (D0) whose choice
 * reloads the list from the server, so a link or « Retour » keeps it.
 */
export function ViewSwitch({
  label,
  name,
  value,
  options,
  className,
}: {
  label: string
  /** The address's parameter. */
  name: string
  value: string
  options: { value: string; label: string; count?: number }[]
  className?: string
}) {
  const router = useRouter()
  const path = usePathname()
  const params = useSearchParams()
  return (
    <SegmentedControl
      label={label}
      value={value}
      options={options}
      className={className}
      onChange={(next) => {
        const query = new URLSearchParams(params.toString())
        query.set(name, next)
        for (const k of ['fait', 'erreur', 'page']) query.delete(k)
        router.push(`${path}?${query.toString()}`, { scroll: false })
      }}
    />
  )
}

/** The tabs of a record, as links (D0 v92: tabs are links), the router's own. */
export function RecordTabs({
  label,
  tabs,
  locale,
}: {
  label: string
  tabs: ({ href: string; label: string; said?: string; current?: boolean } & TabMark)[]
  locale: Locale
}) {
  return <AppTabsNav label={label} tabs={tabs} linkAs={Link} space="office" locale={locale} />
}

/** A field typed letter by letter (a name, a date): sent once left or by Enter, not at each key. */
const typed = (target: EventTarget): target is HTMLInputElement =>
  target instanceof HTMLInputElement && ['text', 'search'].includes(target.type)

/**
 * The filters of a list (D3 `BO-20-liste`): a form read by the server, sent again as soon as a
 * choice changes (no « Filtrer » button on the canvas). A typed field (BO-92's name and dates) is
 * sent when it is left changed, or by Enter. Without a script it is sent by Enter.
 */
export function FilterForm({
  children,
  className,
  off,
}: {
  children: ReactNode
  className?: string
  /** Inactive, as a list that does not show draws them (D3 v203 `BO-70-depot-etats` 11). */
  off?: boolean
}) {
  return (
    <form
      method="get"
      className={className}
      inert={off || undefined}
      data-off={off || undefined}
      onChange={(event) => {
        if (!typed(event.target)) event.currentTarget.requestSubmit()
      }}
      onBlur={(event) => {
        const field: EventTarget = event.target
        if (typed(field) && field.value !== field.defaultValue) event.currentTarget.requestSubmit()
      }}
    >
      {children}
    </form>
  )
}

/** The pages of a list: links to the same address with `?page=`. */
export function Pager({
  label,
  current,
  total,
  query,
  locale,
}: {
  label: string
  current: number
  total: number
  /** The list's query, without its page. */
  query: string
  locale: Locale
}) {
  const path = usePathname()
  return (
    <Pagination
      label={label}
      current={current}
      total={total}
      href={(page) => `${path}?${query ? `${query}&` : ''}page=${page}`}
      linkAs={Link}
      locale={locale}
    />
  )
}

/** The board of the subscriptions (D3 `BO-20-tableau`), its cards links of the router. */
export function Board({
  label,
  columns,
  empty,
  locale,
}: {
  label: string
  columns: { status: string; deals: Deal[] }[]
  empty: string
  locale: Locale
}) {
  return (
    <PipelineBoard label={label} columns={columns} empty={empty} linkAs={Link} locale={locale} />
  )
}

/**
 * The subject of a request (D3 `BO-24-demande`): a piece of the file, a line of the control, or a
 * free subject; the choice gives the field `subject` its value.
 */
export function SubjectPicker({
  label,
  modes,
  fieldLabel,
  freeLabel,
  choose,
  initial,
  locale,
}: {
  label: string
  modes: { value: string; label: string; options: { value: string; label: string }[] }[]
  fieldLabel: string
  freeLabel: string
  choose: string
  initial?: { mode: string; subject?: string }
  locale: Locale
}) {
  const [mode, setMode] = useState(initial?.mode ?? modes[0]?.value ?? 'free')
  const current = modes.find((m) => m.value === mode)
  return (
    <div className="bo-stack">
      <SegmentedControl
        label={label}
        value={mode}
        options={[
          ...modes.map(({ value, label }) => ({ value, label })),
          { value: 'free', label: freeLabel },
        ]}
        onChange={setMode}
        className="bo-start"
      />
      {current ? (
        <Select
          key={mode}
          name="subject"
          label={fieldLabel}
          required
          className="bo-fill"
          defaultValue={initial?.mode === mode ? initial?.subject : ''}
          placeholder={choose}
          options={current.options}
          locale={locale}
        />
      ) : (
        <TextField
          key="free"
          name="subject"
          label={fieldLabel}
          required
          maxLength={160}
          defaultValue={initial?.mode === 'free' ? initial.subject : undefined}
          className="bo-fill"
          locale={locale}
        />
      )}
    </div>
  )
}

/**
 * A form's main button that stays shut, with its reason beside it, while a required field is
 * empty (D3 v92, BO-24: « Il manque le message. »). The server still checks every field.
 */
export function SendWhenReady({
  label,
  needs,
  id,
  children,
}: {
  label: string
  /** What stands between the button and its reason: « Annuler ». */
  children?: ReactNode
  /** The required fields, in the order of the form, each with what to say while it is empty. */
  needs: { name: string; missing: string }[]
  id: string
}) {
  const ref = useRef<HTMLButtonElement>(null)
  // Sent once: while the form is on its way, a second press sends nothing.
  const { pending } = useFormStatus()
  const [missing, setMissing] = useState<string | null>(needs[0]?.missing ?? null)
  // The fields to watch are those of the first render: a form does not change its fields.
  const watched = useRef(needs)
  useEffect(() => {
    const form = ref.current?.form
    if (!form) return
    const check = () => {
      const empty = watched.current.find((n) => {
        const field = form.elements.namedItem(n.name) as
          | HTMLInputElement
          | HTMLTextAreaElement
          | null
        return !field?.value.trim()
      })
      setMissing(empty?.missing ?? null)
    }
    check()
    form.addEventListener('input', check)
    form.addEventListener('change', check)
    return () => {
      form.removeEventListener('input', check)
      form.removeEventListener('change', check)
    }
  }, [])
  return (
    <>
      <button
        ref={ref}
        type="submit"
        className="iv-button iv-button--primary"
        aria-disabled={missing || pending ? true : undefined}
        aria-busy={pending || undefined}
        aria-describedby={missing ? id : undefined}
        onClick={(event) => {
          if (missing || pending) event.preventDefault()
        }}
      >
        {label}
      </button>
      {children}
      {missing && (
        <p className="iv-note" id={id} style={{ flex: 1, minWidth: 200 }}>
          <Icon name="info" />
          <span>{missing}</span>
        </p>
      )}
    </>
  )
}

/**
 * A form's submit button that sends once: while the form is on its way it says so (`aria-busy`)
 * and a second press sends nothing (BO-81 « Exécuter », an irreversible run; BO-41's « Accepter »
 * and « Valider le bloc », BO-21's « Valider la souscription », pressed again before the page came
 * back: « L'état a changé »).
 */
export function SubmitOnce({
  label,
  className,
  name,
  value,
  disabled,
  describedBy,
}: {
  label: string
  className: string
  /** The submitter's own field, sent with the form (« Accepter »: `action=accept`). */
  name?: string
  value?: string
  /** Not to be sent yet (BO-21's control, before every check is looked at). */
  disabled?: boolean
  /** The note that says what the button does (BO-22 « Accepter l'engagement », D3 v174). */
  describedBy?: string
}) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      name={name}
      value={value}
      className={className}
      disabled={disabled}
      aria-describedby={describedBy}
      aria-busy={pending || undefined}
      aria-disabled={pending || undefined}
      onClick={(event) => {
        if (pending) event.preventDefault()
      }}
    >
      {label}
    </button>
  )
}
