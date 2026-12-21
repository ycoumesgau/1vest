'use client'

import type { Locale } from '@1vest/i18n'
import { Button, StatusBanner, TextArea, TextField } from '@1vest/ui'
import { type FormEvent, useEffect, useRef, useState } from 'react'

/** The form's texts, said by the page in the visitor's language. */
export type SignInHelpTexts = {
  email: string
  message: string
  send: string
  sent: string
  errorEmail: string
  errorMessage: string
  errorLong: string
  cappedTitle: string
  cappedBody: string
  downTitle: string
  downBody: string
}

/** What the portal's route answers (`authRoutes(audience).signInHelp`). */
export type SignInHelpAnswer =
  | { result: 'sent' | 'capped' | 'down' }
  | { result: 'fields'; fields: Record<string, string> }

/** The portal's own route: the page never calls `core`. */
export const SIGN_IN_HELP_PATH = '/auth/aide'
const LONGEST = 2000
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Errors = { email?: string; message?: string }

/**
 * « Écrire à 1vest » of « Aide à la connexion » (D0 v163 `SignInHelp`, #1242): the address,
 * prefilled when the sign-in gave one, and the message; once sent, « Message envoyé. » takes the
 * form's place and the focus. The message goes to the demonstration's mailbox only: nothing is
 * promised, no reply and no delay. A reached cap is said as DemoLimits says it, and the button
 * then stays off; any other failure keeps the text on the page.
 */
export function SignInHelpForm({
  email: known,
  texts,
  idPrefix = 'aide',
  locale,
}: {
  email?: string | null
  texts: SignInHelpTexts
  idPrefix?: string
  locale: Locale
}) {
  const [email, setEmail] = useState(known ?? '')
  const [message, setMessage] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'capped' | 'down'>('idle')
  const done = useRef<HTMLDivElement>(null)
  const ids = { email: `${idPrefix}-email`, message: `${idPrefix}-message` }

  useEffect(() => {
    if (state === 'sent') done.current?.focus()
  }, [state])

  const show = (found: Errors) => {
    setErrors(found)
    const first = found.email ? ids.email : found.message ? ids.message : null
    if (first) document.getElementById(first)?.focus()
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (state === 'busy' || state === 'capped') return
    const found: Errors = {}
    if (!EMAIL.test(email.trim())) found.email = texts.errorEmail
    if (!message.trim()) found.message = texts.errorMessage
    else if (message.length > LONGEST) found.message = texts.errorLong
    if (found.email || found.message) return show(found)
    setErrors({})
    setState('busy')
    let answer: SignInHelpAnswer = { result: 'down' }
    try {
      const response = await fetch(SIGN_IN_HELP_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), message }),
      })
      answer = (await response.json()) as SignInHelpAnswer
    } catch {
      answer = { result: 'down' }
    }
    if (answer.result === 'fields') {
      setState('idle')
      return show({
        ...(answer.fields.email ? { email: texts.errorEmail } : {}),
        ...(answer.fields.message
          ? {
              message: answer.fields.message === 'required' ? texts.errorMessage : texts.errorLong,
            }
          : {}),
      })
    }
    setState(answer.result === 'sent' || answer.result === 'capped' ? answer.result : 'down')
  }

  if (state === 'sent')
    return (
      <div ref={done} tabIndex={-1} className="iv-signhelp__done">
        <StatusBanner tone="success" title={texts.sent} locale={locale} />
      </div>
    )
  return (
    <form className="iv-signhelp__form" onSubmit={submit} noValidate>
      {state === 'capped' && (
        <StatusBanner className="iv-demolimit" title={texts.cappedTitle} locale={locale}>
          {' '}
          <span>{texts.cappedBody}</span>
        </StatusBanner>
      )}
      {state === 'down' && (
        <StatusBanner tone="error" title={texts.downTitle} locale={locale}>
          {' '}
          <span>{texts.downBody}</span>
        </StatusBanner>
      )}
      <TextField
        id={ids.email}
        label={texts.email}
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value)
          if (errors.email) setErrors((x) => ({ ...x, email: undefined }))
        }}
        error={errors.email}
        locale={locale}
      />
      <TextArea
        id={ids.message}
        label={texts.message}
        rows={4}
        value={message}
        onChange={(v) => {
          setMessage(v)
          if (errors.message) setErrors((x) => ({ ...x, message: undefined }))
        }}
        error={errors.message}
        locale={locale}
      />
      <Button
        type="submit"
        variant="primary"
        icon="send"
        busy={state === 'busy'}
        disabled={state === 'capped'}
      >
        {texts.send}
      </Button>
    </form>
  )
}
