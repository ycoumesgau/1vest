'use client'

import { fill, formatDate, SegmentedControl } from '@1vest/ui'
import { useEffect, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { isoDay } from '../../../../../lib/days'

type Basis = 'nav' | 'portfolio_value' | 'portfolio_cost'

/** Each date the fund's lines hold, with its weights' basis and the one its report gave. */
export type DateBasis = { asOf: string; basis: Basis | null; basisRead: Basis | null }

/**
 * « Le poids est une part de », posted as `basis`.
 * - D3 v157 `BO-63-base-etats` (after v152 and v155): in « Ajouter » and « Corriger », shown as
 *   soon as a weight is typed (`weight`) at a date (`asOf`, of the same form) that has no basis
 *   yet; gone when the weight is emptied, for a basis without a weight is not kept. A date whose
 *   weights were all cleared has its report's basis chosen in advance (`basisRead`), and says so.
 *   « Enregistrer » without a choice is held, the field saying why; `core`'s refusal (`refused`,
 *   back from the server) says the same under the field, shown at the form's date.
 * - D3 v154 `BO-63-supprimer-etats`: in « Corriger », shown with the date's basis (`initial`) when
 *   every line of that date was added by hand; changing it changes every line of the date.
 * A choice tells the form it changed (an `input` event from the hidden field), so that its
 * « Enregistrer » opens and closing asks about the entry, as a typed field does.
 */
export function BasisField({
  form,
  dates = [],
  initial,
  label,
  help,
  cleared,
  error,
  refused,
  asOf,
  options,
  locale,
}: {
  form: string
  /** The dates the fund's lines already hold (`reports`). */
  dates?: DateBasis[]
  /** « Corriger » of a date all added by hand: its basis, the field always shown. */
  initial?: Basis
  label: string
  /** The help, `{{date}}` filled with the date typed. */
  help: string
  /** The help of a date whose weights were cleared, `{{date}}` and `{{basis}}` filled. */
  cleared?: string
  /** What « Enregistrer » without a choice, or `core`'s refusal, says under the field. */
  error?: string
  /** `core` refused a weight without a basis: the field shows, in error, whatever is typed. */
  refused?: boolean
  /** The form's date as it opens (ISO), before its field is heard. */
  asOf?: string
  options: { value: Basis; label: string }[]
  locale: 'fr' | 'en'
}) {
  const [date, setDate] = useState<string | null>(asOf ?? null)
  const [weighted, setWeighted] = useState(false)
  const [basis, setBasis] = useState<Basis | undefined>(initial)
  const [missing, setMissing] = useState(Boolean(refused))
  const hidden = useRef<HTMLInputElement>(null)
  const group = useRef<HTMLFieldSetElement>(null)
  const id = useId()
  const known = dates.find((d) => d.asOf === date)
  const preset = !initial && known && !known.basis ? (known.basisRead ?? undefined) : undefined
  const shown =
    Boolean(initial) || ((weighted || Boolean(refused)) && date !== null && !known?.basis)
  // A date whose report gave a basis has it chosen in advance, until the person chooses.
  const chosen = basis ?? preset
  useEffect(() => {
    if (initial) return
    const asOf = document.querySelector<HTMLInputElement>(`#${form} [name="asOf"]`)
    const weight = document.querySelector<HTMLInputElement>(`#${form} [name="weight"]`)
    const read = () => {
      setDate(asOf ? isoDay(asOf.value) : null)
      setWeighted(Boolean(weight?.value.trim()))
    }
    read()
    asOf?.addEventListener('input', read)
    weight?.addEventListener('input', read)
    return () => {
      asOf?.removeEventListener('input', read)
      weight?.removeEventListener('input', read)
    }
  }, [form, initial])
  useEffect(() => {
    const element = document.getElementById(form)
    // Without a weight nothing asks for a basis (the field still shown after `core`'s refusal).
    if (!element || !shown || chosen || !(weighted || initial)) return
    // Held before the form is sent (capture, first): the panel's « Enregistrer » stays free.
    const hold = (event: Event) => {
      // Another action of the form (« Réessayer la traduction », `formNoValidate`) sends no weight.
      const by = (event as SubmitEvent).submitter
      if (by instanceof HTMLButtonElement && by.formNoValidate) return
      event.preventDefault()
      event.stopImmediatePropagation()
      setMissing(true)
      group.current?.querySelector<HTMLElement>('[role="radio"]')?.focus()
    }
    element.addEventListener('submit', hold, true)
    return () => element.removeEventListener('submit', hold, true)
  }, [form, shown, chosen, weighted, initial])
  if (!shown) return null
  const day = date ? formatDate(date, locale) : ''
  const read = options.find((o) => o.value === preset)
  const text =
    read && cleared ? fill(cleared, { date: day, basis: read.label }) : fill(help, { date: day })
  // `refused` read on every render: the panel may stay mounted while `core`'s answer comes back.
  const invalid = (missing || Boolean(refused)) && !chosen
  return (
    <fieldset
      ref={group}
      className="bo-fs iv-fieldgrid__wide"
      aria-invalid={invalid || undefined}
      aria-describedby={invalid ? `${id}-h ${id}-e` : `${id}-h`}
    >
      <legend className="iv-field__label">{label}</legend>
      <SegmentedControl
        label={label}
        options={options}
        value={chosen}
        onChange={(value) => {
          // The hidden field holds the choice before the form hears of it.
          flushSync(() => setBasis(value))
          hidden.current?.dispatchEvent(new Event('input', { bubbles: true }))
        }}
        className="bo-start"
      />
      <p className="iv-field__help" id={`${id}-h`}>
        {text}
      </p>
      {invalid && error && (
        <p className="iv-field__error" id={`${id}-e`}>
          {error}
        </p>
      )}
      {/* « Corriger » sends a basis only when it changes: a form opened before a colleague's
          change would otherwise put the whole date back to the basis it was opened with. */}
      <input
        ref={hidden}
        type="hidden"
        name="basis"
        value={chosen === undefined || chosen === initial ? '' : chosen}
      />
    </fieldset>
  )
}
