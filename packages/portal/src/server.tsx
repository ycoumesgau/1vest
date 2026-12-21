import { type Locale, type MessageKey, replacements, t } from '@1vest/i18n'
import {
  BuilderCreditProvider,
  CoBrandHeader,
  EntryHero,
  FieldsNote,
  fill,
  IllustrationSlot,
  Link,
  type NavLink,
  type PanelNotification,
  SignIn,
  SkipLink,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { builderLinks as builderLinksOf } from './app-links'
import {
  AccountArea,
  CodeField,
  DemoBar,
  LanguageSelect,
  LinkForm,
  type PeoplePick,
  PeoplePicker,
  PortalFooter,
  ResetSignIn,
  SignInGuideLine,
} from './client'
import { copilotOf } from './copilot'
import {
  type Audience,
  type CoreNotification,
  type Counts,
  core,
  type DemoProfile,
  homeOrigin,
  type Me,
  portalUrls,
} from './core'
import { VoxtralDictation } from './dictation/provider'
import { type CatalogueJourney, guideApi, RUN_CLIENT } from './guide/api'
import { EntryHomePage, type GuideLinks } from './guide/client'
import { cornerOf } from './guide/corner'
import { entryJourneysOf, entryProgressOf, entrySpacesOf } from './guide/entry'
import type { GuideFollowUp, GuidePlay } from './guide/journey'
import { playerOf } from './guide/player'
import { progressOf } from './guide/progress'
import { guideCatalogue, SeenJourneys, videoAddress } from './guide/server'
import { LegalDocument, type LegalPage } from './legal'
import {
  HEADS,
  INVESTOR_TABS,
  LP_PORTFOLIO,
  menuOf,
  SIGNOUT_HREF,
  SWITCH_HREF,
  titlesOf,
} from './nav'
import { lpSection, portfolioWords } from './redemptions/count-words'

export { portfolioWords }

import { DocumentTitle } from './document-title'
import { examplesSaid } from './guide/example-texts'
import { DICTATION_PATH, PATHS, portalsOf } from './routes'
import { appearance, caller, locale as localeOf, viewer } from './session'
import { PortalShell } from './shell'
import { ReplacedTexts } from './texts-client'
import { PATH_HEADER } from './visitor'

export {
  type AppLinks,
  anyLink,
  appLinks,
  builderLinks,
  type Platform,
  platformOf,
  storeFor,
} from './app-links'
export { isBelow, minimumAppVersion, shellVersion } from './app-version'
export type {
  Audience,
  CallOptions,
  CodeRequest,
  Counts,
  DemoProfile,
  InvitationAnswer,
  Landing,
  Me,
} from './core'
export { callCore, core } from './core'
export { RESET_PATHS, resetRoutes } from './guide/reset-routes'
export { GUIDE_PATHS, guideRoutes } from './guide/routes'
export { journeyRoutes, RUN_PATHS } from './guide/run-routes'
export { legalLead } from './legal'
export { SIGNOUT_HREF, SWITCH_HREF } from './nav'
export { authRoutes, dayOf, INVITATION_ANSWER_COOKIE, PATHS } from './routes'
export {
  APPEARANCE_COOKIE,
  appearance,
  caller,
  callerOf,
  cookieOptions,
  INVITATION_COOKIE,
  LOCALE_COOKIE,
  locale,
  SIGNIN_COOKIE,
  SIGNUP_COOKIE,
  sessionToken,
  viewer,
} from './session'

// A key built from data (a role, a code): the catalogue's own words, or nothing.
const say = (key: string, locale: Locale, values: Record<string, string> = {}) => {
  const text = t(key as MessageKey, locale)
  return text === undefined ? '' : fill(text, values)
}
const gender = (p: Pick<DemoProfile, 'civility'>) => (p.civility === 'Mme' ? 'f' : 'm')

/** The three portals' addresses, with their scheme (the production's by default). */
export function portalHosts(): Record<Audience, string> {
  const urls = portalUrls()
  return {
    investor: urls.investor || 'https://investor.1vest.app',
    partner: urls.partner || 'https://partner.1vest.app',
    backoffice: urls.backoffice || 'https://bo.1vest.app',
  }
}

/**
 * The demo profiles of a portal's picker (D0 v138, PeopleBySpace), each posting to its own
 * portal's `/auth/profil` (issue #135): the same people in all three, by space.
 */
export async function pickerProfiles(audience: Audience, locale: Locale) {
  const answer = await core.profiles(audience)
  const profiles = answer.body.items ?? []
  const actions = { ...portalsOf(), [audience]: '/auth/profil' }
  const picker: PeoplePick = {
    spaces: entrySpacesOf(profiles, portalHosts(), locale),
    actions,
    audience,
  }
  return { profiles, picker }
}

/** « Camille Vasseur, investisseuse »: the banner's line for the session's profile. */
function whoOf(me: Me, profile: DemoProfile | undefined, locale: Locale) {
  if (!profile) return me.user.displayName
  const role = say(`portal.who.${profile.role}.${gender(profile)}`, locale, {
    place: profile.place ?? '',
  })
  return fill(t('portal.who.line', locale), { name: me.user.displayName, role })
}

/** « À essayer librement » (DL-03, DL-11): a profile's gestures outside the journeys. */
const freeOf = (key: string, locale: Locale) =>
  [1, 2, 3].map((n) => say(`portal.free.${key}.${n}`, locale)).filter((line) => line !== '')

/** A profile as the relays show it (« Sarah Benali », « Middle office », « Back-office »). */
function faceOf(p: DemoProfile | undefined, locale: Locale) {
  if (!p) return { name: '', role: '', app: '' }
  return {
    name: p.name,
    role: say(`portal.role.${p.role}.${gender(p)}`, locale, { place: p.place ?? '' }),
    app: t(`app.${p.audience}.name`, locale),
  }
}

/**
 * The tunnel's own way out (D1, D2 `Parcours`): « Quitter le parcours », but « Fermer » while a
 * guided journey plays, whose banner already says « Quitter le parcours » for the journey (owner's
 * test of 8 December 2026: two « Quitter le parcours » on one screen, one of which left the form).
 */
export async function tunnelExitKey(audience: Audience) {
  const who = await caller()
  const held = who.run ? await guideApi.run(who, who.run) : null
  if (held && !(await inTheRun(audience, held, (await core.profiles(audience)).body.items ?? [])))
    return exitKeyOf(null, audience)
  return exitKeyOf(held, audience)
}

/**
 * « Fermer » only while the guide's banner is on this application (as `guidePlayOf` shows it): a
 * run started whose step is here. A run over, or whose step is in another application (its cookie
 * kept a day), leaves the tunnel its « Quitter le parcours ».
 */
export function exitKeyOf(
  held: { run: { state: string; step: number }; steps: { app: string }[] } | null | undefined,
  audience: Audience,
) {
  const current = held?.run.state === 'started' ? held.steps[held.run.step - 1] : undefined
  return current?.app === audience
    ? ('portal.journey.close' as const)
    : ('portal.journey.exit' as const)
}

/**
 * Whether this browser, as it is signed in here, plays the run (the owner's test of 14 December
 * 2026: a free visit must never meet the guide). A demo profile plays it when it plays one of
 * its steps in this application (the step before a relay included); another account, only as
 * the run's file client (or as the client still to create, J3, while the step is theirs); no
 * session, only while the step waits for the client to sign in here. Any other session beside
 * a run's cookie explores freely: the run waits, resumed from the home. The doors that open a
 * session forget the cookie in the same cases (`authRoutes`).
 */
export async function inTheRun(
  audience: Audience,
  held: {
    run: { step: number }
    steps: { app: string; profile: string }[]
    file?: { userId?: string | null } | null
  },
  profiles: DemoProfile[],
) {
  const current = held.steps[held.run.step - 1]
  const clientHere = current?.app === audience && current.profile === RUN_CLIENT
  const me = await viewer(audience)
  const id = me?.user?.id
  if (!id) return clientHere
  if (!profiles.some((p) => p.userId === id))
    return held.file?.userId ? held.file.userId === id : clientHere
  return held.steps.some(
    (s) =>
      s.app === audience &&
      s.profile !== RUN_CLIENT &&
      profiles.some((p) => p.key === s.profile && p.userId === id),
  )
}

/**
 * The journey this browser plays on this application (DL-04 to DL-11): its run, from the guide's
 * cookie, with its steps' texts, the profile of each, the three follow-ups of its end and the
 * collection it would complete. None when the run is over, or its step is in another application.
 */
export async function guidePlayOf(
  audience: Audience,
  locale: Locale,
  catalogue: CatalogueJourney[],
  guide: { links: GuideLinks; others: boolean; video: boolean },
): Promise<GuidePlay | null> {
  const who = await caller()
  if (!who.run) return null
  const held = await guideApi.run(who, who.run)
  if (held?.run.state !== 'started') return null
  const current = held.steps[held.run.step - 1]
  const journey = catalogue.find((j) => j.id === held.run.journey)
  if (!current || current.app !== audience || !journey) return null
  const profiles = (await core.profiles(audience)).body.items ?? []
  // The file's client (`RUN_CLIENT`) is no demo profile: the run's file names them, an investor
  // whose adviser follows them, as the relays and the banner show them.
  const client: DemoProfile | undefined = held.file
    ? {
        key: RUN_CLIENT,
        userId: held.file.userId ?? '',
        audience: 'investor',
        role: 'investor_advised',
        name: held.file.name,
        civility: held.file.civility === 'Mme' ? 'Mme' : 'M.',
        place: null,
      }
    : undefined
  const profile = (key: string) =>
    key === RUN_CLIENT ? client : profiles.find((p) => p.key === key)
  if (!(await inTheRun(audience, held, profiles))) return null
  const playing = profile(current.profile)
  const id = journey.id
  const stamp = stampOf(catalogue, id, held.run.entry)
  const lineOf = (p: DemoProfile | undefined) =>
    p
      ? fill(t('portal.who.line', locale), {
          name: p.name,
          role: say(`portal.who.${p.role}.${gender(p)}`, locale, { place: p.place ?? '' }),
        })
      : ''
  const steps = held.steps.map((s, i) => {
    const face = faceOf(profile(s.profile), locale)
    const before = held.steps[i - 1]
    // An entry that plays the step its own way names its texts (J5 from the adviser).
    const key = `demo.journey.${id}.${s.text ?? `step.${i + 1}`}`
    const label = say(`${key}.label`, locale)
    // DL-09 on the card (D0 v120, v129): another application, or another role in this one.
    const relay =
      before && (before.app !== s.app || before.profile !== s.profile)
        ? {
            who: lineOf(profile(s.profile)),
            what: fill(t('ui.guide.relay.what', locale), { app: face.app, step: label }),
            ...(before.app !== s.app
              ? { action: t(`ui.guide.relay.go.app.${s.app}`, locale) }
              : {
                  action: fill(t('ui.guide.relay.go', locale), { name: face.name }),
                  hint: fill(t('ui.guide.relay.stay', locale), {
                    in: t(`ui.guide.relay.in.${s.app}`, locale),
                    of: fill(
                      t(
                        /^[AEIOUYÉÈÊÂÎÔH]/i.test(face.name) ? 'ui.guide.of.elided' : 'ui.guide.of',
                        locale,
                      ),
                      {
                        name: face.name,
                      },
                    ),
                  }),
                }),
          }
        : undefined
    const examples = examplesSaid(s.examples, locale)
    // What 1vest does in Salesforce at this step (D0 v133): `….crm.1` onwards, for a journey
    // that declares it.
    const crm: string[] = []
    for (let n = 1; say(`${key}.crm.${n}`, locale); n += 1) crm.push(say(`${key}.crm.${n}`, locale))
    return {
      ...s,
      ...(examples ? { examples } : {}),
      ...(crm.length > 0 ? { crm } : {}),
      label,
      instruction: say(key, locale),
      // « Étape validée : … », said for the step where D0 draws it (J1); the guide's own otherwise.
      done: say(`${key}.validated`, locale),
      // The bubble's own words on a link to another page of the step, where the label alone would
      // read as a step skipped (J2's « Vérification et envoi » from its second page).
      bubble: say(`${key}.bubble`, locale),
      face,
      ...(relay ? { relay } : {}),
    }
  })
  return {
    run: held.run.id,
    journey: id,
    kind: journey.kind,
    ...(held.run.entry === 'read' ? { reading: true } : {}),
    title: say(`demo.journey.${id}.title`, locale),
    step: held.run.step,
    steps,
    ...(typeof held.validated === 'boolean' ? { validated: held.validated } : {}),
    ...(typeof held.ahead === 'number' && held.ahead > held.run.step ? { ahead: held.ahead } : {}),
    ...(playing ? { who: lineOf(playing) } : {}),
    // What the end says was seen: the entry's own lines where its steps differ (X6's sales).
    seen: [1, 2, 3]
      .map(
        (n) =>
          say(`demo.journey.${id}.seen.${held.run.entry}.${n}`, locale) ||
          say(`demo.journey.${id}.seen.${n}`, locale),
      )
      .filter(Boolean),
    links: guide.links,
    video: guide.video,
    others: guide.others,
    free: freeOf(held.steps.at(-1)?.profile ?? '', locale),
    next: followUpsOf(catalogue, journey, held.run.entry, locale),
    ...(stamp ? { stamp } : {}),
    // D0 v137: drawn in the visitor's corner from the first paint.
    corner: cornerOf((await headers()).get('cookie'), held.run.id),
  }
}

/** DL-11's stamp: a collection this end completes, complete after and not before. */
function stampOf(catalogue: CatalogueJourney[], id: string, entry: string) {
  const before = progressOf(catalogue).collections
  const after = progressOf(
    catalogue.map((j) =>
      j.id === id
        ? { ...j, ended: true, endedEntries: [...new Set([...j.endedEntries, entry])] }
        : j,
    ),
  ).collections
  return after.find(
    (c) => c.of > 0 && c.done === c.of && before.find((b) => b.id === c.id)?.done !== c.of,
  )
}

/**
 * DL-11's « Et maintenant ? » (PRD 4.4, D0 v120): one follow-up of each kind the catalogue holds,
 * among the journeys offered, open and not finished. At the end of an exploration: a journey to
 * play of the same profession (« Le même métier, en action »), another journey to play (« Un
 * défi »), a journey of a profession not played yet. At the end of a journey to play: the same
 * file from another entry (« Le même dossier, un autre métier »), then a profession not played
 * yet; its variant (« Un défi ») comes with the journeys to play. A kind none answers is left out.
 */
export function followUpsOf(
  catalogue: CatalogueJourney[],
  journey: CatalogueJourney,
  entry: string,
  locale: Locale,
): GuideFollowUp[] {
  const open = catalogue.filter(
    (j) =>
      j.id !== journey.id && !j.ended && j.progress.state === 'new' && j.availability === 'open',
  )
  const mine = journey.entries.find((e) => e.id === entry)?.professions ?? journey.professions
  const played = new Set([
    ...mine,
    ...catalogue.flatMap((j) =>
      j.entries.filter((e) => j.endedEntries.includes(e.id)).flatMap((e) => e.professions),
    ),
  ])
  const title = (j: CatalogueJourney) => say(`demo.journey.${j.id}.title`, locale)
  const role = (p: string) => t(`ui.guide.profession.${p}` as MessageKey, locale) ?? ''
  const meta = (key: MessageKey, j: CatalogueJourney, extra: Record<string, string> = {}) =>
    fill(t(key, locale), { id: j.id, minutes: String(j.minutes), ...extra })
  const picked: GuideFollowUp[] = []
  const taken = (j: CatalogueJourney) => picked.some((f) => f.id === j.id)
  if (journey.kind === 'explore') {
    for (const j of open.filter((j) => j.kind === 'play')) {
      const e = j.entries.find((e) => e.professions.some((p) => mine.includes(p)))
      if (!e) continue
      const p = e.professions.find((p) => mine.includes(p)) ?? ''
      picked.push({
        id: j.id,
        entry: e.id,
        kind: t('ui.guide.end.kind.same', locale),
        title: title(j),
        meta: meta('ui.guide.end.meta.role', j, { role: role(p) }),
      })
      break
    }
    const challenge = open.find((j) => j.kind === 'play' && !taken(j))
    if (challenge)
      picked.push({
        id: challenge.id,
        entry: challenge.entries[0]?.id ?? '',
        kind: t('ui.guide.end.kind.challenge', locale),
        title: title(challenge),
        meta: meta('ui.guide.end.meta', challenge),
      })
  } else {
    const other = journey.entries.find(
      (e) => e.id !== entry && !journey.endedEntries.includes(e.id),
    )
    if (other)
      picked.push({
        id: journey.id,
        entry: other.id,
        kind: t('ui.guide.end.kind.file', locale),
        title: title(journey),
        meta: meta('ui.guide.end.meta.entry', journey, {
          entry: role(other.professions[0] ?? ''),
        }),
      })
  }
  for (const j of open.filter((j) => !taken(j))) {
    const e = j.entries.find((e) => e.professions.every((p) => !played.has(p)))
    if (!e) continue
    picked.push({
      id: j.id,
      entry: e.id,
      kind: t('ui.guide.end.kind.new', locale),
      title: title(j),
      meta: meta('ui.guide.end.meta.role', j, { role: role(e.professions[0] ?? '') }),
    })
    break
  }
  return picked
}

/**
 * The body of every page of a portal (R10, #41, #45): the skip link first, then the demonstration
 * banner, with the current profile and « Changer de profil » once signed in.
 */
export async function PortalBody({
  audience,
  children,
}: {
  audience: Audience
  children: ReactNode
}) {
  // What the banner needs, read together (#1126): each is a call to `core` or a header, none
  // waits on another but through `viewer`, which is read once per request.
  const [locale, me, theme, catalogue, home, who, builder] = await Promise.all([
    localeOf(audience),
    viewer(audience),
    // INV-103 « Apparence » is the investor's setting: no other portal has a page or a frame of it.
    audience === 'investor' ? appearance(audience) : null,
    // The guide's menu once a journey is offered (PRD 50, DL-03); nothing of it while dormant.
    guideCatalogue(),
    bannerHome(),
    caller(),
    // D0 v167: the builder's signature of every footer; never fails a page.
    builderLinksOf(),
  ])
  const guide =
    catalogue.length > 0
      ? { links: homeOf(), others: who.others === true, video: playerOf(videoAddress()) !== null }
      : undefined
  // The journey this browser plays here, when its step is in this application (DL-04 to DL-11),
  // and the profiles of the picker, together.
  const [playing, pick] = await Promise.all([
    guide ? guidePlayOf(audience, locale, catalogue, guide) : null,
    me ? pickerProfiles(audience, locale) : null,
  ])
  const play = playing ? { play: playing, audience } : undefined
  let bar = <DemoBar guide={guide} play={play} home={home} locale={locale} />
  if (me && pick) {
    const { profiles, picker } = pick
    const mine = profiles.find((p) => p.userId === me.user.id)
    bar = (
      <DemoBar
        who={whoOf(me, mine, locale)}
        current={mine?.key}
        picker={picker}
        guide={guide}
        play={play}
        home={home}
        kept={me.kept === true}
        locale={locale}
      />
    )
  }
  return (
    <html lang={locale} data-theme={theme ?? undefined}>
      <body className="iv-app">
        {/* The texts the builders replaced, as this server holds them (foundations 2): read again
            in the background each minute, never awaited by a page. */}
        <ReplacedTexts texts={replacements()}>
          <SkipLink locale={locale} />
          <DocumentTitle space={t(`app.${audience}.name`, locale)} />
          <BuilderCreditProvider
            value={{ links: builder, photo: audience === 'investor' ? '/builder.jpg' : undefined }}
          >
            {bar}
            {children}
          </BuilderCreditProvider>
        </ReplacedTexts>
      </body>
    </html>
  )
}

/**
 * The demonstration mailbox at hand in the top bar (D0 v164) once journeys are offered, as the
 * banner's « Parcours guidés » menu: the guide's layer, then, holds its window.
 */
const mailboxOffered = async () => (await guideCatalogue()).length > 0

/** PAR-61: where the partner portal serves its firm's logo (`(espace)/cabinet/personnalisation/logo`). */
export const FIRM_LOGO_PATH = '/cabinet/personnalisation/logo'

const footer = (locale: Locale, variant?: 'center', firm?: string) => (
  <PortalFooter variant={variant} firm={firm} locale={locale} />
)

/**
 * PAR-60: the firm's legal line (legal name, regulatory status, ORIAS number, professional
 * association when given), from the firm's own fields, never typed in a page; left out while
 * the status or the number is missing (D0 `AppFooter`).
 */
export function firmLine(firm: Me['firms'][number] | undefined, locale: Locale) {
  const legal = firm?.legal
  if (!firm?.name || !legal?.regulatoryStatus || !legal.regulatoryNumber) return undefined
  const line = t(
    legal.professionalAssociation ? 'portal.footer.firm.association' : 'portal.footer.firm',
    locale,
  )
  const name = firm.name
  return line
    .replace('{{name}}', () => name)
    .replace('{{status}}', () => legal.regulatoryStatus as string)
    .replace('{{number}}', () => legal.regulatoryNumber as string)
    .replace('{{association}}', () => legal.professionalAssociation ?? '')
}

/**
 * The head of a signed-out page (D1 INV-01): the logo, the space, the language. A page shown
 * signed in before the space (INV-04 `Bienvenue`) takes the account in place of the language.
 */
export async function PublicFrame({
  audience,
  back,
  account,
  bell = true,
  app,
  hero,
  children,
}: {
  audience: Audience
  back: string
  account?: boolean
  /** The head's name in place of the space's: « Application mobile » on `/application` (D1 suite
   * v41, #1107). */
  app?: string
  /** With the account, the bell; `false` where D1 draws the account alone (D1 v270, v284
   * `BienvenueInstit`, #688). */
  bell?: boolean
  /** The entry hero (D0 v147, the sign-in pages): its words over the picture, then `children`
   * from `next`, the section its arrow leads to. */
  hero?: { content: ReactNode; next: string }
  children: ReactNode
}) {
  const locale = await localeOf(audience)
  const me = account ? await viewer(audience) : null
  const mailbox = me ? await mailboxOffered() : false
  const head = (
    <CoBrandHeader
      app={app ?? t(`app.${audience}.name`, locale)}
      inverse={Boolean(hero)}
      end={
        me ? (
          <AccountArea
            mailbox={mailbox}
            name={me.user.displayName}
            place={placeOf(audience, me, undefined, locale)}
            {...(bell ? { notifications: [] } : {})}
            locale={locale}
          />
        ) : (
          <LanguageSelect locale={locale} back={back} />
        )
      }
      locale={locale}
    />
  )
  if (hero)
    return (
      <EntryHero
        className="iv-portal-public iv-entry"
        head={head}
        hero={hero.content}
        next={hero.next}
        footer={footer(locale, 'center')}
        locale={locale}
      >
        {children}
      </EntryHero>
    )
  return (
    <div className="iv-portal-public">
      {head}
      <main id="contenu" tabIndex={-1} className="iv-portal-public__main">
        {children}
      </main>
      {footer(locale, 'center')}
    </div>
  )
}

/**
 * A journey before any account (D2 v172 PAR-03, the firm's registration): the cobranded head with
 * its way out, no account and no menu, the step, the footer.
 */
export async function PublicJourney({
  audience,
  exit,
  children,
}: {
  audience: Audience
  /** « Quitter l'inscription », and its words on a phone (« Quitter »). */
  exit: { href: string; label: string; short: string }
  children: ReactNode
}) {
  const locale = await localeOf(audience)
  return (
    <div className="iv-portal-journey">
      <CoBrandHeader
        app={t(`app.${audience}.name`, locale)}
        end={
          <Link className="iv-t-footnote" href={exit.href} aria-label={exit.label} locale={locale}>
            <span className="iv-portal-wide">{exit.label}</span>
            <span className="iv-portal-narrow" aria-hidden="true">
              {exit.short}
            </span>
          </Link>
        }
        locale={locale}
      />
      <main id="contenu" tabIndex={-1} className="iv-portal-journey__main">
        {children}
      </main>
      {footer(locale)}
    </div>
  )
}

const SIGNIN_ERRORS: Record<string, MessageKey> = {
  email: 'portal.signin.error.email',
  codes: 'portal.signin.error.codes',
  indisponible: 'portal.signin.error.unavailable',
  limite: 'portal.signin.error.limit',
  lien: 'portal.signin.error.link',
  profil: 'portal.signin.error.profile',
}

/**
 * INV-01 (D1), taken by PAR-01 and BO-01: the e-mail, then the demo profiles, the same three
 * sections as « Changer de profil », without a current profile (D0 v99, `iv-signinpage`).
 */
export async function SignInPage({
  audience,
  error,
  notice,
  after,
  noProfiles,
  noticeTitle,
  reset,
  resetVariants,
}: {
  audience: Audience
  error?: string
  /** What the portal says above the form, in the caller's words (BO-94: the demonstration reset). */
  notice?: string
  /** The end of the card, under the form (PAR-03: « Devenir partenaire », D2 v172). */
  after?: ReactNode
  /** Without the demo profiles (INV-01 after « Supprimer mon compte », D1 suite v39 state 6). */
  noProfiles?: boolean
  /** The notice's bold title, where the design draws one (D1 suite v39 state 6). */
  noticeTitle?: string
  /**
   * After BO-94's reset (D3 v235 state 5): its information banner, once, closable. Without it,
   * the banner shows if this tab saw a reset run (D0 v160).
   */
  reset?: { title: string; text: string }
  /**
   * A portal's own words by reset (BO-01, D3 v237: `demo`, `full`, a checkpoint's key), when this
   * tab saw it end without being sent here by it.
   */
  resetVariants?: Readonly<Record<string, { title: string; text: string }>>
}) {
  if (await viewer(audience)) redirect(PATHS.home)
  const locale = await localeOf(audience)
  const [{ picker }, catalogue] = await Promise.all([
    pickerProfiles(audience, locale),
    guideCatalogue(),
  ])
  const shown = error ? SIGNIN_ERRORS[error] : undefined
  const people = !noProfiles && picker.spaces.some((s) => s.people.length > 0)
  return (
    <PublicFrame
      audience={audience}
      back={PATHS.signIn}
      hero={{
        next: 'entrer',
        content: (
          <div className="iv-entry-wrap iv-entry-wrap--narrow">
            <div className="iv-entry-intro">
              <h1 id="entree">
                {noProfiles
                  ? t('portal.signin.title', locale)
                  : t(`portal.entry.title.${audience}`, locale)}
              </h1>
              <p>{t(noProfiles ? 'portal.signin.lead' : 'portal.entry.lead', locale)}</p>
            </div>
          </div>
        ),
      }}
    >
      <div className="iv-entry-page">
        <div className="iv-entry-wrap iv-entry-wrap--narrow">
          {/* D0 v147 draws only the title and its lead on the picture: what the page says to
              the caller (a notice, an error, the guided journeys) stays on the page's ground. */}
          {/* After an erasure (D1 suite v39, state 6), the sign-in by e-mail alone: no profile
              and no journey. */}
          {!shown && <ResetSignIn given={reset} variants={resetVariants} locale={locale} />}
          {notice && !shown && (
            <StatusBanner tone="success" title={noticeTitle}>
              {notice}
            </StatusBanner>
          )}
          {shown && error !== 'email' && (
            <StatusBanner tone="warning">{t(shown, locale)}</StatusBanner>
          )}
          {!noProfiles && catalogue.length > 0 && (
            <SignInGuideLine count={catalogue.length} locale={locale} />
          )}
          {people && (
            <section className="iv-entry-sec" aria-label={t('portal.profiles.title', locale)}>
              <PeoplePicker picker={picker} locale={locale} />
            </section>
          )}
          <section
            className="iv-entry-account"
            aria-labelledby={noProfiles ? 'entree' : 'compte-cree'}
          >
            {!noProfiles && (
              <>
                <h2 id="compte-cree">{t('portal.entry.account', locale)}</h2>
                <p>{t('portal.entry.account.lead', locale)}</p>
              </>
            )}
            <form method="post" action="/auth/code" className="iv-entry-account__form">
              <FieldsNote locale={locale} />
              <div className="iv-entry-account__row">
                <TextField
                  label={t('portal.signin.email', locale)}
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  error={error === 'email' ? t('portal.signin.error.email', locale) : undefined}
                  locale={locale}
                />
                <button className="iv-button iv-button--secondary" type="submit">
                  {t('portal.entry.account.send', locale)}
                </button>
              </div>
            </form>
            <div className="iv-entry-account__links">
              {audience === 'investor' && (
                <Link alone href="/inscription">
                  {t('portal.signin.create', locale)}
                </Link>
              )}
              <Link alone href="/aide-connexion">
                {t('portal.signin.help', locale)}
              </Link>
            </div>
            {after}
          </section>
        </div>
      </div>
    </PublicFrame>
  )
}

/** « c•••••@exemple.fr » (D1 INV-02). */
export const masked = (email: string) => {
  const [local = '', domain = ''] = email.split('@')
  return `${local.slice(0, 1)}•••••@${domain}`
}

/** INV-02 (D1): the code, its states (wrong, three failures, past its time), « Renvoyer le code ». */
export async function CodePage({
  audience,
  email,
  error,
  attempts,
  sent,
  invitation,
  lead,
}: {
  audience: Audience
  /** From the sign-in cookie; none sends back to the address. */
  email: string | null
  error?: string
  attempts?: string
  sent?: boolean
  /**
   * INV-03: the code asked from an invitation. `email` is then `core`'s masked address, shown as
   * it is; the code and « Renvoyer le code » go to the invitation's routes, and there is no other
   * address to give.
   */
  invitation?: boolean
  /** The sentence under the title, when an invitation says its own (D1 (suite) v51 4 b). */
  lead?: string
}) {
  if (!email) redirect(invitation ? PATHS.invitationAgain : PATHS.signIn)
  const locale = await localeOf(audience)
  const left = Number(attempts)
  const wrong =
    error === 'code'
      ? left === 1
        ? t('portal.code.wrong.one', locale)
        : fill(t('portal.code.wrong.many', locale), { count: left || 2 })
      : undefined
  const resend = (
    <button type="submit" form="renvoyer" className="iv-link iv-nowrap iv-portal-linkbutton">
      {t('portal.code.resend', locale)}
    </button>
  )
  return (
    <PublicFrame audience={audience} back={invitation ? PATHS.invitationCode : PATHS.code}>
      <SignIn
        title={t('portal.code.title', locale)}
        mark={<IllustrationSlot state="resolved" size="md" />}
        action={invitation ? '/auth/invitation/session' : '/auth/session'}
        links={
          <>
            {!invitation && (
              <Link alone className="iv-t-footnote" href={PATHS.signIn}>
                {t('portal.code.change', locale)}
              </Link>
            )}
            <Link alone className="iv-t-footnote" href="/aide-connexion">
              {t('portal.signin.help', locale)}
            </Link>
          </>
        }
        locale={locale}
      >
        <p className="iv-t-subhead iv-muted">{lead ?? t('portal.code.lead', locale)}</p>
        {sent && <StatusBanner tone="success">{t('portal.code.sent', locale)}</StatusBanner>}
        {error === 'essais' && (
          <StatusBanner tone="warning" title={t('portal.code.locked.title', locale)}>
            {t('portal.code.locked.text', locale)}
          </StatusBanner>
        )}
        {error === 'expire' && (
          <StatusBanner title={t('portal.code.expired.title', locale)}>
            {t('portal.code.expired.text', locale)} {resend}
          </StatusBanner>
        )}
        <CodeField
          error={wrong}
          help={
            <>
              {fill(t('portal.code.help', locale), { email: invitation ? email : masked(email) })}{' '}
              {resend}
            </>
          }
          locale={locale}
        />
      </SignIn>
      <form
        id="renvoyer"
        method="post"
        action={invitation ? '/auth/invitation/code' : '/auth/code'}
        hidden
      >
        <input type="hidden" name="resend" value="1" />
      </form>
    </PublicFrame>
  )
}

/** The e-mail's link (`/auth/link?token=`): the page posts the token (see LinkForm). */
export async function LinkPage({ audience, token }: { audience: Audience; token?: string }) {
  if (!token) redirect(`${PATHS.signIn}?erreur=lien`)
  const locale = await localeOf(audience)
  return (
    <PublicFrame audience={audience} back={PATHS.signIn}>
      <div className="iv-signin">
        <IllustrationSlot state="resolved" size="md" />
        <h1 className="iv-t-title-2">{t('portal.link.title', locale)}</h1>
        <p className="iv-t-subhead iv-muted">{t('portal.link.lead', locale)}</p>
        <LinkForm token={token} locale={locale} />
      </div>
    </PublicFrame>
  )
}

/**
 * The demonstration's home page, `1vest.app` (D0 v138 `EntryHome`): served by the investor app on
 * that host alone, it leads to the three portals by their own addresses (`INVESTOR_URL`,
 * `PARTNER_URL`, `BACKOFFICE_URL`). Its language is the visitor's, as everywhere (`/en` sets it).
 */
export async function DemoHomePage() {
  const locale = await localeOf('investor')
  const hosts = portalHosts()
  const end = <LanguageSelect locale={locale} back="/" />
  // D0 v123: the visit cookie's sentence under R8, on the entry page of the demonstration.
  const foot = <PortalFooter variant="center" cookie locale={locale} />
  const [catalogue, answer, seen] = await Promise.all([
    guideCatalogue(),
    core.profiles('investor'),
    guideApi.progress(await caller()),
  ])
  const profiles = answer.body.items ?? []
  const { done, doing } = entryProgressOf(catalogue)
  return (
    <EntryHomePage
      spaces={entrySpacesOf(profiles, hosts, locale)}
      // Each person's own host: a session is the host's, never the home's (D0 v138).
      actions={portalsOf()}
      journeys={entryJourneysOf(catalogue, profiles, locale)}
      progress={{ done, doing }}
      seen={homeOf().seen}
      signIn={`${hosts.investor.replace(/\/$/, '')}${PATHS.signIn}`}
      video={catalogue.length > 0 ? playerOf(videoAddress()) : null}
      videoSeen={seen.videoSeen}
      end={end}
      footer={foot}
      locale={locale}
    />
  )
}

/** « Ce que j'ai vu » (DL-12), on the home's host: the journeys played from this browser. */
export async function SeenPage() {
  const locale = await localeOf('investor')
  return (
    <PublicFrame audience="investor" back="/parcours/vu">
      <SeenJourneys locale={locale} />
    </PublicFrame>
  )
}

/**
 * The demonstration's home, where the guide's links lead: `1vest.app` beside the portals'
 * hosts, else the investor portal's own `/demo` (a `vercel.app` address, a preview).
 */
export function homeOf(investor = portalUrls().investor) {
  const origin = homeOrigin(investor)
  return origin === 'https://1vest.app'
    ? { home: origin, seen: `${origin}/parcours/vu` }
    : { home: `${origin}/demo`, seen: `${origin}/parcours/vu` }
}

/**
 * The banner's « Accueil de la démo » (D0 v149): the demonstration's home, but on the home itself
 * (`/` or `/en` on `1vest.app`; `/demo` or `/demo/en` on a preview). The guide's pages and the
 * privacy policy, on the same host, keep it.
 */
export async function bannerHome(investor = portalUrls().investor) {
  const { home } = homeOf(investor)
  const asked = await headers()
  const url = new URL(home)
  const base = url.pathname.replace(/\/$/, '')
  const path = asked.get(PATH_HEADER)
  const onHome = asked.get('host') === url.host && (path === (base || '/') || path === `${base}/en`)
  return onHome ? undefined : home
}

/** A page outside the session (the four legal pages): its title, its text to come. */
export async function PublicPage({ audience, title }: { audience: Audience; title: MessageKey }) {
  const locale = await localeOf(audience)
  const page = LEGAL_TITLES[title]
  return (
    <PublicFrame audience={audience} back="/">
      <div className="iv-portal-soon">
        <h1 className="iv-t-title-2">{t(title, locale)}</h1>
        {page ? (
          <LegalDocument page={page} locale={locale} />
        ) : (
          <p>{t('portal.page.soon', locale)}</p>
        )}
      </div>
    </PublicFrame>
  )
}

const LEGAL_TITLES: Partial<Record<MessageKey, LegalPage>> = {
  'ui.footer.link.legal': 'legal',
  'ui.footer.link.privacy': 'privacy',
  'ui.footer.link.accessibility': 'accessibility',
  'ui.footer.link.about': 'about',
}

/** The privacy policy for the stores and anyone: both languages on one stable address. */
export async function PrivacyPolicyPage({ audience }: { audience: Audience }) {
  return (
    <PublicFrame audience={audience} back="/confidentialite">
      <div className="iv-portal-soon">
        <h1 className="iv-t-title-2">{t('legal.public.title', 'fr')}</h1>
        <LegalDocument page="privacy" locale="fr" />
        <LegalDocument page="privacy" locale="en" />
      </div>
    </PublicFrame>
  )
}

/** A page of the menu that a screen ticket fills: its title is in the shell's top bar. */
export async function SoonPage({ audience }: { audience: Audience }) {
  const locale = await localeOf(audience)
  return <p className="iv-portal-soon">{t('portal.page.soon', locale)}</p>
}

const time = (at: Date, locale: Locale, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    ...options,
  }).format(at)

