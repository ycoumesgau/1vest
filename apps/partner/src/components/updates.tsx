'use client'

import { type Locale, t } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
import {
  Badge,
  Button,
  ButtonLink,
  Dialog,
  FieldsNote,
  KeyValue,
  PhoneField,
  type PhoneValue,
  phoneMessage,
  phoneNumberOf,
  phoneProblem,
  phoneValueOf,
  SegmentedControl,
  Select,
  StatusBanner,
  TextArea,
  TextField,
  Toast,
  Toasts,
} from '@1vest/ui'
import NextLink from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
  useTransition,
} from 'react'
import {
  type ContactError,
  inviteClient,
  type RemindAnswer,
  remindClient,
  saveContact,
} from '../app/(espace)/clients/mises-a-jour/actions'
import type { ReminderEmail } from '../lib/core'
import { ofName } from '../lib/updates'
import './reminder-preview.css'

/**
 * PAR-26's filter « Échéance » (D2 v173 `PAR-26`): the segmented control, the kit Select under
 * 600 px (`PAR-26-suite` state 7); the choice stays in the address.
 */
export function DueFilter({
  label,
  value,
  options,
  param,
  locale,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  param: string
  locale: Locale
}) {
  const router = useRouter()
  const path = usePathname()
  const query = useSearchParams()
  const [moving, start] = useTransition()
  const go = (next: string) => {
    const search = new URLSearchParams(query.toString())
    if (next) search.set(param, next)
    else search.delete(param)
    const text = search.toString()
    start(() => router.replace(text ? `${path}?${text}` : path, { scroll: false }))
  }
  return (
    <div className="par-updates__filter" aria-busy={moving || undefined}>
      <SegmentedControl
        className="par-updates__segmented"
        label={label}
        value={value}
        options={options}
        onChange={go}
      />
      <Select
        className="par-updates__select"
        label={label}
        value={value}
        options={options}
        onChange={(event) => go(event.target.value)}
        locale={locale}
      />
    </div>
  )
}

export type RemindTexts = {
  label: string
  /** The 48 hours not passed: the button is held, its note beside (`PAR-26` « w48 »). */
  heldNote: string | null
  /** The banner's title and text, as `core` answered: a reminder, or the invitation again. */
  sent: { title: string; next: string }
  resent: { title: string; next: string }
  later: string
  failed: string
  /** The e-mail sent, shown under the banner (`PAR-26-etats` state 1, « Aperçu »). */
  preview?: PreviewTexts
}

export type PreviewTexts = {
  /** « L'e-mail envoyé est ci-dessous. », after the banner's text. */
  below: string
  label: string
  title: string
  badge: string
  from: string
  subject: string
}

const fill = (text: string, at: string, locale: Locale) => {
  const date = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    timeZone: 'Europe/Paris',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(at))
  const time = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(at))
  return text.replace('{{date}}', date).replace('{{time}}', time)
}

type Sent = {
  title: string
  text: string
  preview?: { texts: PreviewTexts; email: ReminderEmail }
}
const SentContext = createContext<(sent: Sent) => void>(() => {})
/** A short confirmation, with one action or none (« E-mail de … enregistré. », « Inviter »). */
type Saved = { text: string; action: string | null; holderId: string }
const SavedContext = createContext<(saved: Saved) => void>(() => {})
/** « Inviter » of that toast: the line's « Inviter … » opens its dialog. */
const InviteAsked = createContext<{ asked: string | null; take: () => void }>({
  asked: null,
  take: () => {},
})

/**
 * The list's success banner after « Relancer » or « Renvoyer l'invitation » (`PAR-26-etats`
 * state 1: « Relance envoyée à … Prochaine relance possible le … »), over the list.
 */
