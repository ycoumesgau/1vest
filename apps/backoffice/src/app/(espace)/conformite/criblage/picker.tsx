'use client'

import type { Locale } from '@1vest/i18n'
import { Combobox, type ComboEntry } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { HOLDER_GROUPS } from '../../../../lib/holder-groups'

/**
 * « Titulaire » of « Relancer un criblage » (D3 v172 `BO-44-relancer`): the kit's Combobox in its
 * « recherche » presentation (D0 v117), in the panel's flow: the holders who have a file, in two
 * groups, people then entities, each with its channel, its file and its last screening; the foot
 * says what the search covers, and nothing found says what can be searched here. Choosing one
 * opens its card (state 1 or 2) by the address, so « Changer » and « Réessayer » keep it.
 */
export function HolderPicker({
  label,
  texts,
  entries,
  base,
  locale,
}: {
  label: string
  /** The search's texts, from the screen's keys. */
  texts: {
    placeholder: string
    people: string
    entities: string
    foot: string
    empty: string
    emptyHelp: string
  }
  entries: readonly ComboEntry[]
  /** The drawer's address, to which the chosen holder is added. */
  base: string
  locale: Locale
}) {
  const router = useRouter()
  return (
    <Combobox
      label={label}
      entries={entries}
      value={null}
      onChange={(value) => {
        if (value) router.push(`${base}&titulaire=${encodeURIComponent(value)}`, { scroll: false })
      }}
      limit={50}
      search={{
        placeholder: texts.placeholder,
        groups: HOLDER_GROUPS.map((g) => ({ ...g, label: texts[g.key] })),
        foot: texts.foot,
        empty: { title: texts.empty, help: texts.emptyHelp },
        inline: true,
      }}
      locale={locale}
    />
  )
}