/** « Aujourd'hui à 09:12 », « Le 22/11/2026 » (D2 `Compte`). */
export function when(at: Date, locale: Locale, now = new Date()) {
  const day = (d: Date) => time(d, locale, { year: 'numeric', month: '2-digit', day: '2-digit' })
  if (day(at) === day(now))
    return fill(t('portal.when.today', locale), {
      time: time(at, locale, { hour: '2-digit', minute: '2-digit' }),
    })
  return fill(t('portal.when.day', locale), { date: day(at) })
}

/** A notification of `core` as the panel shows it: never an amount, a fund or a document name. */
export function panelNotification(n: CoreNotification, locale: Locale): PanelNotification {
  // By its code and subject first (#561: N1 for a redemption prepared), then by its code.
  // D2 v214 state 2: a client's message names her and the subject she chose, never her text.
  const subject = n.code === 'CLIENT_MESSAGE' ? n.params?.subject : undefined
  // D1 (suite) v70 3 a: « Julien Abadie a répondu à votre signalement »; a person's name, never
  // in the push, which keeps the line without a placeholder.
  const answered =
    n.code === 'COMPANY_FILE_ANSWERED' && n.params?.adviser
      ? fill(t('portal.panel.company_answered', locale), { adviser: n.params.adviser })
      : ''
  const text =
    answered ||
    (n.client && subject
      ? fill(
          t(
            n.params?.company
              ? n.params.writer
                ? 'portal.panel.client_message.member'
                : 'portal.panel.client_message.for'
              : 'portal.panel.client_message',
            locale,
          ),
          {
            client: n.client,
            subject: say(`adviser_message.subject.${subject}`, locale) || subject,
            // D2 v214 states 7 and 7 b: the entity, and a team member who wrote for it.
            company: n.params?.company ?? '',
            writer: n.params?.writer ?? '',
          },
        )
      : '') ||
    (n.subjectType ? say(`portal.notif.${n.code}.${n.subjectType}`, locale) : '') ||
    say(`portal.notif.${n.code}`, locale) ||
    t('portal.notif.other', locale)
  return {
    id: n.id,
    // Through the portal, which marks it read before it leads to its screen.
    href: `/notifications/${encodeURIComponent(n.id)}`,
    text,
    // D2 v214 state 2: « Message de client · Aujourd'hui à 16:05 ».
    when:
      n.code === 'CLIENT_MESSAGE'
        ? `${t('portal.panel.client_message.kind', locale)} · ${when(new Date(n.createdAt), locale)}`
        : when(new Date(n.createdAt), locale),
    read: Boolean(n.readAt),
  }
}

