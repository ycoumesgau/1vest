'use client'

import type { Locale } from '@1vest/i18n'
import { TextArea } from '@1vest/ui'
import { useEffect, useState } from 'react'

/**
 * « Motif » of « Refuser la facture » (D3 v144 `-etats-suite` 6): prefilled from what blocks,
 * sent to the firm's heads, 300 characters at most. Prefilled, it says so to the dialog once
 * mounted: the dialog turns « Refuser la facture » on from the field's input events.
 */
const FIELD = 'bo84-refuse-reason'

export function ReasonField({
  label,
  help,
  value,
  locale,
}: {
  label: string
  help: string
  value: string
  locale: Locale
}) {
  const [reason, setReason] = useState(value)
  useEffect(() => {
    document.getElementById(FIELD)?.dispatchEvent(new Event('input', { bubbles: true }))
  }, [])
  return (
    <TextArea
      id={FIELD}
      name="reason"
      label={label}
      help={help}
      value={reason}
      onChange={setReason}
      maxLength={300}
      rows={3}
      className="bo-fill"
      locale={locale}
    />
  )
}
