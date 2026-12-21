'use client'

import type { Locale } from '@1vest/i18n'
import { ChartLine, Combobox, formatAmount, SegmentedControl } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useId, useRef, useState } from 'react'

/**
 * A choice of the form drawn as a segmented control (D3 v152 `BO-61-fonds`: « Profil de
 * liquidité », « Régime »): the kit's control, and a hidden field the form posts. Its `change`
 * event reaches the form, for « Enregistrer les changements » to open.
 */
export function SegmentedField({
  name,
  legend,
  value,
  options,
  disabled,
  help,
  onChange,
}: {
  name: string
  legend: string
  /** '' when no option is chosen yet (D3 v163 « Rétrocession au distributeur »). */
  value: string
  options: { value: string; label: string }[]
  disabled?: boolean
  /** The line under the control (D3 v163: a document's words). */
  help?: ReactNode
  onChange?: (value: string) => void
}) {
  const [current, setCurrent] = useState(value)
  const hidden = useRef<HTMLInputElement>(null)
  const helpId = `${useId()}-help`
  return (
    <fieldset className="iv-fieldset" aria-describedby={help ? helpId : undefined}>
      <legend className="iv-field__label">{legend}</legend>
      <SegmentedControl
        label={legend}
        value={current === '' ? undefined : current}
        options={options}
        className="bo-start"
        disabled={disabled}
        onChange={(next) => {
          setCurrent(next)
          onChange?.(next)
          // The hidden field is changed in the same task: the form's listeners read it then.
          const input = hidden.current
          if (input) {
            input.value = next
            input.dispatchEvent(new Event('change', { bubbles: true }))
          }
        }}
      />
      <input ref={hidden} type="hidden" name={name} defaultValue={value} />
      {help && (
        <span className="iv-field__help" id={helpId}>
          {help}
        </span>
      )}
    </fieldset>
  )
}

/**
 * BO-62's « Fonds » (D3 v145 `BO-62-vl`): choosing another fund opens its values. The catalogue
 * holds more than fifteen funds: the kit's Combobox, never a native list.
 */
export function FundJump({
  label,
  value,
  options,
  locale,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  locale: Locale
}) {
  const router = useRouter()
  return (
    <Combobox
      label={label}
      entries={options}
      value={value}
      locale={locale}
      onChange={(next) => {
        if (next && next !== value) router.push(`/fonds/${next}/valeurs-liquidatives`)
      }}
    />
  )
}

/**
 * BO-62's curve (D3 v145 `BO-62-vl`): the class's values, oldest first, in its currency; the
 * kit's ChartLine, which says so under two values.
 */
export function NavChart({
  title,
  note,
  points,
  summary,
  asOf,
  currency,
  locale,
}: {
  title: string
  note: string
  points: { date: string; value: number }[]
  summary: string
  asOf: string
  currency: string
  locale: Locale
}) {
  return (
    <ChartLine
      title={title}
      note={note}
      series={[{ points, format: (v) => formatAmount(v, { locale, currency }) }]}
      summary={summary}
      asOf={asOf}
      locale={locale}
    />
  )
}
