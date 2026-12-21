'use client'

import { fill } from '@1vest/ui'
import { useEffect, useState } from 'react'

/** The files ticked in the table's form, counted as they change. */
function useTicked(form: string) {
  const [count, setCount] = useState(0)
  useEffect(() => {
    const element = document.getElementById(form) as HTMLFormElement | null
    if (!element) return
    const read = () => setCount(element.querySelectorAll('input[name="choix"]:checked').length)
    read()
    element.addEventListener('change', read)
    return () => element.removeEventListener('change', read)
  }, [form])
  return count
}

/**
 * « Lancer une campagne pour la sélection (n) » (D3 v145 `BO-45-revues`, v172 state 6): it counts
 * the files ticked in the table's form and opens the campaign's confirmation with them. Nothing
 * ticked, it has no count, is held (`aria-disabled`) and says why under the head.
 */
export function CampaignButton({
  form,
  label,
  short,
  empty,
  help,
}: {
  form: string
  /** With `{{n}}`, the files ticked. */
  label: string
  /** The same at 390 px (D3 v172 `BO-45-revues-390`): « Lancer une campagne (n) ». */
  short: string
  empty: string
  help: string
}) {
  const count = useTicked(form)
  const held = count === 0
  return (
    <div className="bo-stack">
      <button
        type="submit"
        form={form}
        className="iv-button iv-button--secondary"
        aria-disabled={held || undefined}
        aria-describedby={held ? `${form}-aide` : undefined}
        onClick={(event) => {
          if (held) event.preventDefault()
        }}
      >
        {held ? (
          empty
        ) : (
          <>
            <span className="bo45-wide">{fill(label, { n: count })}</span>
            <span className="bo45-narrow">{fill(short, { n: count })}</span>
          </>
        )}
      </button>
      {held && (
        <p className="iv-field__help" id={`${form}-aide`}>
          {help}
        </p>
      )}
    </div>
  )
}
