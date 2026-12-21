import type { Locale } from '@1vest/i18n'
import { useEffect, useRef, useState } from 'react'
import {
  AppRelay,
  Button,
  DemoMailButton,
  DemoMailbox,
  Ecosystem,
  GuideBubble,
  GuideCard,
  type GuideCorner,
  GuideDock,
  GuideFilled,
  GuideLeave,
  GuideMenu,
  GuideShare,
  GuideShowPill,
  GuideTag,
  IntroVideo,
  IntroVideoAgain,
  IntroVideoDialog,
  type JourneyCardData,
  JourneyCatalog,
  JourneyEnd,
  JourneyFrame,
  JourneyKindTag,
  JourneyProgress,
  JourneysSeen,
  MailView,
  ResetCancelledToast,
  ResetDialog,
  type ResetDialogState,
  ResetDoneToast,
  ResetToast,
  RoleRelay,
  SalesforceFeed,
} from '../../src'
import { people } from '../data'
import type { Section } from '../types'

// The demonstration layer of the guided journeys (D0 v120 to v125; PRD 50, DL-01 to DL-16). The
// people are the seed's personas; the journeys are four of the catalogue, as D0 writes them.

type P = { locale: Locale }
const fr = (locale: Locale, a: string, b: string) => (locale === 'fr' ? a : b)

const journeys = (locale: Locale): JourneyCardData[] => [
  {
    id: 'X1',
    kind: 'explore',
    title: fr(locale, 'Le portefeuille d’une investisseuse', 'An investor’s portfolio'),
    minutes: 5,
    spaces: ['investor'],
    who: fr(locale, `${people.client}, investisseuse`, `${people.client}, investor`),
    professions: ['retail'],
    progress: { state: 'done' },
  },
  {
    id: 'J1',
    kind: 'play',
    title: fr(locale, 'Souscrire pour un client existant', 'Subscribe for an existing client'),
    minutes: 20,
    spaces: ['partner', 'investor', 'backoffice'],
    who: fr(
      locale,
      `Commence avec ${people.adviser}, conseiller`,
      `Starts with ${people.adviser}, adviser`,
    ),
    professions: ['adviser', 'retail', 'middle', 'compliance'],
    entryNames: fr(
      locale,
      'conseiller, client, middle office, conformité',
      'adviser, client, middle office, compliance',
    ),
    entries: [
      {
        id: 'adviser',
        label: fr(locale, 'Conseiller : préparer la souscription', 'Adviser: prepare it'),
        professions: ['adviser'],
      },
      {
        id: 'client',
        label: fr(locale, 'Client : signer', 'Client: sign'),
        professions: ['retail'],
      },
      {
        id: 'middle',
        label: fr(
          locale,
          'Middle office : contrôler un ordre signé, puis rapprocher le paiement',
          'Middle office: check a signed order, then match the payment',
        ),
        professions: ['middle'],
      },
      {
        id: 'compliance',
        label: fr(
          locale,
          'Conformité : lever une correspondance du criblage',
          'Compliance: clear a screening match',
        ),
        professions: ['compliance'],
      },
    ],
    progress: { state: 'doing', step: 3, steps: 8 },
  },
  {
    id: 'J8',
    kind: 'play',
    title: fr(locale, 'Centraliser les rachats', 'Centralise the redemptions'),
    minutes: 10,
    spaces: ['backoffice', 'investor', 'partner'],
    who: fr(
      locale,
      `Commence avec ${people.middle}, middle office`,
      `Starts with ${people.middle}, middle office`,
    ),
    professions: ['middle', 'retail', 'adviser'],
    progress: { state: 'new' },
    availability: 'busy',
  },
  {
    id: 'X7',
    kind: 'explore',
    title: fr(locale, 'La conformité au quotidien', 'Compliance, day to day'),
    minutes: 6,
    spaces: ['partner', 'backoffice'],
    who: fr(locale, 'Benoît Lormel ou Camille Rochebrune', 'Benoît Lormel or Camille Rochebrune'),
    professions: ['compliance'],
    progress: { state: 'new' },
    availability: 'off',
  },
]

