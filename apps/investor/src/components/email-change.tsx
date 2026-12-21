'use client'

import type { Locale } from '@1vest/i18n'
import {
  Button,
  Dialog,
  FieldsNote,
  Mark,
  Note,
  OtpField,
  StatusBanner,
  TextButton,
  TextField,
} from '@1vest/ui'
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'

/**
 * INV-100's « Connexion » card and the change of its address (D1 v222 `ProfilEmail`,
 * `ProfilEmailCode`, `ProfilEmailEtats`, `ProfilEmailChange`; v224 `ProfilDemo`): the new address,
 * a code sent there by `core`, then the banner at the top of the page and the card's new address.
 * A demo profile keeps its address: the card says so instead of offering the change.
 */

export type EmailTexts = {
  title: string
  label: string
  mark: string
  /** « Changée le 30/11/2026 », today's date filled in by the page. */
  changedOn: string
  foot: string
  change: string
  demo: { mark: string; note: string }
  dialog: {
    title: string
    /** « Votre adresse actuelle est {{email}}. … » */
    current: string
    field: string
    help: string
    note: string
    ask: string
    cancel: string
    /** « Saisissez le code envoyé à {{email}}. » */
    sent: string
    edit: string
    code: string
    hint: string
    resend: string
    spam: string
    confirm: string
    back: string
    errors: { invalid: string; same: string; taken: string }
    /** No code can be sent for now (v227 `ProfilEmailEtats`): three in an hour, the day's cap. */
    limits: { hour: { title: string; body: string }; today: { title: string; body: string } }
    wrong: { one: string; other: string }
    attempts: { title: string; body: string }
    expired: { title: string; body: string }
    failed: string
    confirmFailed: string
  }
  done: { title: string; body: string }
}

export type AskAnswer =
  | { ok: true }
  | { ok: false; error: 'invalid' | 'same' | 'taken' | 'demo' | 'hour' | 'today' | 'failed' }
export type ConfirmAnswer =
  | { ok: true; email: string }
  | { ok: false; code?: 'invalid' | 'attempts' | 'expired' | 'taken' }

type Changed = { from: string; to: string }
const Account = createContext<{
  email: string
  changed: Changed | null
  setChanged: (changed: Changed) => void
} | null>(null)

/** The page's address, shared by the banner at its top and the card in its list. */
export function EmailAccount({ email, children }: { email: string; children: ReactNode }) {
  const [changed, setChanged] = useState<Changed | null>(null)
  return (
    <Account.Provider value={{ email: changed?.to ?? email, changed, setChanged }}>
      {children}
    </Account.Provider>
  )
}

const filled = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name] ?? '')

/** « Votre adresse e-mail est changée » at the top of the page (D1 v222 `ProfilEmailChange`). */
export function EmailChanged({ texts, locale }: { texts: EmailTexts['done']; locale: Locale }) {
  const account = useContext(Account)
  if (!account?.changed) return null
  return (
    <StatusBanner tone="success" title={texts.title} wide locale={locale}>
      {filled(texts.body, { email: account.changed.to, old: account.changed.from })}
    </StatusBanner>
  )
}

/** Below 600 px the window is a sheet: its actions stack, the main one first, at full width. */
function usePhone() {
  const [phone, setPhone] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 599.98px)')
    const set = () => setPhone(media.matches)
    set()
    media.addEventListener('change', set)
    return () => media.removeEventListener('change', set)
  }, [])
  return phone
}

/** A complete address: a name, an `@`, a domain with a dot; `core` checks the rest. */
const COMPLETE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Step =
  | { at: 'address' }
  | { at: 'code'; to: string; wrong: number; refused?: 'attempts' | 'expired' }

