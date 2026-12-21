'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { Button, StatusBanner, Switch } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useId, useState } from 'react'

/**
 * INV-03 « Si vous acceptez » (D1 v236 `InvitationCabinet`): what accepting changes (`what`,
 * under its title `labelledBy`), her switch for her direct orders, when she has some, then
 * « Accepter » or « Décliner »; nothing changes until she answers. Her answer saved, the page
 * reads how the invitation ended (`InvitationCabinetEtats`). On a wide screen it is one card; at
 * 390 px the buttons and the note leave the card, full width (`MInvitationCabinet`).
 */
export function InvitationAnswer({
  what,
  labelledBy,
  texts,
  withSwitch,
  answer,
  locale,
}: {
  what: ReactNode
  labelledBy: string
  texts: {
    switchLabel: string
    switchHelp: string
    accept: string
    decline: string
    nothing: string
    failed: string
  }
  /** She made direct orders before: she may show them to the firm she joins (D1 v189). */
  withSwitch: boolean
  answer: (
    answer: 'accept' | 'decline',
    showDirect: boolean,
  ) => Promise<{ ok: boolean; status?: number }>
  locale: Locale
}) {
  const help = useId()
  const router = useRouter()
  const [shown, setShown] = useState(false)
  const [pending, setPending] = useState<'accept' | 'decline' | null>(null)
  const [failed, setFailed] = useState<number | false>(false)
  const send = async (choice: 'accept' | 'decline') => {
    setPending(choice)
    setFailed(false)
    const result = await answer(choice, shown).catch(() => ({ ok: false, status: 0 }))
    if (result.ok) {
      router.refresh()
      return
    }
    setPending(null)
    setFailed(result.status ?? 0)
    // Refused because it ended since the page was read (expired, withdrawn): the page reads it.
    router.refresh()
  }
  return (
    <div className="inv-firminv-if">
      <section className="inv-stack inv-gap16 inv-firminv-ifcard" aria-labelledby={labelledBy}>
        {what}
        {withSwitch && (
          <div className="inv-stack inv-gap4">
            <Switch
              label={texts.switchLabel}
              className="inv-switch-wide inv-switch-lead"
              checked={shown}
              disabled={pending !== null}
              aria-describedby={help}
              onChange={(event) => setShown(event.currentTarget.checked)}
            />
            <p className="iv-t-footnote iv-muted inv-flush" id={help}>
              {texts.switchHelp}
            </p>
          </div>
        )}
      </section>
      <div className="inv-stack inv-gap16">
        <div className="iv-hstack inv-gap12 inv-firminv-buttons">
          <Button
            variant="primary"
            busy={pending === 'accept'}
            disabled={pending === 'decline'}
            onClick={() => send('accept')}
          >
            {texts.accept}
          </Button>
          <Button
            variant="secondary"
            busy={pending === 'decline'}
            disabled={pending === 'accept'}
            onClick={() => send('decline')}
          >
            {texts.decline}
          </Button>
        </div>
        {failed !== false && (
          <StatusBanner tone="error" wide locale={locale}>
            {failedText(failed, texts.failed, locale)}
          </StatusBanner>
        )}
        <p className="iv-t-footnote iv-muted inv-flush">{texts.nothing}</p>
      </div>
    </div>
  )
}