const steps = (locale: Locale) =>
  locale === 'fr'
    ? ['Choisir le client', 'Choisir le fonds', 'Saisir le montant', 'Envoyer au client']
    : ['Choose the client', 'Choose the fund', 'Enter the amount', 'Send to the client']

function Catalogue({ locale }: P) {
  return (
    <JourneyCatalog
      journeys={journeys(locale)}
      onStart={async () => true}
      onResume={() => undefined}
      onRead={() => undefined}
      locale={locale}
    />
  )
}

/** D0 v130: the day's files to play used up, the visitor's: « Commencer » and « Rejouer » off. */
function CatalogueFull({ locale, whose = 'mine' }: P & { whose?: 'mine' | 'all' }) {
  const full = { whose, perVisitor: 20, perDay: 400 }
  return (
    <JourneyCatalog
      journeys={[
        ...journeys(locale).map((j) => (j.kind === 'play' ? { ...j, full } : j)),
        // As the frame draws it: a journey to play not started, and one played to its end.
        {
          id: 'J3',
          kind: 'play',
          title: fr(locale, 'Ouvrir un compte seul', 'Open an account alone'),
          minutes: 15,
          spaces: ['investor', 'backoffice'],
          who: fr(locale, 'Un nouveau client, sans conseiller', 'A new client, with no adviser'),
          professions: ['retail', 'compliance'],
          progress: { state: 'new' },
          full,
        },
        {
          id: 'J2',
          kind: 'play',
          title: fr(locale, 'Créer un nouveau client', 'Create a new client'),
          minutes: 15,
          spaces: ['partner', 'investor', 'backoffice'],
          who: fr(
            locale,
            `Commence avec ${people.adviser}, conseiller`,
            `Starts with ${people.adviser}, adviser`,
          ),
          professions: ['adviser', 'retail', 'compliance'],
          entryNames: fr(locale, 'conseiller, client, conformité', 'adviser, client, compliance'),
          entries: (['adviser', 'client', 'compliance'] as const).map((id) => ({
            id,
            label: id,
            professions: [id === 'client' ? 'retail' : id],
          })),
          progress: { state: 'done' },
          full,
        },
      ]}
      onStart={async () => true}
      onResume={() => undefined}
      onRead={() => undefined}
      locale={locale}
    />
  )
}

function Progress({ locale }: P) {
  return (
    <JourneyProgress
      done={3}
      total={16}
      collections={[
        { id: 'spaces', done: 2, of: 3 },
        { id: 'professions', done: 4, of: 7 },
        { id: 'thread', done: 1, of: 1 },
      ]}
      seen={<IntroVideoAgain onWatch={() => undefined} locale={locale} />}
      locale={locale}
    />
  )
}

function Seen({ locale }: P) {
  return (
    <JourneysSeen
      doing={[
        {
          id: 'J1',
          kind: 'play',
          title: journeys(locale)[1]?.title ?? '',
          step: 3,
          steps: 8,
          onAction: () => undefined,
        },
      ]}
      done={[
        {
          id: 'X1',
          kind: 'explore',
          title: journeys(locale)[0]?.title ?? '',
          doneOn: fr(locale, '7 déc. 2026', '7 Dec 2026'),
          onAction: () => undefined,
        },
      ]}
      locale={locale}
    />
  )
}

/** D0 v159: the message of a reset on an open page, its real-account line, cancelled. */
function ResetToasts({ locale }: P) {
  return (
    <div style={{ display: 'grid', gap: 12, maxWidth: 420 }}>
      <ResetToast seconds={8} locale={locale} />
      <ResetToast seconds={6} reader="kept" locale={locale} />
      <ResetToast seconds={4} reader="erased" locale={locale} />
      <ResetCancelledToast onClose={() => undefined} locale={locale} />
      {/* D0 v160, v161: while it runs, by reader, then done. */}
      <ResetToast seconds={0} running locale={locale} />
      <ResetToast seconds={0} running reader="kept" locale={locale} />
      <ResetToast seconds={0} running reader="erased" locale={locale} />
      <ResetDoneToast href="#connexion" locale={locale} />
      <ResetDoneToast href="#" onReload={() => undefined} locale={locale} />
    </div>
  )
}

