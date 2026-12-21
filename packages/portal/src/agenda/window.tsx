'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import {
  Button,
  ButtonLink,
  Dialog,
  fill,
  Icon,
  IconButton,
  KeyValue,
  List,
  ListItem,
  StatusBanner,
  Toast,
  Toasts,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import {
  type AnchorHTMLAttributes,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { encode } from 'uqr'
import { PageHead } from '../shell'
import './agenda.css'
import {
  appleDevice,
  codeOf,
  type Device,
  type FeedAudience,
  googleOf,
  httpsOf,
  outlookOf,
  phoneDevice,
  webcalOf,
} from './addresses'

/**
 * « Ajouter à mon agenda » (#101, lot 7 #439 step 1c): the button and its window, for INV-27
 * (D1 v236 `CalendrierAgenda` and its states, at 390 px `MCalendrierAgenda*`) and PAR-27 (D2 v153
 * `PAR-27-etats` 7 to 10). One click subscribes the device's calendar (`webcal://` for Apple's,
 * Outlook on the web elsewhere); Google Agenda and Outlook open their own page; « Copier le lien »
 * gives the address; on a computer, a QR code subscribes the phone. The feed is made at the first
 * opening (`core`'s `POST …/calendar/feed`), and shown again at each.
 */

export type AgendaPreview = {
  entries: { date: string; title: string; detail: string }[]
  more: string[]
}
export type AgendaLinkState = 'waiting' | 'used' | 'expired' | 'replaced'
export type AgendaActions = {
  open: () => Promise<{ token: string } | null>
  preview: (locale: Locale) => Promise<AgendaPreview | null>
  renew: () => Promise<{ token: string } | null>
  link: () => Promise<{ id: string; token: string; expiresAt: string } | null>
  linkState: (id: string) => Promise<AgendaLinkState | null>
}

/** How often the QR code's state is asked, while it is shown. */
const POLL_MS = 3_000

// « Confirmez l'abonnement dans votre agenda » (D1 `CalendrierAgendaFait`): above the page's
// filters, apart from the window, which closes as the calendar opens.
let sent = false
const listeners = new Set<() => void>()
function setSent(value: boolean) {
  sent = value
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const useSent = () =>
  useSyncExternalStore(
    subscribe,
    () => sent,
    () => false,
  )

/**
 * The banner the page shows once a calendar was opened from the window: D1 `CalendrierAgendaFait`
 * (v246 `EcheanceAgendaFait` on INV-25), D2 v162 `PAR-27-agenda-etats` 6, a success there. Closed,
 * or the page left, it does not come back.
 */
export function AgendaSent({ audience, locale }: { audience: FeedAudience; locale: Locale }) {
  const shown = useSent()
  // The page left, the banner is forgotten. The check waits a turn: a remount of this same
  // banner (React's development double mount) keeps it.
  const alive = useRef(false)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      setTimeout(() => {
        if (!alive.current) setSent(false)
      }, 0)
    }
  }, [])
  if (!shown) return null
  return (
    <StatusBanner
      wide
      tone={audience === 'partner' ? 'success' : 'info'}
      title={t(audience === 'partner' ? 'agenda.sent.title.partner' : 'agenda.sent.title', locale)}
      onDismiss={() => setSent(false)}
      locale={locale}
    >
      {t(`agenda.sent.text.${audience}` as MessageKey, locale)}
    </StatusBanner>
  )
}

type View = 'main' | 'link' | 'qr'
type OutProps = AnchorHTMLAttributes<HTMLAnchorElement>

/** What a calendar's link does once followed: the window closes, the page says what follows. */
const Opened = createContext<() => void>(() => {})

