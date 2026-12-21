import type { Locale } from '@1vest/i18n'
import { type CSSProperties, useRef, useState } from 'react'
import {
  AccountMenu,
  Amount,
  AmountsToggle,
  AppBreadcrumb,
  AppFooter,
  AppLock,
  AppShell,
  AppTabs,
  AppTabsNav,
  Avatar,
  Badge,
  BarChart,
  BirthPlace,
  type BirthPlaceValue,
  BottomSheet,
  Button,
  ButtonLink,
  Check,
  ChoiceGroup,
  CollapsibleWebShell,
  Combobox,
  DataTable,
  DateField,
  DateRangeField,
  DateTimeField,
  DemoHome,
  Dialog,
  type DictationEngine,
  DictationProvider,
  Disclosure,
  Disclosures,
  DocumentOpened,
  DocumentPanel,
  type DocumentPanelKind,
  DocumentRow,
  DocumentViewer,
  EmptyState,
  EntitySwitcher,
  ErrorState,
  FillableInput,
  FormSummary,
  firstField,
  formatDate,
  HelpLink,
  HelpPanel,
  Icon,
  IconButton,
  InfoTip,
  KeyValue,
  LexiconPanel,
  Link,
  List,
  ListItem,
  Menu,
  NavBar,
  OtpField,
  PageActions,
  Pagination,
  PanelSection,
  PasswordField,
  PhoneField,
  Progress,
  Prose,
  RadioCard,
  RadioCards,
  ResizeHandle,
  type RowGuard,
  RowPanel,
  SearchField,
  SegmentedControl,
  Select,
  SideNav,
  SidePanel,
  SignIn,
  SignInDivider,
  Skeleton,
  SkeletonCard,
  SkeletonList,
  SkeletonTable,
  Spinner,
  StatusBanner,
  Stepper,
  SummaryCard,
  Switch,
  TabBar,
  TermHelp,
  TextArea,
  TextButton,
  TextField,
  Toast,
  throughGuard,
  tx,
  ViewerPage,
  vars,
  WebShell,
  WithHelp,
} from '../../src'
import { entities, eur, firm, funds, pct, people, perimeters } from '../data'
import { communes, countries, nationalities } from '../places'
import type { Section } from '../types'

type P = { locale: Locale }

const navItems = [
  { href: '#home', label: 'Accueil', icon: 'home' as const, current: true },
  { href: '#portfolio', label: 'Portefeuille', icon: 'portfolio' as const },
  { href: '#documents', label: 'Documents', icon: 'folder' as const },
  { href: '#account', label: 'Compte', icon: 'account' as const },
]

/**
 * What is left rolls up to the menu (D0 v85): a subscription to sign puts « 1 » in orange on
 * « Portefeuille »; two unread documents, a neutral « 2 ».
 */
const countedNav = navItems.map((item) =>
  item.href === '#portfolio'
    ? // Mixed levels (D0 v90): « 2 », red, said « , 2 actions : 1 urgente, 1 à faire ».
      { ...item, parts: { block: 1, todo: 1 } }
    : item.href === '#documents'
      ? { ...item, count: 2, said: ', 2 documents non lus' }
      : item.href === '#account'
        ? { ...item, count: 1, level: 'info' as const }
        : item,
)

/** The bell's notifications (D0 v85): what happened, and where it leads. */
function Account({ locale }: P) {
  const [read, setRead] = useState(false)
  return (
    <AccountMenu
      name={people.client}
      place="Espace investisseur"
      entries={[
        { label: 'Profil', icon: 'person', href: '#profil' },
        { label: 'Sécurité et préférences', icon: 'shield-check', href: '#securite' },
        'separator',
        { label: 'Changer de profil', icon: 'swap', href: '#personas', hint: 'Démonstration' },
        'separator',
        { label: 'Se déconnecter', icon: 'logout', href: '#sortie' },
      ]}
      notifications={[
        {
          id: 'sign',
          href: '#operations',
          text: 'Votre souscription est prête à signer',
          when: 'Aujourd’hui à 09:12',
          read,
        },
        {
          id: 'doc',
          href: '#documents',
          text: 'Un nouveau document est disponible',
          when: 'Hier à 18:40',
          state: 'resolved',
          read,
        },
        {
          id: 'reply',
          href: '#messages',
          text: 'Votre conseiller a répondu à votre demande',
          when: 'Le 25/11/2026',
          state: 'resolved',
          read: true,
        },
      ]}
      notificationsHref="#notifications"
      onMarkAllRead={() => setRead(true)}
      locale={locale}
    />
  )
}

function Buttons() {
  const [busy, setBusy] = useState(false)
  return (
    <div className="iv-vstack">
      <div className="iv-hstack">
        <Button>{'Continuer'}</Button>
        <Button variant="secondary">{'Plus tard'}</Button>
        <Button variant="tertiary">{'Voir le détail'}</Button>
        <Button variant="danger">{'Supprimer'}</Button>
      </div>
      <div className="iv-hstack">
        <Button size="sm" icon="download">
          {'Télécharger'}
        </Button>
        <Button size="lg" busy={busy} onClick={() => setBusy(true)}>
          {'Signer'}
        </Button>
        <Button disabled>{'Indisponible'}</Button>
        <ButtonLink href="#funds" variant="secondary" icon="chevron-right">
          {'Voir les fonds'}
        </ButtonLink>
      </div>
    </div>
  )
}

// The gallery's dictation: an example sentence written word by word, as D0's first preview does.
const sentence = 'Le client indique que les fonds viennent de la vente de sa résidence secondaire.'
const spoken: DictationEngine = (on) => {
  const words = sentence.split(' ')
  let at = 0
  const timer = setInterval(() => {
    const word = words[at++]
    if (word) on.words(word)
    else {
      clearInterval(timer)
      on.end()
    }
  }, 350)
  return () => clearInterval(timer)
}
// A recognition that fails, as D0 v84 draws: the microphone refused, none found, the line cut.
const failing =
  (why: 'refused' | 'missing' | 'cut'): DictationEngine =>
  (on) => {
    setTimeout(() => on.failed(why), why === 'cut' ? 1_200 : 0)
    return () => undefined
  }
const refusing = failing('refused')

/**
 * D0 v116's third state: « Ouvrir les réglages », then back from them with the microphone allowed
 * (the portal reads it on return): the message goes and « Micro autorisé » is said.
 */
function SettingsReturn({ locale }: P) {
  const [allowed, setAllowed] = useState(false)
  return (
    <TextArea
      label="Retour des réglages"
      dictation={refusing}
      micRefusal={
        allowed
          ? undefined
          : { place: 'app', canAsk: false, onOpenSettings: () => setAllowed(true) }
      }
      locale={locale}
    />
  )
}

/** TextArea (D0 v81): a long text always offers dictation, the microphone in the field's corner. */
function TextAreas({ locale }: P) {
  const [reason, setReason] = useState('')
  const [origin, setOrigin] = useState(
    'Pièce d’identité lue, adresse confirmée par une facture de moins de trois mois. Le client indique que les fonds viennent de la vente',
  )
  const [comment, setComment] = useState('Merci de nous envoyer')
  return (
    // The screen gives the recognition once; here the example sentence, as D0's first preview.
    <DictationProvider engine={spoken}>
      <div className="iv-stack" style={{ maxWidth: 420 }}>
        <TextArea
          label="Motif de la décision"
          help="Obligatoire. Il reste au dossier."
          value={reason}
          onChange={setReason}
          locale={locale}
        />
        <TextArea label="Origine des fonds" value={origin} onChange={setOrigin} locale={locale} />
        <TextArea
          label="Commentaire pour le client"
          value={comment}
          onChange={setComment}
          dictation={refusing}
          locale={locale}
        />
        {/* In the app (D0 v116): the phone's settings allow the microphone, or it is asked again. */}
        <TextArea
          label="Précisions sur votre situation"
          dictation={refusing}
          micRefusal={{ place: 'app', canAsk: false, onOpenSettings: () => undefined }}
          locale={locale}
        />
        <SettingsReturn locale={locale} />
        <TextArea
          label="Question pour votre conseiller"
          dictation={refusing}
          micRefusal={{ place: 'app', canAsk: true, onOpenSettings: () => undefined }}
          locale={locale}
        />
        <TextArea
          label="Réponse au conseiller"
          defaultValue="Le justificatif est reçu."
          dictation={failing('missing')}
          locale={locale}
        />
        <TextArea
          label="Note de suivi"
          defaultValue="Appel du client le 28/11/2026."
          dictation={failing('cut')}
          locale={locale}
        />
        <TextArea
          label="Note pour 1vest"
          defaultValue="Dossier complet, transmis le 28/11/2026."
          disabled
          locale={locale}
        />
      </div>
    </DictationProvider>
  )
}

/**
 * PhoneField (D0 v114): a mobile number with its country code, France by default. Try « 06 27 50 09
 * 70 » and leaving the field, a number cut short, « +32 475 12 34 56 » pasted (the country follows),
 * the code's button (a list searched by « Bel » or « +32 »; a sheet under 600 px), and the optional,
 * read-only and disabled fields.
 */
function Phones({ locale }: P) {
  return (
    <div className="iv-vstack">
      <PhoneField locale={locale} />
      <PhoneField locale={locale} defaultValue={{ country: 'FR', text: '06 27 50 09 70' }} />
      <PhoneField locale={locale} country="CH" optional />
      <PhoneField locale={locale} defaultValue="+33627500970" readOnly />
      <PhoneField
        locale={locale}
        defaultValue={{ country: 'FR', text: '06 27 50 09 70' }}
        disabled
      />
    </div>
  )
}

/**
 * InfoTip (D0 v157): a short explanation behind an (i). Closed by default; a click opens it, a
 * second click, Escape or a click outside closes it, and one opens at a time. The second aligns
 * its bubble on the button's end, as at the end of a line.
 */
function InfoTips() {
  return (
    <div className="iv-vstack">
      <p className="iv-t-body">
        {'14 clients, en 12 foyers'}
        <InfoTip
          label="À propos du nombre de clients"
          text="Un client est une personne que le cabinet suit. Ses sociétés (holdings) sont listées sous son nom et ne comptent pas à part."
        />
      </p>
      <p className="iv-t-body">
        {'16, en 14 foyers'}
        <InfoTip
          end
          label="À propos du nombre de clients"
          text="Les personnes suivies par le cabinet. La conformité compte les titulaires (personnes et sociétés) : 18 dossiers."
        />
      </p>
    </div>
  )
}

/**
 * Combobox (D0 v77): nationality and country, typed and chosen from the list (try « fran », ↓ and
 * Enter; « usa »; « zz »), and the place of birth, born in France (a commune and its department,
 * from two letters), before a country is chosen, or elsewhere (a city typed freely).
 */
function Combos({ locale }: P) {
  const [nationality, setNationality] = useState<string | null>(null)
  const [country, setCountry] = useState<string | null>('FR')
  const [wrong, setWrong] = useState<string | null>(null)
  const [france, setFrance] = useState<BirthPlaceValue>({
    country: 'FR',
    commune: '69220',
    department: '69',
    city: '',
  })
  const [unknown, setUnknown] = useState<BirthPlaceValue>({
    country: null,
    commune: null,
    department: null,
    city: '',
  })
  const [abroad, setAbroad] = useState<BirthPlaceValue>({
    country: 'BE',
    commune: null,
    department: null,
    city: 'Liège',
  })
  return (
    <div className="iv-vstack">
      <Combobox
        label="Nationalité"
        entries={nationalities}
        first={['FR']}
        value={nationality}
        onChange={setNationality}
        locale={locale}
      />
      <Combobox
        label="Pays de délivrance"
        entries={countries}
        first={['FR']}
        value={country}
        onChange={setCountry}
        locale={locale}
      />
      <Combobox
        label="Nationalité"
        entries={nationalities}
        value={wrong}
        onChange={setWrong}
        error={tx('ui.combo.error', locale)}
        locale={locale}
      />
      <BirthPlace
        countries={countries}
        communes={communes}
        value={france}
        onChange={setFrance}
        locale={locale}
      />
      <BirthPlace
        countries={countries}
        communes={communes}
        value={unknown}
        onChange={setUnknown}
        locale={locale}
      />
      <BirthPlace
        countries={countries}
        communes={communes}
        value={abroad}
        onChange={setAbroad}
        locale={locale}
      />
      {/* The place as the form posts it, which takes the guide's example (DL-08). */}
      <FillableInput
        type="hidden"
        name="birthPlace"
        value={JSON.stringify(abroad)}
        onFill={(value) => setAbroad(JSON.parse(value) as BirthPlaceValue)}
      />
    </div>
  )
}

