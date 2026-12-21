'use client'

import { type FormEvent, type ReactNode, useRef, useState } from 'react'
import { useFormStatus } from 'react-dom'
import {
  readSpotSettings,
  type SpotErrors,
  type SpotField,
  type SpotSettings,
  spotChanges,
} from '../../../../../lib/spot-check-settings'
import { saveSpotSettings } from '../actions'

export type SpotLine = {
  name: SpotField
  id: string
  label: string
  help: string
  unit: { one: string; many: string }
}

/**
 * « Contrôle par sondage de l'attestation annuelle » (D3 v202 `BO-94-remuneration`): three
 * fields with their unit and help; « Enregistrer » is held with « Aucun changement à
 * enregistrer » until one differs, and at « Enregistrer » each field's error shows under it
 * and nothing is sent.
 */
export function SpotSettingsForm({
  held,
  lines,
  words,
  errors: say,
  children,
}: {
  held: SpotSettings
  lines: SpotLine[]
  words: { title: string; save: string; unchanged: string; one: string; many: string }
  /** The errors' texts, by code. */
  errors: Record<string, string>
  /** The lead. */
  children: ReactNode
}) {
  const form = useRef<HTMLFormElement>(null)
  const [changes, setChanges] = useState(0)
  const [errors, setErrors] = useState<SpotErrors>({})
  const [typed, setTyped] = useState<Partial<Record<SpotField, string>>>({})
  const field = (name: SpotField) => {
    const v = form.current ? new FormData(form.current).get(name) : null
    return typeof v === 'string' ? v : ''
  }
  const check = (event: FormEvent<HTMLFormElement>) => {
    const read = readSpotSettings(field)
    if ('errors' in read) {
      event.preventDefault()
      setErrors(read.errors)
      const first = lines.find((l) => read.errors[l.name])
      if (first) document.getElementById(first.id)?.focus()
    }
  }
  return (
    <form
      ref={form}
      action={saveSpotSettings}
      className="iv-box"
      aria-labelledby="bo94s-titre"
      noValidate
      onInput={() => {
        setChanges(spotChanges(held, field))
        setTyped(Object.fromEntries(lines.map((l) => [l.name, field(l.name).trim()])))
        setErrors({})
      }}
      onSubmit={check}
    >
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo94s-titre">
          {words.title}
        </h2>
      </div>
      <div className="bo-stack">
        {children}
        <div className="iv-fieldgrid">
          {lines.map((l) => {
            const code = errors[l.name]
            const unit = (typed[l.name] ?? String(held[l.name])) === '1' ? l.unit.one : l.unit.many
            return (
              <div
                key={l.name}
                className={`iv-field iv-fieldgrid__wide${code ? ' iv-field--error' : ''}`}
              >
                <label className="iv-field__label" htmlFor={l.id}>
                  {l.label}
                </label>
                <div className="iv-input bo-w-sm">
                  <input
                    id={l.id}
                    name={l.name}
                    type="text"
                    inputMode="numeric"
                    defaultValue={held[l.name]}
                    aria-describedby={code ? `${l.id}-erreur ${l.id}-aide` : `${l.id}-aide`}
                    aria-invalid={code ? true : undefined}
                  />
                  <span className="iv-input__affix">{unit}</span>
                </div>
                {code && (
                  <p className="iv-field__error" id={`${l.id}-erreur`} role="alert">
                    {say[code]}
                  </p>
                )}
                <span className="iv-field__help" id={`${l.id}-aide`}>
                  {l.help}
                </span>
              </div>
            )
          })}
        </div>
      </div>
      <div className="iv-box__foot">
        <Save label={words.save} held={changes === 0} />
        <span className="iv-muted">
          {changes === 0
            ? words.unchanged
            : changes === 1
              ? words.one
              : words.many.replace('{{n}}', String(changes))}
        </span>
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