/** A calendar's own page or app: in a new tab for a web calendar, so the space stays. */
function Out({ href, children, onClick, ...rest }: OutProps) {
  const opened = useContext(Opened)
  return (
    <a
      {...rest}
      href={href}
      {...(href?.startsWith('https:') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      onClick={href ? opened : undefined}
    >
      {children}
    </a>
  )
}

const dayOf = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`))

/** A QR code drawn as one path, in the kit's `.iv-qr` frame (D0: `currentColor`, crisp edges). */
function QrCode({ value, label }: { value: string; label: string }) {
  const { data, size } = encode(value, { ecc: 'M', border: 0 })
  let path = ''
  data.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`
    })
  })
  return (
    <span className="iv-qr iv-qr--lg" role="img" aria-label={label}>
      <svg
        aria-hidden="true"
        focusable="false"
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${size} ${size}`}
      >
        <path d={path} />
      </svg>
    </span>
  )
}

export function AgendaWindow({
  audience,
  base,
  device,
  group = false,
  actions,
  block = false,
  size,
  page,
  inline,
  locale,
}: {
  audience: FeedAudience
  /** The portal's configured address, never the request's host. */
  base: string
  device: Device
  /** An LP team's calendar (D1 `CalendrierAgendaInstit`): every entity it follows. */
  group?: boolean
  actions: AgendaActions
  /** The page's button at its full width (D1 `MCalendrier`). */
  block?: boolean
  /** In a payment card's actions (D1 `Echeance`, `EcheanceAppel`): the kit's small button. */
  size?: 'sm'
  /**
   * On a phone, the window is a page of its own (D1 `MCalendrierAgenda*`): the button leads to
   * this address, which renders `AgendaPage`.
   */
  page?: string
  /** Rendered as that page, its back link to `back`: see `AgendaPage`. */
  inline?: { back: string; backLabel: string }
  locale: Locale
}) {
  const say = (key: string, values?: Record<string, string | number>) =>
    values ? fill(t(key as MessageKey, locale), values) : t(key as MessageKey, locale)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View>('main')
  const [token, setToken] = useState<string | null>(null)
  const [preview, setPreview] = useState<AgendaPreview | null>(null)
  const [failed, setFailed] = useState(false)
  const [renewing, setRenewing] = useState(false)
  const [renewBusy, setRenewBusy] = useState(false)
  const [renewed, setRenewed] = useState(false)
  const [copied, setCopied] = useState(false)
  /** The browser refused the clipboard: the link's view says so, its address selected. */
  const [copyFailed, setCopyFailed] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const [qr, setQr] = useState<{ id: string; token: string; expiresAt: string } | null>(null)
  /** The QR code's link, once the phone (or an app before it) opened it, or it ran out. */
  const [qrEnd, setQrEnd] = useState<'used' | 'expired' | null>(null)
  /** The last link asked for: an answer to an earlier one is dropped, and none is asked twice. */
  const linkCall = useRef(0)
  const linking = useRef(false)
  const field = useId()
  const router = useRouter()
  const apple = appleDevice(device)
  const phone = phoneDevice(device)
  // A computer shows the phone a code; a phone, or a device the window cannot name (D1 v246
  // `CalendrierAgendaEtats` 3), does not.
  const qrOffered = !phone && device !== 'other'

  const start = () => {
    // A new attempt: the page no longer says the last one was sent.
    setSent(false)
    setOpen(true)
    setView('main')
    setRenewed(false)
    setCopyFailed(false)
    prepare()
    // The QR code's link is made as the window opens, and replaced at each opening (PRD INV-27,
    // the owner's decisions of 29 November and 1 December): a device that shows no code makes none.
    if (qrOffered) makeLink()
  }
  const prepare = () => {
    setFailed(false)
    // A call that throws (core out of reach) fails as a refusal does: the window says so.
    actions
      .open()
      .then((made) => {
        if (made) setToken(made.token)
        else setFailed(true)
      })
      .catch(() => setFailed(true))
    // Without its preview, the window still subscribes: the box is left out.
    actions
      .preview(locale)
      .then((p) => setPreview(p))
      .catch(() => setPreview(null))
  }
  // « Réessayer » (D1 v246 `CalendrierAgendaEtats` 1, D2 v162 `PAR-27-agenda-etats` 1): what
  // failed is asked again.
  const retry = () => {
    prepare()
    if (qrOffered && !qr && !linking.current) makeLink()
  }
  const makeLink = () => {
    const call = ++linkCall.current
    linking.current = true
    setQr(null)
    setQrEnd(null)
    actions
      .link()
      .then((made) => {
        if (call !== linkCall.current) return
        if (made) setQr(made)
        else setFailed(true)
      })
      .catch(() => {
        if (call === linkCall.current) setFailed(true)
      })
      .finally(() => {
        if (call === linkCall.current) linking.current = false
      })
  }
  const close = () => {
    setOpen(false)
    setQr(null)
    // A link still being made belongs to the closed window: its answer is dropped.
    linkCall.current++
    linking.current = false
    // The page form goes back to the page it came from (D1 `MCalendrierAgendaLien`, « Terminé »).
    if (inline) router.push(inline.back)
  }
  // The calendar opens in its own app or page: the window closes, the page says what follows
  // (D1 `CalendrierAgendaFait`, `MCalendrierAgendaFait`).
  const opened = () => {
    close()
    setSent(true)
  }
  // The page form opens as it is shown.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, at the page's first render
  useEffect(() => {
    if (inline) start()
  }, [])
  const copy = async () => {
    if (!token) return
    setView('link')
    try {
      await navigator.clipboard.writeText(httpsOf(base, token))
      setCopyFailed(false)
      setCopied(true)
    } catch {
      // The field shows the link, selected, to copy by hand (D1 v246, D2 v162, state 9).
      setCopied(false)
      setCopyFailed(true)
    }
  }
  useEffect(() => {
    if (!open || view !== 'link' || !copyFailed) return
    input.current?.focus()
    input.current?.select()
  }, [open, view, copyFailed])
  // The code made at the opening; asked again only if that call failed.
  const showQr = () => {
    setView('qr')
    if (!qr && !linking.current) makeLink()
  }
  const renew = async () => {
    setRenewBusy(true)
    const made = await actions.renew().catch(() => null)
    setRenewBusy(false)
    setRenewing(false)
    // On the phone's page, the banner that says what happened is at its top: brought into view.
    if (inline) window.scrollTo({ top: 0 })
    if (!made) {
      setFailed(true)
      return
    }
    setToken(made.token)
    setRenewed(true)
    setView('main')
  }

  // While the QR code is shown, `core` is asked whether it was opened: the window then says the
  // code was used, by the phone or by an app before it (#439, the owner's answer of 1 December),
  // or that it ran out. A call that failed is asked again at the next turn.
  useEffect(() => {
    if (!open || view !== 'qr' || !qr || qrEnd) return
    let stopped = false
    const timer = setInterval(async () => {
      // Past its end, the code ran out, whether or not `core` answers.
      if (Date.now() >= Date.parse(qr.expiresAt)) {
        clearInterval(timer)
        setQrEnd('expired')
        return
      }
      const state = await actions.linkState(qr.id).catch(() => null)
      if (stopped) return
      if (state === 'used' || state === 'expired' || state === 'replaced') {
        clearInterval(timer)
        setQrEnd(state === 'used' ? 'used' : 'expired')
      }
    }, POLL_MS)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [open, view, qr, qrEnd, actions])

  const name = say(`feed.name.${audience}`)
  // Not prepared, or a call failed: every way to subscribe waits for « Réessayer ».
  const ready = Boolean(token) && !failed
  const href = (to: (t: string) => string) => (ready && token ? to(token) : undefined)
  const offer = (
    label: string,
    meta: string,
    url: string | undefined,
    icon: 'calendar' | 'camera' = 'calendar',
    onClick?: () => void,
  ) =>
    onClick ? (
      <li key={label}>
        <button
          type="button"
          className={ready ? 'iv-listitem' : 'iv-listitem is-disabled'}
          aria-disabled={!ready || undefined}
          onClick={ready ? onClick : undefined}
        >
          <span className="iv-listitem__lead">
            <Icon name={icon} />
          </span>
          <span className="iv-listitem__text">
            <span className="iv-listitem__title">{label}</span>
            <span className="iv-listitem__meta">{meta}</span>
          </span>
          <span className="iv-listitem__trail">
            <Icon name="chevron-right" />
          </span>
        </button>
      </li>
    ) : (
      <ListItem
        key={label}
        title={label}
        meta={meta}
        icon={icon}
        href={url}
        linkAs={Out}
        disabled={!ready}
      />
    )
  const appleOffer = () =>
    offer(
      say('agenda.apple'),
      say(`agenda.apple.meta.${audience}`),
      href((x) => webcalOf(base, x)),
    )
  const googleOffer = () =>
    phone
      ? offer(say('agenda.google'), say('agenda.google.meta.phone'), undefined, 'calendar', copy)
      : offer(
          say('agenda.google'),
          say('agenda.google.meta'),
          href((x) => googleOf(base, x)),
        )
  const outlookOffer = () =>
    offer(
      say('agenda.outlook'),
      say('agenda.outlook.meta'),
      href((x) => outlookOf(base, x, name)),
    )
  const phoneOffer = () =>
    qrOffered
      ? offer(say('agenda.phone'), say('agenda.phone.meta'), undefined, 'camera', showQr)
      : null
  // D1 `CalendrierAgenda` (a Mac): Google, Outlook, the phone; `CalendrierAgendaInstit` (a PC):
  // Apple, Google, the phone; D2 `PAR-27-etats` 7 (a PC): Google, Apple, the phone.
  const others = apple
    ? [googleOffer(), outlookOffer(), phoneOffer()]
    : audience === 'partner'
      ? [googleOffer(), appleOffer(), phoneOffer()]
      : [appleOffer(), googleOffer(), phoneOffer()]

  const recommended = apple
    ? say(`agenda.recommended.${device}`)
    : say(device === 'pc' ? 'agenda.recommended.pc' : 'agenda.recommended.other')
  const primary = apple
    ? { label: say('agenda.add.apple'), url: href((x) => webcalOf(base, x)) }
    : { label: say('agenda.add.outlook'), url: href((x) => outlookOf(base, x, name)) }

  const previewItems: { label: ReactNode; value: ReactNode; key: string }[] = (
    preview?.entries ?? []
  ).map((e, i) => ({
    key: `${e.date}-${i}`,
    label: dayOf(e.date, locale),
    value:
      audience === 'partner' && e.detail ? (
        <>
          {e.title}
          <br />
          <span className="iv-t-footnote iv-muted">
            {say('agenda.preview.description', {
              text: e.detail.split('\n').join(say('agenda.preview.join')),
            })}
          </span>
        </>
      ) : (
        e.title
      ),
  }))
  // D2 `PAR-27-etats` 7: how a day of several funds reads, beside the firm's coming entries.
  if (audience === 'partner' && previewItems.length > 0)
    previewItems.push({
      key: 'funds',
      label: say('agenda.preview.funds'),
      value: (
        <>
          {say('agenda.preview.funds.title')}
          <br />
          <span className="iv-t-footnote iv-muted">{say('agenda.preview.funds.description')}</span>
        </>
      ),
    })
  else if (preview && preview.more.length > 0)
    previewItems.push({
      key: 'more',
      label: say('agenda.preview.more'),
      value: say('agenda.preview.kinds', {
        kinds: preview.more
          .map((k) =>
            // A firm's debits are its clients' (D2 v207), not « votre souscription ».
            say(audience === 'partner' && k === 'debit' ? 'feed.client.debit' : `feed.kind.${k}`),
          )
          .join(', '),
      }),
    })

  const note = (
    <p className="iv-note">
      <Icon name="lock" />
      <span>{say(`agenda.note.${audience}`)}</span>
    </p>
  )
  const renewLink = (
    <button type="button" className="iv-link" onClick={() => setRenewing(true)} disabled={!ready}>
      {say('agenda.renew')}
    </button>
  )
  const error = failed && (
    <StatusBanner
      tone="error"
      wide
      title={say('agenda.failed.title')}
      locale={locale}
      actions={
        <Button variant="secondary" size="sm" icon="refresh" onClick={retry}>
          {say('agenda.retry')}
        </Button>
      }
    >
      {say('agenda.failed')}
    </StatusBanner>
  )
  const closeButton = (
    <Button variant="secondary" onClick={close}>
      {say('ui.close')}
    </Button>
  )

  let title: string = say(`agenda.title.${audience}`)
  let body: ReactNode
  let footer: ReactNode
  let narrow = false
  if (view === 'link') {
    // D2 v162 `PAR-27-agenda-etats` 9: the copy refused, the view and its field are named
    // otherwise, the address has no copy button, the padlock's note holds « Régénérer le lien »,
    // and « Fermer » ends it. D1 v246 keeps its own view.
    const manual = audience === 'partner' && copyFailed
    if (audience === 'partner') {
      title = say(manual ? 'agenda.link.title.partner.manual' : 'agenda.link.title.partner')
      narrow = true
    }
    body = (
      <>
        {error}
        {copyFailed && (
          <StatusBanner tone="warning" wide title={say('agenda.copy.failed.title')} locale={locale}>
            {say('agenda.copy.failed.text')}
          </StatusBanner>
        )}
        {audience === 'investor' && <p className="iv-t-subhead">{say('agenda.link.lede')}</p>}
        <div className="iv-field">
          <label className="iv-field__label" htmlFor={field}>
            {say(manual ? 'agenda.link.label.partner.manual' : 'agenda.link.label')}
          </label>
          <div className="iv-input">
            <input
              ref={input}
              id={field}
              type="text"
              readOnly
              value={token ? httpsOf(base, token) : ''}
            />
            {!manual && <IconButton icon="copy" label={say('agenda.copy')} onClick={copy} />}
          </div>
          <p className="iv-field__help">
            {say(
              manual
                ? 'agenda.link.help.partner.manual'
                : phone && copied
                  ? 'agenda.link.help.phone'
                  : 'agenda.link.help',
            )}
          </p>
        </div>
        {manual ? (
          <p className="iv-note">
            <Icon name="lock" />
            <span>
              {say('agenda.personal')} {renewLink}
            </span>
          </p>
        ) : (
          note
        )}
        {inline && (
          <div className="iv-agenda__actions">
            <Button variant="primary" block onClick={close}>
              {say('agenda.done')}
            </Button>
            <Button variant="secondary" block onClick={() => setView('main')}>
              {say('agenda.link.other')}
            </Button>
          </div>
        )}
        {!manual && (
          <p className="iv-t-footnote iv-muted">
            {say('agenda.personal')} {renewLink}
          </p>
        )}
      </>
    )
    footer = manual ? (
      closeButton
    ) : (
      <>
        <Button variant="secondary" onClick={() => setView('main')}>
          {say(audience === 'partner' ? 'agenda.back' : 'agenda.link.other')}
        </Button>
        <Button variant="primary" onClick={close}>
          {say('agenda.done')}
        </Button>
      </>
    )
  } else if (view === 'qr') {
    if (audience === 'partner') {
      title = say('agenda.phone')
      narrow = true
    }
    const ended = qrEnd && (
      <StatusBanner
        wide
        tone={qrEnd === 'used' ? (audience === 'partner' ? 'success' : 'info') : 'warning'}
        title={say(`agenda.qr.${qrEnd}.title`)}
        locale={locale}
      >
        {say(`agenda.qr.${qrEnd}.text`)}
      </StatusBanner>
    )
    const again = (variant: 'primary' | 'secondary') => (
      <Button variant={variant} onClick={makeLink}>
        {say('agenda.qr.again')}
      </Button>
    )
    if (audience === 'partner' && qrEnd) {
      // D2 v162 `PAR-27-agenda-etats` 7 and 8: the banner, a new code, and « Fermer ».
      body = (
        <>
          {error}
          {ended}
          <div>{again('secondary')}</div>
        </>
      )
      footer = closeButton
    } else {
      body = (
        <>
          {error}
          <p className="iv-t-subhead">{say('agenda.qr.lede')}</p>
          {ended}
          {/* Opened or run out, the code and its note give way to the banner (D1 v246, 7 and 8). */}
          {!qrEnd && (
            <>
              <div className="iv-agenda__qr" aria-busy={!qr || undefined}>
                {qr ? (
                  <QrCode value={codeOf(base, qr.token)} label={say('agenda.qr.label')} />
                ) : (
                  <span className="iv-qr iv-qr--lg" aria-hidden="true" />
                )}
              </div>
              <p className="iv-note">
                <Icon name="lock" />
                <span>{say('agenda.qr.note')}</span>
              </p>
            </>
          )}
          <p className="iv-t-footnote iv-muted">{say('agenda.qr.android')}</p>
          {audience === 'investor' && (
            <StatusBanner wide icon="smartphone" title={say('agenda.qr.app.title')} locale={locale}>
              {say('agenda.qr.app.text')}
            </StatusBanner>
          )}
        </>
      )
      footer = (
        <>
          <Button variant="secondary" onClick={() => setView('main')}>
            {say('agenda.back')}
          </Button>
          {/* Secondary once used, the main action once run out (D1 v246 `CalendrierAgendaEtats`). */}
          {qrEnd && again(qrEnd === 'used' ? 'secondary' : 'primary')}
        </>
      )
    }
  } else {
    body = (
      <>
        {error}
        {renewed && (
          <StatusBanner tone="success" wide title={say('agenda.renewed.title')} locale={locale}>
            {say('agenda.renewed.text')}
          </StatusBanner>
        )}
        <p className="iv-t-subhead">{say(`agenda.lede.${audience}`)}</p>
        {group && <p className="iv-t-subhead">{say('agenda.lede.group')}</p>}
        <section className="iv-agenda__part" aria-labelledby={`${field}-p`}>
          <h3 className="iv-t-subhead iv-agenda__h" id={`${field}-p`}>
            {recommended}
          </h3>
          <ButtonLink
            as={Out}
            variant="primary"
            block
            icon="calendar"
            href={primary.url}
            aria-disabled={!ready || undefined}
          >
            {primary.label}
          </ButtonLink>
        </section>
        <section className="iv-agenda__part" aria-labelledby={`${field}-c`}>
          <h3 className="iv-t-subhead iv-agenda__h" id={`${field}-c`}>
            {say('agenda.others')}
          </h3>
          <List>{others}</List>
        </section>
        {previewItems.length > 0 && (
          <section className="iv-box iv-agenda__preview" aria-labelledby={`${field}-l`}>
            <h3 className="iv-t-subhead iv-agenda__h" id={`${field}-l`}>
              {say('agenda.preview')}
            </h3>
            <KeyValue stacked items={previewItems} />
          </section>
        )}
        {note}
        <p className="iv-t-footnote iv-muted">
          {say('agenda.other')}{' '}
          <button type="button" className="iv-link" onClick={copy} disabled={!ready}>
            {say('agenda.copy')}
          </button>
          {say('agenda.personal.after')} {renewLink}
        </p>
      </>
    )
    footer = closeButton
  }

  const renewDialog = (
    <Dialog
      open={renewing}
      onClose={() => setRenewing(false)}
      title={say('agenda.renew.title')}
      phoneSheet
      role="alertdialog"
      actions={
        <>
          <Button variant="secondary" onClick={() => setRenewing(false)}>
            {say('agenda.cancel')}
          </Button>
          <Button variant="primary" busy={renewBusy} onClick={renew}>
            {say('agenda.renew')}
          </Button>
        </>
      }
      locale={locale}
    >
      <p>{say(`agenda.renew.text.${audience}`)}</p>
    </Dialog>
  )

  // D1 `MCalendrierAgenda`, `-Lien`, `-Nouveau`, `-Regenerer`: a page under the shell's bar, its
  // title in the body; the question to renew stays a sheet over it.
  if (inline)
    return (
      <Opened.Provider value={opened}>
        <PageHead
          title={say('agenda.open')}
          back={{ href: inline.back, label: inline.backLabel, close: true }}
        />
        <div className="iv-agenda__page">
          <h2 className="iv-t-title-3">{title}</h2>
          {body}
        </div>
        {renewDialog}
      </Opened.Provider>
    )

  return (
    <Opened.Provider value={opened}>
      {phone && page ? (
        <ButtonLink
          as={NextLink}
          variant="secondary"
          icon="calendar"
          block={block}
          size={size}
          href={page}
          onClick={() => setSent(false)}
        >
          {say('agenda.open')}
        </ButtonLink>
      ) : (
        <Button variant="secondary" icon="calendar" block={block} size={size} onClick={start}>
          {say('agenda.open')}
        </Button>
      )}
      {/* D1 `CalendrierAgendaRegenerer`, D2 `PAR-27-etats` 10: the question takes the window's place. */}
      <Dialog
        open={open && !renewing}
        onClose={close}
        title={title}
        wide={!narrow}
        stack={!narrow}
        phoneSheet={narrow}
        actions={footer}
        locale={locale}
      >
        {body}
      </Dialog>
      {renewDialog}
      {copied && view === 'link' && !phone && (
        <Toasts>
          <Toast icon="check-circle" onClose={() => setCopied(false)} locale={locale}>
            {say('agenda.link.copied')}
          </Toast>
        </Toasts>
      )}
    </Opened.Provider>
  )
}

/**
 * « Ajouter à mon agenda » as a page, on a phone (D1 v236 `MCalendrierAgenda*`): the window's
 * content under the shell's bar, opened as it is shown. Its address is the window's `page`.
 */
export function AgendaPage(
  props: Omit<Parameters<typeof AgendaWindow>[0], 'page' | 'inline' | 'block' | 'size'> & {
    back: string
    backLabel: string
  },
) {
  const { back, backLabel, ...rest } = props
  return <AgendaWindow {...rest} inline={{ back, backLabel }} />
}
