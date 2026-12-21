import type { Locale } from '@1vest/i18n'
import { useState } from 'react'
import {
  BuilderCredit,
  BuilderCreditHere,
  BuilderCreditProvider,
  BuilderFooterLine,
  Button,
  CreditedFooter,
  EntryHome,
  type EntryJourney,
  type EntrySpace,
  GuideLine,
  JourneyRows,
  JourneysPanel,
  PeopleBySpace,
  PeopleList,
  ProjectPitch,
} from '../../src'
import type { Section } from '../types'

// The demonstration's entry (D0 v138): the home, the people by space, the journeys' list and
// detail. The people are the seed's demo profiles; the journeys four of the catalogue.

type P = { locale: Locale }
const fr = (locale: Locale, a: string, b: string) => (locale === 'fr' ? a : b)

const spaces = (locale: Locale): EntrySpace[] => [
  {
    id: 'investor',
    name: fr(locale, 'Espace investisseur', 'Investor space'),
    sub: fr(
      locale,
      'Clients particuliers et investisseurs institutionnels',
      'Individual clients and institutional investors',
    ),
    href: '#investor',
    host: 'investor.1vest.app',
    tab: fr(locale, 'Investisseurs', 'Investors'),
    people: [
      {
        id: 'client-1',
        name: 'Camille Vasseur',
        role: fr(locale, 'Investisseuse, cliente d’un conseiller', 'Investor, adviser’s client'),
        story: fr(locale, 'Six fonds, dossier à jour.', 'Six funds, file up to date.'),
      },
      {
        id: 'lp',
        name: 'Hugues Montclar',
        role: fr(locale, 'Administrateur de l’équipe, Groupe Montclar', 'Team administrator'),
        story: fr(locale, 'Ouvrir un appel de fonds', 'Open a capital call'),
      },
    ],
  },
  {
    id: 'partner',
    name: fr(locale, 'Espace partenaires', 'Partner space'),
    sub: fr(locale, 'Conseillers et dirigeants de cabinet', 'Advisers and firm heads'),
    href: '#partner',
    host: 'partner.1vest.app',
    tab: fr(locale, 'Partenaires', 'Partners'),
    people: [
      {
        id: 'adviser',
        name: 'Julien Abadie',
        role: fr(locale, 'Conseiller, Hélianthe Patrimoine', 'Adviser, Hélianthe Patrimoine'),
        story: fr(locale, 'Prépare la souscription d’un client.', 'Prepares a subscription.'),
      },
    ],
  },
  {
    id: 'backoffice',
    name: 'Back-office',
    sub: fr(locale, 'Équipes de 1vest', '1vest’s teams'),
    href: '#backoffice',
    host: 'bo.1vest.app',
    tab: 'Back-office',
    people: [
      {
        id: 'staff-middle-office',
        name: 'Sarah Benali',
        role: 'Middle office',
        story: fr(locale, 'Contrôle les dossiers et les paiements.', 'Checks files and payments.'),
      },
      {
        id: 'staff-compliance',
        name: 'Isabelle Kerjean',
        role: fr(locale, 'Conformité', 'Compliance'),
        story: fr(locale, 'Revoit les dossiers et le criblage.', 'Reviews files and screening.'),
      },
    ],
  },
]

const journeys = (locale: Locale): EntryJourney[] => [
  {
    id: 'J1',
    kind: 'play',
    title: fr(locale, 'Souscrire pour un client existant', 'Subscribe for an existing client'),
    minutes: 20,
    purpose: fr(
      locale,
      'Le conseiller prépare la souscription et l’envoie à signer ; le client signe ; le back-office contrôle l’ordre.',
      'The adviser prepares the subscription and sends it to sign; the client signs; the back office checks the order.',
    ),
    roles: fr(locale, 'Conseiller, client, middle office', 'Adviser, client, middle office'),
    views: [
      {
        id: 'adviser',
        label: fr(locale, 'Conseiller', 'Adviser'),
        who: fr(locale, 'Avec Julien Abadie, conseiller', 'With Julien Abadie, adviser'),
        steps: [
          {
            text: fr(locale, 'Conseiller : choisir le client', 'Adviser: choose'),
            space: 'partner',
          },
          { text: fr(locale, 'Conseiller : envoyer à signer', 'Adviser: send'), space: 'partner' },
          { text: fr(locale, 'Client : signer l’ordre', 'Client: sign'), space: 'investor' },
          { text: 'Middle office : contrôler', space: 'backoffice' },
        ],
      },
    ],
    choice: 'start',
    progress: { state: 'doing', step: 3, steps: 4 },
  },
  {
    id: 'J5',
    kind: 'play',
    title: fr(locale, 'Demander un rachat', 'Request a redemption'),
    minutes: 8,
    purpose: fr(locale, 'Le client demande le rachat de ses parts.', 'The client requests it.'),
    roles: fr(locale, 'Client, conseiller, middle office', 'Client, adviser, middle office'),
    views: [
      {
        id: 'client',
        label: 'Client',
        who: fr(locale, 'Avec le client du parcours', 'With the journey’s client'),
        steps: [
          { text: fr(locale, 'Client : demander un rachat', 'Client: request'), space: 'investor' },
          { text: 'Middle office : exécuter', space: 'backoffice' },
        ],
      },
      {
        id: 'adviser',
        label: fr(locale, 'Conseiller', 'Adviser'),
        who: fr(locale, 'Avec Julien Abadie, conseiller', 'With Julien Abadie, adviser'),
        steps: [
          { text: fr(locale, 'Conseiller : préparer', 'Adviser: prepare'), space: 'partner' },
          { text: fr(locale, 'Client : confirmer', 'Client: confirm'), space: 'investor' },
        ],
      },
    ],
    choice: 'start',
    progress: { state: 'new' },
  },
  {
    id: 'X1',
    kind: 'explore',
    title: fr(locale, 'Mon portefeuille et mes documents', 'My portfolio and documents'),
    minutes: 5,
    purpose: fr(locale, 'Six fonds et un rapport.', 'Six funds and a report.'),
    roles: fr(locale, 'Investisseuse', 'Investor'),
    views: [
      {
        id: 'client',
        label: 'Client',
        who: 'Camille Vasseur',
        steps: [
          { text: fr(locale, 'Lire l’accueil', 'Read the home'), space: 'investor' },
          { text: fr(locale, 'Ouvrir le portefeuille', 'Open the portfolio'), space: 'investor' },
        ],
      },
    ],
    progress: { state: 'done' },
  },
  {
    id: 'J8',
    kind: 'play',
    title: fr(locale, 'Annoncer et payer une distribution', 'Announce and pay a distribution'),
    minutes: 10,
    purpose: fr(
      locale,
      'Le middle office annonce et paie.',
      'The middle office announces and pays.',
    ),
    roles: 'Middle office',
    views: [
      {
        id: 'middle',
        label: 'Middle office',
        who: 'Sarah Benali',
        steps: [{ text: 'Middle office : annoncer', space: 'backoffice' }],
      },
    ],
    availability: 'played',
    shared: true,
    progress: { state: 'new' },
  },
]