function Inputs({ locale }: P) {
  const [amount, setAmount] = useState('50 000')
  const [country, setCountry] = useState('fr')
  const [date, setDate] = useState('')
  return (
    <div className="iv-vstack">
      <TextField
        label="Montant"
        suffix="€"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        help="Minimum 20 000 €."
        locale={locale}
      />
      <TextField
        label="Adresse e-mail"
        type="email"
        error="Saisissez une adresse e-mail."
        locale={locale}
      />
      <TextArea label="Message" optional rows={3} locale={locale} />
      <PasswordField label="Mot de passe" locale={locale} />
      <Select
        label="Pays de résidence"
        value={country}
        onChange={(e) => setCountry(e.target.value)}
        options={[
          { value: 'fr', label: 'France' },
          { value: 'be', label: 'Belgique' },
        ]}
        locale={locale}
      />
      <Select
        label="Classe d'actifs"
        help="Filtre la liste des fonds."
        options={[
          { value: 'pe', label: 'Private Equity' },
          { value: 'pd', label: 'Private Debt' },
          { value: 'ra', label: 'Real Assets' },
          { value: 'in', label: 'Infrastructure', disabled: true, reason: 'Aucun fonds ouvert' },
        ]}
        locale={locale}
      />
      <Select
        label="Langue"
        hideLabel
        fit
        icon="language"
        options={[
          { value: 'fr', label: 'Français', lang: 'fr' },
          { value: 'en', label: 'English', lang: 'en' },
        ]}
        locale={locale}
      />
      <DateField
        label="Date de naissance"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        locale={locale}
      />
      <TextField label="Numéro fiscal" readOnly value="12 34 567 890 123" locale={locale} />
      <TextField label="Référence" disabled value="Indisponible" locale={locale} />
      <DateRangeField
        legend="Période des opérations"
        from={{ defaultValue: '01/01/2026' }}
        to={{
          defaultValue: '31/12/2025',
          error: 'La date de fin suit le 01/01/2026.',
        }}
        locale={locale}
      />
      <DateTimeField
        legend="Rendez-vous"
        date={{ defaultValue: '04/12/2026' }}
        time={{ defaultValue: '10:30' }}
        locale={locale}
      />
      <DateTimeField
        legend="Rappel"
        date={{ defaultValue: '04/12/2026' }}
        time={{ defaultValue: '25:00', error: 'Saisissez une heure entre 00:00 et 23:59.' }}
        locale={locale}
      />
    </div>
  )
}

function Choices({ locale }: P) {
  const [mode, setMode] = useState('direct')
  const [on, setOn] = useState(true)
  const [entity, setEntity] = useState<'vie' | 'retraite' | 'other'>('vie')
  return (
    <div className="iv-vstack">
      <ChoiceGroup legend="Comment souhaitez-vous souscrire ?">
        <Check type="radio" name="how" label="Seul" defaultChecked />
        <Check type="radio" name="how" label="Avec mon conseiller" description={people.adviser} />
      </ChoiceGroup>
      <Check label="J’ai lu le document d’informations clés" />
      <Check label="Tout sélectionner" indeterminate />
      <Check label="Rapport annuel 2026" child defaultChecked />
      <Check label="Rapport trimestriel T3 2026" child />
      <Check label="Indisponible" disabled />
      <Switch
        label="Recevoir les notifications"
        checked={on}
        onChange={(e) => setOn(e.target.checked)}
      />
      <RadioCards legend="Mode de paiement" row>
        <RadioCard
          name="pay"
          icon="bank"
          label="Virement"
          description="Depuis le compte à votre nom."
          checked={mode === 'direct'}
          onChange={() => setMode('direct')}
        />
        <RadioCard
          name="pay"
          icon="document"
          label="Prélèvement"
          description="Mandat signé en ligne."
          checked={mode === 'debit'}
          onChange={() => setMode('debit')}
        />
      </RadioCards>
      <RadioCards
        legend="Pour qui préparez-vous cette souscription ?"
        error="Choisissez une option pour continuer."
      >
        <RadioCard name="who" label="Une personne physique" description="Un client particulier." />
        <RadioCard
          name="who"
          label="Une personne morale"
          description="Une société, une holding ou une association."
        />
      </RadioCards>
      <RadioCards legend="Pour qui préparez-vous cette souscription ?">
        <RadioCard
          name="who-2"
          label="Une personne physique"
          description="Un client particulier."
          checked
          onChange={() => undefined}
        />
        <RadioCard
          name="who-2"
          label="Un mineur"
          description="Indisponible : hors du périmètre de la démonstration."
          disabled
        />
      </RadioCards>
      <RadioCards
        legend="Quelle entité souscrit ?"
        more={
          entity === 'other' && (
            <>
              <TextField
                label="Nom ou numéro SIREN de la société"
                type="search"
                icon="search"
                autoComplete="off"
                help="Recherche dans le registre national des entreprises."
                locale={locale}
              />
              <Button variant="tertiary" size="sm">
                {'Entité étrangère'}
              </Button>
            </>
          )
        }
      >
        <RadioCard
          name="entity"
          icon="entity"
          label={entities.vie}
          description="SA · SIREN 000 412 587 · Lyon"
          meta={
            <>
              <Badge tone="success">{'Dossier à jour'}</Badge>
              {'Valable jusqu’au 14/03/2027'}
            </>
          }
          checked={entity === 'vie'}
          onChange={() => setEntity('vie')}
        />
        <RadioCard
          name="entity"
          icon="entity"
          label={entities.retraite}
          description="SA · SIREN 000 398 204 · Lyon"
          meta={
            <>
              <Badge tone="warning">{'À mettre à jour'}</Badge>
              {'Revue attendue avant le 15/12/2026'}
            </>
          }
          checked={entity === 'retraite'}
          onChange={() => setEntity('retraite')}
        />
        <RadioCard
          name="entity"
          icon="search"
          label="Une autre société"
          description="Recherchez-la par son nom ou son numéro SIREN."
          checked={entity === 'other'}
          onChange={() => setEntity('other')}
        />
      </RadioCards>
    </div>
  )
}

function Help({ locale }: P) {
  // Closed at first: opening moves the focus to the topic, which the gallery must not do on load.
  const [open, setOpen] = useState(false)
  const [sheet, setSheet] = useState(false)
  const close = () => {
    setOpen(false)
    setSheet(false)
  }
  return (
    <WithHelp
      sheet={sheet}
      onClose={close}
      help={
        (open || sheet) && (
          <HelpPanel
            title="Aide : résidence fiscale"
            target="gallery-help-number"
            onClose={close}
            onAssistant={() => undefined}
            locale={locale}
            topics={[
              {
                id: 'gallery-help-what',
                title: 'Qu’est-ce que la résidence fiscale ?',
                children: (
                  <p>
                    {
                      'C’est le pays où vous payez vos impôts sur le revenu. Pour la plupart des personnes, c’est le pays où elles vivent.'
                    }
                  </p>
                ),
              },
              {
                id: 'gallery-help-number',
                title: 'Où trouver votre numéro fiscal ?',
                children: (
                  <>
                    <p>{'En France, il compte 13 chiffres. Il figure :'}</p>
                    <ul>
                      <li>{'en haut à gauche de votre avis d’imposition ;'}</li>
                      <li>{'dans votre espace sur le site des impôts.'}</li>
                    </ul>
                  </>
                ),
              },
              {
                id: 'gallery-help-none',
                title: 'Vous n’avez pas de numéro ?',
                children: (
                  <p>
                    {
                      'Certains pays n’en délivrent pas. Choisissez « Je n’ai pas de numéro » et indiquez pourquoi.'
                    }
                  </p>
                ),
              },
            ]}
          />
        )
      }
    >
      <div className="iv-box">
        <div className="iv-box__head">
          <h3 className="iv-box__title">{'Résidence fiscale'}</h3>
        </div>
        <div className="iv-vstack">
          <TextField
            label="Dans quel pays payez-vous vos impôts sur le revenu ?"
            defaultValue="France"
            locale={locale}
          />
          <TextField
            label="Votre numéro fiscal"
            help="13 chiffres pour la France."
            locale={locale}
          />
          <div className="iv-hstack">
            <HelpLink open={open} controls="gallery-help-number" onClick={() => setOpen(!open)}>
              {'Où trouver ce numéro ?'}
            </HelpLink>
            <Button variant="tertiary" size="sm" onClick={() => setSheet(true)}>
              {'Ouvrir l’aide dans une feuille (téléphone)'}
            </Button>
          </div>
        </div>
      </div>
    </WithHelp>
  )
}

function Viewer({ locale }: P) {
  return (
    <div className="iv-vstack">
      <DocumentViewer
        title="Document d’informations clés, part A"
        meta="Version du 01/07/2026 · PDF · 3 pages"
        pages={3}
        height={440}
        onDownload={() => undefined}
        foot={
          <>
            <DocumentOpened date="26/11/2026" time="10:41" version="01/07/2026" locale={locale} />
            <Button onClick={() => undefined}>{'Continuer'}</Button>
          </>
        }
        locale={locale}
      >
        {[1, 2, 3].map((n) => (
          <ViewerPage key={n} n={n} locale={locale} />
        ))}
      </DocumentViewer>
      <div className="iv-hstack" style={{ alignItems: 'flex-start' }}>
        <div style={{ width: 440 }}>
          <DocumentViewer
            title="Document d’informations clés, part A"
            meta="Version du 01/07/2026 · PDF · 3 pages"
            pages={3}
            height={200}
            state="loading"
            onDownload={() => undefined}
            onClose={() => undefined}
            locale={locale}
          />
        </div>
        <div style={{ width: 440 }}>
          <DocumentViewer
            title="Document d’informations clés, part A"
            meta="Version du 01/07/2026 · PDF · 3 pages"
            pages={3}
            height={240}
            state="failed"
            onRetry={() => undefined}
            onDownload={() => undefined}
            onClose={() => undefined}
            locale={locale}
          />
        </div>
      </div>
      <div className="iv-m390 iv-compact iv-m390--flush">
        <DocumentViewer
          title="Rapport trimestriel, troisième trimestre 2026"
          meta={`${funds.vce3} · PDF · 3 pages`}
          pages={3}
          height={380}
          onDownload={() => undefined}
          onClose={() => undefined}
          foot={
            <Button variant="secondary" size="sm" icon="assistant">
              {tx('ui.viewer.ask', locale)}
            </Button>
          }
          locale={locale}
        />
      </div>
    </div>
  )
}

function StoredPanel({ locale }: P) {
  const [kind, setKind] = useState<DocumentPanelKind | null>(null)
  const [n, setN] = useState(1)
  const titles: Record<DocumentPanelKind, string> = {
    pages: 'Bulletin de souscription signé',
    image: 'Pièce d’identité',
    other: 'Relevé des rétrocessions, tableur',
  }
  return (
    <div className="iv-hstack">
      {(['pages', 'image', 'other'] as const).map((k) => (
        <Button key={k} variant="secondary" size="sm" onClick={() => setKind(k)}>
          {titles[k]}
        </Button>
      ))}
      <DocumentPanel
        open={kind !== null}
        onClose={() => setKind(null)}
        docKey={`${kind}-${n}`}
        title={kind ? titles[kind] : ''}
        meta="Déposé le 12/12/2026"
        position={{
          n,
          total: 3,
          onPrevious: n > 1 ? () => setN(n - 1) : undefined,
          onNext: n < 3 ? () => setN(n + 1) : undefined,
        }}
        kind={kind ?? 'pages'}
        state="ready"
        pages={3}
        onDownload={() => undefined}
        where={kind === 'other' ? 'Tableur · 18 Ko' : 'PDF · 3 pages · 212 Ko'}
        other="Téléchargez-le pour l’ouvrir avec le logiciel de votre appareil."
        locale={locale}
      >
        {kind === 'image' ? (
          <div style={{ width: 480, height: 300, background: 'var(--surface-alt)' }} />
        ) : (
          [1, 2, 3].map((p) => <ViewerPage key={p} n={p} locale={locale} />)
        )}
      </DocumentPanel>
    </div>
  )
}

function Locks({ locale }: P) {
  const kinds = ['lock', 'failures', 'faceid', 'notifications', 'update'] as const
  return (
    <div className="iv-hstack" style={{ alignItems: 'flex-start' }}>
      {kinds.map((kind) => (
        <div key={kind} className="iv-m390 iv-compact iv-m390--flush" style={{ width: 320 }}>
          <div style={vars({ '--applock-height': '560px' })}>
            <AppLock
              kind={kind}
              onAction={() => undefined}
              onSecondary={() => undefined}
              locale={locale}
            />
          </div>
        </div>
      ))}
      <div className="iv-m390 iv-compact iv-m390--flush" style={{ width: 320 }}>
        <div style={vars({ '--applock-height': '560px' })}>
          <AppLock cover locale={locale} />
        </div>
      </div>
    </div>
  )
}

function Search({ locale }: P) {
  const [value, setValue] = useState('VCE')
  return (
    <div className="iv-vstack">
      <SearchField
        label="Rechercher un fonds"
        placeholder="Nom, ISIN"
        value={value}
        onChange={setValue}
        onClear={() => setValue('')}
        results="2 fonds"
        locale={locale}
      />
      <SearchField
        label="Rechercher un client"
        value="Vass"
        onChange={() => undefined}
        busy
        locale={locale}
      />
    </div>
  )
}

function Otp({ locale }: P) {
  const [code, setCode] = useState('')
  return (
    <div className="iv-vstack">
      <OtpField
        label="Code reçu par e-mail"
        value={code}
        onChange={setCode}
        help="Le code est valable 10 minutes."
        locale={locale}
      />
      <OtpField
        label="Code reçu par e-mail"
        value="482"
        onChange={() => undefined}
        error="Ce code ne correspond pas. Il vous reste 2 essais."
        locale={locale}
      />
      <OtpField
        label="Code reçu par e-mail"
        value=""
        onChange={() => undefined}
        expired
        onResend={() => undefined}
        locale={locale}
      />
    </div>
  )
}