export function EmailCard({
  demo,
  texts,
  actions,
  locale,
}: {
  demo: boolean
  texts: EmailTexts
  actions: {
    ask: (email: string) => Promise<AskAnswer>
    confirm: (code: string) => Promise<ConfirmAnswer>
  }
  locale: Locale
}) {
  const account = useContext(Account)
  const email = account?.email ?? ''
  const phone = usePhone()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>({ at: 'address' })
  const [address, setAddress] = useState('')
  // The refusal and the address it was given for: the button stays off until she changes it.
  const [refused, setRefused] = useState<{ error: 'invalid' | 'same' | 'taken'; for: string }>()
  const [typed, setTyped] = useState('')
  const [refusedCode, setRefusedCode] = useState<string>()
  const [failed, setFailed] = useState<string>()
  // No code for now: the address is kept and « Recevoir le code » stays off until she closes.
  const [limited, setLimited] = useState<'hour' | 'today'>()
  const [pending, setPending] = useState(false)

  const close = () => {
    if (pending) return
    setOpen(false)
    setStep({ at: 'address' })
    setAddress('')
    setRefused(undefined)
    setTyped('')
    setRefusedCode(undefined)
    setFailed(undefined)
    setLimited(undefined)
  }

  const ask = async (again = false) => {
    const wanted = again && step.at === 'code' ? step.to : address.trim()
    if (!again) {
      if (!COMPLETE.test(wanted)) return setRefused({ error: 'invalid', for: address })
      if (wanted.toLowerCase() === email.toLowerCase())
        return setRefused({ error: 'same', for: address })
    }
    setPending(true)
    setFailed(undefined)
    const answer = await actions.ask(wanted).catch(() => ({ ok: false, error: 'failed' }) as const)
    setPending(false)
    if (answer.ok) {
      setStep({ at: 'code', to: wanted, wrong: 0 })
      setTyped('')
      setRefusedCode(undefined)
      return
    }
    if (answer.error === 'invalid' || answer.error === 'same' || answer.error === 'taken') {
      setStep({ at: 'address' })
      setRefused({ error: answer.error, for: wanted })
      return
    }
    if (answer.error === 'hour' || answer.error === 'today') {
      setStep({ at: 'address' })
      setAddress(wanted)
      setLimited(answer.error)
      return
    }
    setFailed(texts.dialog.failed)
  }

  const confirm = async () => {
    if (step.at !== 'code') return
    setPending(true)
    setFailed(undefined)
    const answer = await actions
      .confirm(typed)
      .catch(() => ({ ok: false, code: undefined }) as const)
    setPending(false)
    if (answer.ok) {
      account?.setChanged({ from: email, to: answer.email })
      setOpen(false)
      setStep({ at: 'address' })
      setAddress('')
      setTyped('')
      return
    }
    if (answer.code === 'invalid') {
      setRefusedCode(typed)
      setStep((now) => (now.at === 'code' ? { ...now, wrong: now.wrong + 1 } : now))
      return
    }
    if (answer.code === 'attempts' || answer.code === 'expired') {
      const why = answer.code
      setStep((now) => (now.at === 'code' ? { ...now, refused: why } : now))
      return
    }
    if (answer.code === 'taken') {
      setStep({ at: 'address' })
      setRefused({ error: 'taken', for: step.to })
      setAddress(step.to)
      return
    }
    setFailed(texts.dialog.confirmFailed)
  }

  const d = texts.dialog
  const error = refused && refused.for === address ? d.errors[refused.error] : undefined
  const remaining = step.at === 'code' ? Math.max(0, 3 - step.wrong) : 3

  const body =
    step.at === 'address' ? (
      <>
        <p>{filled(d.current, { email })}</p>
        <FieldsNote locale={locale} />
        <TextField
          label={d.field}
          type="email"
          autoComplete="email"
          value={address}
          onChange={(event) => setAddress(event.currentTarget.value)}
          help={d.help}
          error={error}
          locale={locale}
        />
        {limited && (
          <StatusBanner
            tone="warning"
            icon="clock"
            title={d.limits[limited].title}
            wide
            locale={locale}
          >
            {d.limits[limited].body}
          </StatusBanner>
        )}
        <Note icon="lock">{d.note}</Note>
      </>
    ) : (
      <>
        <p>
          {d.sent.split('{{email}}')[0]}
          <b>{step.to}</b>
          {d.sent.split('{{email}}')[1]}{' '}
          <TextButton disabled={pending} onClick={() => setStep({ at: 'address' })}>
            {d.edit}
          </TextButton>
        </p>
        <div className="iv-sign__code">
          {step.refused && <span className="iv-field__label">{d.code}</span>}
          {step.refused === 'attempts' ? (
            <StatusBanner tone="warning" title={d.attempts.title} wide locale={locale}>
              {d.attempts.body}
            </StatusBanner>
          ) : step.refused === 'expired' ? (
            <StatusBanner icon="clock" title={d.expired.title} wide locale={locale}>
              {d.expired.body}{' '}
              <TextButton onClick={() => ask(true)} disabled={pending}>
                {d.resend}
              </TextButton>
            </StatusBanner>
          ) : (
            <>
              <OtpField
                label={d.code}
                value={typed}
                onChange={setTyped}
                error={
                  step.wrong > 0
                    ? (remaining === 1 ? d.wrong.one : d.wrong.other).replace(
                        '{{n}}',
                        String(remaining),
                      )
                    : undefined
                }
                locale={locale}
              />
              <p className="iv-sign__hint">
                {d.hint}{' '}
                <TextButton onClick={() => ask(true)} disabled={pending}>
                  {d.resend}
                </TextButton>
              </p>
            </>
          )}
        </div>
        <p className="iv-t-footnote iv-muted">{d.spam}</p>
      </>
    )

  const main =
    step.at === 'address' ? (
      <Button
        key="main"
        block={phone}
        busy={pending}
        disabled={Boolean(error) || limited !== undefined}
        onClick={() => ask()}
      >
        {d.ask}
      </Button>
    ) : (
      <Button
        key="main"
        block={phone}
        busy={pending}
        disabled={typed.length < 6 || typed === refusedCode || step.refused !== undefined}
        onClick={confirm}
      >
        {d.confirm}
      </Button>
    )
  const second =
    step.at === 'address' ? (
      <Button key="second" variant="secondary" block={phone} disabled={pending} onClick={close}>
        {d.cancel}
      </Button>
    ) : (
      <Button
        key="second"
        variant="secondary"
        block={phone}
        disabled={pending}
        onClick={() => setStep({ at: 'address' })}
      >
        {d.back}
      </Button>
    )

  return (
    <section className="iv-box iv-confirm" aria-labelledby="c-login">
      <div className="iv-box__head">
        <h3 className="iv-box__title" id="c-login">
          {texts.title}
        </h3>
      </div>
      <dl className="iv-kv">
        <dt>{texts.label}</dt>
        <dd>
          {email}
          {account?.changed && <Mark icon="check-circle" text={texts.changedOn} />}
          {demo ? (
            <Mark icon="info" text={texts.demo.mark} />
          ) : (
            <Mark icon="lock" text={texts.mark} />
          )}
        </dd>
      </dl>
      {demo ? (
        <Note>{texts.demo.note}</Note>
      ) : (
        <div className="iv-box__foot">
          <p className="iv-t-footnote iv-muted inv-foot-text">{texts.foot}</p>
          <Button variant="tertiary" size="sm" onClick={() => setOpen(true)}>
            {texts.change}
          </Button>
        </div>
      )}
      {!demo && (
        <Dialog
          open={open}
          onClose={close}
          title={d.title}
          phoneSheet
          actions={phone ? [main, second] : [second, main]}
          locale={locale}
        >
          {body}
          {failed && (
            <StatusBanner tone="error" wide locale={locale}>
              {failed}
            </StatusBanner>
          )}
        </Dialog>
      )}
    </section>
  )
}
