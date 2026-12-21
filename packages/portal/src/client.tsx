'use client'

import { type Locale, t } from '@1vest/i18n'
import {
  type AccountEntry,
  AccountMenu,
  Button,
  CreditedFooter,
  DemoBanner,
  Dialog,
  type EntrySpace,
  GuideLine,
  OtpField,
  type PanelNotification,
  PeopleBySpace,
  Select,
  SidePanel,
  tx,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { Audience } from './core'
import {
  type GuideLinks,
  JourneysPanelAlone,
  MailboxButton,
  openJourneys,
  useGuideBanner,
} from './guide/client'
import { type GuidePlay, JourneyGuide } from './guide/journey'
import { ResetNotice } from './guide/reset'
import { LegalDocument } from './legal'
import { FOOTER_HREFS } from './nav'

export { PageCrumb, PageTitle, PageTitleTip } from './title'

/** The people of the three spaces (D0 v138), each space's `/auth/profil`, the portal one is in. */
export type PeoplePick = {
  spaces: EntrySpace[]
  actions: Record<Audience, string>
  audience: Audience
}

/** « Changer de profil » from the account menu opens the banner's dialog: one dialog per page. */
const SWITCH_EVENT = 'ez:switch-profile'
export const openProfileSwitch = () => window.dispatchEvent(new Event(SWITCH_EVENT))

/**
 * The demo profiles (D0 v138, PeopleBySpace): the same people in the three portals and on their
 * sign-in pages, a tab per space, this portal's active. A pick posts the person to their portal's
 * `/auth/profil`, which opens the space without a code (owner's choice, 29 November 2026), from
 * any of the three.
 */
export function PeoplePicker({
  picker,
  current,
  locale,
}: {
  picker: PeoplePick
  current?: string
  locale: Locale
}) {
  const form = useRef<HTMLFormElement>(null)
  const [picked, setPicked] = useState<{ id: string; action: string } | null>(null)
  useEffect(() => {
    if (picked) form.current?.requestSubmit()
  }, [picked])
  return (
    <>
      <PeopleBySpace
        spaces={picker.spaces}
        open={picker.audience}
        current={current}
        onPick={(person, space) => setPicked({ id: person.id, action: picker.actions[space.id] })}
        locale={locale}
      />
      <form ref={form} method="post" action={picked?.action} hidden>
        <input type="hidden" name="profile" value={picked?.id ?? ''} />
      </form>
    </>
  )
}

/** The sign-in pages' line to the journeys (D0 v138): « Choisir un parcours » opens the panel. */
export function SignInGuideLine({ count, locale }: { count: number; locale: Locale }) {
  return <GuideLine count={count} onChoose={openJourneys} locale={locale} />
}

/** INV-02's code: the boxes post the code under `code`, the button sends the form. */
/** The session storage key of the code last typed on INV-02, for its « Code incorrect » state. */
const TRIED_CODE = 'iv-code-tried'
/** The digits of a sign-in code (`core`'s `newCode`). */
const CODE_LENGTH = 6
/** How long the page says « Vérification du code… » before it lets the code be sent again. */
const CHECKING_SECONDS = 10

export function CodeField({
  error,
  help,
  locale,
}: {
  error?: string
  help: ReactNode
  locale: Locale
}) {
  const [code, setCode] = useState('')
  const [checking, setChecking] = useState(false)
  // Where the form is, and whether the last digit was typed or pasted (not restored, below).
  const anchor = useRef<HTMLSpanElement>(null)
  const complete = useRef(false)
  // INV-02 keeps a wrong code in its boxes under « Code incorrect ». The page is drawn again after
  // the POST, so the digits wait in this tab's session storage, never in the address or a cookie;
  // any other visit of the page forgets them.
  useEffect(() => {
    try {
      const tried = sessionStorage.getItem(TRIED_CODE)
      sessionStorage.removeItem(TRIED_CODE)
      if (error && tried && /^\d{1,6}$/.test(tried)) setCode(tried)
    } catch {
      // No storage (a private window that refuses it): the boxes start empty.
    }
  }, [error])
  // The last digit sends the code (D0 `OtpField`: « complet, validation automatique »). It waits
  // for the field to hold the digit, so the form posts the whole code; « Continuer » stays for a
  // browser without scripts and a keyboard that prefers it. Once per code: the page is drawn
  // again after a refusal, and the same code typed again is not sent twice.
  useEffect(() => {
    if (!complete.current || code.length !== CODE_LENGTH) return
    complete.current = false
    setChecking(true)
    anchor.current?.closest('form')?.requestSubmit()
  }, [code])
  // A post that never comes back (offline, cancelled), or a page shown again from the browser's
  // back-forward cache, must not leave the button busy with the boxes full: the person can send
  // the code again.
  useEffect(() => {
    if (!checking) return
    const again = window.setTimeout(() => setChecking(false), CHECKING_SECONDS * 1000)
    const shown = (event: PageTransitionEvent) => event.persisted && setChecking(false)
    window.addEventListener('pageshow', shown)
    return () => {
      window.clearTimeout(again)
      window.removeEventListener('pageshow', shown)
    }
  }, [checking])
  return (
    <>
      <span ref={anchor} hidden />
      <OtpField
        label={t('portal.code.field', locale)}
        name="code"
        value={code}
        length={CODE_LENGTH}
        onComplete={() => {
          if (!checking) complete.current = true
        }}
        onChange={(next) => {
          setCode(next)
          try {
            sessionStorage.setItem(TRIED_CODE, next)
          } catch {
            // As above.
          }
        }}
        help={help}
        error={error}
        locale={locale}
      />
      <Button variant="primary" block type="submit" busy={checking}>
        {t('portal.signin.continue', locale)}
      </Button>
      <span className="iv-sr" role="status">
        {checking ? t('portal.code.checking', locale) : ''}
      </span>
    </>
  )
}

/**
 * The e-mail's link: the page posts its token, never a GET that a mail scanner may follow (lot 0
 * STATE, « Open »). The token leaves the address bar at once; the button stays for a browser
 * without scripts.
 */
export function LinkForm({ token, locale }: { token: string; locale: Locale }) {
  // The token leaves the address bar at once. The form waits for the visitor's click: a mail
  // scanner that runs the page does not use the link up, and a link sent by someone else does
  // not sign the visitor into that person's account unasked.
  useEffect(() => {
    window.history.replaceState(null, '', window.location.pathname)
  }, [])
  return (
    <form method="post" action="/auth/session">
      <input type="hidden" name="token" value={token} />
      <Button variant="primary" block type="submit">
        {t('portal.link.continue', locale)}
      </Button>
    </form>
  )
}

/**
 * INV-01's language selector, the narrow Select of the top bar (D0 v98): the choice is kept in a
 * cookie and the page drawn again.
 */
export function LanguageSelect({ locale, back }: { locale: Locale; back: string }) {
  const form = useRef<HTMLFormElement>(null)
  return (
    <form ref={form} method="post" action="/auth/langue" className="iv-portal-language">
      <input type="hidden" name="back" value={back} />
      <Select
        label={t('portal.language', locale)}
        hideLabel
        icon="language"
        fit
        name="locale"
        defaultValue={locale}
        options={[
          // Each language in its own (D0 v98): « English » is read as English.
          { value: 'fr', label: t('portal.language.fr', locale), lang: 'fr' },
          { value: 'en', label: t('portal.language.en', locale), lang: 'en' },
        ]}
        onChange={() => form.current?.requestSubmit()}
        locale={locale}
      />
    </form>
  )
}

/** R10's banner with « Parcours guidés »: its menu and the mailbox window it opens. */
function GuidedBanner({
  who,
  onSwitch,
  guide,
  home,
  locale,
}: {
  who?: string
  onSwitch?: () => void
  home?: string
  guide: { links: GuideLinks; others: boolean; video: boolean }
  locale: Locale
}) {
  const { guide: menu, mailbox } = useGuideBanner({ ...guide, locale })
  return (
    <>
      <DemoBanner persona={who} onSwitch={onSwitch} guide={menu} home={home} locale={locale} />
      {mailbox}
    </>
  )
}

/**
 * The demonstration banner (R10) with the current profile and « Changer de profil », which
 * opens the picker (D0 v138): the people by space, « Profil en cours » on the current one,
 * « Suivre un parcours guidé » once journeys are offered, and « Se déconnecter ».
 */
export function DemoBar({
  who,
  current,
  picker,
  guide,
  play,
  home,
  kept,
  locale,
}: {
  /** « Camille Vasseur, investisseuse »; none on a signed-out page. */
  who?: string
  current?: string
  /** The people by space (D0 v138), this portal's first; each posts to its own portal. */
  picker?: PeoplePick
  /**
   * The guided journeys' « Parcours guidés » menu (D0 v120 to v123), once a journey is offered:
   * the home's address and whether the switch « Afficher les dossiers des autres visiteurs » is on.
   */
  guide?: { links: GuideLinks; others: boolean; video: boolean }
  /** The journey this browser plays here (DL-04 to DL-11): the banner's journey row, the guide. */
  play?: { play: GuidePlay; audience: Audience }
  /** The demonstration's home (D0 v149 « Accueil de la démo »); none on the home's own site. */
  home?: string
  /** An account a real person created: a reset's message says its data are kept (D0 v159). */
  kept?: boolean
  locale: Locale
}) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener(SWITCH_EVENT, show)
    return () => window.removeEventListener(SWITCH_EVENT, show)
  }, [])
  return (
    <>
      {/* D0 v159: a reset announced, on every page of the portal. */}
      <ResetNotice kept={kept} locale={locale} />
      {play ? (
        <>
          <JourneyGuide play={play.play} audience={play.audience} locale={locale} />
          <JourneysPanelAlone locale={locale} />
        </>
      ) : guide ? (
        <GuidedBanner
          who={who}
          onSwitch={who ? () => setOpen(true) : undefined}
          guide={guide}
          home={home}
          locale={locale}
        />
      ) : (
        <DemoBanner
          persona={who}
          onSwitch={who ? () => setOpen(true) : undefined}
          home={home}
          locale={locale}
        />
      )}
      {picker && (
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          title={t('portal.profiles.dialog', locale)}
          wide
          stack
          profiles
          className="iv-entry-dialog"
          actions={
            <div className="iv-entry-dialog__actions">
              {guide && (
                <button
                  type="button"
                  className="iv-link iv-portal-linkbutton"
                  onClick={() => {
                    setOpen(false)
                    openJourneys()
                  }}
                >
                  {t('portal.entry.dialog.guide', locale)}
                </button>
              )}
              <form method="post" action="/auth/deconnexion">
                <Button variant="secondary" type="submit" icon="logout">
                  {t('portal.account.signout', locale)}
                </Button>
              </form>
            </div>
          }
          locale={locale}
        >
          <div className="iv-entry">
            <p className="iv-entry-sec__lead">{t('portal.entry.dialog.lead', locale)}</p>
            <PeoplePicker picker={picker} current={current} locale={locale} />
          </div>
        </Dialog>
      )}
    </>
  )
}