/** A menu entry with its count from `core` (issue #132): every level, unread items neutral. */
function counted(
  entry: NavLink & { section?: string },
  counts: Counts | null,
  words?: (s: Counts['sections'][string]) => string | undefined,
): NavLink {
  const { section, ...link } = entry
  const s = section ? counts?.sections[section] : undefined
  const said = s && words?.(s)
  return s
    ? {
        ...link,
        parts: { block: s.block, todo: s.todo, info: s.info, unread: s.unread },
        ...(said ? { said } : {}),
      }
    : link
}

/** The line under the name in the account menu (D1, D2, D3 `Compte`). */
function placeOf(audience: Audience, me: Me, profile: DemoProfile | undefined, locale: Locale) {
  // D1 AccueilCompte names the space under an investor's name; D2 and D3 name the role.
  if (audience === 'investor') return t('app.investor.name', locale)
  if (profile)
    return say(`portal.role.${profile.role}.${gender(profile)}`, locale, {
      place: profile.place ?? '',
    })
  if (audience === 'partner') return me.firms[0]?.name ?? t('app.partner.name', locale)
  return t(`app.${audience}.name`, locale)
}

/**
 * R3, accepted once (INV-04): an investor account that has not accepted it yet sees « Bienvenue »
 * before its space. The demo profiles are left out until `core` seeds their acceptance.
 */