/** D0 v142: the handle between two columns, 50/50 first, dragged or moved with the keys. */
function Resize({ locale }: { locale: Locale }) {
  const [share, setShare] = useState(50)
  return (
    <div className="iv-split iv-split--demo" style={{ '--iv-split': `${share}%` } as CSSProperties}>
      <div className="iv-split__col iv-split__col--conv" id="g-resize-c" />
      <ResizeHandle
        value={share}
        min={30}
        max={65}
        onChange={setShare}
        controls="g-resize-c g-resize-v"
        locale={locale}
      />
      <div className="iv-split__col iv-split__col--view" id="g-resize-v" />
    </div>
  )
}

function Segmented() {
  const [value, setValue] = useState('1y')
  return (
    <SegmentedControl
      label="Période"
      value={value}
      onChange={setValue}
      options={[
        { value: '6m', label: '6 mois' },
        { value: '1y', label: '1 an' },
        { value: 'all', label: 'Tout' },
        { value: '5y', label: '5 ans', disabled: true },
      ]}
    />
  )
}

/**
 * A wide Dialog around a short document, to preview it: « Plein écran » grows the Dialog itself
 * (D0 v35). Reading before a signature does not go through it (D0 v38, v39).
 */
function GrownDialog({ locale }: P) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {'Voir l’aperçu du document'}
      </Button>
      <Dialog
        open={open}
        wide
        onClose={() => setOpen(false)}
        title="Aperçu du document"
        actions={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {'Fermer'}
            </Button>
            <Button icon="download" onClick={() => undefined}>
              {'Télécharger'}
            </Button>
          </>
        }
        locale={locale}
      >
        <DocumentViewer
          title="Bulletin de souscription"
          meta="Version du 26/11/2026 · PDF · 3 pages"
          pages={3}
          height={300}
          onDownload={() => undefined}
          locale={locale}
        />
      </Dialog>
    </>
  )
}

function Modals({ locale }: P) {
  const [dialog, setDialog] = useState(false)
  const [wide, setWide] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [full, setFull] = useState(false)
  const [bare, setBare] = useState(false)
  return (
    <div className="iv-hstack">
      <Button variant="secondary" onClick={() => setWide(true)}>
        {'Ouvrir la boîte large'}
      </Button>
      <Button variant="secondary" onClick={() => setFull(true)}>
        {'Ouvrir le volet plein écran'}
      </Button>
      <Button variant="secondary" onClick={() => setBare(true)}>
        {'Ouvrir le volet plein écran sans en-tête'}
      </Button>
      <BottomSheet
        open={bare}
        size="full"
        bare
        onClose={() => setBare(false)}
        title="Claire, copilote conformité"
        locale={locale}
      >
        <div className="iv-vstack" style={{ padding: 16 }}>
          <div className="iv-hstack" style={{ justifyContent: 'space-between' }}>
            <p className="iv-t-headline">{'Le contenu porte son propre en-tête (D3 v150)'}</p>
            <IconButton icon="close" label="Fermer le copilote" onClick={() => setBare(false)} />
          </div>
          <p>
            {'Le volet n’a ni en-tête ni corps : son titre le nomme pour les lecteurs d’écran.'}
          </p>
        </div>
      </BottomSheet>
      <Dialog
        open={wide}
        wide
        onClose={() => setWide(false)}
        title="Qui voit ce document ?"
        note="La note dit, au-dessus des boutons, pourquoi l’action reste inactive."
        actions={
          <Button variant="secondary" onClick={() => setWide(false)}>
            {'Fermer'}
          </Button>
        }
        locale={locale}
      >
        <p>{'La boîte large accueille un tableau ou une liste de personnes.'}</p>
      </Dialog>
      <BottomSheet
        open={full}
        size="full"
        onClose={() => setFull(false)}
        title="Filtrer les documents"
        footer={
          <>
            <Button block onClick={() => setFull(false)}>
              {'Afficher 12 documents'}
            </Button>
            <Button variant="tertiary">{'Réinitialiser'}</Button>
          </>
        }
        locale={locale}
      >
        <p>{'Le volet couvre tout l’écran du téléphone ; son contenu défile.'}</p>
      </BottomSheet>
      <Button variant="secondary" onClick={() => setDialog(true)}>
        {'Ouvrir la boîte de dialogue'}
      </Button>
      <Button variant="secondary" onClick={() => setSheet(true)}>
        {'Ouvrir le volet'}
      </Button>
      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="Quitter la souscription ?"
        actions={
          <>
            <Button variant="secondary" onClick={() => setDialog(false)}>
              {'Rester'}
            </Button>
            <Button onClick={() => setDialog(false)}>{'Quitter'}</Button>
          </>
        }
      >
        {'Vos réponses sont enregistrées. Vous reprendrez où vous en étiez.'}
      </Dialog>
      <BottomSheet open={sheet} onClose={() => setSheet(false)} title="Trier par" locale={locale}>
        <p>{'Date, montant ou statut.'}</p>
      </BottomSheet>
      <ModalForms locale={locale} />
      <div className="gallery-ground" style={{ width: '100%' }}>
        <BottomSheet open persistent onClose={() => undefined} title="Sélection" locale={locale}>
          <span role="status">{'2 documents sélectionnés'}</span>
          <Button size="sm" icon="download">
            {'Télécharger'}
          </Button>
        </BottomSheet>
      </div>
    </div>
  )
}

/**
 * A form in a modal container (D0 v74): typed in, any closing but « Annuler » asks
 * « Enregistrer vos modifications ? » first; with nothing typed, it closes at once.
 */
function ModalForms({ locale }: P) {
  const [side, setSide] = useState(false)
  const [dialog, setDialog] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [name, setName] = useState('')
  const [street, setStreet] = useState('')
  const [why, setWhy] = useState('')
  const drop = (set: (value: string) => void) => ({
    onSave: () => set(''),
    onDiscard: () => set(''),
  })
  return (
    <>
      <Button variant="secondary" onClick={() => setSide(true)}>
        {'Ajouter un bénéficiaire'}
      </Button>
      <Button variant="secondary" onClick={() => setDialog(true)}>
        {'Modifier l’adresse'}
      </Button>
      <Button variant="secondary" onClick={() => setSheet(true)}>
        {'Signaler une erreur'}
      </Button>
      <BottomSheet
        open={sheet}
        onClose={() => setSheet(false)}
        title="Signaler une erreur"
        unsaved={why ? drop(setWhy) : undefined}
        footer={
          <Button
            block
            onClick={() => {
              setWhy('')
              setSheet(false)
            }}
          >
            {'Envoyer'}
          </Button>
        }
        locale={locale}
      >
        <TextField
          label="Ce qui est faux"
          value={why}
          onChange={(event) => setWhy(event.target.value)}
          locale={locale}
        />
      </BottomSheet>
      <SidePanel
        open={side}
        onClose={() => setSide(false)}
        title="Ajouter un bénéficiaire"
        submit={{
          label: 'Enregistrer',
          onClick: () => {
            setName('')
            setSide(false)
          },
        }}
        unsaved={name ? drop(setName) : undefined}
        locale={locale}
      >
        <TextField
          label="Nom du bénéficiaire"
          value={name}
          onChange={(event) => setName(event.target.value)}
          locale={locale}
        />
      </SidePanel>
      <Dialog
        open={dialog}
        wide
        onClose={() => setDialog(false)}
        title="Modifier l’adresse"
        unsaved={street ? drop(setStreet) : undefined}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setStreet('')
                setDialog(false)
              }}
            >
              {'Annuler'}
            </Button>
            <Button
              onClick={() => {
                setStreet('')
                setDialog(false)
              }}
            >
              {'Enregistrer'}
            </Button>
          </>
        }
        locale={locale}
      >
        <TextField
          label="Adresse"
          value={street}
          onChange={(event) => setStreet(event.target.value)}
          locale={locale}
        />
      </Dialog>
    </>
  )
}

const glossary = [
  {
    key: 'capital-call',
    term: 'Appel de fonds',
    definition:
      'Demande de versement d’une partie du montant souscrit, quand le fonds en a besoin pour investir.',
  },
  {
    key: 'centralisation',
    term: 'Centralisation',
    definition:
      'Date limite à laquelle les ordres validés et payés sont transformés en parts, à la valeur de la part de ce jour-là. Un ordre prêt après cette date attend la suivante.',
  },
  {
    key: 'kid',
    term: 'Document d’informations clés',
    definition:
      'Document de trois pages au plus qui présente le fonds, ses risques et ses frais, selon un modèle commun.',
  },
  {
    key: 'lock-up',
    term: 'Période de blocage',
    definition: 'Durée pendant laquelle vous ne pouvez pas demander le rachat de vos parts.',
  },
  {
    key: 'nav',
    term: 'Valeur liquidative',
    definition:
      'Valeur d’une part du fonds à une date donnée : l’actif net du fonds divisé par le nombre de parts.',
  },
]

/** The glossary with its search (D0 v53): from the footer, or from a term. */
function Lexicon({ locale }: P) {
  const [open, setOpen] = useState<'all' | 'term' | undefined>()
  const [asked, setAsked] = useState<string | undefined>()
  return (
    <div className="iv-vstack">
      <div className="iv-hstack">
        <Button variant="secondary" onClick={() => setOpen('all')}>
          {'Ouvrir le lexique'}
        </Button>
        <Button variant="tertiary" onClick={() => setOpen('term')}>
          {'Ouvrir sur « Centralisation »'}
        </Button>
      </div>
      {asked && <p className="iv-t-footnote">{`Question pour l’assistante : ${asked}`}</p>}
      <LexiconPanel
        open={open !== undefined}
        onClose={() => setOpen(undefined)}
        intro="Les mots des documents du fonds, expliqués simplement."
        terms={glossary}
        target={open === 'term' ? 'centralisation' : undefined}
        back="Revenir à mon dossier"
        onAsk={(question) => {
          setAsked(question ?? 'aucune')
          setOpen(undefined)
        }}
        locale={locale}
      />
    </div>
  )
}

type Payment = {
  id: string
  holder: string
  ref: string
  state: { tone: 'warning' | 'neutral' | 'success'; label: string; why: string }
  asked: string
}
const payments: Payment[] = [
  {
    id: 'p37',
    holder: 'Agathe Périssol',
    ref: 'SOUS-2026-00037',
    state: {
      tone: 'warning',
      label: 'À vérifier',
      why: 'Montant : 500,00 € de moins que l’attendu',
    },
    asked: '30 000,00 €',
  },
  {
    id: 'p36',
    holder: 'Lucien Bardoux',
    ref: 'SOUS-2026-00036',
    state: { tone: 'warning', label: 'À vérifier', why: 'Payeur différent du porteur' },
    asked: '35 000,00 €',
  },
  {
    id: 'p39',
    holder: 'Fabien Roussillon',
    ref: 'SOUS-2026-00039',
    state: { tone: 'neutral', label: 'Attendu', why: '1 virement rapproché, le reste attendu' },
    asked: '25 000,00 €',
  },
  {
    id: 'p34',
    holder: 'Bertille Jaouen',
    ref: 'SOUS-2026-00034',
    state: { tone: 'success', label: 'Rapproché', why: 'Automatiquement, le 10/11/2026' },
    asked: '40 000,00 €',
  },
]

/**
 * A row's detail over the table (BO-80, D0 v58): the wide RowPanel, the open row highlighted,
 * the previous and the next in its head, the keys in its foot; the box stands for the window.
 */
function RowDetail({ locale }: P) {
  const [open, setOpen] = useState<string | undefined>('p37')
  const [reason, setReason] = useState('')
  // A click on another row asks first too, when a reason is typed and not saved.
  const guard: RowGuard = useRef(null)
  const at = payments.findIndex((payment) => payment.id === open)
  const shown = payments[at]
  const go = (index: number) => {
    const payment = payments[index]
    return payment ? () => setOpen(payment.id) : undefined
  }
  return (
    <div className="gallery-window" style={{ height: 600 }}>
      <DataTable
        id="gallery-payments"
        caption="Paiements à recevoir"
        note="Cliquez une ligne pour ouvrir son détail ; ↑ et ↓ passent à la ligne voisine."
        density="dense"
        rows={payments}
        rowKey={(payment) => payment.id}
        open={open}
        rowLink
        locale={locale}
        columns={[
          {
            key: 'holder',
            header: 'Porteur',
            cell: (payment) => (
              <a
                className="iv-link iv-rowlink"
                href={`#${payment.id}`}
                aria-expanded={payment.id === open ? true : undefined}
                aria-controls={payment.id === open ? 'gallery-rowpanel' : undefined}
                onClick={(event) => {
                  event.preventDefault()
                  throughGuard(guard, () => setOpen(payment.id))
                }}
              >
                {payment.holder}
              </a>
            ),
            sub: (payment) => payment.ref,
          },
          {
            key: 'state',
            header: 'État',
            cell: (payment) => <Badge tone={payment.state.tone}>{payment.state.label}</Badge>,
            sub: (payment) => payment.state.why,
          },
          { key: 'asked', header: 'Demandé', numeric: true, cell: (payment) => payment.asked },
        ]}
      />
      <RowPanel
        id="gallery-rowpanel"
        row={open ?? ''}
        guard={guard}
        size="wide"
        open={shown !== undefined}
        onClose={() => setOpen(undefined)}
        title={shown?.holder}
        sub={`Souscription ${shown?.ref}. 1vest Capital Europe 3, part A`}
        position={`Ordre ${at + 1} sur ${payments.length}`}
        previous={{ label: 'Ordre précédent', onClick: go(at - 1) }}
        next={{ label: 'Ordre suivant', onClick: go(at + 1) }}
        keysLabel="changer d’ordre"
        unsaved={
          reason ? { onSave: () => setReason(''), onDiscard: () => setReason('') } : undefined
        }
        locale={locale}
        actions={
          <>
            <Button variant="secondary">{'Renvoyer le virement'}</Button>
            <Button>{'Garder le virement'}</Button>
          </>
        }
      >
        <PanelSection>
          <div className="iv-hstack" style={{ gap: '8px 16px' }}>
            {shown && <Badge tone={shown.state.tone}>{shown.state.label}</Badge>}
          </div>
          <p>{shown?.state.why}</p>
        </PanelSection>
        <PanelSection title="Le garder ou le renvoyer">
          <TextArea
            label="Motif"
            rows={2}
            help="Obligatoire, pour garder comme pour renvoyer. Il reste dans l’historique."
            value={reason}
            onChange={setReason}
            locale={locale}
          />
        </PanelSection>
        <PanelSection title="Fonds de l’ordre">
          <p>{`Demandé : ${shown?.asked}`}</p>
        </PanelSection>
      </RowPanel>
    </div>
  )
}