const actions = {
  onStart: async () => false,
  onResume: () => undefined,
  onRead: async () => false,
}

function Home({ locale }: P) {
  return (
    <EntryHome
      spaces={spaces(locale)}
      journeys={journeys(locale)}
      onPick={() => undefined}
      actions={actions}
      seen="#vu"
      signIn="#connexion"
      progress={{ done: 1, doing: 1 }}
      pitch={
        <ProjectPitch offered onFree={() => undefined} onGuide={() => undefined} locale={locale} />
      }
      locale={locale}
    />
  )
}

// With a video (`demo.video.url` set): the thumbnail plays it at once, large.
function PitchWithVideo({ locale }: P) {
  return (
    <div className="iv-entry">
      <ProjectPitch
        video="https://player.vimeo.com/video/76979871"
        offered
        onFree={() => undefined}
        onGuide={() => undefined}
        locale={locale}
      />
    </div>
  )
}

// D0 v167: the builder's signature, under the diagram of the window and at the foot of a page.
function Signature({ locale }: P) {
  const links = { linkedin: '#linkedin', website: '#site' }
  return (
    <BuilderCreditProvider value={{ links, photo: undefined }}>
      <BuilderCredit links={links} locale={locale} />
      <BuilderCreditHere locale={locale} />
      <CreditedFooter
        hrefs={{ legal: '#l', privacy: '#p', accessibility: '#a', about: '#b' }}
        locale={locale}
      />
      <BuilderFooterLine links={{ website: '#site' }} locale={locale} />
    </BuilderCreditProvider>
  )
}

function ByTabs({ locale }: P) {
  return (
    <div className="iv-entry">
      <PeopleBySpace
        spaces={spaces(locale)}
        open="partner"
        current="adviser"
        onPick={() => undefined}
        locale={locale}
      />
    </div>
  )
}

function Lists({ locale }: P) {
  return (
    <div className="iv-entry">
      <PeopleList spaces={spaces(locale).slice(0, 1)} onPick={() => undefined} locale={locale} />
      <JourneyRows
        journeys={journeys(locale)}
        onOpen={() => undefined}
        hrefOf={(id) => `#${id}`}
        locale={locale}
      />
    </div>
  )
}

function Panel({ locale }: P) {
  const [open, setOpen] = useState(false)
  const [journey, setJourney] = useState<string>()
  return (
    <div className="iv-entry">
      <GuideLine count={4} onChoose={() => setOpen(true)} locale={locale} />
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {fr(locale, 'Ouvrir le panneau', 'Open the panel')}
      </Button>
      <JourneysPanel
        open={open}
        onClose={() => setOpen(false)}
        journeys={journeys(locale)}
        journey={journey}
        onJourney={setJourney}
        list
        progress={{ done: 1, total: 4 }}
        actions={actions}
        hrefOf={(id) => `#${id}`}
        locale={locale}
      />
    </div>
  )
}

export const entrySections: Section[] = [
  {
    id: 'entry',
    title: 'The demonstration’s entry (D0 v138)',
    specimens: [
      {
        name: 'EntryHome and ProjectPitch',
        covers: ['EntryHome', 'ProjectPitch'],
        wide: true,
        Demo: Home,
      },
      { name: 'ProjectPitch with a video', covers: ['ProjectPitch'], Demo: PitchWithVideo },
      {
        name: 'BuilderCredit',
        covers: [
          'BuilderCredit',
          'BuilderCreditHere',
          'BuilderCreditProvider',
          'BuilderFooterLine',
          'CreditedFooter',
        ],
        Demo: Signature,
      },
      { name: 'PeopleBySpace', covers: ['PeopleBySpace'], wide: true, Demo: ByTabs },
      { name: 'PeopleList and JourneyRows', covers: ['PeopleList', 'JourneyRows'], Demo: Lists },
      { name: 'JourneysPanel and GuideLine', covers: ['JourneysPanel', 'GuideLine'], Demo: Panel },
    ],
  },
]