/** D0 v159: a played card's « Remettre la démo à zéro et rejouer », its dialog by state. */
function Replay({ locale }: P) {
  const [state, setState] = useState<ResetDialogState | null>(null)
  const played = journeys(locale).map((j) =>
    j.id === 'J8' ? { ...j, availability: 'played' as const } : j,
  )
  const open = (next: ResetDialogState) => () => setState(next)
  return (
    <>
      <p style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button
          variant="secondary"
          onClick={open({ phase: 'confirm', active: { people: 3, inJourney: 1 } })}
        >
          {fr(locale, 'Personnes actives', 'People active')}
        </Button>
        <Button
          variant="secondary"
          onClick={open({ phase: 'confirm', active: { people: 0, inJourney: 0 } })}
        >
          {fr(locale, 'Personne', 'Nobody')}
        </Button>
        <Button variant="secondary" onClick={open({ phase: 'confirm', active: null })}>
          {fr(locale, 'Illisible', 'Unread')}
        </Button>
        <Button variant="secondary" onClick={open({ phase: 'counting', seconds: 7 })}>
          {fr(locale, 'Compte à rebours', 'Countdown')}
        </Button>
        <Button variant="secondary" onClick={open({ phase: 'running' })}>
          {fr(locale, 'En cours', 'Running')}
        </Button>
        <Button variant="secondary" onClick={open({ phase: 'failed' })}>
          {fr(locale, 'Échec', 'Failure')}
        </Button>
      </p>
      <JourneyCatalog
        journeys={played.filter((j) => j.id === 'J8')}
        onStart={async () => true}
        onRead={() => undefined}
        onReset={() => setState({ phase: 'confirm', active: { people: 3, inJourney: 1 } })}
        locale={locale}
      />
      <ResetDialog
        open={state !== null}
        journey={played.find((j) => j.id === 'J8')?.title ?? ''}
        state={state ?? { phase: 'reading' }}
        onConfirm={() => setState({ phase: 'counting', seconds: 10 })}
        onClose={() => setState(null)}
        onAbort={() => setState(null)}
        locale={locale}
      />
    </>
  )
}

function Video({ locale }: P) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <IntroVideo onWatch={() => setOpen(true)} locale={locale} />
      <IntroVideoDialog
        open={open}
        onClose={() => setOpen(false)}
        src="https://player.vimeo.com/video/76979871"
        onChoose={() => setOpen(false)}
        locale={locale}
      />
    </>
  )
}

function Tags({ locale }: P) {
  return (
    <p style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <GuideTag locale={locale} />
      <GuideTag demo locale={locale} />
      <JourneyKindTag kind="explore" locale={locale} />
      <JourneyKindTag kind="play" locale={locale} />
      <GuideFilled locale={locale} />
    </p>
  )
}

function Card({ locale }: P) {
  const [folded, setFolded] = useState(false)
  const [validated, setValidated] = useState(false)
  // D0 v137: the grip, « Place du guide » in its menu; in a page, the dock takes the corner.
  const [corner, setCorner] = useState<GuideCorner>('bottom-right')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'flex-start' }}>
      <GuideCard
        journey={journeys(locale)[1]?.title ?? ''}
        step={3}
        steps={steps(locale)}
        instruction={fr(
          locale,
          'Saisissez 25 000 € puis passez à la suite.',
          'Enter €25,000, then go on.',
        )}
        validated={validated}
        status={validated ? fr(locale, 'Montant saisi', 'Amount entered') : undefined}
        newMail={1}
        example={{ done: validated, onFill: () => setValidated(true) }}
        folded={folded}
        menu={{ items: [] }}
        place={{ corner, onMove: setCorner }}
        onFold={setFolded}
        onNext={() => setValidated(false)}
        onMailbox={() => undefined}
        locale={locale}
      />
      <GuideShowPill onShow={() => undefined} locale={locale} />
    </div>
  )
}