const subscribers = [
  {
    id: 's1',
    name: 'Marc Delaunay',
    kind: 'En nom propre',
    job: 'Chef d’entreprise',
    tax: 'France',
  },
  { id: 's2', name: 'SCI Delaunay Patrimoine', kind: 'Société civile', job: '', tax: '' },
]

/**
 * A row's form (D2, D0 v58): the panel corrects or completes the row; its foot holds the keys on
 * the left, « Annuler » and « Enregistrer » on the right. An entry not saved asks before moving,
 * closing or opening another row. « Annuler » drops the entry and closes. `narrow` (D0 v70): the
 * short form in 372 px, the rows it completes left in view.
 */
function RowForm({ locale, narrow }: P & { narrow?: boolean }) {
  const name = narrow ? 'gallery-rowform-narrow' : 'gallery-rowform'
  const [open, setOpen] = useState<string | undefined>('s2')
  const [saved, setSaved] = useState(subscribers)
  const [draft, setDraft] = useState<{ job: string; tax: string } | null>(null)
  const guard: RowGuard = useRef(null)
  const at = saved.findIndex((one) => one.id === open)
  const shown = saved[at]
  const go = (index: number) => {
    const one = saved[index]
    return one ? () => setOpen(one.id) : undefined
  }
  const entry = draft ?? { job: shown?.job ?? '', tax: shown?.tax ?? '' }
  const save = () => {
    if (!draft || !shown) return
    setSaved((all) => all.map((one) => (one.id === shown.id ? { ...one, ...draft } : one)))
    setDraft(null)
  }
  return (
    <div className="gallery-window" style={{ height: 560 }}>
      <DataTable
        id={narrow ? 'gallery-subscribers-narrow' : 'gallery-subscribers'}
        caption="Souscripteurs du foyer Delaunay"
        density="dense"
        rows={saved}
        rowKey={(one) => one.id}
        open={open}
        rowLink
        locale={locale}
        columns={[
          {
            key: 'name',
            header: 'Souscripteur',
            cell: (one) => (
              <a
                className="iv-link iv-rowlink"
                href={`#${one.id}`}
                aria-expanded={one.id === open ? true : undefined}
                aria-controls={one.id === open ? name : undefined}
                onClick={(event) => {
                  event.preventDefault()
                  throughGuard(guard, () => setOpen(one.id))
                }}
              >
                {one.name}
              </a>
            ),
            sub: (one) => one.kind,
          },
          {
            key: 'state',
            header: 'Fiche',
            cell: (one) =>
              one.job && one.tax ? (
                <Badge tone="success">{'Complète'}</Badge>
              ) : (
                <Badge tone="warning">{'À compléter'}</Badge>
              ),
          },
        ]}
      />
      <RowPanel
        id={name}
        row={open ?? ''}
        guard={guard}
        size={narrow ? 'narrow' : 'wide'}
        open={shown !== undefined}
        onClose={() => setOpen(undefined)}
        title={shown?.name}
        sub={shown?.kind}
        position={`${at + 1} sur ${saved.length}`}
        previous={{ label: 'Souscripteur précédent', onClick: go(at - 1) }}
        next={{ label: 'Souscripteur suivant', onClick: go(at + 1) }}
        keysLabel="changer de souscripteur"
        unsaved={draft ? { onSave: save, onDiscard: () => setDraft(null) } : undefined}
        locale={locale}
        submit={{ label: 'Enregistrer', onClick: save }}
      >
        <PanelSection title="Activité">
          <TextField
            label={shown?.kind === 'Société civile' ? 'Objet social' : 'Profession'}
            value={entry.job}
            onChange={(event) => setDraft({ ...entry, job: event.target.value })}
            locale={locale}
          />
        </PanelSection>
        <PanelSection title="Fiscalité">
          <TextField
            label="Pays de résidence fiscale"
            value={entry.tax}
            onChange={(event) => setDraft({ ...entry, tax: event.target.value })}
            locale={locale}
          />
        </PanelSection>
      </RowPanel>
    </div>
  )
}

/** Invented holders for the « recherche » Combobox (D0 v117). */
const holders = [
  {
    value: 'h1',
    label: 'Gaspard Lemarié',
    meta: 'Direct · revue en retard · dernier criblage le 01/10/2026',
    group: 'people',
  },
  {
    value: 'h2',
    label: 'Bastien Lemaire',
    meta: 'Conseillé, Cabinet Lormel Conseil · dossier validé · dernier criblage le 28/10/2026',
    group: 'people',
  },
  {
    value: 'h3',
    label: 'SCI Lemarié Patrimoine',
    meta: 'Entité et 2 personnes · dossier validé · dernier criblage le 15/10/2026',
    group: 'entities',
  },
] as const

/**
 * Combobox « recherche » in a clear SidePanel (D0 v117): the page stays readable and usable
 * beside the panel (above 600 px), the list grouped and counted under the field (try « lema »,
 * « lemarchand »), « Annuler » tertiary, the main action held until a holder is chosen.
 */
function ClearSearch({ locale }: P) {
  const [open, setOpen] = useState(false)
  const [holder, setHolder] = useState<string | null>(null)
  return (
    <div className="iv-vstack">
      <div className="iv-hstack">
        <Button variant="secondary" onClick={() => setOpen(true)}>
          {'Relancer un criblage'}
        </Button>
      </div>
      <SidePanel
        open={open}
        clear
        size="wide"
        onClose={() => {
          setHolder(null)
          setOpen(false)
        }}
        title="Relancer un criblage"
        sub="Pour un titulaire, en dehors du passage programmé"
        start={firstField}
        submit={{
          label: 'Lancer le criblage',
          cancel: 'tertiary',
          disabled: holder === null,
          onClick: () => setOpen(false),
        }}
        locale={locale}
      >
        <Combobox
          label="Titulaire"
          entries={holders}
          value={holder}
          onChange={setHolder}
          search={{
            placeholder: 'Nom d’une personne ou d’une entité',
            groups: [
              { key: 'people', label: 'Personnes', icon: 'person' },
              { key: 'entities', label: 'Entités', icon: 'entity' },
            ],
            foot: 'Personnes et entités qui ont un dossier, même clos.',
            empty: {
              title: 'Aucun titulaire pour « {{text}} ».',
              help: 'Cherchez par le nom d’une personne ou d’une entité. Une personne sans dossier ne se crible pas ici.',
            },
            inline: true,
          }}
          locale={locale}
        />
      </SidePanel>
    </div>
  )
}

/** The footer's links and TermHelp's « Voir le lexique » open a SidePanel (D0 v33). */
function Reading({ locale }: P) {
  const [open, setOpen] = useState<
    'legal' | 'privacy' | 'accessibility' | 'about' | 'glossary' | undefined
  >()
  const [state, setState] = useState<'ready' | 'loading' | 'failed'>('ready')
  const close = () => setOpen(undefined)
  const show = (page: typeof open, as: typeof state = 'ready') => {
    setState(as)
    setOpen(page)
  }
  const titles = {
    legal: 'Mentions légales',
    privacy: 'Données personnelles',
    accessibility: 'Accessibilité',
    about: 'À propos de 1vest',
    glossary: 'Lexique',
  }
  return (
    <div className="iv-vstack">
      <div className="iv-hstack">
        <Button variant="secondary" onClick={() => show('glossary')}>
          {'Ouvrir le lexique'}
        </Button>
        <Button variant="secondary" onClick={() => show('glossary', 'loading')}>
          {'Ouvrir le lexique pendant le chargement'}
        </Button>
        <Button variant="secondary" onClick={() => show('privacy', 'loading')}>
          {'Ouvrir pendant le chargement'}
        </Button>
        <Button variant="secondary" onClick={() => show('privacy', 'failed')}>
          {'Ouvrir un texte indisponible'}
        </Button>
      </div>
      <AppFooter
        hrefs={{ legal: '#legal', privacy: '#privacy', accessibility: '#a11y', about: '#about' }}
        onOpen={(page) => show(page)}
        locale={locale}
      />
      <LexiconPanel
        open={open === 'glossary'}
        onClose={close}
        intro="Les mots des documents du fonds, expliqués simplement."
        terms={glossary}
        target="centralisation"
        back="Revenir à mon dossier"
        onAsk={close}
        state={state}
        onRetry={() => setState('ready')}
        failed="Votre dossier n’est pas touché : vos saisies sont enregistrées."
        locale={locale}
      />
      <SidePanel
        open={open !== undefined && open !== 'glossary'}
        onClose={close}
        title={open ? titles[open] : ''}
        state={state}
        onRetry={() => setState('ready')}
        failed="Votre dossier n’est pas touché : vos saisies sont enregistrées."
        back="Revenir à mon dossier"
        locale={locale}
      >
        {open === 'glossary' ? null : (
          <Prose updatedOn="12/11/2026" locale={locale}>
            <h3>{'Société de gestion'}</h3>
            <p>{tx('ui.footer.legal', locale)}</p>
            <h3>{'Nature des informations'}</h3>
            <p>
              {
                'Les informations de cet espace ne sont ni un conseil en investissement ni une offre de souscription. Investir dans un fonds non coté comporte un risque de perte en capital.'
              }
            </p>
            <h3>{'Vos données'}</h3>
            <p>
              {'Le traitement de vos données est décrit dans la page '}
              <Link
                href="#privacy"
                onClick={(event) => {
                  event.preventDefault()
                  show('privacy')
                }}
              >
                {'Données personnelles'}
              </Link>
              {'. Pour connaître vos droits, vous pouvez aussi consulter le site de la '}
              <Link href="https://www.cnil.fr" external locale={locale}>
                {'Commission nationale de l’informatique et des libertés'}
              </Link>
              {'.'}
            </p>
            <h3>{'Réclamations'}</h3>
            <p>
              {'Vous pouvez adresser une réclamation à votre conseiller ou au service client :'}
            </p>
            <ul>
              <li>{'depuis la page « Aide et contact » de cet espace ;'}</li>
              <li>{'par courrier, à l’adresse de la société de gestion.'}</li>
            </ul>
          </Prose>
        )}
      </SidePanel>
    </div>
  )
}

/** A word marked in a sentence and on a label (D0 v33). */
function Terms({ locale }: P) {
  const [lexicon, setLexicon] = useState(false)
  const centralisation = glossary[1] as (typeof glossary)[number]
  return (
    <div className="iv-vstack">
      <section className="iv-box" aria-labelledby="gallery-term-box">
        <div className="iv-box__head">
          <h3 className="iv-box__title" id="gallery-term-box">
            {'Votre souscription'}
          </h3>
          <Badge tone="success">{'Fonds reçus'}</Badge>
        </div>
        <p style={{ margin: 0 }}>
          {'Nous avons reçu votre virement. Vos parts seront émises à la prochaine '}
          <TermHelp
            term={centralisation.term}
            definition={centralisation.definition}
            here="chaque jeudi à 12 h, heure de Paris."
            onLexicon={() => setLexicon(true)}
            onAsk={() => undefined}
            locale={locale}
          >
            {'centralisation'}
          </TermHelp>
          {', le jeudi 3 décembre 2026.'}
        </p>
      </section>
      <KeyValue
        items={[
          {
            label: (
              <TermHelp
                term="Valeur liquidative"
                definition={(glossary[4] as (typeof glossary)[number]).definition}
                onLexicon={() => setLexicon(true)}
                locale={locale}
              >
                {'Valeur liquidative'}
              </TermHelp>
            ),
            value: '104,62 € au 19/11/2026',
          },
          { label: 'Montant minimum', value: '10 000 €' },
        ]}
      />
      <LexiconPanel
        open={lexicon}
        onClose={() => setLexicon(false)}
        terms={glossary}
        target="centralisation"
        locale={locale}
      />
    </div>
  )
}

function Tabs({ locale }: P) {
  const [tab, setTab] = useState('docs')
  return (
    <AppTabs
      label="Dossier"
      value={tab}
      onChange={setTab}
      locale={locale}
      tabs={[
        { id: 'summary', label: 'Résumé', panel: <p>{'Résumé du dossier.'}</p> },
        { id: 'docs', label: 'Documents', count: 2, panel: <p>{'Deux documents à lire.'}</p> },
        { id: 'history', label: 'Historique', panel: <p>{'Historique des étapes.'}</p> },
      ]}
    />
  )
}