export function RemindFeedback({ children, locale }: { children: ReactNode; locale: Locale }) {
  const [sent, setSent] = useState<Sent | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  // A toast with no action leaves after 6 seconds (D2 v179 16 b); one with « Inviter » stays
  // until acted on or closed (the kit, D0 v52).
  useEffect(() => {
    if (!saved || saved.action) return
    const timer = setTimeout(() => setSaved(null), 6000)
    return () => clearTimeout(timer)
  }, [saved])
  const [asked, setAsked] = useState<string | null>(null)
  return (
    <SentContext.Provider value={setSent}>
      <SavedContext.Provider value={setSaved}>
        <InviteAsked.Provider value={{ asked, take: () => setAsked(null) }}>
          {sent && (
            <StatusBanner
              tone="success"
              title={sent.title}
              wide
              onDismiss={() => setSent(null)}
              locale={locale}
            >
              {sent.text ? ` ${sent.text}` : null}
            </StatusBanner>
          )}
          {sent?.preview && <ReminderPreview {...sent.preview} />}
          {children}
          {/* After « Enregistrer l'e-mail » (D2 v177 state 13): the toast offers « Inviter ». */}
          {saved && (
            <Toasts>
              <Toast
                icon="check-circle"
                {...(saved.action
                  ? {
                      action: {
                        label: saved.action,
                        onClick: () => {
                          setAsked(saved.holderId)
                          setSaved(null)
                        },
                      },
                    }
                  : {})}
                onClose={() => setSaved(null)}
                locale={locale}
              >
                {saved.text}
              </Toast>
            </Toasts>
          )}
        </InviteAsked.Provider>
      </SavedContext.Provider>
    </SentContext.Provider>
  )
}

/**
 * « Relancer … » or « Renvoyer l'invitation à … »: held (`aria-disabled`, described by its note)
 * until 48 hours passed since the person's last reminder; sent, the banner over the list says to
 * whom and from when the next one may go; reminded meanwhile by someone else, why it waits.
 */
export function RemindButton({
  holderId,
  texts,
  noteId,
  block,
  locale,
}: {
  holderId: string
  texts: RemindTexts
  /** The id of the held button's note, which the page writes after the line's actions. */
  noteId?: string
  block?: boolean
  locale: Locale
}) {
  const router = useRouter()
  const announce = useContext(SentContext)
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState<RemindAnswer | null>(null)
  return (
    <>
      <Button
        variant="secondary"
        size={block ? undefined : 'sm'}
        block={block}
        busy={busy}
        disabled={!!texts.heldNote}
        aria-describedby={texts.heldNote ? noteId : undefined}
        // The guide's way to this client's « Relancer » (J10's first step).
        data-remind={holderId}
        className="par-nowrap"
        onClick={async () => {
          setBusy(true)
          const result = await remindClient(holderId).catch(
            (): RemindAnswer => ({ ok: false, error: 'failed' }),
          )
          setBusy(false)
          setAnswer(result)
          if (result.ok) {
            const said = result.resent ? texts.resent : texts.sent
            const next = fill(said.next, result.nextAt, locale)
            // The reminder's own e-mail, shown under the banner; an invitation sent again has none.
            const preview =
              !result.resent && result.email && texts.preview
                ? { texts: texts.preview, email: result.email }
                : undefined
            announce({
              title: said.title,
              text: preview ? `${next} ${preview.texts.below}` : next,
              ...(preview ? { preview } : {}),
            })
          }
          // A refusal of `core` (#897) means the line changed: it is read again too.
          if (result.ok || result.error !== 'failed') router.refresh()
        }}
      >
        {texts.label}
      </Button>
      {answer && !answer.ok && (
        <span className="iv-field__error" role="alert">
          {answer.error === 'later'
            ? fill(texts.later, answer.nextAt, locale)
            : saidFor(answer.error, texts.failed, locale)}
        </span>
      )}
    </>
  )
}

/**
 * « E-mail envoyé au client » (D2 v173 `PAR-26-etats` state 1): the reminder as the client reads
 * it, from `core`'s own words: who it is from, its subject, the greeting and body, its button
 * (shown, not followed) and its footer.
 */
