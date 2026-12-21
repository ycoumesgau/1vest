'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { Button, StatusBanner } from '@1vest/ui'
import { type ReactNode, useActionState } from 'react'
import type { ValidateState } from '../app/(espace)/cabinet/remuneration/actions'
import { say } from '../lib/format'

/** PAR-53 « Valider la facture » (D2 v145): one click; a failure says so beside the button. */
export function ValidateInvoice({
  statementId,
  action,
  before,
  after,
  refused = false,
  locale,
}: {
  statementId: string
  action: (state: ValidateState, form: FormData) => Promise<ValidateState>
  /** The stage's other buttons, before this one (« Déposer ma facture », « Voir la facture »). */
  before?: ReactNode
  /** The buttons after this one: « Déposer une autre facture », the primary one (D2 v153). */
  after?: ReactNode
  /**
   * The firm's invoice was refused (D2 v153 `PAR-53-refus-etats`, state 1): the button reads
   * « Valider la facture de 1vest », secondary, the new deposit being the primary way.
   */
  refused?: boolean
  locale: Locale
}) {
  const [state, submit, busy] = useActionState(action, null)
  return (
    <>
      {state?.failed && (
        // D2 v147 (g3): nothing changed, the button stays.
        <StatusBanner
          tone="error"
          title={say('partner.pay.validate.failed', locale)}
          locale={locale}
        >
          {' '}
          {failedText(state.status, say('partner.pay.validate.failed.text', locale), locale)}
        </StatusBanner>
      )}
      {before}
      <form action={submit}>
        <input type="hidden" name="statement" value={statementId} />
        <Button type="submit" variant={refused ? 'secondary' : 'primary'} busy={busy}>
          {say(
            refused ? 'partner.refused.invoice.validate' : 'partner.pay.actions.validate',
            locale,
          )}
        </Button>
      </form>
      {after}
    </>
  )
}
