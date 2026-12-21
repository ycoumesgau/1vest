'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * BO-63's « Enregistrer » (D3 v145 `BO-63-participations`): shut (`aria-disabled`) while the
 * line is as it was opened, open once a field differs, and sent once. The button sits in the
 * panel's foot, outside its form (`form=`), so the form's own `submit` event says it left
 * (`useFormStatus` sees only a form around it); an answer at the same address frees it after a
 * while. Without a script it is an ordinary submit; `core` writes nothing when nothing changed.
 */
export function SaveWhenChanged({ form, label }: { form: string; label: string }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [changed, setChanged] = useState(false)
  const [sending, setSending] = useState(false)
  useEffect(() => {
    const element = ref.current?.form
    if (!element) return
    const snapshot = (f: HTMLFormElement) =>
      JSON.stringify([...new FormData(f).entries()].map(([k, v]) => [k, String(v)]))
    const opened = snapshot(element)
    const check = () => setChanged(snapshot(element) !== opened)
    const sent = () => setSending(true)
    element.addEventListener('input', check)
    element.addEventListener('change', check)
    element.addEventListener('submit', sent)
    return () => {
      element.removeEventListener('input', check)
      element.removeEventListener('change', check)
      element.removeEventListener('submit', sent)
    }
  }, [])
  useEffect(() => {
    if (!sending) return
    const ready = setTimeout(() => setSending(false), 8000)
    return () => clearTimeout(ready)
  }, [sending])
  const shut = !changed || sending
  return (
    <button
      ref={ref}
      type="submit"
      form={form}
      className="iv-button iv-button--primary"
      aria-disabled={shut || undefined}
      aria-busy={sending || undefined}
      onClick={(event) => {
        if (shut) event.preventDefault()
      }}
    >
      {label}
    </button>
  )
}
