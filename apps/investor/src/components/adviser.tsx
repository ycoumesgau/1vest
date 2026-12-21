'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { Button, type ButtonVariant, StatusBanner, Switch } from '@1vest/ui'
import { useId, useState } from 'react'

/**
 * « Montrer à mon cabinet mes souscriptions faites seule » (D1 v219 `MonConseillerAncienneDirecte`,
 * v189 the client's choice): her switch, saved by `core` at each change, and the line that says
 * where it stands, on or off (v227 `MonConseillerAncienneDirecteNon`).
 */
export function DirectOrdersSwitch({
  shown: initial,
  texts,
  save,
  locale,
}: {
  shown: boolean
  texts: { label: string; help: string; on: string; off: string; failed: string }
  save: (shown: boolean) => Promise<{ ok: boolean; status?: number }>
  locale: Locale
}) {
  const help = useId()
  const [shown, setShown] = useState(initial)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState<number | false>(false)
  const change = async (next: boolean) => {
    setShown(next)
    setPending(true)
    setFailed(false)
    const answer = await save(next).catch(() => ({ ok: false, status: 0 }))
    setPending(false)
    if (!answer.ok) {
      setShown(!next)
      setFailed(answer.status ?? 0)
    }
  }
  return (
    <>
      <div className="inv-stack inv-gap4">
        <Switch
          label={texts.label}
          className="inv-switch-wide inv-switch-lead"
          checked={shown}
          disabled={pending}
          aria-describedby={help}
          onChange={(event) => change(event.currentTarget.checked)}
        />
        <p className="iv-t-footnote iv-muted inv-flush" id={help}>
          {texts.help}
        </p>
      </div>
      <p className="iv-t-footnote iv-muted inv-flush">{shown ? texts.on : texts.off}</p>
      {failed !== false && (
        <StatusBanner tone="error" wide locale={locale}>
          {failedText(failed, texts.failed, locale)}
        </StatusBanner>
      )}
    </>
  )
}

/**
 * « Être mis en relation » (D1 v186 `FondsConseillerDirect`, v219 `MonConseillerDirect`): a task
 * for 1vest's sales team, which proposes an adviser; an open request answers the same.
 */
export function IntroductionButton({
  texts,
  ask,
  side,
  variant,
  locale,
}: {
  texts: { ask: string; sent: string; body: string; failed: string }
  ask: () => Promise<{ ok: true; to: string } | { ok: false; status?: number }>
  /** In a side column (the fund page): secondary, at the column's width. */
  side?: boolean
  /** « Demander un autre conseiller » after an invitation (D1 `InvitationCabinetEtats`). */
  variant?: ButtonVariant
  locale: Locale
}) {
  const [sent, setSent] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState<number | false>(false)
  if (sent !== null)
    return (
      <StatusBanner tone="success" title={texts.sent} wide locale={locale}>
        {texts.body.replace('{{to}}', sent)}
      </StatusBanner>
    )
  return (
    <>
      <div>
        <Button
          variant={variant ?? (side ? 'secondary' : 'primary')}
          block={side}
          // At the card's width below 600 px (D1 v219 `MMonConseillerDirect`).
          className={side ? undefined : 'inv-block-narrow'}
          busy={pending}
          onClick={async () => {
            setPending(true)
            setFailed(false)
            const answer = await ask().catch(() => ({ ok: false, status: 0 }) as const)
            setPending(false)
            if (answer.ok) setSent(answer.to)
            else setFailed(answer.status ?? 0)
          }}
        >
          {texts.ask}
        </Button>
      </div>
      {failed !== false && (
        <StatusBanner tone="error" wide locale={locale}>
          {failedText(failed, texts.failed, locale)}
        </StatusBanner>
      )}
    </>
  )
}
