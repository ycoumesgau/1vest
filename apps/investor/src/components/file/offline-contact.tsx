'use client'

import type { Locale } from '@1vest/i18n'
import { Outcome } from '@1vest/ui'
import { ContactRequest } from '../contact-request'
import type { StepContactProps } from './step-contact'

/**
 * The order held with 1vest's team (D1 v215 `DossierEnvoyeHorsLigne`): why, in an Outcome the
 * width of the step, then « Être contactée pour la suite » open at once (as v212
 * `ResidenceFiscaleEtatsUnisContact`), or her request already sent (`ContactEtats`), never a
 * second form.
 */
export function OfflineContact({
  title,
  body,
  contact,
  locale,
}: {
  title: string
  body: string
  contact?: StepContactProps
  locale: Locale
}) {
  return (
    <div className="inv-stack inv-gap24 inv-step-contact">
      <Outcome title={title}>{body}</Outcome>
      {contact && (
        <ContactRequest
          email={contact.email}
          phone={contact.phone}
          open={contact.open}
          ask={contact.ask}
          texts={contact.texts}
          locale={locale}
        />
      )}
    </div>
  )
}