function ReminderPreview({ texts, email }: { texts: PreviewTexts; email: ReminderEmail }) {
  return (
    <section className="iv-box par-preview" aria-label={texts.label}>
      <div className="iv-box__head">
        <h2 className="iv-box__title">{texts.title}</h2>
        <Badge tone="plain">{texts.badge}</Badge>
      </div>
      <KeyValue
        items={[
          { label: texts.from, value: email.from },
          { label: texts.subject, value: email.subject },
        ]}
      />
      <div className="par-preview__mail">
        {email.body.map((p) => (
          <p key={p} className="iv-t-body">
            {p}
          </p>
        ))}
        <p>
          <span className="iv-button iv-button--primary">{email.action}</span>
        </p>
        {email.footer.map((p) => (
          <p key={p} className="iv-t-caption iv-muted">
            {p}
          </p>
        ))}
      </div>
    </section>
  )
}

export type CallTexts = {
  label: string
  title: string
  badge: string
  what: { label: string; value: string }
  last: { label: string; value: string } | null
  warning: string
  phone: { label: string; value: string | null; href: string | null }
  email: { label: string; value: string | null }
  after: string
  close: string
}

/**
 * Nobody can be reminded (`PAR-26-etats` state 4): « Appeler … » opens what the adviser needs to
 * call, the client's phone and address, and why the platform sends nothing more.
 */
export function CallClient({
  texts,
  block,
  locale,
}: {
  texts: CallTexts
  block?: boolean
  locale: Locale
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        variant="secondary"
        size={block ? undefined : 'sm'}
        block={block}
        icon="call"
        className="par-nowrap"
        onClick={() => setOpen(true)}
      >
        {texts.label}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={texts.title}
        phoneSheet
        actions={
          <Button key="close" variant="secondary" onClick={() => setOpen(false)}>
            {texts.close}
          </Button>
        }
        locale={locale}
      >
        <div className="iv-vstack par-updates__call">
          <Badge tone="warning">{texts.badge}</Badge>
          <KeyValue
            stacked
            items={[
              { key: 'what', label: texts.what.label, value: texts.what.value },
              ...(texts.last
                ? [{ key: 'last', label: texts.last.label, value: texts.last.value }]
                : []),
            ]}
          />
          <StatusBanner tone="warning" wide locale={locale}>
            {texts.warning}
          </StatusBanner>
          {texts.phone.href && (
            <p>
              <ButtonLink variant="primary" icon="call" href={texts.phone.href}>
                {texts.label}
              </ButtonLink>
            </p>
          )}
          <KeyValue
            stacked
            items={[
              ...(texts.phone.value
                ? [{ key: 'phone', label: texts.phone.label, value: texts.phone.value }]
                : []),
              ...(texts.email.value
                ? [{ key: 'email', label: texts.email.label, value: texts.email.value }]
                : []),
            ]}
          />
          <p className="iv-t-footnote iv-muted">{texts.after}</p>
        </div>
      </Dialog>
    </>
  )
}

