'use client'

import type { Locale } from '@1vest/i18n'
import { Combobox, type ComboEntry, DateField, Select, TextField } from '@1vest/ui'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { registryReportAction } from './actions'

/** A field of the card « Corriger à la main » may set, its words said by the server. */
export type CorrectField = {
  field: string
  /** « Date de naissance », in « Quel champ de la fiche ». */
  name: string
  /** « Date de naissance retenue ». */
  label: string
  /** « Sur la fiche » for this field: the value and where it was read, or null. */
  card: string | null
  kind: 'date' | 'country' | 'text'
  maxLength: number
}

/**
 * « Corriger à la main » on a person's card (D3 v221 state 3): the field the team named, or for
 * « Autre » the field chosen first (« Quel champ de la fiche »), its value (a date JJ/MM/AAAA, a
 * country from the list, else as typed) and « Sur quelle pièce ». A refusal of `core` comes back
 * under its field.
 */
export function PersonCorrectForm({
  fileId,
  reportId,
  fields,
  options,
  countries,
  words,
  errors,
  team,
  after,
  locale,
}: {
  fileId: string
  reportId: string
  fields: CorrectField[]
  options: { value: string; label: string }[]
  countries: readonly ComboEntry[]
  words: {
    which: string
    choose: string
    card: string
    team: string
    piece: string
    pieceHelp: string
    dateHelp: string
  }
  errors: { field?: string; value?: string; piece?: string }
  /** « Selon l'équipe »: the team's words, quoted. */
  team: string
  after: ReactNode
  locale: Locale
}) {
  const one = fields.length === 1 ? fields[0] : undefined
  const [chosen, choose] = useState<string | null>(one?.field ?? null)
  const [country, setCountry] = useState<string | null>(null)
  const field = fields.find((f) => f.field === chosen)
  // The list's hidden value is set by a script: the panel learns it by a `change` on the form,
  // once the value is written (and once the field chosen swaps the value's input).
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (chosen !== undefined && country !== undefined)
      form.current?.dispatchEvent(new Event('change', { bubbles: true }))
  }, [chosen, country])
  // A refusal of the field itself, on a single field, is said under its value.
  const valueError = errors.value ?? (one ? errors.field : undefined)
  return (
    <form
      ref={form}
      id="bo42-correct"
      action={registryReportAction}
      className="bo-stack bo-stack--lg"
    >
      <input type="hidden" name="file" value={fileId} />
      <input type="hidden" name="action" value="correct_person_report" />
      <input type="hidden" name="reportId" value={reportId} />
      {one && <input type="hidden" name="field" value={one.field} />}
      <dl className="iv-kv iv-kv--stacked">
        {field?.card && (
          <>
            <dt>{words.card}</dt>
            <dd>{field.card}</dd>
          </>
        )}
        <dt>{words.team}</dt>
        <dd>{team}</dd>
      </dl>
      {!one && (
        <Select
          name="field"
          label={words.which}
          options={fields.map((f) => ({ value: f.field, label: f.name }))}
          placeholder={words.choose}
          value={chosen ?? ''}
          onChange={(event) => {
            choose(event.currentTarget.value || null)
            setCountry(null)
          }}
          error={errors.field}
          required
          locale={locale}
        />
      )}
      {field &&
        (field.kind === 'date' ? (
          <DateField
            key={field.field}
            name="value"
            label={field.label}
            help={words.dateHelp}
            required
            error={valueError}
            locale={locale}
          />
        ) : field.kind === 'country' ? (
          <Combobox
            key={field.field}
            name="value"
            label={field.label}
            entries={countries}
            first={['FR']}
            value={country}
            onChange={setCountry}
            error={valueError}
            locale={locale}
          />
        ) : (
          <TextField
            key={field.field}
            name="value"
            label={field.label}
            required
            maxLength={field.maxLength}
            error={valueError}
            locale={locale}
          />
        ))}
      <Select
        name="documentId"
        label={words.piece}
        help={words.pieceHelp}
        options={options}
        defaultValue={options[0]?.value}
        error={errors.piece}
        required
        locale={locale}
      />
      {after}
    </form>
  )
}