/** An investor's file (BO-31, D0 v58): a file under way, a subscription to look at, a late payment. */
function TabPoints({ locale }: P) {
  const [tab, setTab] = useState('identity')
  return (
    <AppTabs
      label="Fiche de l’investisseur"
      value={tab}
      onChange={setTab}
      locale={locale}
      tabs={[
        { id: 'identity', label: 'Identité', panel: <p>{'Identité de l’investisseur.'}</p> },
        {
          id: 'file',
          label: 'Dossier',
          dot: 'info',
          panel: <p>{'Une pièce en cours de contrôle.'}</p>,
        },
        {
          id: 'subscriptions',
          label: 'Souscriptions',
          dot: 'warning',
          panel: <p>{'Une souscription à regarder.'}</p>,
        },
        {
          id: 'payments',
          label: 'Paiements',
          dot: 'error',
          panel: <p>{'Un paiement en retard.'}</p>,
        },
        { id: 'history', label: 'Historique', panel: <p>{'Historique du dossier.'}</p> },
      ]}
    />
  )
}

/**
 * A coloured count on each tab where something waits (BO-31, D0 v80, v82): neutral for unread
 * messages; for control points, the total, coloured by the most critical.
 */
function TabCounts({ locale }: P) {
  const [tab, setTab] = useState('identity')
  return (
    <AppTabs
      label="Fiche de l’investisseur"
      value={tab}
      onChange={setTab}
      space="office"
      locale={locale}
      tabs={[
        { id: 'identity', label: 'Identité', panel: <p>{'Identité de l’investisseur.'}</p> },
        {
          id: 'messages',
          label: 'Messages',
          count: 2,
          panel: <p>{'Deux messages non lus : le compteur reste neutre.'}</p>,
        },
        {
          id: 'pieces',
          label: 'Pièces',
          points: { look: 2 },
          panel: <p>{'Deux pièces à regarder : le compteur est orange.'}</p>,
        },
        {
          id: 'checks',
          label: 'Contrôle',
          points: { block: 1, look: 3, info: 1 },
          panel: <p>{'Un bloquant, trois à regarder, une information : cinq, en rouge.'}</p>,
        },
        {
          id: 'payments',
          label: 'Paiements',
          points: { info: 1 },
          panel: <p>{'Une information seulement : le compteur est bleu.'}</p>,
        },
        {
          id: 'kyc',
          label: 'Connaissance du client',
          points: { block: 0, look: 0, info: 0 },
          panel: <p>{'Tout est conforme : pas de compteur.'}</p>,
        },
        { id: 'history', label: 'Historique', panel: <p>{'Historique du dossier.'}</p> },
      ]}
    />
  )
}

/** Page tabs, each a page with its own address (D0 v55): Portefeuille, then Engagements. */
function PageTabs({ locale }: P) {
  return (
    <div className="iv-stack">
      <AppTabsNav
        label="Portefeuille"
        locale={locale}
        tabs={[
          { href: '#portefeuille', label: 'Vue d’ensemble', current: true },
          { href: '#portefeuille-operations', label: 'Opérations', count: 1 },
          { href: '#portefeuille-calendrier', label: 'Calendrier' },
        ]}
      />
      <div className="iv-m390 iv-compact iv-m390--flush">
        <AppTabsNav label="Engagements" locale={locale} tabs={engagementTabs} />
      </div>
    </div>
  )
}

const engagementNav = [
  { href: '#home', label: 'Accueil', icon: 'home' as const },
  { href: '#portfolio', label: 'Portefeuille', icon: 'portfolio' as const },
  { href: '#engagements', label: 'Engagements', icon: 'folder' as const, current: true },
  { href: '#account', label: 'Compte', icon: 'account' as const },
]

const engagementTabs = [
  { href: '#engagements', label: 'Vue d’ensemble' },
  { href: '#engagements-calendrier', label: 'Calendrier' },
  { href: '#engagements-assemblees', label: 'Assemblées et votes', current: true },
]

const meetingCrumb = [
  { href: '#engagements', label: 'Engagements' },
  { href: '#engagements-assemblees', label: 'Assemblées et votes' },
]

/** The breadcrumb (D0 v55): in full, then under 600 px, the link to the parent page alone. */
function Crumbs({ locale }: P) {
  return (
    <div className="iv-stack">
      <AppBreadcrumb
        items={[{ href: '#portefeuille', label: 'Portefeuille' }]}
        current="Calendrier"
        locale={locale}
      />
      <AppBreadcrumb items={meetingCrumb} current="Assemblée du 12/03/2027" locale={locale} />
      <div className="iv-compact" style={{ maxWidth: 390 }}>
        <AppBreadcrumb items={meetingCrumb} current="Assemblée du 12/03/2027" locale={locale} />
      </div>
    </div>
  )
}

/** Seven tabs, as D3 draws BO-21 (kit decision: the guide's six is lifted, the row scrolls). */
function Hidden({ locale }: { locale: Locale }) {
  const [masked, setMasked] = useState(true)
  return (
    <div className="iv-vstack">
      <div className="iv-hstack" style={{ justifyContent: 'space-between' }}>
        <span className="iv-t-headline">{'Portefeuille'}</span>
        <AmountsToggle masked={masked} onToggle={() => setMasked(!masked)} locale={locale} />
      </div>
      <div className="iv-hstack" style={{ justifyContent: 'space-between' }}>
        <span>{'Valeur estimée'}</span>
        <Amount masked={masked} strong locale={locale}>
          {eur(312_480, locale)}
        </Amount>
      </div>
      <div className="iv-hstack" style={{ justifyContent: 'space-between' }}>
        <span>{'Montant investi'}</span>
        <Amount masked={masked} strong locale={locale}>
          {eur(268_000, locale)}
        </Amount>
      </div>
    </div>
  )
}

function SevenTabs({ locale }: P) {
  const [tab, setTab] = useState('control')
  const tabs = [
    ['control', 'Contrôle'],
    ['order', 'Ordre'],
    ['sign', 'Déclarations et signature'],
    ['payment', 'Paiement'],
    ['requests', 'Demandes'],
    ['documents', 'Documents'],
    ['history', 'Historique'],
  ].map(([id, label]) => ({
    id: id as string,
    label: label as string,
    count: id === 'requests' ? 1 : undefined,
    panel: <p>{`Onglet ${label}.`}</p>,
  }))
  return <AppTabs label="Souscription" value={tab} onChange={setTab} locale={locale} tabs={tabs} />
}

type Row = { name: string; amount: number; share: number; level?: number }
const rows: Row[] = [
  { name: funds.vce3, amount: 50_000, share: 52 },
  { name: funds.vfo3, amount: 30_000, share: 31 },
  { name: funds.qfc, amount: 16_000, share: 17 },
]

function Table({ locale }: P) {
  const [sort, setSort] = useState<'ascending' | 'descending'>('descending')
  const sorted = [...rows].sort((a, b) =>
    sort === 'ascending' ? a.amount - b.amount : b.amount - a.amount,
  )
  return (
    <DataTable
      id="gallery-table"
      caption="Vos placements"
      note="Montants d’exemple."
      stack
      fixed
      rows={sorted}
      rowKey={(row) => row.name}
      onSort={() => setSort((s) => (s === 'ascending' ? 'descending' : 'ascending'))}
      total={{
        label: 'Total',
        values: {
          amount: eur(
            rows.reduce((sum, row) => sum + row.amount, 0),
            locale,
          ),
        },
      }}
      columns={[
        { key: 'name', header: 'Fonds', cell: (row) => row.name },
        {
          key: 'amount',
          header: 'Montant',
          numeric: true,
          sort: sort,
          width: '9rem',
          cell: (row) => eur(row.amount, locale),
        },
        {
          key: 'share',
          header: 'Part',
          numeric: true,
          width: '6rem',
          cell: (row) => pct(row.share, locale),
        },
      ]}
    />
  )
}

const tree: Row[] = [
  { name: 'Groupe Quercine', amount: 1_250_000, share: 1, level: 0 },
  { name: 'Quercine Vie', amount: 1_000_000, share: 0.8, level: 1 },
  { name: 'Quercine Retraite', amount: 250_000, share: 0.2, level: 1 },
]

