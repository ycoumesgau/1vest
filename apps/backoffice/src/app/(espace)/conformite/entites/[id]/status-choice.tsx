'use client'

import type { Locale } from '@1vest/i18n'
import { Check, TextArea } from '@1vest/ui'
import { useState } from 'react'

type Choice = 'confirm' | 'set_aside'

/**
 * The declared status's decision in block 5 (D3 v186 `BO-42-statut-fia-etats`): « Non retenu »
 * asks for a reason, so the « Motif » field turns required as soon as it is chosen, and the
 * browser says it before « Enregistrer » sends anything (#897: no button ends in an error).
 */
export function StatusChoice({
  legend,
  confirm,
  confirmHelp,
  setAside,
  setAsideHelp,
  reasonLabel,
  initial,
  reason,
  locale,
}: {
  legend: string
  confirm: string
  confirmHelp: string
  setAside: string
  setAsideHelp: string
  reasonLabel: string
  initial: Choice | null
  reason: string
  locale: Locale
}) {
  const [choice, setChoice] = useState<Choice | null>(initial)
  return (
    <fieldset className="iv-fieldset">
      <legend className="iv-field__label">{legend}</legend>
      <Check
        type="radio"
        name="status"
        value="confirm"
        required
        defaultChecked={initial === 'confirm'}
        onChange={() => setChoice('confirm')}
        label={confirm}
        description={confirmHelp}
      />
      <Check
        type="radio"
        name="status"
        value="set_aside"
        required
        defaultChecked={initial === 'set_aside'}
        onChange={() => setChoice('set_aside')}
        label={setAside}
        description={setAsideHelp}
      />
      <TextArea
        name="reason"
        label={reasonLabel}
        maxLength={1000}
        defaultValue={reason}
        required={choice === 'set_aside'}
        optional={choice !== 'set_aside'}
        locale={locale}
      />
    </fieldset>
  )
}