function Relay({ locale }: P) {
  return (
    <GuideCard
      journey={journeys(locale)[1]?.title ?? ''}
      step={4}
      steps={steps(locale)}
      instruction={fr(locale, 'La souscription part chez le client.', 'It goes to the client.')}
      validated={false}
      relay={{
        who: people.client,
        what: fr(locale, 'Cliente, espace investisseur', 'Client, investor space'),
        action: fr(locale, 'Continuer avec Camille', 'Continue with Camille'),
        onGo: () => undefined,
        onLater: () => undefined,
      }}
      notice={{ to: people.client, subject: fr(locale, 'Votre souscription', 'Your subscription') }}
      folded={false}
      menu={{ items: [] }}
      onFold={() => undefined}
      onNext={() => undefined}
      onMailbox={() => undefined}
      locale={locale}
    />
  )
}

function Menu({ locale }: P) {
  const [on, setOn] = useState(true)
  return (
    <div style={{ position: 'relative', minHeight: 320 }}>
      <GuideMenu
        label={fr(locale, 'Parcours guidés', 'Guided journeys')}
        items={[
          {
            icon: 'history',
            label: fr(locale, 'Les parcours', 'The journeys'),
            onSelect: () => {},
          },
          {
            icon: 'mail',
            label: fr(locale, 'Boîte de démonstration', 'Demo mailbox'),
            badge: '2',
            onSelect: () => {},
          },
          'separator',
          {
            icon: 'visibility',
            label: fr(locale, 'Ce que j’ai vu', 'What I saw'),
            onSelect: () => {},
          },
        ]}
        others={{ on, onToggle: setOn }}
        note
        banner
        onClose={() => undefined}
        locale={locale}
      />
    </div>
  )
}

function Bubble({ locale }: P) {
  const ref = useRef<HTMLButtonElement>(null)
  const [target, setTarget] = useState<HTMLElement | null>(null)
  useEffect(() => setTarget(ref.current), [])
  return (
    <div style={{ padding: '48px 0 96px' }}>
      <button ref={ref} type="button" className="iv-button iv-button--primary">
        {fr(locale, 'Envoyer au client', 'Send to the client')}
      </button>
      {target && (
        <GuideBubble
          target={target}
          text={fr(locale, 'Envoyez-la au client.', 'Send it to the client.')}
          locale={locale}
        />
      )}
    </div>
  )
}

function Diagram({ locale }: P) {
  return (
    <div style={{ background: 'var(--ink)', padding: 16, borderRadius: 8 }}>
      <Ecosystem from="partner" to="investor" path locale={locale} />
    </div>
  )
}

function Relays({ locale }: P) {
  // D0 v165: the file's travel, played again at each press.
  const [run, setRun] = useState(0)
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <Button variant="secondary" onClick={() => setRun((n) => n + 1)}>
        {fr(locale, 'Jouer le relais animé', 'Play the animated relay')}
      </Button>
      {run > 0 && (
        <div style={{ position: 'relative', height: 440 }}>
          <AppRelay
            key={run}
            from="partner"
            to="backoffice"
            who={people.client}
            onDone={() => setRun(0)}
            still={false}
            locale={locale}
          />
        </div>
      )}
      <div style={{ position: 'relative', height: 440 }}>
        <AppRelay
          from="partner"
          to="investor"
          who={people.client}
          onDone={() => undefined}
          still
          locale={locale}
        />
      </div>
      <div style={{ position: 'relative', height: 280 }}>
        <RoleRelay
          from={{ name: people.middle, role: 'Middle office', app: 'Back-office' }}
          to={{
            name: people.compliance,
            role: fr(locale, 'Conformité', 'Compliance'),
            app: 'Back-office',
          }}
          onDone={() => undefined}
          still
          locale={locale}
        />
      </div>
    </div>
  )
}

/** D0 v164: the top bar's mailbox, none, one and twelve new e-mails (« 9+ »). */
function MailButtons({ locale }: P) {
  return (
    <div className="iv-webshell__end">
      {[0, 1, 12].map((count) => (
        <DemoMailButton key={count} count={count} onOpen={() => undefined} locale={locale} />
      ))}
    </div>
  )
}

