'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import {
  Button,
  Check,
  Dialog,
  EmailMessage,
  FieldsNote,
  Icon,
  type IconName,
  KeyValue,
  List,
  ListItem,
  MailView,
  Note,
  PhoneField,
  phoneProblem,
  phoneValueOf,
  SegmentedControl,
  Select,
  Switch,
  TextField,
  Toast,
  Toasts,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useState } from 'react'
import type { ContactAnswer, SettingsAnswer } from '../app/(espace)/profil/actions'
import type { PartnerCategory, PartnerSettings } from '../lib/core'

/**
 * PAR-80 « Profil et préférences » (D2 v144 « PAR-80 » and its states): the parts of the page
 * that change. Each change is saved by `core` at once; a refusal puts the control back and says
 * so, never a silent click.
 */

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (all, key: string) => values[key] ?? all)

// ---------- Coordonnées vues par vos clients ----------

export type ContactTexts = {
  title: string
  edit: string
  phone: string
  email: string
  firm: string
  none: string
  note: string
  help: string
  save: string
  cancel: string
  saved: string
  errors: { phone: string; email: string; failed: string }
}

/** The box, read; « Modifier » turns it into its two fields (state 2), « Enregistrer » saves. */
export function ContactCard({
  id,
  open,
  initial,
  firm,
  texts,
  save,
  locale,
}: {
  id: string
  /** The class of a section the phone opens alone. */
  open?: string
  initial: { phone: string | null; email: string | null }
  firm: string | null
  texts: ContactTexts
  save: (phone: string, email: string) => Promise<ContactAnswer>
  locale: Locale
}) {
  const [shown, setShown] = useState(initial)
  const [editing, setEditing] = useState(false)
  const [phone, setPhone] = useState(initial.phone ?? '')
  const [email, setEmail] = useState(initial.email ?? '')
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<{ phone?: boolean; email?: boolean; failed?: number }>({})
  const [toast, setToast] = useState(false)
  const begin = () => {
    setPhone(shown.phone ?? '')
    setEmail(shown.email ?? '')
    setErrors({})
    setEditing(true)
  }
  const submit = async () => {
    setErrors({})
    // A number changed is a mobile of its country (the kit's check); one left as it was is saved.
    if (phone !== (shown.phone ?? '') && phoneProblem(phoneValueOf(phone), false) !== null)
      return setErrors({ phone: true })
    setBusy(true)
    const answer = await save(phone, email).catch((): ContactAnswer => ({ ok: false }))
    setBusy(false)
    if (!answer.ok) return setErrors(answer.fields ?? { failed: answer.status ?? 0 })
    setShown({ phone: answer.phone, email: answer.email })
    setEditing(false)
    setToast(true)
  }
  const headId = `h-${id}`
  return (
    <section className={`iv-box par-acc__box ${open ?? ''}`} id={id} aria-labelledby={headId}>
      <div className="iv-box__head">
        <h2 id={headId} className="iv-box__title">
          {texts.title}
        </h2>
        {!editing && (
          <Button variant="secondary" size="sm" icon="edit" onClick={begin}>
            {texts.edit}
          </Button>
        )}
      </div>
      {editing ? (
        <form
          className="iv-vstack par-acc__form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <FieldsNote locale={locale} />
          <PhoneField
            label={texts.phone}
            optional
            defaultValue={phone}
            onChange={(_value, number) => setPhone(number)}
            error={errors.phone ? texts.errors.phone : undefined}
            locale={locale}
          />
          <TextField
            label={texts.email}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            help={texts.help}
            error={errors.email ? texts.errors.email : undefined}
            locale={locale}
          />
          {errors.failed !== undefined && (
            <p className="iv-t-footnote par-acc__refused" role="alert">
              {failedText(errors.failed, texts.errors.failed, locale)}
            </p>
          )}
          <div className="iv-hstack par-acc__actions">
            <Button type="submit" variant="primary" busy={busy}>
              {texts.save}
            </Button>
            <Button variant="tertiary" disabled={busy} onClick={() => setEditing(false)}>
              {texts.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <KeyValue
            items={[
              { label: texts.phone, value: shown.phone ?? texts.none },
              { label: texts.email, value: shown.email ?? texts.none },
              ...(firm ? [{ label: texts.firm, value: firm }] : []),
            ]}
          />
          <div className="par-acc__note">
            <Note icon="visibility">{texts.note}</Note>
          </div>
        </>
      )}
      <Toasts>
        {toast && (
          <Toast icon="check-circle" onClose={() => setToast(false)} locale={locale}>
            {texts.saved}
          </Toast>
        )}
      </Toasts>
    </section>
  )
}

// ---------- Appareils et sessions ----------

export type DeviceRow = {
  id: string
  icon: IconName
  title: string
  meta: string
  current: boolean
}

export type DevicesTexts = {
  this: string
  signout: string
  /** « Déconnecter {{device}} », the button's name. */
  signoutLabel: string
  others: string
  ask: string
  body: string
  othersAsk: string
  othersBody: string
  done: string
  othersDone: string
  failed: string
  cancel: string
}

/** The devices signed in; « Déconnecter » asks first (state 3), then a toast says it (state 4). */
export function Devices({
  rows: initial,
  demo,
  texts,
  actions,
  locale,
}: {
  rows: DeviceRow[]
  demo: boolean
  texts: DevicesTexts
  actions: {
    signOut: (id: string) => Promise<{ ok: boolean; status?: number }>
    signOutOthers: () => Promise<{ ok: boolean; status?: number }>
  }
  locale: Locale
}) {
  const [rows, setRows] = useState(initial)
  const [asking, setAsking] = useState<DeviceRow | 'others' | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<number | false>(false)
  const [toast, setToast] = useState<string | null>(null)
  const others = rows.some((r) => !r.current)
  const confirm = async () => {
    if (!asking) return
    setBusy(true)
    setFailed(false)
    const all = asking === 'others'
    const answer: { ok: boolean; status?: number } = await (all
      ? actions.signOutOthers()
      : actions.signOut(asking.id)
    ).catch(() => ({ ok: false }))
    setBusy(false)
    if (!answer.ok) {
      setAsking(null)
      return setFailed(answer.status ?? 0)
    }
    setRows((now) => now.filter((r) => (all ? r.current : r.id !== asking.id)))
    setToast(all ? texts.othersDone : fill(texts.done, { device: asking.title }))
    setAsking(null)
  }
  return (
    <>
      <List>
        {rows.map((row) => (
          <ListItem
            key={row.id}
            icon={row.icon}
            title={row.title}
            meta={row.meta}
            trail={
              row.current ? (
                <span className="iv-badge iv-badge--success">{texts.this}</span>
              ) : demo ? undefined : (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={fill(texts.signoutLabel, { device: row.title })}
                  onClick={() => setAsking(row)}
                >
                  {texts.signout}
                </Button>
              )
            }
          />
        ))}
      </List>
      {!demo && others && (
        <div className="iv-hstack par-acc__others">
          <Button variant="tertiary" size="sm" onClick={() => setAsking('others')}>
            {texts.others}
          </Button>
        </div>
      )}
      {failed !== false && (
        <p className="iv-t-footnote par-acc__refused" role="alert">
          {failedText(failed, texts.failed, locale)}
        </p>
      )}
      <Dialog
        open={asking !== null}
        onClose={() => !busy && setAsking(null)}
        role="alertdialog"
        title={
          asking === 'others' ? texts.othersAsk : fill(texts.ask, { device: asking?.title ?? '' })
        }
        actions={
          <>
            <Button variant="tertiary" disabled={busy} onClick={() => setAsking(null)}>
              {texts.cancel}
            </Button>
            <Button variant="primary" busy={busy} onClick={() => void confirm()}>
              {texts.signout}
            </Button>
          </>
        }
        locale={locale}
      >
        <p>{asking === 'others' ? texts.othersBody : texts.body}</p>
      </Dialog>
      <Toasts>
        {toast && (
          <Toast icon="check-circle" onClose={() => setToast(null)} locale={locale}>
            {toast}
          </Toast>
        )}
      </Toasts>
    </>
  )
}

// ---------- Langue ----------

/** The language of the space and of the e-mails: saved on the account, the page drawn again. */
export function LanguagePick({
  value,
  texts,
  save,
}: {
  value: Locale
  texts: { label: string; fr: string; en: string; failed: string }
  save: (locale: Locale) => Promise<{ ok: boolean }>
}) {
  const router = useRouter()
  const [chosen, setChosen] = useState(value)
  const [failed, setFailed] = useState(false)
  return (
    <>
      <SegmentedControl
        label={texts.label}
        value={chosen}
        options={[
          { value: 'fr', label: texts.fr },
          { value: 'en', label: texts.en },
        ]}
        onChange={async (next) => {
          setChosen(next)
          setFailed(false)
          const answer = await save(next).catch(() => ({ ok: false }))
          if (!answer.ok) {
            setChosen(value)
            return setFailed(true)
          }
          router.refresh()
        }}
      />
      {failed && (
        <p className="iv-t-footnote par-acc__refused" role="alert">
          {texts.failed}
        </p>
      )}
    </>
  )
}

// ---------- Notifications ----------

export type NotificationTexts = {
  table: string
  category: string
  inApp: string
  email: string
  always: string
  /** « {{category}}, {{channel}} »: a box's name in the table. */
  box: string
  alwaysBoth: string
  categories: Record<PartnerCategory, { title: string; body: string }>
  failed: string
  summary: string
  summaryHelp: string
  hour: string
  hours: { value: string; label: string }[]
  sample: string
}

/**
 * The table of seven categories by two channels (security always on), then the daily summary: its
 * switch, its hour, and « Voir un exemple ». Under 600 px each category takes its two boxes, named.
 */
export function NotificationSettings({
  initial,
  texts,
  actions,
  sample,
  locale,
}: {
  initial: PartnerSettings
  texts: NotificationTexts
  actions: {
    setChannel: (
      category: PartnerCategory,
      channel: 'in_app' | 'email',
      enabled: boolean,
    ) => Promise<SettingsAnswer>
    setSummaryHour: (hour: number | null) => Promise<SettingsAnswer>
  }
  /** The e-mail as it would leave now (state 1), drawn by the page. */
  sample: { title: string; close: string; body: ReactNode }
  locale: Locale
}) {
  const [settings, setSettings] = useState(initial)
  const [pending, setPending] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [lastHour, setLastHour] = useState(initial.dailySummaryHour ?? 8)
  const [showing, setShowing] = useState(false)
  const run = async (key: string, write: () => Promise<SettingsAnswer>, hope: PartnerSettings) => {
    const before = settings
    setPending(key)
    setFailed(false)
    setSettings(hope)
    const answer = await write().catch((): SettingsAnswer => ({ ok: false }))
    setPending(null)
    if (!answer.ok) {
      setSettings(before)
      return setFailed(true)
    }
    setSettings(answer.settings)
  }
  const always = (
    <span className="iv-muted par-acc__lock">
      <Icon name="lock" />
      {texts.always}
    </span>
  )
  /** A box; in the table its category is said with it, its column names the channel. */
  const box = (
    category: PartnerCategory,
    channel: 'in_app' | 'email',
    on: boolean,
    inTable: boolean,
  ) => {
    const key = `${category}.${channel}`
    const name = channel === 'in_app' ? texts.inApp : texts.email
    return (
      <Check
        className="par-acc__check"
        checked={on}
        disabled={pending !== null}
        label={
          inTable ? (
            <span className="iv-sr">
              {texts.box
                .replace('{{category}}', texts.categories[category].title)
                .replace('{{channel}}', name)}
            </span>
          ) : (
            name
          )
        }
        onChange={(event) => {
          const enabled = event.target.checked
          void run(key, () => actions.setChannel(category, channel, enabled), {
            ...settings,
            categories: settings.categories.map((c) =>
              c.category === category
                ? { ...c, [channel === 'in_app' ? 'inApp' : 'email']: enabled }
                : c,
            ),
          })
        }}
      />
    )
  }
  const hour = settings.dailySummaryHour
  return (
    <>
      <table className="par-acc__table" aria-label={texts.table}>
        <thead>
          <tr>
            <th scope="col" className="iv-t-footnote iv-muted">
              {texts.category}
            </th>
            <th scope="col" className="iv-t-footnote iv-muted par-acc__mid">
              {texts.inApp}
            </th>
            <th scope="col" className="iv-t-footnote iv-muted par-acc__mid">
              {texts.email}
            </th>
          </tr>
        </thead>
        <tbody>
          {settings.categories.map((c) => (
            <tr key={c.category}>
              <th scope="row" className="par-acc__cat">
                <b>{texts.categories[c.category].title}</b>
                <small className="iv-muted">{texts.categories[c.category].body}</small>
              </th>
              {c.locked ? (
                <>
                  <td className="par-acc__mid">{always}</td>
                  <td className="par-acc__mid">{always}</td>
                </>
              ) : (
                <>
                  <td className="par-acc__mid">{box(c.category, 'in_app', c.inApp, true)}</td>
                  <td className="par-acc__mid">{box(c.category, 'email', c.email, true)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {/* Under 600 px (state 6): each category over its two boxes, each named. */}
      <div className="par-acc__stack">
        {settings.categories.map((c) => (
          <fieldset key={c.category} className="par-acc__set">
            <legend className="par-acc__cat">
              <b>{texts.categories[c.category].title}</b>
              <small className="iv-muted">{texts.categories[c.category].body}</small>
            </legend>
            {c.locked ? (
              <p className="iv-muted par-acc__lock">
                <Icon name="lock" />
                {texts.alwaysBoth}
              </p>
            ) : (
              <div className="iv-hstack par-acc__pair">
                {box(c.category, 'in_app', c.inApp, false)}
                {box(c.category, 'email', c.email, false)}
              </div>
            )}
          </fieldset>
        ))}
      </div>
      <div className="par-acc__summary">
        <Switch
          label={<b>{texts.summary}</b>}
          checked={hour !== null}
          disabled={pending !== null}
          onChange={(event) => {
            const next = event.target.checked ? lastHour : null
            void run('summary', () => actions.setSummaryHour(next), {
              ...settings,
              dailySummaryHour: next,
            })
          }}
        />
        <p className="iv-t-subhead iv-muted par-acc__summary-help">{texts.summaryHelp}</p>
        {hour !== null && (
          <div className="iv-hstack par-acc__hour">
            <Select
              className="par-acc__hour-field"
              label={texts.hour}
              value={String(hour)}
              options={texts.hours}
              disabled={pending !== null}
              onChange={(event) => {
                const next = Number(event.target.value)
                setLastHour(next)
                void run('summary', () => actions.setSummaryHour(next), {
                  ...settings,
                  dailySummaryHour: next,
                })
              }}
              locale={locale}
            />
            <button
              type="button"
              className="iv-link par-acc__sample"
              onClick={() => setShowing(true)}
            >
              {texts.sample}
            </button>
          </div>
        )}
      </div>
      {failed && (
        <p className="iv-t-footnote par-acc__refused" role="alert">
          {texts.failed}
        </p>
      )}
      <Dialog
        open={showing}
        onClose={() => setShowing(false)}
        title={sample.title}
        wide
        actions={
          <Button variant="secondary" onClick={() => setShowing(false)}>
            {sample.close}
          </Button>
        }
        locale={locale}
      >
        {sample.body}
      </Dialog>
    </>
  )
}

/** The daily summary as it would leave now (PAR-80, state 1): numbers only. */
export function SummarySample({
  to,
  time,
  subject,
  greeting,
  intro,
  lines,
  open,
  small,
  locale,
}: {
  to: string
  time: string
  subject: string
  greeting: string
  intro: string
  lines: string[]
  open: string
  small: ReactNode
  locale: Locale
}) {
  return (
    <MailView
      subject={subject}
      app="partner"
      address="demo.espaces@example.com"
      to={to}
      time={time}
      level={3}
      locale={locale}
    >
      <EmailMessage
        app="partner"
        title={greeting}
        action={{ label: open, href: '/' }}
        small={small}
        compact
        level={4}
        locale={locale}
      >
        <p>{intro}</p>
        <ul className="par-acc__mail-list">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </EmailMessage>
    </MailView>
  )
}

/** A section opened by its address (`?section=`): brought into view, as an anchor would be. */
export function ShowSection({ id }: { id: string }) {
  useEffect(() => {
    document.getElementById(id)?.scrollIntoView({ block: 'start' })
  }, [id])
  return null
}
