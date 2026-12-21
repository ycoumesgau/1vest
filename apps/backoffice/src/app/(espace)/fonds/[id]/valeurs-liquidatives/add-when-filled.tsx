'use client'

import { useEffect, useRef, useState } from 'react'
import { useFormStatus } from 'react-dom'

/**
 * BO-62 « Enregistrer la valeur » (D3 v145 `BO-62-vl`): shut (`aria-disabled`) while the class,
 * the date, the value or the source is missing, the source being a text or a document joined
 * (« Un texte, ou un document joint »); the frame's note under it says which are required. A
 * field a script fills (the joined document) says so by a `change`. Sent once; `core` checks
 * every field again.
 */
export function AddWhenFilled({ label }: { label: string }) {
  const ref = useRef<HTMLButtonElement>(null)
  const { pending } = useFormStatus()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const form = ref.current?.form
    if (!form) return
    const has = (name: string) =>
      Boolean((form.elements.namedItem(name) as HTMLInputElement | null)?.value.trim())
    const check = () =>
      setReady(
        has('shareClassId') &&
          has('date') &&
          has('value') &&
          (has('source') || has('sourceDocumentId')),
      )
    check()
    form.addEventListener('input', check)
    form.addEventListener('change', check)
    return () => {
      form.removeEventListener('input', check)
      form.removeEventListener('change', check)
    }
  }, [])
  const shut = !ready || pending
  return (
    <button
      ref={ref}
      type="submit"
      className="iv-button iv-button--primary"
      aria-disabled={shut || undefined}
      aria-busy={pending || undefined}
      onClick={(event) => {
        if (shut) event.preventDefault()
      }}
    >
      {label}
    </button>
  )
}
