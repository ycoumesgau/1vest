'use client'

import type { Locale } from '@1vest/i18n'
import { TextField } from '@1vest/ui'
import { type FormEvent, useRef, useState } from 'react'
import { useFormStatus } from 'react-dom'
import {
  type DurationField,
  type Durations,
  durationChanges,
  type FieldError,
  readDurations,
} from '../../../../../lib/compliance-params'
import { saveDurations } from './actions'

export type DurationLine = {
  name: DurationField
  label: string
  /** The unit after the field, by the number typed: « an » for 1, « ans » otherwise. */
  unit: { one: string; many: string }
  help?: string
}

/**
 * « Durées de revue et de criblage » (D3 v172 `BO-94-parametres`, v189 state 6): the years of
 * each vigilance level and the days before an approved file is screened again. The foot counts
 * the changes, and « Enregistrer » is held until one is typed; at « Enregistrer » each field's
 * error shows under it and nothing is sent.
 */
export function DurationsForm({
  held,
  lines,
  words,
  say,
  locale,
}: {
  held: Durations
  lines: DurationLine[]
  words: { title: string; save: string; unchanged: string; one: string; many: string }
  /** The errors' texts, by key, with their values filled (`{{years}}`). */
  say: Record<string, string>
  locale: Locale
}) {
  const form = useRef<HTMLFormElement>(null)
  const [changes, setChanges] = useState(0)
  const [errors, setErrors] = useState<Partial<Record<DurationField, FieldError>>>({})
  const [typed, setTyped] = useState<Partial<Record<DurationField, string>>>({})
  const field = (name: DurationField) => {
    const data = form.current ? new FormData(form.current) : null
    const v = data?.get(name)
    return typeof v === 'string' ? v : ''
  }
  const value = (name: DurationField) => (name === 'rescreen' ? held.rescreen : held.years[name])
  const message = (e: FieldError | undefined) => {
    if (!e) return undefined
    const text = say[e.key] ?? ''
    const n = Number(e.values?.n)
    return text.replace(
      '{{years}}',
      (n === 1 ? say.one : say.many)?.replace('{{n}}', String(n)) ?? '',
    )
  }
  const check = (event: FormEvent<HTMLFormElement>) => {
    const read = readDurations(field)
    if ('errors' in read) {
      event.preventDefault()
      setErrors(read.errors)
      const first = lines.find((l) => read.errors[l.name])
      if (first) document.getElementById(`bo94c-${first.name}`)?.focus()
    }
  }
  return (
    <form
      ref={form}
      action={saveDurations}
      className="iv-box"
      aria-labelledby="bo94c-durees"
      noValidate
      onInput={() => {
        setChanges(durationChanges(held, field))
        setTyped(Object.fromEntries(lines.map((l) => [l.name, field(l.name).trim()])))
      }}
      onSubmit={check}
    >
      <input type="hidden" name="shown" value={JSON.stringify(held)} />
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo94c-durees">
          {words.title}
        </h2>
      </div>
      <div className="bo-stack">
        {lines.map((l) => (
          <TextField
            key={l.name}
            id={`bo94c-${l.name}`}
            name={l.name}
            label={l.label}
            help={l.help}
            error={message(errors[l.name])}
            className="bo-fill"
            type="text"
            inputMode="numeric"
            defaultValue={value(l.name)}
            suffix={(typed[l.name] ?? String(value(l.name))) === '1' ? l.unit.one : l.unit.many}
            locale={locale}
          />
        ))}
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
      className="iv-button iv-button--primary iv-button--sm"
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