function Mailbox({ locale }: P) {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState<string>()
  const [unread, setUnread] = useState<'loading' | 'failed' | undefined>()
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {fr(locale, 'Ouvrir la boîte de démonstration', 'Open the demo mailbox')}
      </Button>{' '}
      <Button variant="secondary" onClick={() => setUnread('failed')}>
        {fr(locale, 'La liste n’a pas pu être lue (v127)', 'The list could not be read (v127)')}
      </Button>
      <DemoMailbox
        open={unread !== undefined}
        onClose={() => setUnread(undefined)}
        items={[]}
        onOpenItem={() => undefined}
        list={unread}
        onRetry={() => setUnread('loading')}
        locale={locale}
      />
      <DemoMailbox
        open={open}
        onClose={() => setOpen(false)}
        items={[
          {
            id: 'm1',
            to: people.client,
            subject: fr(locale, 'Une souscription vous attend', 'A subscription awaits you'),
            time: '14:02',
            unread: true,
          },
          {
            id: 'm2',
            to: people.adviser,
            subject: fr(locale, 'Votre code de connexion', 'Your sign-in code'),
            time: '13:58',
          },
        ]}
        current={current}
        onOpenItem={setCurrent}
        message={
          current ? (
            <MailView
              subject={fr(locale, 'Une souscription vous attend', 'A subscription awaits you')}
              address="demo@1vest.app"
              to={people.client}
              time="07/12/2026 14:02"
              locale={locale}
            >
              <p>{fr(locale, 'Bonjour Camille,', 'Hello Camille,')}</p>
            </MailView>
          ) : undefined
        }
        locale={locale}
      />
    </>
  )
}

function Ends({ locale }: P) {
  const [end, setEnd] = useState(false)
  const [share, setShare] = useState(false)
  const [leave, setLeave] = useState(false)
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <Button variant="secondary" onClick={() => setEnd(true)}>
        {fr(locale, 'Fin d’un parcours', 'End of a journey')}
      </Button>
      <Button variant="secondary" onClick={() => setShare(true)}>
        {fr(locale, 'Partager le dossier', 'Share the file')}
      </Button>
      <Button variant="secondary" onClick={() => setLeave(true)}>
        {fr(locale, 'Quitter le parcours', 'Leave the journey')}
      </Button>
      <JourneyEnd
        open={end}
        onClose={() => setEnd(false)}
        kind="play"
        title={journeys(locale)[1]?.title ?? ''}
        seen={steps(locale)}
        next={[
          {
            kind: fr(locale, 'À jouer', 'To play'),
            title: fr(locale, 'Centraliser les rachats', 'Centralise the redemptions'),
            meta: '10 min',
            onStart: () => setEnd(false),
          },
        ]}
        free={[fr(locale, 'Le lexique', 'The lexicon')]}
        stamp={{ id: 'thread', done: 1, of: 1 }}
        onShare={() => setShare(true)}
        onHome={() => setEnd(false)}
        locale={locale}
      />
      <GuideShare
        open={share}
        onClose={() => setShare(false)}
        href="https://1vest.app/parcours/rejoindre#exemple"
        qr={<span>{'QR'}</span>}
        locale={locale}
      />
      <GuideLeave
        open={leave}
        step={3}
        onCancel={() => setLeave(false)}
        onLeave={() => setLeave(false)}
        locale={locale}
      />
    </div>
  )
}

function Salesforce({ locale }: P) {
  const [folded, setFolded] = useState(false)
  const updates = [
    [
      fr(
        locale,
        'Opportunité créée : Scale-up IV, Corbélie Participations SAS, « Lancée par le LP ».',
        'Opportunity created: Scale-up IV, Corbélie Participations SAS, « Launched by the LP ».',
      ),
      fr(
        locale,
        'Tâche « Prendre contact » pour le commercial du groupe.',
        'Task « Get in touch » for the group’s sales contact.',
      ),
    ],
    [
      fr(
        locale,
        'L’opportunité passe à « KYB en cours ».',
        'The opportunity moves to « KYB in progress ».',
      ),
    ],
    [],
  ]
  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 380 }}>
      <SalesforceFeed
        step={2}
        updates={updates}
        folded={folded}
        onFold={setFolded}
        locale={locale}
      />
      <SalesforceFeed step={3} updates={updates} onFold={() => undefined} locale={locale} />
      <SalesforceFeed
        step={2}
        updates={updates}
        folded
        sheet
        onFold={() => undefined}
        locale={locale}
      />
    </div>
  )
}