function welcomeFirst(audience: Audience, me: Me, profile: DemoProfile | undefined) {
  if (audience === 'investor' && !me.user.noticeAcceptedAt && !profile) redirect(PATHS.welcome)
}

/**
 * The layout of a portal's signed-in pages: the session or the sign-in page, then the shell
 * with the session's menu, its counts and its notifications.
 */
export async function SpaceLayout({
  audience,
  scope,
  bare,
  children,
}: {
  audience: Audience
  /** The perimeter the session works in, under the menu's logo (the investor's institutional
   * mode, D1 v257 and v261 `Navigation`). */
  scope?: ReactNode
  /**
   * In place of the menu and the page: the space with no navigation, its head with the account,
   * this content and the footer (the investor's access that ended, D1 v257 `GroupeSansEntite`).
   */
  bare?: ReactNode
  children: ReactNode
}) {
  const me = await viewer(audience)
  if (!me) redirect(PATHS.signIn)
  const locale = await localeOf(audience)
  const who = await caller()
  const [counts, notes, list, dictation, mailbox] = await Promise.all([
    core.counts(audience, who),
    core.notifications(audience, who),
    core.profiles(audience),
    core.dictation(audience, who),
    mailboxOffered(),
  ])
  const totals = counts.status === 200 ? counts.body : null
  const profile = (list.body.items ?? []).find((p) => p.userId === me.user.id)
  welcomeFirst(audience, me, profile)
  if (bare !== undefined) {
    return (
      <div className="iv-portal-journey">
        <CoBrandHeader
          app={t(`app.${audience}.name`, locale)}
          end={
            // No bell: the notifications of a space the person no longer reads are not shown;
            // the demo's entries only (D1 v263 `GroupeSansEntite`, #688).
            <AccountArea
              mailbox={mailbox}
              name={me.user.displayName}
              place={placeOf(audience, me, profile, locale)}
              entries="demo-only"
              locale={locale}
            />
          }
          locale={locale}
        />
        <main id="contenu" tabIndex={-1} className="iv-portal-journey__main">
          {bare}
        </main>
        {footer(locale)}
      </div>
    )
  }
  // An LP team's « Portefeuille » counts its calls and what `core` keeps under `portfolio` for
  // the team's holders, one count (D1 v286 `Navigation`: « a redemption to confirm adds to it »).
  const lpTotals = totals && {
    ...totals,
    sections: {
      ...totals.sections,
      [LP_PORTFOLIO]: lpSection(totals.sections.commitments, totals.sections.portfolio),
    } as Counts['sections'],
  }
  const groups = menuOf(audience, me).map((g) => ({
    title: g.title && t(g.title, locale),
    items: g.items.map((e) =>
      counted(
        {
          href: e.href,
          label: t(e.label, locale),
          icon: e.icon,
          section: e.href === LP_PORTFOLIO ? LP_PORTFOLIO : e.section,
          ...(e.also ? { also: e.also } : {}),
          sub: e.sub?.map((s) => ({ href: s.href, label: t(s.label, locale) })),
        },
        lpTotals,
        // « Portefeuille » names what waits on her (D1 v276 `NavigationRachatEtats`, #774).
        // An LP team's, the capital calls to pay (D1 v286 `Navigation`, `MNav` `payer`).
        audience === 'investor' && (e.section === 'portfolio' || e.href === LP_PORTFOLIO)
          ? (s) => portfolioWords(s, locale)
          : undefined,
      ),
    ),
  }))
  const tabs =
    audience === 'investor'
      ? groups
          .flatMap((g) => g.items)
          .filter((i) => INVESTOR_TABS.includes(i.href) || i.href === LP_PORTFOLIO)
      : undefined
  const titles = Object.fromEntries(
    Object.entries(titlesOf(audience)).map(([href, key]) => [href, t(key, locale)]),
  )
  const heads = Object.fromEntries(
    Object.entries(HEADS[audience] ?? {}).map(([pattern, head]) => [
      pattern,
      {
        title: t(head.title, locale),
        ...(head.phone ? { phone: t(head.phone, locale) } : {}),
        back: head.back && {
          href: head.back.href,
          label: t(head.back.label, locale),
          ...(head.back.reduce ? { reduce: t(head.back.reduce, locale) } : {}),
        },
      },
    ]),
  )
  const accountGroup = {
    title: t('ui.account.menu', locale),
    items: [
      { href: '/profil', label: t('portal.account.profile', locale), icon: 'person' as const },
      {
        href: '/profil/securite',
        label: t('portal.account.security', locale),
        icon: 'shield-check' as const,
      },
      {
        href: SWITCH_HREF,
        label: t('portal.account.switch', locale),
        icon: 'swap' as const,
        // D3 v111: « Démonstration » under it in the back office's drawer, as in its menu.
        ...(audience === 'backoffice' ? { hint: t('portal.account.demo', locale) } : {}),
      },
      { href: SIGNOUT_HREF, label: t('portal.account.signout', locale), icon: 'logout' as const },
    ],
  }
  const notifications = (notes.body.items ?? []).map((n) => panelNotification(n, locale))
  const firmName = me.firms[0]?.name
  // Every TextArea of the space dictates through Voxtral once `core` offers it (dictation ADR).
  const dictated = dictation.status === 200 ? dictation.body : {}
  return (
    <VoxtralDictation
      offered={dictated.offered === true}
      longestSeconds={dictated.longestSeconds ?? 120}
      url={DICTATION_PATH}
    >
      <PortalShell
        audience={audience}
        groups={groups}
        accountGroup={accountGroup}
        tabs={tabs}
        titles={titles}
        heads={heads}
        name={me.user.displayName}
        place={placeOf(audience, me, profile, locale)}
        copilot={copilotOf(audience, me)}
        firm={
          audience === 'partner' && firmName
            ? {
                name: firmName,
                // PAR-61: the firm's logo after 1vest's, by its own route, fetched again when
                // its fingerprint changes.
                logo: me.firms[0]?.logo
                  ? `${FIRM_LOGO_PATH}?firm=${encodeURIComponent(me.firms[0].adviserFirmId)}&v=${encodeURIComponent(me.firms[0].logo)}`
                  : undefined,
              }
            : undefined
        }
        scope={scope}
        account={
          <AccountArea
            mailbox={mailbox}
            name={me.user.displayName}
            place={placeOf(audience, me, profile, locale)}
            notifications={notifications}
            unread={totals?.unread}
            allHref={audience === 'backoffice' ? '/notifications' : undefined}
            locale={locale}
          />
        }
        footer={footer(
          locale,
          undefined,
          audience === 'partner' ? firmLine(me.firms[0], locale) : undefined,
        )}
        locale={locale}
      >
        {children}
      </PortalShell>
    </VoxtralDictation>
  )
}