/**
 * The bell and the account (AccountMenu, D0 v85): the account menu of D1, D2 and D3 (Profil,
 * Sécurité et préférences, Changer de profil, Se déconnecter) and the notifications panel.
 * « Tout marquer comme lu » marks the panel's notifications read in `core`, then the page is
 * read again; the menu's counts do not move with it.
 */
export function AccountArea({
  name,
  place,
  notifications,
  unread,
  entries: kind,
  allHref,
  mailbox,
  locale,
}: {
  name: string
  place: string
  /** Journeys are offered: the demonstration mailbox at hand, before the bell (D0 v164). */
  mailbox?: boolean
  /** The panel's foot to the notifications page (D3 v238: the back office's). */
  allHref?: string
  /** Without it, no bell (#688, D1 v263 `GroupeSansEntite`, v284 `BienvenueInstit`). */
  notifications?: PanelNotification[]
  /** `core`'s count of the unread notifications (#132), beyond the twenty the panel shows. */
  unread?: number
  /** `demo-only`: « Changer de profil » and « Se déconnecter » alone (#688). */
  entries?: 'demo-only'
  locale: Locale
}) {
  const router = useRouter()
  const signOut = useRef<HTMLFormElement>(null)
  const own: AccountEntry[] = [
    { label: t('portal.account.profile', locale), icon: 'person', href: '/profil' },
    { label: t('portal.account.security', locale), icon: 'shield-check', href: '/profil/securite' },
    'separator',
  ]
  const entries: AccountEntry[] = [
    ...(kind === 'demo-only' ? [] : own),
    {
      label: t('portal.account.switch', locale),
      icon: 'swap',
      href: '#',
      hint: t('portal.account.demo', locale),
      onSelect: openProfileSwitch,
    },
    'separator',
    {
      label: t('portal.account.signout', locale),
      icon: 'logout',
      href: '#',
      onSelect: () => signOut.current?.requestSubmit(),
    },
  ]
  return (
    <>
      {mailbox && <MailboxButton locale={locale} />}
      <AccountMenu
        name={name}
        place={place}
        entries={entries}
        {...(notifications
          ? {
              notifications,
              notificationsHref: '/notifications',
              allHref,
              unreadCount: unread,
              onMarkAllRead: async () => {
                const ids = notifications.filter((n) => !n.read).map((n) => n.id)
                await fetch('/auth/notifications', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ ids }),
                })
                router.refresh()
              },
            }
          : {})}
        locale={locale}
      />
      <form ref={signOut} method="post" action="/auth/deconnexion" hidden />
    </>
  )
}

