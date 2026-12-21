'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { Button, ButtonLink, Check, FieldsNote, Outcome, StatusBanner, TextArea } from '@1vest/ui'
import NextLink from 'next/link'
import { type ReactNode, useEffect, useId, useState, useTransition } from 'react'
import type { Asked } from './contact-actions'
import { hourOf } from './file/step-head'

export type Channel = 'email' | 'phone'
export type ContactTexts = {
  title: string
  /** Under the title; in a branch, the Outcome's sentence (« Cette situation est prévue… »). */
  lead?: string
  message: string
  placeholder?: string
  how: string
  email: string
  phone: string
  ask: string
  caption: string
  /** « Votre dossier reste enregistré : rien n'est perdu. », under a request sent. */
  kept: string
  sent: string
  open: string
  /** « Envoyée le {{date}} à {{time}». » */
  when: string
  /** « Un conseiller vous contacte » and « Vous serez contactée », before « par e-mail ». */
  reaches: string
  willReach: string
  /** « par e-mail », « par téléphone »: never cut (`iv-nowrap`). */
  by: Record<Channel, string>
  /** « , à {{to}}. », « , au {{to}}. » */
  to: Record<Channel, string>
  again: string
  failed: string
  noPhone: string
}

/** A request whose task is still open: when, and how she is contacted. */
export type OpenRequest = { requestedAt: string; channel: Channel }

const dayOf = (at: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(at))

/**
 * « Demander à être contactée » (D1 `TestBloque`, `TestEltifRefuse`, `BrancheAssistee`; v211
 * `ContactEtats`): an optional message, with dictation, and how to be contacted, by e-mail or by
 * phone, each shown masked; without a phone, the sentence that says it will be by e-mail. Sent,
 * the form gives way to its receipt under the box's title; a request still open, on coming back
 * or refused by `core` as one already open, says when it was sent and how she is contacted.
 *
 * `branch` (D1 v209 `BrancheAssistee`, v212 `BrancheAssisteeDirect`): the case she chose as an
 * Outcome in place of the title, the buttons the width of the box, and « Revenir à ma
 * souscription » beside them (`back`; at phone width it goes to the step's foot, `backNarrow`).
 */
export function ContactRequest({
  email,
  phone,
  open: given = null,
  ask,
  texts,
  locale,
  headingLevel = 'h2',
  branch = false,
  back,
  focus = false,
  children,
}: {
  /** Masked, as « i•••••@exemple.fr » and « +33 6 •• •• •• 42 ». */
  email: string
  phone: string | null
  open?: OpenRequest | null
  ask: (input: { channel: Channel; message: string }) => Promise<Asked>
  texts: ContactTexts
  locale: Locale
  headingLevel?: 'h2' | 'h3'
  branch?: boolean
  back?: { href: string; label: string }
  /** Opened by a gesture (`ResidenceFiscaleEtatsUnisContact`): the message takes the focus. */
  focus?: boolean
  /** What sits between the lead and the message: the adviser's card in `BrancheAssistee`. */
  children?: ReactNode
}) {
  const [message, setMessage] = useState('')
  const [channel, setChannel] = useState<Channel>('email')
  const [done, setDone] = useState<(OpenRequest & { fresh: boolean }) | null>(
    given ? { ...given, fresh: false } : null,
  )
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const Heading = headingLevel
  const titleId = useId()
  useEffect(() => {
    if (focus) document.getElementById('inv-contact-message')?.focus()
  }, [focus])

  const send = () =>
    start(async () => {
      setError(null)
      const result = await ask({ channel, message })
      if (result.ok) setDone({ requestedAt: result.at, channel, fresh: true })
      else if (result.error === 'contact_requested')
        setDone({
          requestedAt: result.open?.requestedAt ?? new Date().toISOString(),
          channel: result.open?.channel ?? channel,
          fresh: false,
        })
      else
        setError(
          result.error === 'no_phone'
            ? texts.noPhone
            : failedText(result.error === 'failed' ? result.status : 0, texts.failed, locale),
        )
    })

  /** « Un conseiller vous contacte par e-mail, à i•••••@exemple.fr. » */
  const reach = (lead: string, by: Channel) => (
    <>
      {lead} <span className="iv-nowrap">{texts.by[by]}</span>
      {texts.to[by].replace('{{to}}', by === 'phone' ? (phone ?? '') : email)}
    </>
  )

  return (
    <section
      className="iv-box inv-stack inv-gap16"
      {...(branch ? { 'aria-label': texts.title } : { 'aria-labelledby': titleId })}
    >
      {branch ? (
        !done && (
          <Outcome state="idle" title={texts.title}>
            {texts.lead}
          </Outcome>
        )
      ) : (
        <div className="inv-stack inv-gap4">
          <Heading className="iv-t-headline" id={titleId}>
            {texts.title}
          </Heading>
          {texts.lead && <p className="iv-t-subhead inv-flat">{texts.lead}</p>}
        </div>
      )}
      {done ? (
        <>
          <div role="status">
            <Outcome
              state={done.fresh ? 'resolved' : 'idle'}
              title={done.fresh ? texts.sent : texts.open}
            >
              {texts.when
                .replace('{{date}}', dayOf(done.requestedAt, locale))
                .replace('{{time}}', hourOf(done.requestedAt, locale))}{' '}
              {reach(texts.reaches, done.channel)}
              {done.fresh ? '' : ` ${texts.again}`}
            </Outcome>
          </div>
          <p className="iv-t-caption iv-muted inv-flat">{texts.kept}</p>
          {branch && back && (
            <div className="inv-wide-only">
              <ButtonLink variant="secondary" block href={back.href} as={NextLink}>
                {back.label}
              </ButtonLink>
            </div>
          )}
        </>
      ) : (
        <>
          <FieldsNote locale={locale} />
          {children}
          <TextArea
            id="inv-contact-message"
            label={texts.message}
            placeholder={texts.placeholder}
            rows={3}
            maxLength={2000}
            value={message}
            onChange={setMessage}
            locale={locale}
          />
          {phone ? (
            <fieldset className="inv-qset">
              <legend className="iv-field__label">{texts.how}</legend>
              <Check
                type="radio"
                name="inv-contact-channel"
                label={texts.email}
                description={email}
                checked={channel === 'email'}
                onChange={() => setChannel('email')}
              />
              <Check
                type="radio"
                name="inv-contact-channel"
                label={texts.phone}
                description={phone}
                checked={channel === 'phone'}
                onChange={() => setChannel('phone')}
              />
            </fieldset>
          ) : (
            <p className="iv-t-subhead inv-flat">{reach(texts.willReach, 'email')}</p>
          )}
          {error && (
            <StatusBanner tone="error" locale={locale}>
              {error}
            </StatusBanner>
          )}
          {branch ? (
            <div className="iv-box__foot inv-flat">
              <Button block busy={pending} onClick={send}>
                {texts.ask}
              </Button>
              {back && (
                <ButtonLink
                  className="inv-wide-only"
                  variant="secondary"
                  block
                  href={back.href}
                  as={NextLink}
                >
                  {back.label}
                </ButtonLink>
              )}
            </div>
          ) : (
            <div>
              <Button busy={pending} onClick={send}>
                {texts.ask}
              </Button>
            </div>
          )}
          <p className="iv-t-caption iv-muted inv-flat">{texts.caption}</p>
        </>
      )}
    </section>
  )
}