/** What to say of a refused address, phone or invitation (D2 v177 state 13). */
export type ContactErrorTexts = {
  format: string
  /** With `{{name}}` and `{{of}}` (« celle d'Antoine Mercadier »). */
  taken: string
  unusable: string
  phone: string
  required: string
  changed: string
  /** « Le client modifie son e-mail dans son espace » (D2 v177 state 14). */
  own: string
  failed: string
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function errorText(error: ContactError, texts: ContactErrorTexts, locale: Locale) {
  const code = error.code
  if (code === 'forbidden' || code === 'gone' || code === 'limit') {
    return t(`ui.refusal.${code}`, locale)
  }
  if (code !== 'taken') return texts[code]
  const name = error.name ?? ''
  return texts.taken.replace('{{of}}', ofName(name)).replace('{{name}}', name)
}

export type InviteTexts = {
  label: string
  title: string
  /** A company's representative: « Société », « Son rôle » (D2 v177 state 14). */
  about?: { label: string; value: string }[]
  email: { label: string; value: string; help: string }
  message: { label: string; proposed: string; help: string }
  cancel: string
  send: string
  sent: string
  errors: ContactErrorTexts
}

/**
 * « Inviter … » (D2 v175, v177 `PAR-26-suite` state 10): a client entered by the adviser and
 * never invited, with an e-mail in the file. The invitation of PAR-22 · États state 2: « E-mail du
 * client », editable (a correction is saved to the file, `saveContact`'s rules), a proposed message
 * about the update (editable, dictated, with no amount and no fund name), « Envoyer
 * l'invitation ». Sent, the banner over the list says so and the line moves to « Invitation
 * jamais ouverte ». The toast's « Inviter », after an e-mail saved, opens it too.
 */
export function InviteClient({
  holderId,
  texts,
  block,
  primary,
  icon,
  locale,
}: {
  holderId: string
  texts: InviteTexts
  block?: boolean
  primary?: boolean
  /** PAR-21's block draws « Inviter … » with its icon (D2 v179 16 b). */
  icon?: 'send'
  locale: Locale
}) {
  const router = useRouter()
  const announce = useContext(SentContext)
  const { asked, take } = useContext(InviteAsked)
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState(texts.email.value)
  const [message, setMessage] = useState(texts.message.proposed)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ContactError | null>(null)
  const show = () => {
    setError(null)
    setEmail(texts.email.value)
    setOpen(true)
  }
  // « Inviter » on the toast of an e-mail just saved for this client.
  useEffect(() => {
    if (asked !== holderId) return
    take()
    setError(null)
    setEmail(texts.email.value)
    setOpen(true)
  }, [asked, holderId, take, texts.email.value])
  const send = async () => {
    if (!EMAIL.test(email.trim())) {
      setError({ field: 'email', code: 'format' })
      return
    }
    setBusy(true)
    const changed = email.trim() !== texts.email.value ? email.trim() : undefined
    const result = await inviteClient(holderId, message, locale, changed).catch(
      () => ({ ok: false, error: { field: 'form', code: 'failed' } }) as const,
    )
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      // The line changed meanwhile: the list says what it is now.
      if (result.error.code === 'changed') router.refresh()
      return
    }
    setOpen(false)
    announce({ title: texts.sent, text: '' })
    router.refresh()
  }
  const formError =
    error && error.field === 'form'
      ? error.code === 'changed'
        ? texts.errors.changed
        : errorText(error, texts.errors, locale)
      : undefined
  return (
    <>
      <Button
        variant={primary ? 'primary' : 'secondary'}
        size={block ? undefined : 'sm'}
        block={block}
        {...(icon ? { icon } : {})}
        className="par-nowrap"
        onClick={show}
      >
        {texts.label}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={texts.title}
        wide
        stack
        actions={[
          <Button key="cancel" variant="secondary" onClick={() => setOpen(false)}>
            {texts.cancel}
          </Button>,
          <Button key="send" icon="send" busy={busy} onClick={send}>
            {texts.send}
          </Button>,
        ]}
        locale={locale}
      >
        {texts.about && texts.about.length > 0 && (
          <KeyValue items={texts.about.map((a) => ({ key: a.label, ...a }))} />
        )}
        <FieldsNote locale={locale} />
        <TextField
          label={texts.email.label}
          type="email"
          autoComplete="off"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          onBlur={() =>
            setError(
              email.trim() && !EMAIL.test(email.trim()) ? { field: 'email', code: 'format' } : null,
            )
          }
          help={texts.email.help}
          error={error?.field === 'email' ? errorText(error, texts.errors, locale) : undefined}
          locale={locale}
        />
        <TextArea
          label={texts.message.label}
          rows={7}
          value={message}
          onChange={setMessage}
          help={texts.message.help}
          error={formError}
          locale={locale}
        />
      </Dialog>
    </>
  )
}