function Dock({ locale }: P) {
  return (
    <div style={{ position: 'relative', height: 120, transform: 'translateZ(0)' }}>
      <JourneyFrame />
      <GuideDock pill>
        <GuideShowPill onShow={() => undefined} locale={locale} />
      </GuideDock>
    </div>
  )
}

export const guideSections: Section[] = [
  {
    id: 'guide',
    title: 'Guided journeys (D0 v120 to v125)',
    specimens: [
      {
        name: 'JourneyCatalog: four journeys, done, in progress, busy, unavailable; the chips',
        covers: ['JourneyCatalog', 'JourneyCard'],
        wide: true,
        Demo: Catalogue,
      },
      {
        name: 'JourneyCatalog: the day’s files to play used up (D0 v130)',
        covers: ['JourneyCatalog', 'JourneyCard'],
        wide: true,
        Demo: CatalogueFull,
      },
      {
        name: 'JourneyCatalog: the platform’s files of the day all taken (D0 v130)',
        covers: ['JourneyCatalog', 'JourneyCard'],
        wide: true,
        Demo: ({ locale }: P) => <CatalogueFull locale={locale} whose="all" />,
      },
      {
        name: 'JourneyProgress, the video seen again',
        covers: ['JourneyProgress', 'IntroVideoAgain'],
        Demo: Progress,
      },
      { name: 'JourneysSeen: « Ce que j’ai vu »', covers: ['JourneysSeen'], Demo: Seen },
      {
        name: 'IntroVideo and its window',
        covers: ['IntroVideo', 'IntroVideoDialog'],
        Demo: Video,
      },
      {
        name: 'GuideTag, JourneyKindTag, GuideFilled',
        covers: ['GuideTag', 'JourneyKindTag', 'GuideFilled'],
        Demo: Tags,
      },
      {
        name: 'GuideCard: a step, its example, folded into the pill',
        covers: ['GuideCard', 'GuideShowPill'],
        Demo: Card,
      },
      { name: 'GuideCard: the relay to another person', covers: [], Demo: Relay },
      { name: 'GuideMenu: the banner’s, its switch and note', covers: ['GuideMenu'], Demo: Menu },
      { name: 'GuideBubble on its target', covers: ['GuideBubble'], Demo: Bubble },
      { name: 'Ecosystem: the path', covers: ['Ecosystem'], Demo: Diagram },
      {
        name: 'AppRelay and RoleRelay, still',
        covers: ['AppRelay', 'RoleRelay'],
        wide: true,
        Demo: Relays,
      },
      { name: 'DemoMailbox', covers: ['DemoMailbox'], Demo: Mailbox },
      { name: 'DemoMailButton', covers: ['DemoMailButton'], Demo: MailButtons },
      {
        name: 'ResetToast, ResetCancelledToast, ResetDoneToast: a reset on an open page (D0 v159-v161)',
        covers: ['ResetToast', 'ResetCancelledToast', 'ResetDoneToast'],
        Demo: ResetToasts,
      },
      {
        name: 'ResetDialog: « Remettre la démo à zéro et rejouer » on a played card (D0 v159)',
        covers: ['ResetDialog'],
        Demo: Replay,
      },
      {
        name: 'SalesforceFeed: open, a step with no update, the pill, the phone strip (D0 v133)',
        covers: ['SalesforceFeed'],
        Demo: Salesforce,
      },
      {
        name: 'JourneyEnd, GuideShare, GuideLeave',
        covers: ['JourneyEnd', 'GuideShare', 'GuideLeave'],
        Demo: Ends,
      },
      {
        name: 'JourneyFrame and GuideDock (fixed on a page; here, in a box)',
        covers: ['JourneyFrame', 'GuideDock'],
        Demo: Dock,
      },
    ],
  },
]
