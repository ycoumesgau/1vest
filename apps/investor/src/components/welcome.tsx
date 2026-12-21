'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { Button, SegmentedControl, StatusBanner } from '@1vest/ui'
import { useState, useTransition } from 'react'

export type WelcomeTexts = {
  language: string
  french: string
  english: string
  /** The notice R3; left out for an LP team (D1 v270 `BienvenueInstit`). */
  noticeTitle?: string
  notice?: string
  accept: string
  /** The caption under the button; left out, none. */
  once?: string
  failed: string
}

/** The language's form, outside the card: the kit's `SignIn` is a form, and forms do not nest. */
const LANGUAGE_FORM = 'inv-welcome-language'

/** Rendered by the page beside the card; `WelcomeForm`'s fields join it by their `form`. */
export function WelcomeLanguageForm() {
  return <form id={LANGUAGE_FORM} method="post" action="/auth/langue" hidden />
}

/**
 * INV-04's lower half (D1 `Bienvenue`): the language as a SegmentedControl, which reloads the
 * card in that language (the portal's `/auth/langue`), the notice R3 « À lire avant d'entrer »,
 * and « J'ai lu et j'accepte ». For an LP team (D1 v270 `BienvenueInstit`): no notice, and
 * « Continuer ».
 */
export function WelcomeForm({
  accept,
  texts,
  locale,
  back = '/bienvenue',
}: {
  accept: (locale: Locale) => Promise<{ failed: true; status?: number }>
  texts: WelcomeTexts
  locale: Locale
  /** Where the language brings the card back, with what it shows (the invitation's warning). */
  back?: string
}) {
  const [chosen, setChosen] = useState<Locale>(locale)
  const [failed, setFailed] = useState<number | false>(false)
  const [busy, start] = useTransition()
  return (
    <>
      <input type="hidden" form={LANGUAGE_FORM} name="back" value={back} />
      <input type="hidden" form={LANGUAGE_FORM} name="locale" value={chosen} />
      <div className="iv-field">
        <span className="iv-field__label" aria-hidden="true">
          {texts.language}
        </span>
        <div>
          <SegmentedControl
            label={texts.language}
            options={[
              { value: 'fr', label: texts.french },
              { value: 'en', label: texts.english },
            ]}
            value={chosen}
            onChange={(value) => {
              setChosen(value)
              // The form reads the hidden field once React has written it.
              queueMicrotask(() =>
                (document.getElementById(LANGUAGE_FORM) as HTMLFormElement | null)?.requestSubmit(),
              )
            }}
          />
        </div>
      </div>
      {texts.notice && (
        <StatusBanner wide title={texts.noticeTitle} locale={locale}>
          {texts.notice}
        </StatusBanner>
      )}
      {failed !== false && (
        <StatusBanner tone="error" wide locale={locale}>
          {failedText(failed, texts.failed, locale)}
        </StatusBanner>
      )}
      <Button
        block
        busy={busy}
        onClick={() =>
          start(async () => {
            setFailed(false)
            const answer = await accept(chosen)
            if (answer?.failed) setFailed(answer.status ?? 0)
          })
        }
      >
        {texts.accept}
      </Button>
      {texts.once && <p className="iv-t-caption iv-muted">{texts.once}</p>}
    </>
  )
}
