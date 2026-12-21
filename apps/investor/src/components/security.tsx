'use client'

import type { Locale } from '@1vest/i18n'
import { useInShell } from '@1vest/portal/native'
import { failedText } from '@1vest/portal/refusal'
import {
  Button,
  Check,
  type IconName,
  List,
  ListItem,
  Note,
  SegmentedControl,
  StatusBanner,
  Switch,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { useId, useState } from 'react'
import type { NotificationCategory } from '@/lib/core'

/**
 * INV-103 « Sécurité et préférences » (D1 v219 `SecuritePreferences`, `MSecuritePreferences`;
 * v224 `SecuritePreferencesDemo`): the devices signed in, the notifications sent beside the bell,
 * and the settings of the side column. Each change is saved by `core` at once; a refusal puts
 * the control back and says so.
 */

/** A device as the page names it: its icon, its title and its line. */
export type DeviceRow = {
  id: string
  icon: IconName
  title: string
  meta: string
  current: boolean
}

export function Devices({
  rows: initial,
  demo,
  texts,
  actions,
  locale,
}: {
  rows: DeviceRow[]
  demo: boolean
  texts: {
    title: string
    this: string
    signout: string
    /** « Déconnecter {{device}} », the button's name. */
    signoutLabel: string
    note: string
    others: string
    done: string
    failed: string
    faceId: string
  }
  actions: {
    signOut: (id: string) => Promise<{ ok: boolean; status?: number }>
    signOutOthers: () => Promise<{ ok: boolean; status?: number }>
  }
  locale: Locale
}) {
  const [rows, setRows] = useState(initial)
  const [pending, setPending] = useState<string>()
  const [failed, setFailed] = useState<number | false>(false)
  const app = useInShell()
  const [done, setDone] = useState(false)
  const others = rows.some((r) => !r.current)
  const run = async (
    key: string,
    act: () => Promise<{ ok: boolean; status?: number }>,
    keep: (r: DeviceRow) => boolean,
  ) => {
    setPending(key)
    setFailed(false)
    setDone(false)
    const answer = await act().catch(() => ({ ok: false, status: 0 }))
    setPending(undefined)
    if (!answer.ok) return setFailed(answer.status ?? 0)
    setRows((now) => now.filter(keep))
    if (key === 'others') setDone(true)
  }
  return (
    <section className="inv-stack inv-gap12" aria-labelledby="h-devices">
      <h2 className="iv-t-title-3" id="h-devices">
        {texts.title}
      </h2>
      <List>
        {rows.map((row) => (
          <ListItem
            key={row.id}
            icon={row.icon}
            title={row.title}
            meta={row.meta}
            trail={
              row.current ? (
                <span className="iv-badge iv-badge--plain">{texts.this}</span>
              ) : demo ? undefined : (
                <Button
                  variant="tertiary"
                  size="sm"
                  busy={pending === row.id}
                  disabled={pending !== undefined && pending !== row.id}
                  aria-label={texts.signoutLabel.replace('{{device}}', row.title)}
                  onClick={() =>
                    run(
                      row.id,
                      () => actions.signOut(row.id),
                      (r) => r.id !== row.id,
                    )
                  }
                >
                  {texts.signout}
                </Button>
              )
            }
          />
        ))}
      </List>
      <Note>{texts.note}</Note>
      {failed !== false && (
        <StatusBanner tone="error" wide locale={locale}>
          {failedText(failed, texts.failed, locale)}
        </StatusBanner>
      )}
      {done && (
        <StatusBanner tone="success" wide locale={locale}>
          {texts.done}
        </StatusBanner>
      )}
      {!demo && others && (
        <div>
          <Button
            variant="secondary"
            className="inv-block-narrow"
            busy={pending === 'others'}
            disabled={pending !== undefined && pending !== 'others'}
            onClick={() => run('others', actions.signOutOthers, (r) => r.current)}
          >
            {texts.others}
          </Button>
        </div>
      )}
      {/* In the app the switch « Sur cet appareil » stands above (D1 v239 `MSecuritePreferences`,
          #602): the line pointing to the app is left out. */}
      {!app && <p className="iv-t-footnote iv-muted inv-flush">{texts.faceId}</p>}
    </section>
  )
}

type Category = NotificationCategory

export type NotificationRow = {
  category: Category
  name: string
  body: string
  email: boolean
  push: boolean
  locked: boolean
}

/**
 * « Notifications »: a table from 600 px, one group of two boxes per category below
 * (`MSecuritePreferences`); « Sécurité » is ticked and locked.
 */
export function Notifications({
  rows: initial,
  texts,
  save,
  notice,
  locale,
}: {
  rows: NotificationRow[]
  /** Under the lead: the note when this phone receives no notification (D1 v253, #1265). */
  notice?: ReactNode
  texts: {
    title: string
    lead: string
    caption: string
    category: string
    email: string
    push: string
    /** « {{category}}, par e-mail », « {{category}}, sur le téléphone ». */
    emailLabel: string
    pushLabel: string
    /** « {{channel}}, toujours active » */
    lockedLabel: string
    foot: string
    failed: string
  }
  save: (
    category: Category,
    channel: 'email' | 'push',
    enabled: boolean,
  ) => Promise<
    { ok: true; categories: { category: string; email: boolean; push: boolean }[] } | { ok: false }
  >
  locale: Locale
}) {
  const caption = useId()
  const [rows, setRows] = useState(initial)
  const [failed, setFailed] = useState(false)
  const [pending, setPending] = useState(false)
  const change = async (category: Category, channel: 'email' | 'push', enabled: boolean) => {
    setRows((now) => now.map((r) => (r.category === category ? { ...r, [channel]: enabled } : r)))
    setPending(true)
    setFailed(false)
    const answer = await save(category, channel, enabled).catch(() => ({ ok: false }) as const)
    setPending(false)
    if (answer.ok) {
      setRows((now) =>
        now.map((r) => {
          const saved = answer.categories.find((c) => c.category === r.category)
          return saved ? { ...r, email: saved.email, push: saved.push } : r
        }),
      )
      return
    }
    setRows((now) => now.map((r) => (r.category === category ? { ...r, [channel]: !enabled } : r)))
    setFailed(true)
  }
  const label = (row: NotificationRow, channel: 'email' | 'push') => {
    const name = (channel === 'email' ? texts.emailLabel : texts.pushLabel).replace(
      '{{category}}',
      row.name,
    )
    return row.locked ? texts.lockedLabel.replace('{{channel}}', name) : name
  }
  const box = (row: NotificationRow, channel: 'email' | 'push', visible?: string) => (
    <Check
      label={visible ?? <span className="iv-sr">{label(row, channel)}</span>}
      aria-label={visible ? label(row, channel) : undefined}
      checked={row[channel]}
      disabled={row.locked || pending}
      onChange={(event) => change(row.category, channel, event.currentTarget.checked)}
    />
  )
  return (
    <section className="inv-stack inv-gap12" aria-labelledby="h-notif">
      <h2 className="iv-t-title-3" id="h-notif">
        {texts.title}
      </h2>
      <p className="iv-t-subhead inv-flush">{texts.lead}</p>
      {notice}
      {failed && (
        <StatusBanner tone="error" wide locale={locale}>
          {texts.failed}
        </StatusBanner>
      )}
      <div className="inv-wide-only">
        {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus */}
        <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby={caption}>
          <table className="iv-datatable">
            <caption id={caption} className="iv-sr">
              {texts.caption}
            </caption>
            <thead>
              <tr>
                <th scope="col">{texts.category}</th>
                <th scope="col">{texts.email}</th>
                <th scope="col">{texts.push}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.category}>
                  <td>
                    {row.name}
                    <small className="inv-wrap">{row.body}</small>
                  </td>
                  <td>{box(row, 'email')}</td>
                  <td>{box(row, 'push')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <ul className="iv-box inv-notif-list inv-narrow-only" aria-label={texts.caption}>
        {rows.map((row) => (
          <li key={row.category}>
            <span className="iv-t-headline">{row.name}</span>
            <span className="iv-t-footnote iv-muted">{row.body}</span>
            <span className="inv-notif-list__boxes">
              {box(row, 'email', texts.email)}
              {box(row, 'push', texts.push)}
            </span>
          </li>
        ))}
      </ul>
      <p className="iv-t-footnote iv-muted inv-flush">{texts.foot}</p>
    </section>
  )
}

type Appearance = 'light' | 'dark' | 'auto'

/** The side column: « Langue », « Apparence », « Portefeuille ». */
export function Settings({
  initial,
  texts,
  save,
  locale,
}: {
  initial: { locale: Locale; appearance: Appearance; detailedPortfolio: boolean }
  texts: {
    language: string
    french: string
    english: string
    appearance: string
    light: string
    dark: string
    auto: string
    appearanceHelp: string
    portfolio: string
    detailed: string
    portfolioHelp: string
    failed: string
  }
  save: (
    setting: { locale: Locale } | { appearance: Appearance } | { detailedPortfolio: boolean },
  ) => Promise<{ ok: boolean }>
  locale: Locale
}) {
  const router = useRouter()
  const help = useId()
  const [now, setNow] = useState(initial)
  const [failed, setFailed] = useState<'language' | 'appearance' | 'portfolio'>()
  const [pending, setPending] = useState(false)
  const change = async <K extends keyof typeof initial>(
    key: K,
    value: (typeof initial)[K],
    box: 'language' | 'appearance' | 'portfolio',
  ) => {
    const before = now[key]
    if (before === value) return
    setNow((n) => ({ ...n, [key]: value }))
    setPending(true)
    setFailed(undefined)
    const answer = await save({ [key]: value } as unknown as Parameters<typeof save>[0]).catch(
      () => ({
        ok: false,
      }),
    )
    setPending(false)
    if (!answer.ok) {
      setNow((n) => ({ ...n, [key]: before }))
      setFailed(box)
      return
    }
    // The page in its new language or theme: the shell and every text are the server's.
    if (key !== 'detailedPortfolio') router.refresh()
  }
  const refused = (box: 'language' | 'appearance' | 'portfolio') =>
    failed === box && (
      <StatusBanner tone="error" wide locale={locale}>
        {texts.failed}
      </StatusBanner>
    )
  return (
    <div className="inv-stack inv-gap24">
      <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-language">
        <h2 className="iv-t-headline" id="h-language">
          {texts.language}
        </h2>
        <SegmentedControl
          label={texts.language}
          options={[
            { value: 'fr' as const, label: texts.french },
            { value: 'en' as const, label: texts.english },
          ]}
          value={now.locale}
          disabled={pending}
          onChange={(value) => change('locale', value, 'language')}
        />
        {refused('language')}
      </section>
      <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-appearance">
        <h2 className="iv-t-headline" id="h-appearance">
          {texts.appearance}
        </h2>
        <SegmentedControl
          label={texts.appearance}
          options={[
            { value: 'light' as const, label: texts.light },
            { value: 'dark' as const, label: texts.dark },
            { value: 'auto' as const, label: texts.auto },
          ]}
          value={now.appearance}
          disabled={pending}
          onChange={(value) => change('appearance', value, 'appearance')}
        />
        <p className="iv-t-footnote iv-muted inv-flush">{texts.appearanceHelp}</p>
        {refused('appearance')}
      </section>
      <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-portfolio">
        <h2 className="iv-t-headline" id="h-portfolio">
          {texts.portfolio}
        </h2>
        <div className="inv-stack inv-gap8">
          <Switch
            label={texts.detailed}
            className="inv-switch-wide"
            checked={now.detailedPortfolio}
            disabled={pending}
            aria-describedby={help}
            onChange={(event) =>
              change('detailedPortfolio', event.currentTarget.checked, 'portfolio')
            }
          />
          <p className="iv-t-footnote iv-muted inv-flush" id={help}>
            {texts.portfolioHelp}
          </p>
        </div>
        {refused('portfolio')}
      </section>
    </div>
  )
}
