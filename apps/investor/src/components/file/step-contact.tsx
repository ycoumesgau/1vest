'use client'

import type { Locale } from '@1vest/i18n'
import { Button, Outcome } from '@1vest/ui'
import { useState } from 'react'
import type { Asked } from '../contact-actions'
import {
  type Channel,
  ContactRequest,
  type ContactTexts,
  type OpenRequest,
} from '../contact-request'

/** « Demander à être contactée » from a step, her request for one case (D1 v211, v214). */
export type StepContactProps = {
  email: string
  phone: string | null
  open: OpenRequest | null
  ask: (input: { channel: Channel; message: string }) => Promise<Asked>
  texts: ContactTexts
}

/**
 * A situation a field of the file reveals and the demo does not run online (D1 v214
 * `IdentiteMineure`, `IdentiteEtatsUnis`, `BanqueHorsUe`, as v212
 * `ResidenceFiscaleEtatsUnisContact`): « Cette situation est prévue », and « Demander à être
 * contactée » opening her request in the step. A request already sent shows its state at once,
 * never a second form.
 */
export function StepContact({
  id,
  title,
  body,
  contact,
  locale,
}: {
  id: string
  title: string
  body: string
  contact?: StepContactProps
  locale: Locale
}) {
  const [asking, setAsking] = useState(Boolean(contact?.open))
  return (
    <div id={id} className="inv-stack inv-gap12 inv-step-contact">
      <Outcome title={title}>
        {body}
        {contact && !asking && (
          <span className="inv-outcome-act">
            <Button variant="secondary" size="sm" onClick={() => setAsking(true)}>
              {contact.texts.ask}
            </Button>
          </span>
        )}
      </Outcome>
      {contact && asking && (
        <ContactRequest
          email={contact.email}
          phone={contact.phone}
          open={contact.open}
          ask={contact.ask}
          texts={contact.texts}
          headingLevel="h3"
          focus={!contact.open}
          locale={locale}
        />
      )}
    </div>
  )
}
