'use client'

import { type ReactNode, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { saveRequestDue } from '../actions'

/**
 * « Échéance d'une demande » of BO-94 « File de travail » (D3 v209 `BO-94-file-demande`, #972):
 * the default delay of a request, in days. « Enregistrer » is held, with « Aucun changement à
 * enregistrer » beside it, until the value differs from the one in force; a refusal is said
 * under the field, which takes the focus.
 */
export function RequestDueForm({
  days,
  error,
  words,
  children,
}: {
  /** The delay in force (`core`'s, 7 while unset). */
  days: number
  /** What the last save was refused for, said under the field. */
  error: string | null
  words: {
    title: string
    label: string
    unit: string
    help: string
    save: string
    unchanged: string
  }
  /** The example under the field (« Avec 7 : une demande envoyée le … »). */
  children: ReactNode
}) {
  const [value, setValue] = useState(String(days))
  const changed = value.trim() !== String(days)
  return (
    <form action={saveRequestDue} className="iv-box" aria-labelledby="bo94-due" id="bo94-due-form">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo94-due">
          {words.title}
        </h2>
      </div>
      <div className="bo-stack">
        <div className={error ? 'iv-field iv-field--error' : 'iv-field'}>
          <label className="iv-field__label" htmlFor="bo94-due-days">
            {words.label}
          </label>
          <div className="bo-days">
            <div className="iv-input bo-w-rate">
              <input
                id="bo94-due-days"
                name="request_due"
                type="text"
                inputMode="numeric"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                aria-describedby={error ? 'bo94-due-error bo94-due-help' : 'bo94-due-help'}
                aria-invalid={error ? true : undefined}
                // biome-ignore lint/a11y/noAutofocus: a refusal puts the focus on its field (D3).
                autoFocus={!!error}
              />
            </div>
            <span>{words.unit}</span>
          </div>
          {error && (
            <span className="iv-field__error" id="bo94-due-error">
              {error}
            </span>
          )}
          <span className="iv-field__help" id="bo94-due-help">
            {words.help}
          </span>
        </div>
        {children}
      </div>
      <div className="iv-box__foot">
        <Save label={words.save} held={!changed} />
        {!changed && <span className="iv-muted">{words.unchanged}</span>}
      </div>
    </form>
  )
}

function Save({ label, held }: { label: string; held: boolean }) {
  const { pending } = useFormStatus()
  const off = held || pending
  return (
    <button
      type="submit"
      className="iv-button iv-button--primary"
      aria-disabled={off || undefined}
      aria-busy={pending || undefined}
      onClick={(event) => {
        if (off) event.preventDefault()
      }}
    >
      {label}
    </button>
  )
}
