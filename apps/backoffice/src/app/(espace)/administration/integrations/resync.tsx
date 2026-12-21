'use client'

import { useId } from 'react'
import { useFormStatus } from 'react-dom'

/**
 * BO-93 « Resynchroniser » (D3 v226 `BO-93-integrations-etats`, state 1): while the request
 * leaves, the button carries the spinner and stays inactive; held (already asked, or the day's
 * limit reached), it stays in place, inactive, and says why to a screen reader.
 */
export function ResyncButton({
  label,
  busy,
  of,
  held,
}: {
  label: string
  busy: string
  /** The link's name, read after the label. */
  of: string
  /** Why it cannot be pressed now; null when it can. */
  held: string | null
}) {
  const { pending } = useFormStatus()
  const why = useId()
  const off = pending || held !== null
  return (
    <>
      <button
        type="submit"
        className="iv-button iv-button--secondary iv-button--sm"
        aria-disabled={off || undefined}
        aria-busy={pending || undefined}
        aria-describedby={held && !pending ? why : undefined}
        onClick={(event) => {
          if (off) event.preventDefault()
        }}
      >
        {pending && <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />}
        {pending ? busy : label}
        <span className="iv-sr">{` ${of}`}</span>
      </button>
      {held && !pending && (
        <span className="iv-sr" id={why}>
          {held}
        </span>
      )}
    </>
  )
}