export type ContactTexts = {
  label: string
  title: string
  intro: string
  /** Null in « Ajouter le téléphone de … » (D2 v179 16 c), the phone alone. */
  /** Its help, none in « Modifier » (16 a). */
  email: { label: string; help?: string } | null
  /** « Ajouter ses coordonnées »: the mobile phone under the e-mail (the kit's PhoneField),
   * either one enough. */
  phone: { label: string } | null
  cancel: string
  save: string
  saved: string
  /** The toast's « Inviter » after an e-mail saved, when the client may be invited; none else. */
  invite: string | null
  /** A client invited (D2 v179 16 a): the banner under the e-mail when another address is typed,
   * and the toast once it is saved (16 b). */
  invited?: { title: string; text: string; email: string; saved: string }
  /** A known value is corrected, never emptied (16 a). */
  empty?: { email: string; phone: string }
  /** « Ajouter le téléphone » saved with no number (16 c): said of the client. */
  missing?: string
  /** PAR-21's block says a phone saved too, with no action (16 a, 16 c); PAR-26 says nothing. */
  confirmPhone?: boolean
  errors: ContactErrorTexts
}

/** A refusal of `core`, or a known value emptied (D2 v179 16 a). */
type Problem =
  | ContactError
  | { field: 'email' | 'phone'; code: 'empty' }
  | { field: 'phone'; code: 'missing' }

/**
 * « Ajouter son e-mail », « Ajouter ses coordonnées » (D2 v177 `PAR-26-suite` state 13): a dialog
 * over the list, the adviser stays where they are. The address is checked when the field is left
 * and on saving; saved, a toast says so and offers « Inviter », and the line moves to state 10.
 * In PAR-21's « Contact » block (D2 v179 state 16): « Modifier » (both fields, filled, a known
 * value never emptied, the banner when a new address cancels the invitation sent) and
 * « Ajouter le téléphone » (the phone alone).
 */
