'use client'

import type { Locale } from '@1vest/i18n'
import { Check, Note, TextArea } from '@1vest/ui'
import { useState } from 'react'

type MifidClass = 'per_se_professional' | 'elective_professional' | 'retail'

/** The longest refusal's reason, as `core` takes it (`REFUSAL_MAX`). */
const REFUSAL_MAX = 2000

/**
 * « Catégorie retenue » in block 5's form. Where the team asked to be treated as professional, « Non
 * professionnel » refuses the request: the note and « Motif du refus (facultatif) » appear under
 * that choice, and only then, typed in the same gesture (D3 v223 `BO-42-categorie-refus-etats`,
 * #1133). Another choice hides them, and nothing of the reason is sent.
 */
export function ClassChoice({
  legend,
  classes,
  initial,
  request,
  note,
  reasonLabel,
  reason,
  locale,
}: {
  legend: string
  classes: { value: MifidClass; label: string }[]
  initial: MifidClass | null
  /** The team asked to be treated as professional. */
  request: boolean
  note: string
  reasonLabel: string
  /** The reason of the refusal in force, on « Modifier ». */
  reason: string
  locale: Locale
}) {
  const [choice, setChoice] = useState<MifidClass | null>(initial)
  return (
    <fieldset className="iv-fieldset">
      <legend className="iv-field__label">{legend}</legend>
      {classes.map((c) => (
        <Check
          key={c.value}
          type="radio"
          name="value"
          value={c.value}
          required
          defaultChecked={initial === c.value}
          onChange={() => setChoice(c.value)}
          label={c.label}
        />
      ))}
      {request && choice === 'retail' && (
        <div className="bo-stack">
          <Note>{note}</Note>
          <TextArea
            name="refusal"
            label={reasonLabel}
            maxLength={REFUSAL_MAX}
            defaultValue={reason}
            optional
            locale={locale}
          />
        </div>
      )}
    </fieldset>
  )
}
