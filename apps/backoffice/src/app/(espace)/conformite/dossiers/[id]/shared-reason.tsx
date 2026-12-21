'use client'

import type { Locale } from '@1vest/i18n'
import { Select } from '@1vest/ui'
import { useState } from 'react'

/**
 * « Motif partageable » of a file's refusal (D3 v191 `BO-41-refus-motifs-etats`, state 1): a
 * reason of BO-94's list, never free text; once chosen, its text as the client and their adviser
 * read it, in their language, under the field. Its value is that text, which `core` stores.
 */
export function SharedReason({
  options,
  label,
  help,
  reads,
  choose,
  locale,
}: {
  options: readonly { label: string; text: string }[]
  label: string
  /** Before a reason is chosen: « Obligatoire. La liste vient des paramètres. » */
  help: string
  /** Once chosen, with `{{text}}`: « Obligatoire. Le client et son conseiller lisent : … » */
  reads: string
  choose: string
  locale: Locale
}) {
  const [chosen, setChosen] = useState('')
  return (
    <Select
      name="sharedReason"
      label={label}
      help={chosen ? reads.replace('{{text}}', chosen) : help}
      required
      value={chosen}
      onChange={(event) => setChosen(event.target.value)}
      placeholder={choose}
      options={options.map((r) => ({ value: r.text, label: r.label }))}
      locale={locale}
    />
  )
}