export function ContactClient({
  holderId,
  texts,
  block,
  primary,
  trigger = 'button',
  initial,
  locale,
}: {
  holderId: string
  texts: ContactTexts
  block?: boolean
  primary?: boolean
  /** PAR-21's Contact block (D2 v177 state 14): « Modifier » (tertiary, its icon), « Ajouter » (a
   * link beside « Aucun »). */
  trigger?: 'button' | 'edit' | 'link'
  /** What the file holds already, to correct (« Modifier »). */
  initial?: { email: string | null; phone: string | null }
  locale: Locale
}) {
  const router = useRouter()
  const saved = useContext(SavedContext)
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState<PhoneValue>(() => phoneValueOf('', undefined, locale))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Problem | null>(null)
  const show = () => {
    setError(null)
    setEmail(initial?.email ?? '')
    setPhone(phoneValueOf(initial?.phone ?? '', undefined, locale))
    setOpen(true)
  }
  const message = (problem: Problem) =>
    problem.code === 'empty'
      ? (texts.empty?.[problem.field] ?? '')
      : problem.code === 'missing'
        ? (texts.missing ?? '')
        : errorText(problem, texts.errors, locale)
  // The address typed differs from the one invited: its link will be cancelled (16 a).
  const typedEmail = texts.email ? email.trim() : ''
  const cancels =
    !!texts.invited &&
    !!typedEmail &&
    typedEmail.toLowerCase() !== texts.invited.email.toLowerCase()
  const save = async () => {
    const typed = texts.phone ? phoneNumberOf(phone) : ''
    // A known value is corrected, never emptied (D2 v179 16 a).
    if (texts.email && initial?.email && !typedEmail) {
      setError({ field: 'email', code: 'empty' })
      return
    }
    if (texts.phone && initial?.phone && !typed) {
      setError({ field: 'phone', code: 'empty' })
      return
    }
    if (!typedEmail && !typed) {
      setError(
        texts.phone && texts.email
          ? { field: 'form', code: 'required' }
          : texts.email
            ? { field: 'email', code: 'format' }
            : texts.missing
              ? { field: 'phone', code: 'missing' }
              : { field: 'phone', code: 'phone' },
      )
      return
    }
    if (typedEmail && !EMAIL.test(typedEmail)) {
      setError({ field: 'email', code: 'format' })
      return
    }
    // The kit's check of a mobile number, as the field makes it on leaving it.
    if (typed && phoneProblem(phone, false)) {
      setError({ field: 'phone', code: 'phone' })
      return
    }
    setBusy(true)
    const result = await saveContact(holderId, {
      email: typedEmail || undefined,
      phone: typed || undefined,
    }).catch(() => ({ ok: false, error: { field: 'form', code: 'failed' } }) as const)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      if (result.error.code === 'changed') router.refresh()
      return
    }
    setOpen(false)
    // A new address: the client may now be invited there, and an invitation sent is cancelled
    // (16 b). The phone alone: said, with no action (16 a, 16 c). Nothing changed: nothing said,
    // as `core` records nothing (a number differing in its spaces only is the same).
    const changed =
      !!typedEmail && typedEmail.toLowerCase() !== (initial?.email ?? '').toLowerCase()
    const phoneChanged = !!typed && typed !== (initial?.phone ?? '').replace(/[\s.-]/g, '')
    if (changed && cancels && texts.invited) {
      saved({ text: texts.invited.saved, action: texts.invite, holderId })
    } else if (changed) {
      saved({ text: texts.saved, action: texts.invite, holderId })
    } else if (texts.confirmPhone && phoneChanged) {
      saved({ text: texts.saved, action: null, holderId })
    }
    router.refresh()
  }
  return (
    <>
      {trigger === 'link' ? (
        <button type="button" className="iv-link" onClick={show}>
          {texts.label}
        </button>
      ) : (
        <Button
          variant={trigger === 'edit' ? 'tertiary' : primary ? 'primary' : 'secondary'}
          size={block ? undefined : 'sm'}
          block={block}
          {...(trigger === 'edit' ? { icon: 'edit' as const } : {})}
          className="par-nowrap"
          onClick={show}
        >
          {texts.label}
        </Button>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={texts.title}
        wide
        stack
        actions={[
          <Button key="cancel" variant="secondary" onClick={() => setOpen(false)}>
            {texts.cancel}
          </Button>,
          <Button key="save" busy={busy} onClick={save}>
            {texts.save}
          </Button>,
        ]}
        locale={locale}
      >
        <p className="iv-t-body">{texts.intro}</p>
        <FieldsNote locale={locale} />
        {texts.email && (
          <TextField
            label={texts.email.label}
            type="email"
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            onBlur={() =>
              setError(
                typedEmail && !EMAIL.test(typedEmail) ? { field: 'email', code: 'format' } : null,
              )
            }
            {...(texts.email.help ? { help: texts.email.help } : {})}
            error={error?.field === 'email' ? message(error) : undefined}
            locale={locale}
          />
        )}
        {cancels && texts.invited && (
          <StatusBanner tone="warning" title={texts.invited.title} wide locale={locale}>
            {` ${texts.invited.text}`}
          </StatusBanner>
        )}
        {texts.phone && (
          <PhoneField
            label={texts.phone.label}
            // Optional beside an e-mail, unless a known number is corrected (16 a).
            optional={!!texts.email && !initial?.phone}
            autoComplete="off"
            value={phone}
            onChange={(value) => setPhone(value)}
            error={
              error?.field === 'phone'
                ? error.code === 'empty' || error.code === 'missing'
                  ? message(error)
                  : phoneMessage(phoneProblem(phone) ?? 'invalid', phone.country, locale)
                : undefined
            }
            locale={locale}
          />
        )}
        {error?.field === 'form' && (
          <p className="iv-field__error" role="alert">
            {message(error)}
          </p>
        )}
      </Dialog>
    </>
  )
}