// D0 v56's invented firm, « Hélianthe Patrimoine »: its logo as the design system draws it.
const firmLogo = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 44"><g fill="none" stroke="#7a3e12" stroke-width="2.4" stroke-linecap="round"><circle cx="22" cy="22" r="7"/><path d="M22 4v6M22 34v6M4 22h6M34 22h6M9.3 9.3l4.2 4.2M30.5 30.5l4.2 4.2M9.3 34.7l4.2-4.2M30.5 13.5l4.2-4.2"/></g><text x="50" y="20" font-family="Georgia,serif" font-size="17" fill="#7a3e12" letter-spacing=".5">Hélianthe</text><text x="50" y="37" font-family="Georgia,serif" font-size="12" fill="#7a3e12" letter-spacing="2.2">PATRIMOINE</text></svg>',
)}`
const partnerNav = [
  {
    items: [
      { href: '#dashboard', label: 'Tableau de bord', icon: 'dashboard' as const },
      { href: '#clients', label: 'Clients', icon: 'group' as const, current: true },
      { href: '#subscriptions', label: 'Souscriptions', icon: 'document' as const },
      { href: '#agenda', label: 'Agenda', icon: 'calendar' as const },
    ],
  },
  {
    title: 'Compte',
    items: [
      { href: '#settings', label: 'Réglages', icon: 'settings' as const },
      { href: '#help', label: 'Aide', icon: 'help' as const },
    ],
  },
]
const partnerBar = {
  firm: { name: 'Hélianthe Patrimoine', logo: firmLogo },
  search: <IconButton icon="search" label="Rechercher un client" />,
}
function PartnerSearch({ locale }: { locale: Locale }) {
  const [value, setValue] = useState('')
  return (
    <SearchField
      label="Rechercher un client"
      placeholder="Rechercher un client"
      value={value}
      onChange={setValue}
      onClear={() => setValue('')}
      locale={locale}
    />
  )
}
// The page under the partner shell, as D0 draws it: a box with a line.
function PartnerPage() {
  return (
    <div className="iv-box">
      <p className="iv-muted" style={{ margin: 0 }}>
        {'Contenu de la page'}
      </p>
    </div>
  )
}

function PartnerEnd() {
  return (
    <>
      <IconButton icon="notifications" label="Notifications" />
      <Avatar name="Julien Aubertin" size="sm" />
    </>
  )
}

export const appSections: Section[] = [
  {
    id: 'actions',
    title: 'Actions',
    specimens: [
      { name: 'Button', covers: ['Button', 'ButtonLink'], Demo: Buttons },
      {
        name: 'IconButton',
        covers: ['IconButton', 'TextButton', 'Link'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <div className="iv-hstack">
              <IconButton icon="notifications" label="Notifications, 3 non lues" badge={3} />
              <IconButton icon="share" label="Partager" variant="outline" />
              <IconButton icon="send" label="Envoyer" variant="filled" />
              <TextButton>{'Annuler'}</TextButton>
            </div>
            <p>
              {'Un lien dans une phrase : '}
              <Link href="#doc">{'lire le document'}</Link>
              {', ou le '}
              <Link href="https://www.amf-france.org" external locale={locale}>
                {'site de l’AMF'}
              </Link>
              {'.'}
            </p>
            <div>
              <Link href="#all" alone>
                {'Voir tous les documents'}
              </Link>
            </div>
            <div>
              <Link href="#subscriptions" back>
                {'Souscriptions'}
              </Link>
              <h2 className="iv-t-title-2" style={{ marginTop: 4 }}>
                {funds.vce3}
              </h2>
            </div>
          </div>
        ),
      },
    ],
  },
  {
    id: 'inputs',
    title: 'Inputs',
    specimens: [
      {
        name: 'TextField',
        covers: [
          'TextField',
          'PasswordField',
          'Select',
          'DateField',
          'DateRangeField',
          'DateTimeField',
        ],
        Demo: Inputs,
      },
      {
        name: 'SelectionControls: Check, ChoiceGroup, Switch, RadioCard',
        covers: ['Check', 'ChoiceGroup', 'Switch', 'RadioCard', 'RadioCards'],
        Demo: Choices,
      },
      {
        name: 'TextArea: a long text with its dictation (D0 v81)',
        covers: ['TextArea', 'DictationProvider'],
        Demo: TextAreas,
      },
      {
        name: 'Combobox: nationality, country and the place of birth (D0 v77)',
        covers: ['Combobox', 'BirthPlace', 'FillableInput'],
        Demo: Combos,
      },
      {
        name: 'Combobox « recherche » in a clear SidePanel (D0 v117)',
        covers: [],
        Demo: ClearSearch,
      },
      {
        name: 'InfoTip: a short explanation behind an (i) (D0 v157)',
        covers: ['InfoTip'],
        Demo: InfoTips,
      },
      {
        name: 'PhoneField: a mobile number with its country code (D0 v114)',
        covers: ['PhoneField'],
        Demo: Phones,
      },
      { name: 'SearchField', Demo: Search },
      { name: 'OtpField', Demo: Otp },
      { name: 'SegmentedControl', Demo: Segmented },
      { name: 'ResizeHandle', Demo: Resize },
      {
        name: 'FormSummary',
        Demo: ({ locale }) => (
          <FormSummary
            locale={locale}
            errors={[
              { field: 'email', message: 'Saisissez une adresse e-mail.' },
              { field: 'amount', message: 'Le montant minimum est de 20 000 €.' },
            ]}
          />
        ),
      },
    ],
  },
  {
    id: 'feedback',
    title: 'Feedback',
    specimens: [
      {
        name: 'HelpPanel (beside the step from 1 024 px, a Dialog from 600 to 1 024 px, a sheet below 600 px, D0 v27)',
        covers: ['HelpPanel', 'HelpLink', 'WithHelp'],
        Demo: Help,
      },
      {
        name: 'StatusBanner',
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <StatusBanner title="Dossier envoyé" tone="success" locale={locale}>
              {'Votre conseiller est prévenu.'}
            </StatusBanner>
            <StatusBanner tone="warning" onDismiss={() => undefined} locale={locale}>
              {'Votre justificatif de domicile expire dans 10 jours.'}
            </StatusBanner>
            <StatusBanner
              tone="error"
              title="Envoi impossible"
              actions={
                <Button size="sm" onClick={() => undefined}>
                  {'Choisir un autre fichier'}
                </Button>
              }
              locale={locale}
            >
              {'Le fichier dépasse 20 Mo.'}
            </StatusBanner>
            <StatusBanner
              tone="warning"
              title="Votre pièce d’identité expire le 12/01/2027"
              actions={
                <>
                  <ButtonLink href="#piece" size="sm">
                    {'Remplacer la pièce'}
                  </ButtonLink>
                  <ButtonLink href="#plus-tard" variant="tertiary" size="sm">
                    {'Plus tard'}
                  </ButtonLink>
                </>
              }
              locale={locale}
            >
              {'Remplacez-la pour que votre dossier reste à jour.'}
            </StatusBanner>
            <StatusBanner tone="offline" locale={locale}>
              {'Hors ligne. Vos réponses seront envoyées au retour du réseau.'}
            </StatusBanner>
            <StatusBanner tone="info" wide title="Largeur du conteneur" locale={locale}>
              {'Le bandeau suit la largeur de sa colonne.'}
            </StatusBanner>
            <StatusBanner tone="info" full title="Pleine largeur" locale={locale}>
              {'Le bandeau occupe toute la largeur de la page, sous l’en-tête.'}
            </StatusBanner>
          </div>
        ),
      },
      {
        name: 'Toast',
        Demo: ({ locale }) => (
          <Toast
            icon="check-circle"
            action={{ label: 'Annuler', onClick: () => undefined }}
            locale={locale}
          >
            {'Document épinglé.'}
          </Toast>
        ),
      },
      {
        name: 'Toast (urgent: a failure heard at once, role="alert", D1 suite v43 3 b)',
        covers: [],
        Demo: ({ locale }) => (
          <Toast
            icon="error"
            urgent
            action={{ label: 'Réessayer', onClick: () => undefined }}
            onClose={() => undefined}
            locale={locale}
          >
            {'La fiche de Jordan Ferrandi n’a pas été remise au dossier.'}
          </Toast>
        ),
      },
      {
        name: 'Toast (a status that changed while browsing: a title, a line, « Voir », D0 v52)',
        covers: [],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <Toast
              icon="check-circle"
              title="Votre souscription est validée"
              action={{ label: 'Voir', onClick: () => undefined }}
              onClose={() => undefined}
              locale={locale}
            >
              {'Les instructions de paiement sont disponibles.'}
            </Toast>
            <Toast
              icon="warning"
              title="Votre prélèvement n’a pas abouti"
              action={{ label: 'Voir', onClick: () => undefined }}
              onClose={() => undefined}
              locale={locale}
            >
              {'Un virement vous est demandé.'}
            </Toast>
          </div>
        ),
      },
      { name: 'Dialog', covers: ['Dialog', 'BottomSheet'], Demo: Modals },
      {
        name: 'Dialog (wide, grown around its DocumentViewer, D0 v35)',
        covers: [],
        Demo: GrownDialog,
      },
      {
        name: 'Progress',
        covers: [
          'Progress',
          'Spinner',
          'Skeleton',
          'SkeletonList',
          'SkeletonCard',
          'SkeletonTable',
        ],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <Progress label="Envoi du fichier" value={64} />
            <Progress label="Lecture du document" />
            <div className="iv-hstack">
              <Spinner label="Chargement" />
              <Skeleton width={160} height={20} />
              <Skeleton width={40} height={40} round />
            </div>
            <Progress
              label="Téléversement du justificatif"
              value={65}
              error="Le téléversement s’est arrêté à 65 %. Vérifiez votre connexion."
              onRetry={() => undefined}
              locale={locale}
            />
            <SkeletonList label="Chargement des documents" rows={2} />
            <SkeletonCard label="Chargement de la carte" />
            <SkeletonTable label="Chargement du tableau" rows={2} columns={3} />
          </div>
        ),
      },
      {
        name: 'Badge',
        covers: ['Badge', 'Avatar'],
        Demo: () => (
          <div className="iv-hstack">
            <Badge>{'Brouillon'}</Badge>
            <Badge tone="info">{'En cours'}</Badge>
            <Badge tone="success">{'Validé'}</Badge>
            <Badge tone="warning">{'À compléter'}</Badge>
            <Badge tone="error">{'Refusé'}</Badge>
            <Badge tone="plain">{'VCE 3'}</Badge>
            <Avatar name={people.client} />
            <Avatar name={people.adviser} size="lg" />
          </div>
        ),
      },
      {
        name: 'Badge after a text (8 px by the sheet, D0 v35)',
        covers: [],
        Demo: ({ locale }) => (
          <div className="iv-vstack" style={{ maxWidth: 560 }}>
            <List>
              <ListItem
                icon="document"
                title={
                  <>
                    {'Pièce d’identité'}
                    <Badge tone="warning">{'Expire bientôt'}</Badge>
                  </>
                }
                meta="Déposée le 12/01/2024"
                trail={
                  <>
                    <Badge tone="success">{'Validé'}</Badge>
                    <Amount locale={locale}>{eur(50_000, locale)}</Amount>
                  </>
                }
              />
            </List>
            <KeyValue
              items={[
                {
                  label: 'Pièce d’identité',
                  value: (
                    <>
                      {'Valide jusqu’au 12/01/2027'}
                      <Badge tone="warning">{'Expire bientôt'}</Badge>
                    </>
                  ),
                },
              ]}
            />
          </div>
        ),
      },
    ],
  },
  {
    id: 'navigation',
    title: 'Navigation',
    specimens: [
      {
        name: 'PageActions',
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <p className="iv-t-footnote iv-muted">
              {'Une rangée de boutons ; sous 600 px, un seul menu « Actions » (D3 v109).'}
            </p>
            <div className="iv-hstack" style={{ justifyContent: 'space-between' }}>
              <a className="iv-link iv-link--back" href="#file">
                <Icon name="chevron-left" />
                {'File de travail'}
              </a>
              <PageActions
                actions={[{ label: 'Ouvrir une demande', href: '#demande', icon: 'send' }]}
                more={[
                  {
                    label: 'Saisir pour le compte de',
                    href: '#saisir',
                    unavailable: 'Bulletin papier déposé',
                  },
                  { label: 'Enregistrer une signature papier', href: '#papier' },
                  { label: 'Reprendre la main', href: '#reprendre' },
                  'separator',
                  { label: 'Annuler', href: '#annuler', danger: true },
                ]}
                locale={locale}
              />
            </div>
            <p className="iv-t-footnote iv-muted">
              {
                'Le bouton qui ouvre l’assistante sous un autre nom porte l’étiquette IA ; ouvert, il le dit (D0 v105).'
              }
            </p>
            <div className="iv-hstack" style={{ justifyContent: 'flex-end' }}>
              <PageActions
                actions={[
                  { label: 'Copilote', href: '#copilote', ai: true, expanded: true },
                  { label: 'Ouvrir une demande', href: '#demande' },
                ]}
                locale={locale}
              />
            </div>
          </div>
        ),
      },
      {
        name: 'NavBar',
        covers: ['NavBar', 'TabBar', 'Menu'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <NavBar
              title="Mes documents"
              leading={<IconButton icon="arrow-back" label="Retour" />}
              actions={<IconButton icon="search" label="Rechercher" />}
              locale={locale}
            />
            <NavBar variant="large" title="Bonjour" locale={locale} />
            <NavBar
              variant="brand"
              actions={
                <IconButton icon="notifications" label="Notifications, 1 non lue" badge={1} />
              }
              locale={locale}
            />
            <NavBar
              leading={<IconButton icon="arrow-back" label="Retour" />}
              search={
                <SearchField
                  label="Rechercher un document"
                  value="avis"
                  onChange={() => undefined}
                  locale={locale}
                />
              }
              locale={locale}
            />
            <TabBar
              label="Navigation principale"
              items={countedNav.map((item) =>
                item.href === '#account' ? { ...item, dot: true } : item,
              )}
              locale={locale}
            />
            {/* D0 v107: the app's floating bar, over a strip of the page (#483), 16 px above its
                bottom as the sheet's strip draws it (v109). */}
            <div
              style={
                { position: 'relative', height: 96, '--iv-safe-bottom': '16px' } as CSSProperties
              }
            >
              <TabBar
                label="Navigation de l’application"
                items={countedNav.map((item) =>
                  item.href === '#account' ? { ...item, dot: true } : item,
                )}
                float
                locale={locale}
              />
            </div>
            <div className="iv-hstack" style={{ alignItems: 'flex-start' }}>
              <Menu
                label="Actions sur le document"
                items={[
                  { label: 'Télécharger', icon: 'download', onSelect: () => undefined },
                  { label: 'Partager', icon: 'share', onSelect: () => undefined },
                  {
                    label: 'Non applicable',
                    icon: 'block',
                    hint: 'Demander à 1vest une dispense',
                    onSelect: () => undefined,
                  },
                  {
                    label: 'Signer',
                    icon: 'signature',
                    disabled: 'Après la vérification du dossier',
                  },
                  'separator',
                  { label: 'Supprimer', icon: 'delete', danger: true, onSelect: () => undefined },
                ]}
              />
              <Menu
                label="Trier par"
                items={[
                  { label: 'Date', checked: true, onSelect: () => undefined },
                  { label: 'Montant', checked: false, onSelect: () => undefined },
                  { label: 'Statut', checked: false, onSelect: () => undefined },
                ]}
              />
            </div>
          </div>
        ),
      },
      {
        name: 'SideNav',
        Demo: ({ locale }) => (
          <div
            className="iv-hstack"
            style={{ height: 420, alignItems: 'stretch', flexWrap: 'nowrap', overflowX: 'auto' }}
          >
            <SideNav
              id="gallery-nav-folded"
              label="Navigation repliée"
              collapsed
              onToggle={() => undefined}
              groups={[
                { items: countedNav },
                { title: 'Mon cabinet', items: [{ href: '#c', label: 'Clients', icon: 'group' }] },
              ]}
              locale={locale}
            />
            <SideNav
              id="gallery-nav-open"
              label="Navigation principale"
              onToggle={() => undefined}
              locale={locale}
              groups={[
                { items: countedNav },
                {
                  title: 'Mon cabinet',
                  items: [
                    { href: '#clients', label: 'Clients', icon: 'group' },
                    {
                      href: '#settings',
                      label: 'Cabinet',
                      icon: 'settings',
                      // D0 v47: a sub-entry, shown to the firm's head only.
                      sub: [{ href: '#pay', label: 'Rémunération' }],
                    },
                  ],
                },
              ]}
            />
          </div>
        ),
      },
      {
        name: 'Pagination',
        covers: ['Pagination', 'Stepper', 'AppFooter'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <Pagination
              label="Pages des documents"
              current={4}
              total={12}
              href={(page) => `#page-${page}`}
              range="31 à 40 sur 118"
              locale={locale}
            />
            <Pagination
              label="Pages des opérations"
              current={1}
              total={5}
              href={(page) => `#ops-${page}`}
              locale={locale}
            />
            <Pagination
              label="Pages des avis"
              compact
              current={2}
              total={6}
              href={(page) => `#avis-${page}`}
              range="11 à 20 sur 57"
              locale={locale}
            />
            <Stepper
              label="Étapes de la souscription"
              steps={['Profil', 'Montant', 'Documents', 'Signature']}
              current={2}
              locale={locale}
            />
            <Stepper
              label="Étapes du contrôle"
              steps={[
                { label: 'Réception', detail: '24/11/2026' },
                { label: 'Contrôle des pièces', detail: '25/11/2026' },
                { label: 'Décision', detail: 'En cours' },
                { label: 'Clôture' },
              ]}
              current={2}
              locale={locale}
            />
            <AppFooter
              hrefs={{
                legal: '#legal',
                privacy: '#privacy',
                accessibility: '#accessibility',
                about: '#about',
              }}
              locale={locale}
            />
          </div>
        ),
      },
      {
        name: 'AppFooter (accessibility level; the firm’s line in the partners’ space, D0 v30)',
        covers: [],
        wide: true,
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <AppFooter
              hrefs={{
                legal: '#legal',
                privacy: '#privacy',
                accessibility: '#a11y',
                about: '#about',
              }}
              accessibility="partial"
              locale={locale}
            />
            <AppFooter
              hrefs={{
                legal: '#legal',
                privacy: '#privacy',
                accessibility: '#a11y',
                about: '#about',
              }}
              firm={`${firm.name}, conseiller en investissements financiers, immatriculé à l’ORIAS sous le numéro 00\u00a0000\u00a0412.`}
              locale={locale}
            />
          </div>
        ),
      },
      {
        name: 'RowPanel (a row’s detail over the table, the whole row its link, BO-80, D0 v58, v67)',
        covers: ['RowPanel', 'PanelSection', 'PanelNav', 'Keys'],
        wide: true,
        Demo: RowDetail,
      },
      {
        name: 'RowPanel as a row’s form (« Annuler », « Enregistrer », D2, D0 v58, v67)',
        covers: ['RowPanel', 'PanelSection'],
        wide: true,
        Demo: RowForm,
      },
      {
        name: 'RowPanel narrow (a row’s short form, the rows left in view, D0 v70)',
        covers: ['RowPanel'],
        wide: true,
        Demo: ({ locale }: P) => <RowForm locale={locale} narrow />,
      },
      {
        name: 'SidePanel (the footer’s legal pages and the glossary, without leaving the page, D0 v33)',
        covers: ['SidePanel', 'Prose', 'Glossary'],
        wide: true,
        Demo: Reading,
      },
      {
        name: 'LexiconPanel (the glossary with its search, D0 v53)',
        covers: ['LexiconPanel'],
        Demo: Lexicon,
      },
      {
        name: 'TermHelp (a technical word explained where it is written, D0 v33)',
        covers: ['TermHelp'],
        Demo: Terms,
      },
      { name: 'AppTabs', Demo: Tabs },
      { name: 'AppTabs (a point on a tab, D0 v58)', covers: [], wide: true, Demo: TabPoints },
      { name: 'AppTabs (coloured counts, D0 v80, v82)', covers: [], wide: true, Demo: TabCounts },
      { name: 'AppTabs (seven tabs, D3)', covers: [], wide: true, Demo: SevenTabs },
      { name: 'AppTabsNav (page tabs, links, D0 v55)', covers: ['AppTabsNav'], Demo: PageTabs },
      { name: 'AppBreadcrumb (D0 v55)', covers: ['AppBreadcrumb'], Demo: Crumbs },
      {
        name: 'DemoHome (the demonstration’s home page, 1vest.app, D0 v101)',
        covers: ['DemoHome'],
        wide: true,
        Demo: ({ locale }) => (
          <DemoHome
            hosts={{
              investor: 'https://investor.1vest.app',
              partner: 'https://partner.1vest.app',
              backoffice: 'https://bo.1vest.app',
            }}
            end={
              <Select
                label={locale === 'en' ? 'Language' : 'Langue'}
                hideLabel
                icon="language"
                fit
                defaultValue={locale}
                options={[
                  { value: 'fr', label: 'Français', lang: 'fr' },
                  { value: 'en', label: 'English', lang: 'en' },
                ]}
                locale={locale}
              />
            }
            footer={
              <AppFooter
                variant="center"
                hrefs={{
                  legal: '#legal',
                  privacy: '#privacy',
                  accessibility: '#accessibility',
                  about: '#about',
                }}
                locale={locale}
              />
            }
            locale={locale}
          />
        ),
      },
    ],
  },
  {
    id: 'content',
    title: 'Content',
    specimens: [
      {
        name: 'DocumentViewer (D0 v23)',
        covers: ['DocumentViewer', 'ViewerPage', 'DocumentOpened'],
        Demo: Viewer,
      },
      {
        name: 'DocumentPanel (stored document, D2 v213 PAR-visionneuse, D3 BO-41-visionneuse)',
        covers: ['DocumentPanel'],
        Demo: StoredPanel,
      },
      { name: 'AmountsToggle (amounts hidden, D0 v14)', covers: ['AmountsToggle'], Demo: Hidden },
      {
        name: 'List',
        covers: ['List', 'ListItem', 'Amount'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <p className="gallery-note">{'Montants et dates d’exemple.'}</p>
            <List>
              <ListItem
                href="#vce3"
                current
                icon="portfolio"
                title={funds.vce3}
                meta={`Souscrit le ${formatDate('2026-03-12', locale)}`}
                trail={
                  <Amount trend="up" strong locale={locale}>
                    {eur(53_100, locale)}
                  </Amount>
                }
              />
              <ListItem
                icon="portfolio"
                title={funds.vfo3}
                meta="Masqué"
                trail={
                  <Amount masked locale={locale}>
                    {eur(30_000, locale)}
                  </Amount>
                }
              />
              <ListItem
                icon="portfolio"
                title={funds.qfc}
                trail={
                  <Amount trend="down" locale={locale}>
                    {eur(15_400, locale)}
                  </Amount>
                }
              />
              <ListItem
                icon="portfolio"
                title={funds.vfc3}
                trail={<Amount unavailable="Valeur non encore publiée (exemple)" locale={locale} />}
              />
            </List>
            <List>
              <ListItem
                title="Bulletin de souscription"
                meta="À joindre au dossier"
                select={{
                  name: 'docs',
                  value: 'bulletin',
                  checked: true,
                  onChange: () => undefined,
                }}
                selected
              />
              <ListItem
                title="Justificatif de domicile"
                meta="À joindre au dossier"
                select={{
                  name: 'docs',
                  value: 'domicile',
                  checked: false,
                  onChange: () => undefined,
                }}
              />
              <ListItem
                title="Avis d’imposition"
                meta="Non requis pour ce fonds"
                disabled
                href="#avis"
              />
              <ListItem title="Montant investi" trail={<Amount masked locale={locale} />} />
            </List>
          </div>
        ),
      },
      {
        name: 'SummaryCard',
        Demo: ({ locale }) => (
          <SummaryCard
            id="gallery-summary"
            label="Valeur de vos placements"
            value={eur(98_500, locale)}
            meta={
              <Amount trend="up" locale={locale}>
                {pct(4.2, locale, true)}
              </Amount>
            }
            note="Montants d’exemple. Valeurs au 13/11/2026."
          />
        ),
      },
      {
        name: 'SummaryCard (brand shape, D0 v30)',
        covers: [],
        Demo: ({ locale }) => (
          <SummaryCard
            id="gallery-summary-brand"
            label="Valeur de vos placements"
            value={eur(98_500, locale)}
            brand
            note="Montants d’exemple. Valeurs au 13/11/2026."
          />
        ),
      },
      {
        name: 'SummaryCard (small figure, D0 v26)',
        covers: [],
        Demo: ({ locale }) => (
          <SummaryCard
            id="gallery-summary-sm"
            label="Engagements appelés"
            value={eur(1_245_000, locale)}
            small
            note="Montants d’exemple. Valeurs au 13/11/2026."
          />
        ),
      },
      {
        name: 'SummaryCard (values, action, loading)',
        covers: [],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <SummaryCard
              id="gallery-summary-grid"
              wide
              label="Vos engagements"
              values={[
                { label: 'Engagé', value: eur(250_000, locale) },
                { label: 'Appelé', value: eur(162_500, locale), meta: pct(65, locale) },
                { label: 'Distribué', value: <Amount masked locale={locale} /> },
              ]}
              action={
                <ButtonLink href="#detail" size="sm" variant="secondary">
                  {'Voir le détail'}
                </ButtonLink>
              }
              note="Montants d’exemple."
              locale={locale}
            />
            <SummaryCard
              id="gallery-summary-loading"
              label="Valeur de vos placements"
              loading
              locale={locale}
            />
          </div>
        ),
      },
      {
        name: 'SummaryCard (four amounts, D0 v106)',
        covers: [],
        wide: true,
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            {/* The frame's three columns: 760 px (four across), 516 px and 350 px (two by two). */}
            {[760, 516, 350].map((width) => (
              <div key={width} style={{ width, maxWidth: '100%' }}>
                <SummaryCard
                  id={`gallery-summary-four-${width}`}
                  wide
                  label="Votre portefeuille"
                  values={[
                    { label: 'Valeur estimée', value: eur(184_300.26, locale) },
                    { label: 'Montant investi', value: eur(179_120.72, locale) },
                    { label: 'Distributions reçues', value: eur(7_875, locale) },
                    { label: 'Reste à appeler', value: eur(6_619.42, locale) },
                  ]}
                  meta="au 30/09/2026"
                  note="Valeurs d’exemple, non réelles."
                  locale={locale}
                />
              </div>
            ))}
          </div>
        ),
      },
      { name: 'DataTable', wide: true, Demo: Table },
      {
        name: 'DataTable (tree, dense)',
        covers: [],
        wide: true,
        Demo: ({ locale }) => (
          <DataTable
            id="gallery-tree"
            caption="Engagements par entité"
            note="Montants d’exemple."
            density="dense"
            rows={tree}
            rowKey={(row) => row.name}
            level={(row) => row.level ?? 0}
            selected={(row) => row.level === 0}
            columns={[
              { key: 'name', header: 'Entité', cell: (row) => row.name },
              {
                key: 'amount',
                header: 'Engagé',
                numeric: true,
                cell: (row) => eur(row.amount, locale),
              },
            ]}
          />
        ),
      },
      {
        name: 'DataTable (tight, six columns, D0 v14)',
        covers: [],
        wide: true,
        Demo: ({ locale }) => (
          <DataTable
            id="gallery-tight"
            caption="Appels par entité"
            note="Montants d’exemple."
            density="tight"
            rows={tree}
            rowKey={(row) => row.name}
            columns={[
              { key: 'name', header: 'Entité', cell: (row) => row.name },
              {
                key: 'amount',
                header: 'Engagé',
                numeric: true,
                cell: (row) => eur(row.amount, locale),
              },
              {
                key: 'called',
                header: 'Appelé',
                numeric: true,
                cell: (row) => eur(row.amount * 0.6, locale),
              },
              {
                key: 'left',
                header: 'Restant',
                numeric: true,
                cell: (row) => eur(row.amount * 0.4, locale),
              },
              { key: 'rate', header: 'Taux d’appel', numeric: true, cell: () => pct(60, locale) },
              { key: 'calls', header: 'Appels', numeric: true, cell: () => '3' },
            ]}
          />
        ),
      },
      {
        name: 'BarChart (the design system’s Chart)',
        covers: ['BarChart'],
        Demo: ({ locale }) => (
          <BarChart
            id="gallery-bars"
            title="Répartition par stratégie"
            note="Exemple."
            labelHeader="Stratégie"
            valueHeader="Part"
            locale={locale}
            bars={[
              { label: 'Capital-développement', value: 52, display: '52 %' },
              { label: 'Secondaire', value: 31, display: '31 %' },
              { label: 'Dette privée', value: 17, display: '17 %' },
            ]}
          />
        ),
      },
      {
        name: 'DocumentRow',
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <p className="gallery-note">{'Documents d’exemple.'}</p>
            <List>
              <DocumentRow
                title="Rapport annuel"
                type="PDF"
                meta="Exemple · 12 pages"
                href="#rapport"
                reading="unread"
                locale={locale}
              />
              <DocumentRow
                title="Avis d’opéré"
                type="PDF"
                meta="Exemple · 240 Ko · 08/03/2027"
                href="#avis"
                fresh
                locale={locale}
              />
              <DocumentRow
                title="Relevé de situation"
                type="PDF"
                meta="Exemple · 180 Ko · 08/03/2027"
                href="#releve"
                fresh
                onDownload={() => undefined}
                locale={locale}
              />
              <DocumentRow
                title="Document d’informations clés"
                type="PDF"
                meta="Exemple · 3 pages"
                href="#dic"
                reading="read"
                onDownload={() => undefined}
                downloadLabel="Télécharger Document d’informations clés (PDF, 3 pages)"
                locale={locale}
              />
              <DocumentRow
                title="Bulletin de souscription"
                type="PDF"
                meta="Exemple · signé le 12/03/2026"
                href="#bulletin"
                downloadLabel="Télécharger Bulletin de souscription (PDF, 4 pages)"
                onDownload={() => undefined}
                onPreview={() => undefined}
                status={<Badge tone="success">{'Signé'}</Badge>}
                locale={locale}
              />
              <DocumentRow
                title="Avenant au bulletin de souscription"
                type="PDF"
                meta="Exemple · 2 pages"
                href="#avenant"
                reading="unread"
                status={<Badge tone="warning">{'En attente'}</Badge>}
                downloadLabel="Télécharger Avenant au bulletin de souscription (PDF, 2 pages)"
                onDownload={() => undefined}
                locale={locale}
              />
              <DocumentRow
                title="Lettre d’engagement"
                type="PDF"
                meta="Exemple · 2 pages"
                status={<Badge tone="success">{'Signé'}</Badge>}
                locale={locale}
              />
              <DocumentRow
                title="Avis d’opéré"
                type="PDF"
                meta="Exemple · 1 page"
                download="busy"
                locale={locale}
              />
              <DocumentRow
                title="Relevé de position"
                type="PDF"
                meta="Exemple · 2 pages"
                download="done"
                locale={locale}
              />
              <DocumentRow
                title="Attestation fiscale"
                type="PDF"
                meta="Exemple · 1 page"
                download="error"
                onDownload={() => undefined}
                locale={locale}
              />
            </List>
          </div>
        ),
      },
      {
        name: 'KeyValue',
        covers: ['KeyValue', 'Disclosure', 'Disclosures'],
        Demo: () => (
          <div className="iv-vstack">
            <KeyValue
              items={[
                { label: 'Fonds', value: funds.vce3 },
                { label: 'Part', value: 'A · FR1V63091634' },
                { label: 'Valorisation', value: 'Hebdomadaire' },
              ]}
            />
            <KeyValue
              stacked
              items={[
                { label: 'Conseiller', value: people.adviser },
                { label: 'Cabinet', value: firm.name },
              ]}
            />
            <Disclosure summary="Voir le détail" meta="3 frais">
              {'Les frais sont prélevés sur l’actif du fonds, chaque année.'}
            </Disclosure>
            <Disclosures>
              <Disclosure summary="Qui peut souscrire ?">
                {'Toute personne majeure résidant en France, hors personnes américaines.'}
              </Disclosure>
              <Disclosure summary="Quand mon argent est-il investi ?" open>
                {'Après la validation de votre dossier et la réception de votre virement.'}
              </Disclosure>
            </Disclosures>
            <Disclosure plain summary="En savoir plus sur la durée de blocage">
              {'Vos parts ne peuvent pas être rachetées avant la fin de la durée de vie du fonds.'}
            </Disclosure>
          </div>
        ),
      },
      {
        name: 'EmptyState',
        covers: ['EmptyState', 'ErrorState'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <EmptyState
              icon="folder"
              title="Aucun document"
              action={<Button size="sm">{'Déposer'}</Button>}
            >
              {'Les documents de vos fonds apparaîtront ici.'}
            </EmptyState>
            <EmptyState icon="calendar" title="Aucun rendez-vous" headingLevel="h3" box>
              {'Vos prochains rendez-vous apparaîtront ici.'}
            </EmptyState>
            <ErrorState
              title="La page n’a pas pu s’afficher"
              onRetry={() => undefined}
              code="E-504"
              locale={locale}
            >
              {'Réessayez dans un instant.'}
            </ErrorState>
            <ErrorState
              title="La page n’a pas pu s’afficher"
              onRetry={() => undefined}
              retrying
              locale={locale}
            >
              {'Nouvelle tentative en cours.'}
            </ErrorState>
          </div>
        ),
      },
    ],
  },
  {
    id: 'screens',
    title: 'Screens',
    specimens: [
      { name: 'AppLock (mobile app, D0 v23)', covers: ['AppLock'], Demo: Locks },
      {
        name: 'SignIn',
        covers: ['SignIn', 'SignInDivider'],
        Demo: ({ locale }) => (
          <SignIn
            title="Connexion"
            locale={locale}
            links={
              <Link href="#help" alone>
                {'Besoin d’aide ?'}
              </Link>
            }
          >
            <Button block icon="fingerprint" variant="secondary">
              {'Face ID'}
            </Button>
            <SignInDivider locale={locale} />
            <TextField label="Adresse e-mail" type="email" locale={locale} />
            <Button block type="submit">
              {'Recevoir un code'}
            </Button>
          </SignIn>
        ),
      },
      {
        name: 'AppShell',
        Demo: ({ locale }) => (
          <AppShell
            frame
            mainId="gallery-phone-main"
            top={<NavBar variant="large" title="Accueil" locale={locale} />}
            tabs={<TabBar label="Navigation principale" items={navItems} />}
          >
            <SummaryCard id="gallery-shell-summary" label="Valeur" value={eur(98_500, locale)} />
          </AppShell>
        ),
      },
      {
        name: 'CollapsibleWebShell (folds, D0 v14; a drawer under 840 px, D0 v17)',
        covers: ['CollapsibleWebShell'],
        wide: true,
        Demo: ({ locale }) => (
          <CollapsibleWebShell
            frame
            mainId="gallery-main-fold"
            nav={{
              label: 'Navigation',
              groups: [{ items: navItems }],
              scope: (
                <EntitySwitcher
                  label="Périmètre"
                  perimeters={perimeters}
                  value="group"
                  onChange={() => undefined}
                  locale={locale}
                />
              ),
            }}
            title="Portefeuille"
            topActions={<IconButton icon="notifications" label="Notifications" />}
            locale={locale}
          >
            <SummaryCard id="gallery-fold-summary" label="Valeur" value={eur(98_500, locale)} />
          </CollapsibleWebShell>
        ),
      },
      {
        name: 'WebShell drawer, closed (under 840 px, D0 v17; the title in the bar, D0 v57)',
        Demo: ({ locale }) => (
          <WebShell
            frame
            mainId="gallery-main-drawer"
            drawer={{ open: false, menuId: 'gallery-drawer-a', onOpen: () => undefined }}
            nav={
              <SideNav
                id="gallery-drawer-a"
                label="Navigation"
                groups={[{ items: navItems }]}
                drawer={{ onClose: () => undefined }}
                locale={locale}
              />
            }
            title="Portefeuille"
            topActions={<IconButton icon="notifications" label="Notifications" />}
            locale={locale}
          >
            <SummaryCard id="gallery-drawer-summary" label="Valeur" value={eur(98_500, locale)} />
          </WebShell>
        ),
      },
      {
        name: 'WebShell with a breadcrumb over the title (D0 v55)',
        covers: [],
        wide: true,
        Demo: ({ locale }) => (
          <WebShell
            frame
            mainId="gallery-main-crumb"
            locale={locale}
            nav={<SideNav label="Navigation" groups={[{ items: engagementNav }]} locale={locale} />}
            crumb={
              <AppBreadcrumb
                items={[{ href: '#engagements', label: 'Engagements' }]}
                current="Assemblées et votes"
                locale={locale}
              />
            }
            title="Assemblées et votes"
            topActions={
              <>
                <IconButton icon="notifications" label="Notifications" />
                <Avatar name={people.client} size="sm" />
              </>
            }
          >
            <AppTabsNav label="Engagements" tabs={engagementTabs} locale={locale} />
            <p>{'Contenu de la page'}</p>
          </WebShell>
        ),
      },
      {
        name: 'WebShell, a section’s first page: the title alone, then its page tabs (D0 v57)',
        covers: [],
        wide: true,
        Demo: ({ locale }) => (
          <WebShell
            frame
            mainId="gallery-main-section"
            locale={locale}
            nav={<SideNav label="Navigation" groups={[{ items: engagementNav }]} locale={locale} />}
            title="Engagements"
            topActions={
              <>
                <IconButton icon="notifications" label="Notifications" />
                <Avatar name={people.client} size="sm" />
              </>
            }
          >
            <AppTabsNav
              label="Engagements"
              locale={locale}
              tabs={engagementTabs.map((tab, index) => ({ ...tab, current: index === 0 }))}
            />
            <p>{'Contenu de la page'}</p>
          </WebShell>
        ),
      },
      {
        name: 'WebShell drawer with a breadcrumb: the parent page alone (390 px, D0 v55)',
        covers: [],
        Demo: ({ locale }) => (
          <div className="iv-m390 iv-compact iv-m390--flush">
            <WebShell
              frame
              mainId="gallery-main-crumb-drawer"
              drawer={{ open: false, menuId: 'gallery-drawer-c', onOpen: () => undefined }}
              nav={
                <SideNav
                  id="gallery-drawer-c"
                  label="Navigation"
                  groups={[{ items: engagementNav }]}
                  drawer={{ onClose: () => undefined }}
                  locale={locale}
                />
              }
              crumb={
                <AppBreadcrumb
                  items={meetingCrumb}
                  current="Assemblée du 12/03/2027"
                  locale={locale}
                />
              }
              title="Assemblée du 12/03/2027"
              locale={locale}
            >
              <p>{'Contenu de la page'}</p>
            </WebShell>
          </div>
        ),
      },
      {
        name: 'WebShell drawer with a breadcrumb and page tabs (390 px, D0 v55)',
        covers: [],
        Demo: ({ locale }) => (
          <div className="iv-m390 iv-compact iv-m390--flush">
            <WebShell
              frame
              mainId="gallery-main-crumb-tabs"
              drawer={{ open: false, menuId: 'gallery-drawer-d', onOpen: () => undefined }}
              nav={
                <SideNav
                  id="gallery-drawer-d"
                  label="Navigation"
                  groups={[{ items: engagementNav }]}
                  drawer={{ onClose: () => undefined }}
                  locale={locale}
                />
              }
              crumb={
                <AppBreadcrumb
                  items={[{ href: '#engagements', label: 'Engagements' }]}
                  current="Assemblées et votes"
                  locale={locale}
                />
              }
              title="Assemblées et votes"
              locale={locale}
            >
              <AppTabsNav label="Engagements" tabs={engagementTabs} locale={locale} />
              <p>{'Contenu de la page'}</p>
            </WebShell>
          </div>
        ),
      },
      {
        name: 'CollapsibleWebShell, the partner space: the bar across the window (D0 v56)',
        covers: ['WebShellBar'],
        wide: true,
        Demo: ({ locale }) => (
          <CollapsibleWebShell
            frame
            mainId="gallery-main-bar"
            nav={{ label: 'Navigation principale', groups: partnerNav }}
            bar={{ ...partnerBar, searchField: <PartnerSearch locale={locale} /> }}
            title="Clients"
            topActions={<PartnerEnd />}
            locale={locale}
          >
            <PartnerPage />
          </CollapsibleWebShell>
        ),
      },
      {
        name: 'WebShell, the partner space, menu folded from the bar: the bar does not move (D0 v56)',
        covers: [],
        wide: true,
        Demo: ({ locale }) => (
          <WebShell
            frame
            collapsed
            mainId="gallery-main-bar-folded"
            bar={{ ...partnerBar, menuId: 'gallery-bar-folded', onToggle: () => undefined }}
            nav={
              <SideNav
                id="gallery-bar-folded"
                label="Navigation principale"
                groups={partnerNav}
                bar={{ firm: partnerBar.firm }}
                collapsed
                locale={locale}
              />
            }
            crumb={
              <AppBreadcrumb
                items={[{ href: '#clients', label: 'Clients' }]}
                current="Olivier et Anne Santerre"
                locale={locale}
              />
            }
            title="Olivier et Anne Santerre"
            topActions={<PartnerEnd />}
            locale={locale}
          >
            <PartnerPage />
          </WebShell>
        ),
      },
      {
        name: 'WebShell, the partner space at 390 px: the bar, then the crumb shortened and the title; its button opens the drawer (D0 v56)',
        covers: [],
        Demo: ({ locale }) => (
          <div className="iv-m390 iv-compact iv-m390--flush">
            <WebShell
              frame
              mainId="gallery-main-bar-phone"
              drawer={{ open: false, menuId: 'gallery-bar-phone', onOpen: () => undefined }}
              bar={partnerBar}
              nav={
                <SideNav
                  id="gallery-bar-phone"
                  label="Navigation principale"
                  groups={partnerNav}
                  bar={{ ...partnerBar, search: <PartnerSearch locale={locale} /> }}
                  drawer={{ onClose: () => undefined }}
                  locale={locale}
                />
              }
              crumb={
                <AppBreadcrumb
                  items={[{ href: '#clients', label: 'Clients' }]}
                  current="Olivier et Anne Santerre"
                  locale={locale}
                />
              }
              title="Olivier et Anne Santerre"
              topActions={<PartnerEnd />}
              locale={locale}
            >
              <PartnerPage />
            </WebShell>
          </div>
        ),
      },
      {
        name: 'WebShell, the partner space at 390 px, drawer open: both brands, then the search (D0 v60)',
        covers: [],
        Demo: ({ locale }) => (
          <div className="iv-m390 iv-compact iv-m390--flush">
            <WebShell
              frame
              mainId="gallery-main-bar-open"
              drawer={{ open: true, menuId: 'gallery-bar-open', onOpen: () => undefined }}
              bar={partnerBar}
              nav={
                <SideNav
                  id="gallery-bar-open"
                  label="Navigation principale"
                  groups={partnerNav}
                  bar={{ ...partnerBar, search: <PartnerSearch locale={locale} /> }}
                  drawer={{ onClose: () => undefined }}
                  locale={locale}
                />
              }
              title="Clients"
              topActions={<PartnerEnd />}
              locale={locale}
            >
              <PartnerPage />
            </WebShell>
          </div>
        ),
      },
      {
        name: 'WebShell drawer, open: a modal dialog over the page',
        Demo: ({ locale }) => (
          <WebShell
            frame
            mainId="gallery-main-open"
            drawer={{ open: true, menuId: 'gallery-drawer-b', onOpen: () => undefined }}
            nav={
              <SideNav
                id="gallery-drawer-b"
                label="Navigation"
                groups={[{ items: navItems }]}
                drawer={{ onClose: () => undefined }}
                locale={locale}
              />
            }
            title="Portefeuille"
            topActions={<IconButton icon="notifications" label="Notifications" />}
            locale={locale}
          >
            <SummaryCard id="gallery-drawer-open" label="Valeur" value={eur(98_500, locale)} />
          </WebShell>
        ),
      },
      {
        name: 'WebShell',
        // The framed shell draws the skip link SkipLink renders on a page (Tab to see it), and
        // AccountMenu at the end of its top bar (D0 v85).
        covers: ['WebShell', 'SkipLink', 'AccountMenu'],
        wide: true,
        Demo: ({ locale }) => (
          <WebShell
            frame
            mainId="gallery-main"
            locale={locale}
            nav={<SideNav label="Navigation" groups={[{ items: countedNav }]} locale={locale} />}
            title="Accueil"
            topActions={<Account locale={locale} />}
            aside={
              <p>
                {'Votre conseiller : '}
                {people.adviser}
              </p>
            }
          >
            <SummaryCard id="gallery-web-summary" label="Valeur" value={eur(98_500, locale)} />
          </WebShell>
        ),
      },
    ],
  },
]
