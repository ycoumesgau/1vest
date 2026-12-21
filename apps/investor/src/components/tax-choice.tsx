'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { Check, Note, StatusBanner } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'

/**
 * INV-52's « Régime fiscal de faveur » (D1 `MontantConseille`): the client's own choice, saved
 * in `core` at once (answers.taxRegime). A refusal is said, and the choice goes back. When her
 * adviser ticked « À discuter avec le client » (PAR-31, answers.taxToDiscuss), a note under the
 * title names the adviser, twice, and both answers stay free (D1 suite v63
 * `MontantFiscaliteDiscuter`): the note describes them, it never chooses.
 */
export function TaxChoice({
  value,
  save,
  texts,
  talk,
  locale,
}: {
  value: 'yes' | 'no' | null
  /** The adviser's wish to talk it over first, written with the adviser's name. */
  talk?: { title: string; body: string } | null
  save: (answers: Record<string, unknown>) => Promise<{ ok: true } | { ok: false; status: number }>
  texts: {
    legend: string
    intro: string
    commitments: string[]
    yes: string
    no: string
    note: string
    failed: string
  }
  locale: Locale
}) {
  const router = useRouter()
  const [chosen, setChosen] = useState(value)
  const [failed, setFailed] = useState<number | false>(false)
  const [, start] = useTransition()
  const noteId = useId()
  const described = talk ? noteId : undefined
  const choose = (next: 'yes' | 'no') => {
    const before = chosen
    setChosen(next)
    start(async () => {
      const result = await save({ taxRegime: next })
      setFailed(!result.ok && result.status)
      if (!result.ok) setChosen(before)
      else router.refresh()
    })
  }
  return (
    <fieldset className="inv-fieldset">
      <legend className="iv-t-headline">{texts.legend}</legend>
      {talk && (
        <Note icon="person" id={noteId}>
          <b>{talk.title}</b> {talk.body}
        </Note>
      )}
      <p className="iv-t-subhead inv-flat">{texts.intro}</p>
      <ul className="iv-t-footnote inv-bullets">
        {texts.commitments.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="iv-hstack inv-choices">
        <Check
          type="radio"
          name="taxRegime"
          // The answer as the guide's example names it (J1, J3): « Remplir avec un exemple ».
          value="yes"
          label={texts.yes}
          checked={chosen === 'yes'}
          aria-describedby={described}
          onChange={() => choose('yes')}
        />
        <Check
          type="radio"
          name="taxRegime"
          // The answer as the guide's example names it (J1, J3): « Remplir avec un exemple ».
          value="no"
          label={texts.no}
          checked={chosen === 'no'}
          aria-describedby={described}
          onChange={() => choose('no')}
        />
      </div>
      {failed !== false && (
        <StatusBanner tone="error" wide locale={locale}>
          {failedText(failed, texts.failed, locale)}
        </StatusBanner>
      )}
      <p className="iv-t-caption iv-muted inv-flat">{texts.note}</p>
    </fieldset>
  )
}
