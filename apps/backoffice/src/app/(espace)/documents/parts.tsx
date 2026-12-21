'use client'

import type { Locale } from '@1vest/i18n'
import { SegmentedControl, Toast, Toasts } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'

/**
 * « Classe » of the list's filters (D3 v160): the kit's SegmentedControl, its choice held by a
 * hidden field of the form, which is sent again at once, as the other filters are.
 */
export function ClassFilter({
  name,
  label,
  value,
  options,
}: {
  name: string
  label: string
  value: string
  options: { value: string; label: string }[]
}) {
  const [current, setCurrent] = useState(value)
  const field = useRef<HTMLInputElement>(null)
  return (
    <fieldset className="bo-fs">
      <legend className="iv-field__label">{label}</legend>
      <SegmentedControl
        label={label}
        value={current}
        options={options}
        className="bo-start"
        onChange={(next) => {
          setCurrent(next)
          if (!field.current) return
          field.current.value = next
          field.current.form?.requestSubmit()
        }}
      />
      <input ref={field} type="hidden" name={name} defaultValue={value} />
    </fieldset>
  )
}

/**
 * « Document publié » (D3 v160 state 4), until closed; closing keeps « Nouveau » on its line
 * (`?nouveau=`) and drops the toast's address, so that a reload does not say it again.
 */
export function Published({
  title,
  text,
  close,
  locale,
}: {
  title: string
  text: string
  close: string
  locale: Locale
}) {
  const router = useRouter()
  const [open, setOpen] = useState(true)
  return (
    <Toasts>
      {open && (
        <Toast
          title={title}
          onClose={() => {
            setOpen(false)
            router.replace(close, { scroll: false })
          }}
          locale={locale}
        >
          {text}
        </Toast>
      )}
    </Toasts>
  )
}

/**
 * « Réessayer » of the list unavailable (D3 v203 `BO-70-depot-etats` 11): the page read again
 * from `core`, the button busy meanwhile.
 */
export function ListRetry({ label }: { label: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <button
      type="button"
      className="iv-button iv-button--secondary"
      aria-busy={pending || undefined}
      onClick={() => {
        if (!pending) start(() => router.refresh())
      }}
    >
      {label}
    </button>
  )
}
