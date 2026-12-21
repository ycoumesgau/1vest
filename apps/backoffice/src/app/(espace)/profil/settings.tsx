'use client'

import type { Locale } from '@1vest/i18n'
import { Check, SegmentedControl, StatusBanner, Toast, Toasts } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { StaffCategory, StaffSettings } from '../../../lib/account'
import type { SettingsAnswer } from './actions'

/**
 * BO-10 « Sécurité et préférences » (D3 v238, states 3 and 4 of `BO-10-compte-pages-etats`): the
 * parts that change. No « Enregistrer »: each control saves alone and says so; a refusal puts it
 * back and says so at the head of its section.
 */

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (all, key: string) => values[key] ?? all)

/** « Langue »: saved on the account, the page drawn again in it, the toast in it (state 4). */
export function LanguagePick({
  value,
  texts,
  save,
  locale,
}: {
  value: Locale
  texts: { label: string; fr: string; en: string; saved: string; failed: string }
  save: (locale: Locale) => Promise<{ ok: boolean }>
  locale: Locale
}) {
  const router = useRouter()
  const [chosen, setChosen] = useState(value)
  const [failed, setFailed] = useState(false)
  const [saved, setSaved] = useState(false)
  return (
    <>
      {failed && (
        <StatusBanner tone="error" className="bo-acc-banner" locale={locale}>
          {texts.failed}
        </StatusBanner>
      )}
      <SegmentedControl
        label={texts.label}
        value={chosen}
        options={[
          { value: 'fr', label: texts.fr },
          { value: 'en', label: texts.en },
        ]}
        onChange={async (next) => {
          if (next === chosen) return
          setChosen(next)
          setFailed(false)
          setSaved(false)
          const answer = await save(next).catch(() => ({ ok: false }))
          if (!answer.ok) {
            setChosen(value)
            return setFailed(true)
          }
          setSaved(true)
          router.refresh()
        }}
      />
      <Toasts>
        {saved && (
          <Toast icon="check-circle" onClose={() => setSaved(false)} locale={locale}>
            {texts.saved}
          </Toast>
        )}
      </Toasts>
    </>
  )
}

export type TableTexts = {
  caption: string
  captionBody: string
  category: string
  inApp: string
  email: string
  inAppLower: string
  emailLower: string
  /** « {{category}}, {{channel}} »: a box's name in the table. */
  box: string
  categories: Record<StaffCategory, { title: string; body: string }>
  saved: string
  said: { emailOff: string; emailOn: string; inAppOff: string; inAppOn: string }
  notSaved: string
  notSavedBody: string
}

/**
 * The table of five categories by two channels (security always on, its boxes ticked and
 * locked). Under 600 px each category stacks its two boxes, named.
 */
export function NotificationTable({
  initial,
  texts,
  setChannel,
  locale,
}: {
  initial: StaffSettings
  texts: TableTexts
  setChannel: (
    category: StaffCategory,
    channel: 'in_app' | 'email',
    enabled: boolean,
  ) => Promise<SettingsAnswer>
  locale: Locale
}) {
  const [settings, setSettings] = useState(initial)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const change = async (category: StaffCategory, channel: 'in_app' | 'email', enabled: boolean) => {
    const before = settings
    setPending(true)
    setFailed(false)
    setToast(null)
    setSettings({
      categories: settings.categories.map((c) =>
        c.category === category ? { ...c, [channel === 'in_app' ? 'inApp' : 'email']: enabled } : c,
      ),
    })
    const answer = await setChannel(category, channel, enabled).catch(
      (): SettingsAnswer => ({ ok: false }),
    )
    setPending(false)
    if (!answer.ok) {
      setSettings(before)
      return setFailed(true)
    }
    setSettings(answer.settings)
    const said =
      channel === 'email'
        ? enabled
          ? texts.said.emailOn
          : texts.said.emailOff
        : enabled
          ? texts.said.inAppOn
          : texts.said.inAppOff
    setToast(fill(said, { category: texts.categories[category].title }))
  }
  const box = (
    category: StaffCategory,
    channel: 'in_app' | 'email',
    on: boolean,
    locked: boolean,
    inTable: boolean,
  ) => {
    const name = inTable
      ? fill(texts.box, {
          category: texts.categories[category].title,
          channel: channel === 'in_app' ? texts.inAppLower : texts.emailLower,
        })
      : channel === 'in_app'
        ? texts.inApp
        : texts.email
    return (
      <Check
        checked={on}
        disabled={locked || pending}
        label={inTable ? <span className="iv-sr">{name}</span> : name}
        onChange={(event) => void change(category, channel, event.target.checked)}
      />
    )
  }
  return (
    <>
      {failed && (
        <StatusBanner tone="error" title={texts.notSaved} className="bo-acc-banner" locale={locale}>
          {texts.notSavedBody}
        </StatusBanner>
      )}
      <section className="iv-datatable-wrap bo-acc-table" aria-labelledby="bo-acc-nt">
        <table className="iv-datatable iv-datatable--compact">
          <caption id="bo-acc-nt">
            {texts.caption}
            <small>{texts.captionBody}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{texts.category}</th>
              <th scope="col">{texts.inApp}</th>
              <th scope="col">{texts.email}</th>
            </tr>
          </thead>
          <tbody>
            {settings.categories.map((c) => (
              <tr key={c.category}>
                <td>
                  <b>{texts.categories[c.category].title}</b>
                  <span className="bo-sub bo-acc-block">{texts.categories[c.category].body}</span>
                </td>
                <td>{box(c.category, 'in_app', c.inApp, c.locked, true)}</td>
                <td>{box(c.category, 'email', c.email, c.locked, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <div className="bo-acc-stack">
        <p className="iv-t-headline">{texts.caption}</p>
        <p className="bo-sub">{texts.captionBody}</p>
        {settings.categories.map((c) => (
          <fieldset key={c.category} className="bo-acc-set">
            <legend>
              <b>{texts.categories[c.category].title}</b>
              <span className="bo-sub bo-acc-block">{texts.categories[c.category].body}</span>
            </legend>
            <div className="bo-acc-pair">
              {box(c.category, 'in_app', c.inApp, c.locked, false)}
              {box(c.category, 'email', c.email, c.locked, false)}
            </div>
          </fieldset>
        ))}
      </div>
      <Toasts>
        {toast && (
          <Toast
            icon="check-circle"
            title={texts.saved}
            onClose={() => setToast(null)}
            locale={locale}
          >
            {toast}
          </Toast>
        )}
      </Toasts>
    </>
  )
}