export type FooterPage = keyof typeof FOOTER_HREFS

/** The privacy policy's public address, stable for the stores' forms. */
const PRIVACY_URL = 'https://1vest.app/confidentialite'

/**
 * The footer of every page (D0 v33, D1 INV-51, D3 BO-10 « Pied de page »): a legal link opens its
 * text in a SidePanel over the page, the reader never leaves it; the link keeps its address for a
 * new tab or a page without scripts.
 */
/**
 * The level the « Accessibilité » link states (RGAA's mention), from the last self-assessment:
 * `docs/accessibility/rgaa-4.1-self-assessment.md`. Changed with it, never before.
 */
export const ACCESSIBILITY_LEVEL = 'partial' as const

export function PortalFooter({
  variant,
  firm,
  cookie,
  locale,
}: {
  variant?: 'page' | 'center'
  /** The firm's legal line under R8, in the partner space (PAR-60). */
  firm?: string
  /** The visit cookie's sentence (D0 v123), on the demonstration's home. */
  cookie?: boolean
  locale: Locale
}) {
  const [open, setOpen] = useState<FooterPage>()
  return (
    <>
      <CreditedFooter
        variant={variant}
        firm={firm}
        cookie={cookie}
        accessibility={ACCESSIBILITY_LEVEL}
        hrefs={FOOTER_HREFS}
        linkAs={NextLink}
        onOpen={setOpen}
        locale={locale}
      />
      <LegalSheet page={open} onClose={() => setOpen(undefined)} locale={locale} />
    </>
  )
}

/**
 * A footer page's text in a SidePanel over the page (D0 v33): the footer's, and PAR-80's « Mentions
 * et aide » (#1241, the owner on 15/12: the reader never leaves the page).
 */
export function LegalSheet({
  page,
  onClose,
  locale,
}: {
  page: FooterPage | undefined
  onClose: () => void
  locale: Locale
}) {
  return (
    <SidePanel
      open={page !== undefined}
      onClose={onClose}
      title={page ? tx(`ui.footer.link.${page}`, locale) : ''}
      locale={locale}
    >
      {page && (
        <>
          <LegalDocument page={page} locale={locale} headings="h3" />
          {page === 'privacy' && (
            <p>
              <a className="iv-link" href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">
                {t('legal.privacy.open', locale)}
              </a>
            </p>
          )}
        </>
      )}
    </SidePanel>
  )
}

export { markResetMine, ResetSignIn, readResetMine } from './guide/reset'
export { PageHead } from './shell'
