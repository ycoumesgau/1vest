'use client'

import type { Locale } from '@1vest/i18n'
import { Select, TextField } from '@1vest/ui'
import { type FormEvent, type ReactNode, useState } from 'react'
import { registryReportAction } from './actions'
import { capitalCents } from './report-body'

/** A line of « Corriger à la main », its words said by the server. */
export type CorrectLine = {
  line: string
  /** The line's name, said as a legend when the report names more than one. */
  legend: string | null
  /** `core`'s refusal of the value or the piece, said under its field. */
  valueError?: string
  pieceError?: string
}

/**
 * « Corriger à la main » (D3 v219 state 2): a value and a piece per line. A capital that is no
 * amount is said under its field before anything is sent (#897), and the panel stays ready
 * (`data-refused`); a refusal of `core` comes back under its field.
 */
export function ReportCorrectForm({
  fileId,
  reportId,
  lines,
  options,
  words,
  locale,
  before,
  after,
}: {
  fileId: string
  reportId: string
  lines: CorrectLine[]
  options: { value: string; label: string }[]
  words: { value: string; piece: string; pieceHelp: string; capitalInvalid: string }
  locale: Locale
  /** The comparison above the fields. */
  before: ReactNode
  /** The notes below them. */
  after: ReactNode
}) {
  const [capitalError, setCapitalError] = useState<string | undefined>(undefined)
  const capitalOf = (form: HTMLFormElement) =>
    (form.elements.namedItem('value.share_capital') as HTMLInputElement | null)?.value ?? null
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const typed = capitalOf(event.currentTarget)
    if (typed !== null && capitalCents(typed) === null) {
      event.preventDefault()
      event.currentTarget.dataset.refused = ''
      setCapitalError(words.capitalInvalid)
    }
  }
  // Read again at each change once said, so that it goes as soon as the amount is one.
  const onInput = (event: FormEvent<HTMLFormElement>) => {
    if (capitalError === undefined) return
    const typed = capitalOf(event.currentTarget)
    if (typed !== null && capitalCents(typed) !== null) setCapitalError(undefined)
  }
  return (
    <form
      id="bo42-correct"
      action={registryReportAction}
      onSubmit={onSubmit}
      onInput={onInput}
      className="bo-stack bo-stack--lg"
    >
      <input type="hidden" name="file" value={fileId} />
      <input type="hidden" name="action" value="correct_registry_report" />
      <input type="hidden" name="reportId" value={reportId} />
      <input type="hidden" name="lines" value={lines.map((l) => l.line).join(',')} />
      {before}
      {lines.map((l) => {
        const capital = l.line === 'share_capital'
        return (
          <fieldset key={l.line} className="iv-fieldset bo-stack">
            {l.legend && <legend className="iv-field__label">{l.legend}</legend>}
            <TextField
              name={`value.${l.line}`}
              label={words.value}
              required
              maxLength={capital ? 24 : 300}
              inputMode={capital ? 'decimal' : undefined}
              suffix={capital ? '€' : undefined}
              error={(capital ? capitalError : undefined) ?? l.valueError}
              locale={locale}
            />
            <Select
              name={`piece.${l.line}`}
              label={words.piece}
              help={words.pieceHelp}
              options={options}
              defaultValue={options[0]?.value}
              error={l.pieceError}
              required
              locale={locale}
            />
          </fieldset>
        )
      })}
      {after}
    </form>
  )
}
