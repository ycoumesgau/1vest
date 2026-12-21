'use client'

import type { Locale } from '@1vest/i18n'
import { ButtonLink, Check, Outcome } from '@1vest/ui'
import NextLink from 'next/link'
import { useState } from 'react'
import type { BranchCase } from '../lib/branch'
import type { Asked, ContactCase } from './contact-actions'
import {
  type Channel,
  ContactRequest,
  type ContactTexts,
  type OpenRequest,
} from './contact-request'

/**
 * INV-51 « Ce n'est pas votre situation ? » (D1 v209 `BrancheAssistee`, v212
 * `BrancheAssisteeDirect` and `MBrancheAssisteeDirect`): her situation among those the model
 * holds and the demo does not run; another than her own opens the box « Cette situation est
 * prévue » and the contact request for that case. Her own, on arriving (v213
 * `BrancheAssisteeArrivee`), says it is the path she follows, with the way back. Two columns
 * from 1024 px, the list then the box below; at phone width « Revenir à ma souscription » leaves
 * a case's box for the foot.
 */
export function AssistedBranch({
  cases,
  initial,
  email,
  phone,
  open,
  ask,
  texts,
  back,
  adviser,
  locale,
}: {
  cases: { value: BranchCase; label: string; description: string }[]
  initial: BranchCase
  email: string
  phone: string | null
  open: OpenRequest | null
  /** `core`'s request for her holder, the case given. */
  ask: (kind: ContactCase, input: { channel: Channel; message: string }) => Promise<Asked>
  texts: {
    question: string
    /** « C'est le parcours que vous suivez », and its sentence. */
    own: { title: string; body: string }
    contact: Omit<ContactTexts, 'title'>
  }
  back: { href: string; label: string }
  /** Her adviser's card, for a client who has one (`BrancheAssistee`); none for a direct one. */
  adviser?: React.ReactNode
  locale: Locale
}) {
  const [chosen, setChosen] = useState<BranchCase>(initial)
  const shown = chosen === 'alone' ? null : cases.find((c) => c.value === chosen)
  return (
    <>
      <div className="inv-cols inv-cols--branch">
        <fieldset className="inv-qset inv-branch-list">
          <legend className="iv-t-headline">{texts.question}</legend>
          {cases.map((c) => (
            <Check
              key={c.value}
              type="radio"
              name="inv-branch-case"
              label={c.label}
              description={c.description}
              checked={chosen === c.value}
              onChange={() => setChosen(c.value)}
            />
          ))}
        </fieldset>
        {shown ? (
          <ContactRequest
            branch
            email={email}
            phone={phone}
            open={open}
            ask={(input) => ask(shown.value as ContactCase, input)}
            texts={{ ...texts.contact, title: shown.label }}
            back={back}
            locale={locale}
          >
            {adviser}
          </ContactRequest>
        ) : (
          <section className="iv-box inv-stack inv-gap16" aria-label={texts.own.title}>
            <Outcome state="resolved" title={texts.own.title}>
              {texts.own.body}
            </Outcome>
            <div className="iv-box__foot inv-flat">
              <ButtonLink block href={back.href} as={NextLink}>
                {back.label}
              </ButtonLink>
            </div>
          </section>
        )}
      </div>
      {shown && (
        <div className="inv-narrow-only">
          <ButtonLink variant="secondary" block href={back.href} as={NextLink}>
            {back.label}
          </ButtonLink>
        </div>
      )}
    </>
  )
}