/**
 * The layout of a journey's steps (D1 INV-50 to INV-55, D0 JourneyShell): no menu, the cobranded
 * head with « Quitter le parcours » and the account, the step, the footer. The session or the
 * sign-in page, as in the space.
 */
export async function JourneyLayout({
  audience,
  exit = '/',
  ended = false,
  app,
  children,
}: {
  audience: Audience
  /** Where « Quitter le parcours » leads. */
  exit?: string
  /** The journey is over (D1 `Confirmation`): « Revenir à l'accueil » in place of « Quitter ». */
  ended?: boolean
  /**
   * What the head names in place of the app: an LP's tunnel prints its fund, then the fund and
   * the entity once chosen (D1 v236 `Vehicule`, v247 to v249).
   */
  app?: string
  children: ReactNode
}) {
  const me = await viewer(audience)
  if (!me) redirect(PATHS.signIn)
  const locale = await localeOf(audience)
  const who = await caller()
  const [counts, notes, list, dictation, mailbox] = await Promise.all([
    core.counts(audience, who),
    core.notifications(audience, who),
    core.profiles(audience),
    core.dictation(audience, who),
    mailboxOffered(),
  ])
  const profile = (list.body.items ?? []).find((p) => p.userId === me.user.id)
  welcomeFirst(audience, me, profile)
  const exitKey = ended ? 'portal.journey.home' : await tunnelExitKey(audience)
  // A journey's TextAreas dictate as the space's do (dictation ADR: every long text field).
  const dictated = dictation.status === 200 ? dictation.body : {}
  return (
    <VoxtralDictation
      offered={dictated.offered === true}
      longestSeconds={dictated.longestSeconds ?? 120}
      url={DICTATION_PATH}
    >
      <div className="iv-portal-journey">
        <CoBrandHeader
          app={app ?? t(`app.${audience}.name`, locale)}
          end={
            <>
              <Link className="iv-t-footnote" href={exit} locale={locale}>
                {t(exitKey, locale)}
              </Link>
              <AccountArea
                mailbox={mailbox}
                name={me.user.displayName}
                place={placeOf(audience, me, profile, locale)}
                notifications={(notes.body.items ?? []).map((n) => panelNotification(n, locale))}
                unread={counts.status === 200 ? counts.body.unread : undefined}
                locale={locale}
              />
            </>
          }
          locale={locale}
        />
        <main id="contenu" tabIndex={-1} className="iv-portal-journey__main">
          {children}
        </main>
        {footer(
          locale,
          undefined,
          audience === 'partner' ? firmLine(me.firms[0], locale) : undefined,
        )}
      </div>
    </VoxtralDictation>
  )
}

export { portalUrls }

/**
 * The dictation of a journey that draws its own head (the partner's tunnels, D2 `Parcours`): its
 * TextAreas dictate through Voxtral once `core` offers it, as JourneyLayout's do.
 */
export async function JourneyDictation({
  audience,
  children,
}: {
  audience: Audience
  children: ReactNode
}) {
  const dictation = await core.dictation(audience, await caller())
  const dictated = dictation.status === 200 ? dictation.body : {}
  return (
    <VoxtralDictation
      offered={dictated.offered === true}
      longestSeconds={dictated.longestSeconds ?? 120}
      url={DICTATION_PATH}
    >
      {children}
    </VoxtralDictation>
  )
}
