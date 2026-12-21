import type { Locale } from '@1vest/i18n'
import { useState } from 'react'
import {
  ActionCue,
  AdviserCard,
  Age,
  AiTag,
  AppIcon,
  AppTabsNav,
  Assignee,
  AssistantCompanion,
  Badge,
  type BoardScope,
  type BoardSort,
  BoardTools,
  type BuilderSection,
  Button,
  ChartDonut,
  ChartLine,
  ChartTimeline,
  ChartTreemap,
  type ChatMessage,
  ChatPanel,
  CheckList,
  CheckResult,
  CheckSummary,
  CoBrandHeader,
  ColorField,
  type CompanionForm,
  ConversationList,
  DataTable,
  DemoBanner,
  DocumentBuilder,
  DocumentCover,
  DocumentPage,
  EmailMessage,
  EntitySwitcher,
  FirmLogo,
  FormPanel,
  formatNumber,
  Gate,
  GatePanel,
  GatePill,
  IconButton,
  IdCardSpecimen,
  IlluHead,
  IllustrationSlot,
  JumpMark,
  LockScreen,
  MailView,
  Match,
  MobileAppCard,
  Notification,
  Outcome,
  OwnershipGraph,
  PagePreview,
  People,
  PersonaPicker,
  PersonCard,
  PersonRoles,
  PieceViewer,
  PipelineBoard,
  PlaceholderObject,
  Proposal,
  PushNotification,
  QueueTable,
  ReadField,
  RefusalReasons,
  RemainingWork,
  ReviewLayout,
  RightsTable,
  RoleTag,
  Scope,
  ScreeningHit,
  SideBySide,
  SideNav,
  StatusBanner,
  TextArea,
  TextField,
  Toast,
  Toasts,
  tx,
  VideoFrame,
  type VideoState,
  ViewContainer,
  Who,
  WhoSees,
  WhoSeesObject,
} from '../../src'
import claireDisc from '../claire/claire-fond-clair-256.png'
import claireNavy from '../claire/claire-fond-marine-960.png'
import {
  chat,
  checkLines,
  deals,
  entities,
  eur,
  firm,
  flows,
  funds,
  graphEdges,
  graphNodes,
  line,
  lineB,
  people,
  perimeters,
  personaGroups,
  reviewItems,
  sections,
  tasks,
  team,
} from '../data'
import type { Section } from '../types'

type P = { locale: Locale }

/** « Moi / Tous » and the sort over the board; a loaded column lists all its cards and scrolls alone (BO-20, D0 v58). */
const pieces = [
  { name: 'carte-identite-recto.jpg', two: true },
  { name: 'justificatif-domicile.pdf', two: false },
  { name: 'avis-imposition-2025.pdf', two: false },
  { name: 'rib-compte-courant.pdf', two: false },
]

/** A piece full screen (BO-41, D0 v58 and v62): front or back, zoom and rotation, the previous or the next piece. */
function PieceFull({ locale }: { locale: Locale }) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)
  const [side, setSide] = useState<'front' | 'back'>('front')
  // D0 v64: a piece loading, or one that does not display.
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('ready')
  const piece = pieces[at] as (typeof pieces)[number]
  const show = (as: typeof state) => {
    setState(as)
    setOpen(true)
  }
  return (
    <div className="iv-hstack">
      <Button variant="secondary" onClick={() => show('ready')}>
        {'Voir la pièce en plein écran'}
      </Button>
      <Button variant="secondary" onClick={() => show('loading')}>
        {'Pendant le chargement'}
      </Button>
      <Button variant="secondary" onClick={() => show('failed')}>
        {'Une pièce qui ne s’affiche pas'}
      </Button>
      <PieceViewer
        open={open}
        onClose={() => setOpen(false)}
        name={piece.name}
        sub="Pièce d’identité d’Étienne Rouvière. Déposée par son conseiller le 08/11/2026."
        n={at + 1}
        total={pieces.length}
        onPrevious={at > 0 ? () => setAt(at - 1) : undefined}
        onNext={at < pieces.length - 1 ? () => setAt(at + 1) : undefined}
        side={piece.two ? side : undefined}
        onSide={piece.two ? setSide : undefined}
        state={state}
        onRetry={() => setState('ready')}
        locale={locale}
      >
        <IdCardSpecimen
          locale={locale}
          fields={
            side === 'front' || !piece.two
              ? [
                  { label: 'Nom', value: 'ROUVIÈRE' },
                  { label: 'Prénom', value: 'Étienne' },
                  { label: 'Né le', value: '02/09/1969' },
                  { label: 'Valable jusqu’au', value: '02/2031' },
                ]
              : [
                  { label: 'Adresse', value: '12 rue des Tilleuls, Bordeaux' },
                  { label: 'Délivrée le', value: '02/2021' },
                ]
          }
          mrz="IDFRAROUVIERE<<ETIENNE<<<DEMO<<<0000"
        />
      </PieceViewer>
    </div>
  )
}

const matches = [
  {
    name: 'Etienne ROUVIER',
    born: '02/09/1961',
    place: 'Marseille',
    since: '03/03/2025',
    rows: [
      {
        label: 'Nom',
        person: 'Étienne Rouvière',
        entry: 'Etienne ROUVIER',
        match: 'close' as const,
      },
      {
        label: 'Date de naissance',
        person: '02/09/1969',
        entry: '02/09/1961',
        match: 'differs' as const,
      },
      {
        label: 'Lieu de naissance',
        person: 'Bordeaux',
        entry: 'Marseille',
        match: 'differs' as const,
      },
      { label: 'Nationalité', person: 'Française', entry: 'Française', match: 'same' as const },
    ],
  },
  {
    name: 'E. ROUVIERE',
    born: '14/05/1958',
    place: 'Lyon',
    since: '21/06/2024',
    rows: [
      { label: 'Nom', person: 'Étienne Rouvière', entry: 'E. ROUVIERE', match: 'close' as const },
      {
        label: 'Date de naissance',
        person: '02/09/1969',
        entry: '14/05/1958',
        match: 'differs' as const,
      },
      { label: 'Lieu de naissance', person: 'Bordeaux', entry: 'Lyon', match: 'differs' as const },
      { label: 'Nationalité', person: 'Française', entry: 'Française', match: 'same' as const },
    ],
  },
]

/** « Comparer en grand » (BO-43, D0 v58 and v60): the match full screen, the document beside the entry. */
function CompareHit({ locale }: { locale: Locale }) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)
  const [reason, setReason] = useState('')
  const match = matches[at] as (typeof matches)[number]
  return (
    <>
      <ScreeningHit
        id="gallery-hit-compare"
        title="Correspondance possible"
        status={{ tone: 'warning', label: 'À traiter' }}
        meta="Liste de démonstration (entrée fictive). Similarité du nom : 86 %. Filtrage du 21/11/2026."
        rows={(matches[0] as (typeof matches)[number]).rows}
        onCompare={() => setOpen(true)}
        locale={locale}
      />
      <SideBySide
        open={open}
        onClose={() => setOpen(false)}
        title="Étienne Rouvière face à l’entrée de la liste"
        sub="Criblage du 09/11/2026 contre les listes de sanctions et de personnes politiquement exposées. Similarité du nom : 86 %"
        position={`Correspondance ${at + 1} sur ${matches.length}`}
        previous={{
          label: 'Correspondance précédente',
          onClick: at > 0 ? () => setAt(at - 1) : undefined,
        }}
        next={{
          label: 'Correspondance suivante',
          onClick: at < matches.length - 1 ? () => setAt(at + 1) : undefined,
        }}
        keysLabel="correspondance précédente ou suivante"
        person={{
          note: 'Pièce d’identité déposée le 08/11/2026, recto.',
          doc: (
            <IdCardSpecimen
              locale={locale}
              fields={[
                { label: 'Nom', value: 'ROUVIÈRE' },
                { label: 'Prénom', value: 'Étienne' },
                { label: 'Né le', value: '02/09/1969' },
                { label: 'Valable jusqu’au', value: '02/2031' },
              ]}
              mrz="IDFRAROUVIERE<<ETIENNE<<<DEMO<<<0000"
            />
          ),
        }}
        entry={{
          note: 'Liste de démonstration, mise à jour le 14/09/2026. Source : OpenSanctions, dans la démonstration.',
          fields: [
            { label: 'Nom', value: match.name },
            { label: 'Né le', value: match.born },
            { label: 'Lieu de naissance', value: match.place },
            { label: 'Nationalité', value: 'Française' },
            { label: 'Inscrit le', value: match.since },
            {
              label: 'Motif de l’inscription',
              value: 'Gel des avoirs, mesure fictive créée pour la démonstration',
              wide: true,
            },
          ],
        }}
        rows={match.rows}
        locale={locale}
        unsaved={
          reason ? { onSave: () => setReason(''), onDiscard: () => setReason('') } : undefined
        }
        decide={
          <>
            {/* D0's comparison keeps a one-line field (ScreeningHit's preview): no dictation. */}
            <TextField
              label="Motif de la décision"
              help="Obligatoire. Il reste au dossier."
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              locale={locale}
            />
            <div className="iv-hstack" style={{ gap: 8 }}>
              <Button variant="secondary">{'Écarter (faux positif)'}</Button>
              <Button variant="secondary">{'Confirmer'}</Button>
            </div>
          </>
        }
      />
    </>
  )
}

function BoardWithTools({ locale }: { locale: Locale }) {
  const [scope, setScope] = useState<BoardScope>('mine')
  const [sort, setSort] = useState<BoardSort>('age')
  const seven = Array.from({ length: 7 }, (_, n) => {
    const deal = deals[n % deals.length] as (typeof deals)[number]
    return { ...deal, id: `${deal.id}-${n}`, href: `${deal.href}-${n}`, age: `${n + 1} j` }
  })
  return (
    <div style={{ maxWidth: 640 }}>
      <PipelineBoard
        label="Souscriptions par statut"
        empty="Aucune"
        locale={locale}
        tools={
          <BoardTools
            label="Souscriptions affichées"
            scope={scope}
            onScope={setScope}
            sort={sort}
            onSort={setSort}
            locale={locale}
          />
        }
        columns={[
          { status: 'Dossier en cours', deals: scope === 'mine' ? seven : [...seven, ...deals] },
        ]}
      />
    </div>
  )
}

function FirmColor({ locale }: { locale: Locale }) {
  const [value, setValue] = useState('#3B82F6')
  return (
    <ColorField
      value={value}
      onChange={setValue}
      onUseProposed={setValue}
      onReset={() => setValue('')}
      // The swatch opens the picker (D0 v162-v163), with the site's colours.
      siteColors={['#7A3E12', '#C8A46A', '#2F4A3A', '#E0A526']}
      firmName={firm.name}
      preview={
        <AdviserCard
          name={people.adviser}
          title="Conseiller en gestion de patrimoine"
          firm={firm.name}
          color={value}
          locale={locale}
        />
      }
      locale={locale}
    />
  )
}

function Checks({ locale }: P) {
  const [seen, setSeen] = useState(false)
  const [comment, setComment] = useState('')
  const lines = checkLines.map((l) =>
    l.result === 'look'
      ? { ...l, ack: { seen, onSeen: setSeen, comment, onComment: setComment } }
      : l,
  )
  return (
    <CheckList
      label="Contrôles du dossier"
      lines={lines}
      locale={locale}
      foot={<Button size="sm">{'Passer au second regard'}</Button>}
    />
  )
}

/** The counts alone (D0 v80): under way, then ready to approve. */
function CheckSummaries({ locale }: P) {
  return (
    <div className="iv-stack">
      <CheckSummary
        label="Contrôle de la souscription"
        counts={{ ok: 11, look: 2, seen: 1, block: 1 }}
        locale={locale}
      />
      <CheckSummary
        label="Contrôle de la souscription"
        counts={{ ok: 10, look: 3, seen: 0, block: 0, info: 1 }}
        locale={locale}
      />
      <CheckSummary
        label="Contrôle de la souscription"
        counts={{ ok: 11, look: 3, seen: 3, block: 0 }}
        locale={locale}
      />
    </div>
  )
}

function Review({ locale }: P) {
  const [current, setCurrent] = useState('id')
  return (
    <ReviewLayout
      locale={locale}
      items={reviewItems}
      current={current}
      onSelect={setCurrent}
      itemsLabel="Pièces du dossier"
      fileName="carte-identite.jpg"
      fieldsTitle="Lu sur la pièce"
      tools={{ onZoomIn: () => undefined, onZoomOut: () => undefined, onRotate: () => undefined }}
      document={
        <IdCardSpecimen
          locale={locale}
          fields={[
            { label: 'Nom', value: 'GARNIER-ROUVIÈRE' },
            { label: 'Prénom', value: 'MATHILDE' },
            { label: 'Né(e) le', value: '12.04.1966' },
          ]}
          mrz="IDFRAGARNIER<<ROUVIERE<<<<<<<<<<<<<<<<<<"
        />
      }
      fields={
        <>
          <ReadField label="Nom" value="Vasseur" match="same" declared="Vasseur" locale={locale} />
          <ReadField
            label="Adresse"
            value="12 bis rue des Lilas"
            match="close"
            declared="12 rue des Lilas"
            locale={locale}
          />
        </>
      }
    />
  )
}

function Refusal({ locale }: P) {
  const [value, setValue] = useState<string>()
  const [message, setMessage] = useState('')
  return (
    <RefusalReasons
      legend="Motif du refus"
      value={value}
      onChange={setValue}
      reasons={[
        { value: 'old', label: 'Document de plus de trois mois' },
        { value: 'blur', label: 'Document illisible' },
      ]}
      message={{ value: message, onChange: setMessage }}
      messageLabel="Message au client"
      locale={locale}
    />
  )
}

/**
 * A form opened from another (D0 v70 to v72, BO-41): refusing a piece opens the narrow FormPanel
 * (372 px, no scrim, not modal) over the column it replaces; the piece beside it stays bright and
 * live. The focus goes to the first reason; Escape or « Annuler » ask first once something is
 * chosen or typed, then give the focus back to « Refuser la pièce ».
 */
function RefusalOver({ locale }: P) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState<string>()
  const [message, setMessage] = useState('')
  const clear = () => {
    setValue(undefined)
    setMessage('')
  }
  const close = () => {
    clear()
    setOpen(false)
  }
  // The gallery's window holds the fixed panel, as the screen's window would.
  return (
    <div className="gallery-window iv-vstack" style={{ height: 460, padding: 16 }}>
      <IdCardSpecimen
        locale={locale}
        fields={[
          { label: 'Nom', value: 'ROUVIÈRE' },
          { label: 'Prénom', value: 'Étienne' },
          { label: 'Né le', value: '02/09/1969' },
          { label: 'Valable jusqu’au', value: '02/2031' },
        ]}
        mrz="IDFRAROUVIERE<<ETIENNE<<<DEMO<<<0000"
      />
      <div className="iv-hstack">
        <Button variant="secondary" onClick={() => setOpen(true)}>
          {'Refuser la pièce'}
        </Button>
      </div>
      <FormPanel
        id="gallery-refusal"
        open={open}
        onClose={close}
        title="Refuser la pièce"
        sub="Carte d’identité, recto"
        submit={{ label: 'Refuser la pièce', onClick: close }}
        unsaved={value || message ? { onSave: close, onDiscard: clear } : undefined}
        locale={locale}
      >
        <RefusalReasons
          legend="Motif du refus"
          value={value}
          onChange={setValue}
          reasons={[
            { value: 'old', label: 'Document de plus de trois mois' },
            { value: 'blur', label: 'Document illisible' },
          ]}
          message={{ value: message, onChange: setMessage }}
          messageLabel="Message au client"
          locale={locale}
        />
      </FormPanel>
    </div>
  )
}

const workBlocks = [
  { id: 'gallery-todo-1', title: 'Identité du dirigeant', done: true },
  { id: 'gallery-todo-2', title: 'Justificatif de domicile', done: true },
  { id: 'gallery-todo-3', title: 'Bénéficiaires effectifs', done: false },
  { id: 'gallery-todo-4', title: 'Origine des fonds', done: false },
  { id: 'gallery-todo-5', title: 'Résultat de liste', done: false },
]

/**
 * RemainingWork (D0 v71, BO-41 and BO-42): what is left before the decision, under the title, on
 * the tab and on each block; the mark at the bottom of the scrolling area points to the next one
 * further down. « Valider » on a block marks it done, and every count follows.
 */
function Remaining({ locale }: P) {
  const [done, setDone] = useState(
    () => new Set(workBlocks.filter((block) => block.done).map((block) => block.id)),
  )
  const left = workBlocks.filter((block) => !done.has(block.id))
  return (
    <div className="iv-todoframe" style={{ height: 420 }}>
      <div className="iv-todohead">
        <h2 className="iv-todohead__title">{'SCI Les Tilleuls'}</h2>
        <RemainingWork
          tabs={[
            { label: 'Pièces', href: '#gallery-todo-tab-pieces', count: 0 },
            { label: 'Contrôles', href: '#gallery-todo-tab-checks', count: left.length },
          ]}
          locale={locale}
        />
      </div>
      <AppTabsNav
        label="Dossier de la SCI Les Tilleuls"
        space="office"
        tabs={[
          { href: '#gallery-todo-tab-pieces', label: 'Pièces' },
          {
            href: '#gallery-todo-tab-checks',
            label: 'Contrôles',
            current: true,
            count: left.length,
            todo: true,
          },
          { href: '#gallery-todo-tab-history', label: 'Historique' },
        ]}
        locale={locale}
      />
      <div className="iv-todoblocks">
        {workBlocks.map((block, index) => (
          <section key={block.id} id={block.id} className="iv-todoblock">
            <div className="iv-todoblock__head">
              <h3 tabIndex={-1}>
                <span className="iv-todoblock__num">{`${index + 1}. `}</span>
                {block.title}
              </h3>
              {done.has(block.id) ? (
                <Badge tone="success">{'Fait'}</Badge>
              ) : (
                <Badge tone="warning">{'1 à valider'}</Badge>
              )}
            </div>
            <p>{'Pièces et réponses du dossier, lues par le middle office.'}</p>
            {!done.has(block.id) && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDone((all) => new Set([...all, block.id]))}
              >
                {'Valider'}
              </Button>
            )}
          </section>
        ))}
      </div>
      <JumpMark
        targets={left.map((block) => ({ id: block.id, label: block.title }))}
        locale={locale}
      />
    </div>
  )
}

function Graph({ locale }: P) {
  const [selected, setSelected] = useState('v')
  return (
    <OwnershipGraph
      label="Chaîne de détention de Quercine Vie"
      nodes={graphNodes}
      edges={graphEdges}
      subject="v"
      selected={selected}
      onSelect={setSelected}
      locale={locale}
    />
  )
}

/** The links of a group in the back office (BO-32, D0 v49 and v51): roles on the links,
 * subscriptions, each node opening its sheet. People and entities are invented; the funds are
 * real names, the amounts invented. */
function Links({ locale }: P) {
  const entity = { icon: 'entity', label: 'Entité' } as const
  const person = { icon: 'person', label: 'Personne' } as const
  const sub = { icon: 'document', label: 'Souscription' } as const
  return (
    <OwnershipGraph
      label="Liens du Groupe Montclar"
      links
      subjectLabel="Le groupe de cette fiche"
      legend="Sur un lien : le rôle de la personne, ou le montant souscrit. Chaque case ouvre sa fiche."
      subject="g"
      nodes={[
        {
          id: 'g',
          name: 'Groupe Montclar',
          kind: { icon: 'entity', label: 'Groupe client' },
          level: 0,
          state: 'subject',
          href: '#g',
        },
        { id: 'h', name: 'Hugues Montclar', kind: person, level: 1, href: '#h' },
        { id: 'e', name: 'Montclar Investissements SAS', kind: entity, level: 1, href: '#e' },
        { id: 'a', name: 'Aurélie Montclar', kind: person, level: 1, href: '#a' },
        {
          id: 's1',
          name: '1vest Scale-up Fund IV',
          kind: sub,
          level: 2,
          state: 'sub',
          flag: 'Fonds reçus',
          href: '#s1',
        },
        {
          id: 's2',
          name: '1vest Direct Lending VIII',
          kind: sub,
          level: 2,
          state: 'sub',
          flag: 'En revue',
          href: '#s2',
        },
      ]}
      edges={[
        { from: 'g', to: 'e', label: 'Entité du groupe' },
        { from: 'h', to: 'e', label: 'Signataire' },
        { from: 'e', to: 'a', label: 'Lecture seule' },
        { from: 'e', to: 's1', label: '2 000 000 €' },
        { from: 'e', to: 's2', label: '500 000 €' },
      ]}
      locale={locale}
    />
  )
}

function Switcher({ locale }: P) {
  const [value, setValue] = useState('vie')
  return (
    <div className="iv-vstack">
      <EntitySwitcher
        label="Périmètre"
        perimeters={perimeters}
        value={value}
        onChange={setValue}
        locale={locale}
      />
      <EntitySwitcher
        label="Périmètre"
        perimeters={perimeters.slice(1, 2)}
        value="vie"
        until="Accès limité à cette souscription, jusqu’au 31/03/2027"
        locale={locale}
      />
    </div>
  )
}

function ScopedNav({ locale }: P) {
  const [value, setValue] = useState('group')
  const nav = (collapsed: boolean, scope: React.ReactNode) => (
    <div style={{ height: 300, display: 'flex' }}>
      <SideNav
        label="Navigation"
        groups={[
          {
            items: [
              { href: '#home', label: 'Accueil', icon: 'home', current: true },
              { href: '#portfolio', label: 'Portefeuille', icon: 'portfolio' },
              { href: '#documents', label: 'Documents', icon: 'folder' },
            ],
          },
        ]}
        collapsed={collapsed}
        scope={scope}
        locale={locale}
      />
    </div>
  )
  const group = (
    <EntitySwitcher
      label="Périmètre"
      perimeters={perimeters}
      value={value}
      onChange={setValue}
      locale={locale}
    />
  )
  const single = (
    <EntitySwitcher
      label="Périmètre"
      perimeters={perimeters.slice(1, 2)}
      value="vie"
      until="Accès limité à cette souscription, jusqu’au 31/03/2027"
      untilShort="Accès jusqu’au 31/03/2027"
      locale={locale}
    />
  )
  return (
    <div className="iv-hstack" style={{ alignItems: 'flex-start', gap: 24, flexWrap: 'wrap' }}>
      {nav(false, group)}
      {nav(true, group)}
      {nav(false, single)}
      {nav(true, single)}
    </div>
  )
}

function Chat({ locale }: P) {
  const [value, setValue] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>(chat)
  return (
    <ChatPanel
      locale={locale}
      messages={messages}
      suggestions={['Mes prochains appels de fonds', 'Mes documents non lus']}
      onSuggest={setValue}
      input={{ value, onChange: setValue }}
      onSend={() => {
        setMessages((m) => [
          ...m.filter((x) => !('typing' in x)),
          { id: `q${m.length}`, from: 'user', text: value },
        ])
        setValue('')
      }}
      onVideo={() => undefined}
      onClose={() => undefined}
      onDictate={() => undefined}
      photo={claireDisc}
    />
  )
}

const convGroups = [
  {
    heading: 'Aujourd’hui',
    rows: [
      { id: 'c1', title: 'Tâches que personne n’a prises', when: '10:02', href: '#c1' },
      { id: 'c2', title: 'Ce qui m’attend ce matin', when: '09:41', href: '#c2' },
    ],
  },
  {
    heading: 'Hier',
    rows: [
      { id: 'c3', title: 'Paiement d’Agathe Périssol', when: '17:12', href: '#c3' },
      { id: 'c4', title: 'Doublon de Rémi Castagnet', when: '11:05', href: '#c4' },
    ],
  },
  {
    heading: 'Cette semaine',
    rows: [{ id: 'c5', title: 'Relevé de rémunération d’octobre', when: '23/11', href: '#c5' }],
  },
]

/** ConversationList (D0 v103): search, open, delete with its question and its toast. */
function Conversations({ locale }: P) {
  const [groups, setGroups] = useState(convGroups)
  return (
    <div style={{ width: 320, height: 560, display: 'flex' }}>
      <ConversationList
        title="Conversations"
        groups={groups}
        current="c1"
        onNew={() => undefined}
        searchable
        onDelete={async (row) => {
          setGroups((list) =>
            list
              .map((g) => ({ ...g, rows: g.rows.filter((r) => r.id !== row.id) }))
              .filter((g) => g.rows.length > 0),
          )
          return true
        }}
        note="Vos conversations restent 90 jours. Personne d’autre ne les voit."
        locale={locale}
      />
    </div>
  )
}

/** A dictation (D0 v52): listening, the words as they come, then the text to read and send. */
function Dictation({ locale }: P) {
  const [value, setValue] = useState('')
  const [dictated, setDictated] = useState(false)
  const [heard, setHeard] = useState<string | undefined>()
  const [refused, setRefused] = useState(false)
  const words = 'Où en est ma souscription, et quand vais-je recevoir mon attestation ?'
  return (
    <ChatPanel
      locale={locale}
      messages={chat}
      input={{
        value,
        dictated,
        // The kit closes the microphone's banner itself as the person writes.
        onChange: setValue,
      }}
      onSend={() => {
        setValue('')
        setDictated(false)
      }}
      onDictate={() => (value === 'micro' ? setRefused(true) : setHeard(''))}
      dictation={
        heard === undefined
          ? undefined
          : {
              heard: heard || undefined,
              onCancel: () => setHeard(undefined),
              onFinish: () => {
                setValue((was) => [was, heard || words].filter(Boolean).join(' '))
                setDictated(true)
                setHeard(undefined)
              },
            }
      }
      micRefused={refused ? { onDismiss: () => setRefused(false) } : undefined}
      photo={claireDisc}
    />
  )
}

/**
 * A turn under way (D0 v124, #870): the waiting bubble says what Claire is doing, the late line
 * after 30 s (`ChatPanel-tour`, state 3, « Tour long »); the field keeps what is typed, « Envoyer »
 * waits, the line under the field says why.
 */
function TurnUnderWay({ locale }: P) {
  const [value, setValue] = useState('')
  return (
    <ChatPanel
      locale={locale}
      messages={[
        chat[0] as ChatMessage,
        {
          id: 'turn',
          from: 'ai',
          typing: true,
          step: tx('assistant.step.fund_documents', locale),
          late: tx('ui.chat.late', locale),
        },
      ]}
      input={{ value, onChange: setValue }}
      onSend={() => setValue('')}
      onDictate={() => undefined}
      onClose={() => undefined}
      answering
      photo={claireDisc}
    />
  )
}

/** The microphone refused in the app (D0 v116): the banner opens the phone's settings. */
function DictationInApp({ locale }: P) {
  const [value, setValue] = useState('')
  const [refused, setRefused] = useState(true)
  return (
    <ChatPanel
      locale={locale}
      messages={chat}
      input={{ value, onChange: setValue }}
      onSend={() => setValue('')}
      onDictate={() => setRefused(true)}
      micRefused={refused ? { onDismiss: () => setRefused(false) } : undefined}
      micRefusal={{ place: 'app', canAsk: false, onOpenSettings: () => undefined }}
      photo={claireDisc}
    />
  )
}

/**
 * The assistant out of its page (D0 v52): its three forms, one at a time, as D0's table moves
 * between them; a toast raised meanwhile goes beside.
 */
function Companion({ locale }: P) {
  const [form, setForm] = useState<CompanionForm | undefined>()
  const [hint, setHint] = useState<'resume' | 'new' | 'ended'>('resume')
  const [value, setValue] = useState('')
  const [toast, setToast] = useState(0)
  const close = () => setForm(undefined)
  return (
    <div className="iv-hstack">
      <Button variant="secondary" onClick={() => setForm('chat')}>
        {'Ouvrir le suivi avec l’assistante'}
      </Button>
      <Button
        variant="tertiary"
        onClick={() => {
          if (form === 'mini') setHint('new')
        }}
      >
        {'Une réponse arrive'}
      </Button>
      <Button variant="tertiary" onClick={() => setToast((n) => n + 1)}>
        {'Un statut change'}
      </Button>
      {form && (
        <AssistantCompanion
          form={form}
          photo={claireDisc}
          locale={locale}
          chat={
            <ChatPanel
              float={{ onReduce: () => setForm('mini'), onExpand: () => undefined }}
              locale={locale}
              messages={chat}
              input={{ value, onChange: setValue }}
              onSend={() => setValue('')}
              onVideo={() => setForm('video')}
              onClose={close}
              onDictate={() => undefined}
              photo={claireDisc}
            />
          }
          video={
            <VideoFrame
              mini={{ onWrite: () => setForm('chat'), onExpand: () => undefined }}
              state="speaking"
              photo={claireDisc}
              captions="Votre souscription est en cours de contrôle. Rien n’est attendu de vous pour l’instant."
              showCaptions
              onToggleCaptions={() => undefined}
              muted={false}
              onToggleMute={() => undefined}
              onEnd={() => {
                setHint('ended')
                setForm('mini')
              }}
              locale={locale}
            />
          }
          mini={{
            hint,
            onOpen: () => {
              setHint('resume')
              setForm('chat')
            },
            onClose: close,
          }}
        />
      )}
      <Toasts>
        {toast > 0 && (
          <Toast
            key={toast}
            icon="check-circle"
            title="Votre souscription est validée"
            action={{ label: 'Voir', onClick: () => setToast(0) }}
            onClose={() => setToast(0)}
            locale={locale}
          >
            {'Les instructions de paiement sont disponibles.'}
          </Toast>
        )}
      </Toasts>
    </div>
  )
}

function View({ locale }: P) {
  const [pinned, setPinned] = useState(false)
  return (
    <ViewContainer
      title="Vos placements par stratégie"
      meta="Chiffres d’exemple. Sources : rapports de vos fonds."
      pinned={pinned}
      onPin={() => setPinned(true)}
      onUnpin={() => setPinned(false)}
      onExport={() => undefined}
      locale={locale}
    >
      <p>{'Capital-développement 52 %, secondaire 31 %, dette privée 17 %.'}</p>
    </ViewContainer>
  )
}

/** D0 v108's states of a view's pin and PDF, and the view pinned on a home (D1 v241, D2 v159). */
function ViewStates({ locale }: P) {
  const base = {
    title: 'Vos placements par stratégie',
    meta: 'Chiffres d’exemple.',
    onPin: () => undefined,
    onExport: () => undefined,
    locale,
  }
  const body = <p>{'Capital-développement 52 %, secondaire 31 %, dette privée 17 %.'}</p>
  return (
    <div className="iv-vstack">
      <ViewContainer
        {...base}
        meta="Mise à jour avec les derniers chiffres…"
        loading
        pinned
        pinnedHead
        level={4}
      />
      <ViewContainer {...base} pinning>
        {body}
      </ViewContainer>
      <ViewContainer {...base} notice="max_pins" max={12} manage={{ href: '#vues-epinglees' }}>
        {body}
      </ViewContainer>
      <ViewContainer {...base} notice="pin_refused">
        {body}
      </ViewContainer>
      <ViewContainer {...base} pinned onUnpin={() => undefined} notice="unpin_failed">
        {body}
      </ViewContainer>
      <ViewContainer {...base} exporting>
        {body}
      </ViewContainer>
      <ViewContainer {...base} notice="export_failed">
        {body}
      </ViewContainer>
      <ViewContainer
        {...base}
        onPin={undefined}
        pinned
        pinnedHead
        onUnpin={() => undefined}
        quietExport
        level={4}
      >
        {body}
      </ViewContainer>
    </div>
  )
}

function Video({ locale }: P) {
  const [state, setState] = useState<VideoState>('speaking')
  const [captions, setCaptions] = useState(true)
  const [muted, setMuted] = useState(false)
  const fr = locale !== 'en'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <VideoCall
        state={state}
        setState={setState}
        captions={captions}
        setCaptions={setCaptions}
        muted={muted}
        setMuted={setMuted}
        locale={locale}
      />
      {/* D1 v239: connecting, a stage in place of the feed, « Annuler l'appel ». */}
      <VideoFrame
        state="connecting"
        stage={{
          spinner: true,
          title: fr ? 'Connexion à Claire…' : 'Connecting to Claire…',
          text: fr
            ? 'Cela prend en général 10 à 20 secondes.'
            : 'This usually takes 10 to 20 seconds.',
        }}
        onEnd={() => undefined}
        endLabel="cancel"
        locale={locale}
      />
      {/* D1 v267: the bubble with its own actions first, the time left beside its state. */}
      <VideoFrame
        mini
        photo={claireDisc}
        state="listening"
        badge={{ text: '0:42', warning: true }}
        showCaptions
        captions={
          fr
            ? 'Le micro est bloqué. Autorisez-le dans les réglages du site, ou posez votre question par écrit.'
            : "The microphone is blocked. Allow it in the site's settings, or ask your question in writing."
        }
        actions={[
          {
            icon: 'mic',
            label: fr ? 'J’ai autorisé le micro' : "I've allowed the microphone",
            onClick: () => undefined,
          },
        ]}
        onRetry={() => undefined}
        onWrite={() => undefined}
        writeLabel="continue"
        locale={locale}
      />
    </div>
  )
}

function VideoCall({
  state,
  setState,
  captions,
  setCaptions,
  muted,
  setMuted,
  locale,
}: P & {
  state: VideoState
  setState: (state: VideoState) => void
  captions: boolean
  setCaptions: (update: (was: boolean) => boolean) => void
  muted: boolean
  setMuted: (update: (was: boolean) => boolean) => void
}) {
  return (
    <VideoFrame
      state={state}
      captions={
        locale === 'en'
          ? 'Hello, I’m Claire, 1vest’s virtual assistant. I’m an artificial intelligence: I can help you understand your investments and our funds, but I don’t give investment advice.'
          : 'Bonjour, je suis Claire, l’assistante virtuelle de 1vest. Je suis une intelligence artificielle : je peux vous aider à comprendre vos placements et nos fonds, mais je ne donne pas de conseil en investissement.'
      }
      showCaptions={captions}
      onToggleCaptions={() => setCaptions((c) => !c)}
      muted={muted}
      onToggleMute={() => setMuted((m) => !m)}
      onEnd={() => setState('ended')}
      ended={{ title: 'Session terminée (4 min)', text: 'Le résumé est dans vos documents.' }}
      still={claireNavy}
      photo={claireDisc}
      locale={locale}
    />
  )
}

function Line({ locale }: P) {
  const [period, setPeriod] = useState('6m')
  return (
    <ChartLine
      title="Valeur de vos placements"
      note="Valeurs d’exemple."
      locale={locale}
      summary="De 100 à 141 en six mois, un plus bas à 97 en juillet."
      asOf="Exemple, valeurs hebdomadaires."
      series={[
        { name: 'Vos placements', points: line, format: (v) => eur(v * 500, locale) },
        { name: 'Montants versés', points: lineB, format: (v) => eur(v * 500, locale) },
      ]}
      periods={{
        value: period,
        onChange: setPeriod,
        options: [
          { value: '6m', label: '6 mois' },
          { value: 'all', label: 'Tout' },
        ],
      }}
    />
  )
}

/** D1 v286 `Engagements`: the note in place of R2 alone. */
function LineNote({ locale }: P) {
  return (
    <ChartLine
      title="Valeur des parts et montants payés"
      note="En milliers d’euros, à chaque fin de trimestre."
      locale={locale}
      summary="De 0 à 141, pour 132 payés."
      asOf="Valeurs d’exemple."
      zeroBased
      series={[
        { name: 'Valeur', points: line, format: (v) => eur(v * 500, locale) },
        { name: 'Payé net', points: lineB, format: (v) => eur(v * 500, locale) },
      ]}
      footnote="L’écart entre les deux courbes est le gain ou la perte à date."
    />
  )
}

/** D1 v286 `Engagements`: the axis by quarter, every point a quarter end (#721 point 24). */
const QUARTERLY = ['2025-06-30', '2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30']
function LineQuarters({ locale }: P) {
  return (
    <ChartLine
      title="Valeur des parts et montants payés"
      note="En milliers d’euros, à chaque fin de trimestre."
      locale={locale}
      summary="De 0 à 141, pour 132 payés."
      asOf="Valeurs d’exemple."
      zeroBased
      ticks="quarter"
      series={[
        {
          name: 'Valeur',
          points: QUARTERLY.map((date, i) => ({ date, value: [0, 61, 108, 110, 141][i] ?? 0 })),
          format: (v) => eur(v * 1000, locale),
        },
        {
          name: 'Payé net',
          points: QUARTERLY.map((date, i) => ({ date, value: [0, 60, 105, 105, 132][i] ?? 0 })),
          format: (v) => eur(v * 1000, locale),
        },
      ]}
    />
  )
}

function Builder({ locale }: P) {
  const [list, setList] = useState<BuilderSection[]>(sections)
  const [page, setPage] = useState(1)
  const [reviewed, setReviewed] = useState(false)
  return (
    <DocumentBuilder
      label="Dossier de rendez-vous"
      title="Dossier de rendez-vous"
      hint="Choisissez et ordonnez les parties."
      sections={list}
      onChange={setList}
      page={page}
      pages={3}
      onPage={setPage}
      reviewed={reviewed}
      onReviewed={setReviewed}
      onExport={() => undefined}
      onShare={() => undefined}
      locale={locale}
      preview={
        <PagePreview
          label="Page 1"
          firm={{ name: firm.name }}
          foot={`${firm.name} · 1/3`}
          locale={locale}
        >
          <p>{'Vos placements au 13/11/2026'}</p>
        </PagePreview>
      }
    />
  )
}

/** PAR-71's builder (D2 v153, v163): the adviser's word under the sections, a badge per row. */
function MeetingBuilder({ locale }: P) {
  const [list, setList] = useState<BuilderSection[]>(
    sections.map((s, i) => ({
      ...s,
      badge: i === 0 ? <Badge tone="warning">{'Votre texte gardé, à relire'}</Badge> : undefined,
    })),
  )
  const [page, setPage] = useState(1)
  const [reviewed, setReviewed] = useState(false)
  return (
    <DocumentBuilder
      label="Contenu du dossier"
      title="Contenu"
      titleAs="h2"
      hint="Proposé par l'assistante. Cochez ce que vous gardez, puis ordonnez."
      sections={list}
      onChange={setList}
      page={page}
      pages={7}
      onPage={setPage}
      reviewed={reviewed}
      onReviewed={setReviewed}
      onExport={() => undefined}
      onShare={() => undefined}
      shareLabel="Partager dans l'espace du client"
      why="Nécessaire avant l'export ou le partage."
      aside={<p className="iv-t-footnote">{'Mot du conseiller (facultatif)'}</p>}
      locale={locale}
      preview={
        <PagePreview label="Aperçu de la page 2" firm={{ name: firm.name }} locale={locale}>
          <p>{'Votre portefeuille'}</p>
        </PagePreview>
      }
    />
  )
}

function Personas({ locale }: P) {
  const [current, setCurrent] = useState('client')
  return (
    <PersonaPicker groups={personaGroups} current={current} onPick={setCurrent} locale={locale} />
  )
}

/** The e-mails and the phone's notifications (D0 v53): what the person receives, never a figure. */
function Messages({ locale }: P) {
  return (
    <div className="iv-vstack">
      <MailView
        subject="Votre lien de connexion à l’espace investisseur"
        address="demo.espaces@example.com"
        to={people.client}
        time="28/11/2026 09:42"
        dateTime="2026-11-28T09:42"
        locale={locale}
      >
        <EmailMessage
          title="Votre lien de connexion"
          greeting={people.client}
          action={{ label: 'Me connecter', href: '#' }}
          small="Ce lien est valable 15 minutes et ne fonctionne qu’une fois."
          code={{ digits: '482913', from: 'app' }}
          ignore
          level={4}
          locale={locale}
        >
          <p>
            {'Vous venez de demander à vous connecter, le 28/11/2026 à 09:42, depuis un iPhone.'}
          </p>
        </EmailMessage>
      </MailView>
      <div className="iv-hstack" style={{ alignItems: 'flex-start' }}>
        <EmailMessage
          compact
          title="Votre conseiller vous invite"
          greeting={people.client}
          action={{ label: 'Accepter l’invitation', href: '#' }}
          small="Ce lien est valable 7 jours."
          code={{ digits: '615204', from: 'space' }}
          adviser={{ name: people.adviser, firm: firm.name, feminine: true }}
          ignore
          level={3}
          locale={locale}
        >
          <p>
            {`Comme il vous l’a annoncé, ${people.adviser}, votre conseiller chez ${firm.name}, vous invite à ouvrir votre espace investisseur 1vest.`}
          </p>
        </EmailMessage>
        <EmailMessage
          compact
          tag
          title="Du nouveau sur l’un de vos placements"
          action={{ label: 'Voir le calendrier', href: '#' }}
          preferences="#"
          level={3}
          locale={locale}
        >
          <p>
            {
              'Une échéance a été annoncée sur l’un de vos placements. Le détail est dans votre espace.'
            }
          </p>
        </EmailMessage>
      </div>
      <div className="iv-vstack" style={{ maxWidth: 390 }}>
        <PushNotification
          title="Une pièce vous est demandée"
          text="Ouvrez l’application pour la déposer."
          time="maintenant"
          locale={locale}
        />
        <PushNotification
          banner
          title="Votre prélèvement n’a pas abouti"
          text="Un virement vous est demandé. Ouvrez l’application pour voir les instructions."
          time="08:03"
          locale={locale}
        />
        <div className="iv-hstack">
          <AppIcon />
          <AppIcon size="lg" badge={2} />
          <AppIcon round />
        </div>
      </div>
      <div className="iv-hstack" style={{ alignItems: 'flex-start' }}>
        <div style={{ width: 320 }}>
          <LockScreen
            label="Écran verrouillé avec deux notifications de 1vest Démo"
            date="samedi 28 novembre"
            clock="09:41"
            locale={locale}
          >
            <PushNotification
              title="Votre paiement est reçu"
              text="Ouvrez l’application pour suivre votre souscription."
              time="maintenant"
              locale={locale}
            />
            <PushNotification
              title="Votre souscription a progressé"
              text="Ouvrez l’application pour voir le détail."
              time="hier"
              locale={locale}
            />
          </LockScreen>
        </div>
        <div style={{ width: 320 }}>
          <LockScreen
            form="app"
            label="Une autre application est ouverte ; la notification descend du haut de l’écran"
            locale={locale}
          >
            <PushNotification
              banner
              title="Votre souscription a progressé"
              text="Ouvrez l’application pour voir le détail."
              time="maintenant"
              locale={locale}
            />
          </LockScreen>
        </div>
        <div style={{ width: 320 }}>
          <LockScreen
            form="home"
            badge={2}
            label="Écran d’accueil : l’icône 1vest Démo porte une pastille, deux actions attendent"
            locale={locale}
          />
        </div>
      </div>
    </div>
  )
}

export const businessSections: Section[] = [
  {
    id: 'control',
    title: 'Control (back office)',
    specimens: [
      {
        name: 'CheckList',
        covers: ['CheckList', 'CheckSummary', 'CheckResult', 'Match', 'Age', 'Assignee'],
        wide: true,
        Demo: (props) => (
          <div className="iv-vstack">
            <Checks {...props} />
            <CheckSummaries {...props} />
            <div className="iv-hstack">
              <CheckResult kind="ok" locale={props.locale} />
              <CheckResult kind="look" locale={props.locale} />
              <CheckResult kind="block" locale={props.locale} />
              <CheckResult kind="info" locale={props.locale} />
              <Match kind="close" locale={props.locale} />
              <Age level="amber" locale={props.locale}>
                {'5 j'}
              </Age>
              <Assignee name={people.middle} locale={props.locale} />
              <Assignee locale={props.locale} />
            </div>
          </div>
        ),
      },
      {
        name: 'GatePanel',
        covers: ['GatePanel', 'Gate', 'GatePill'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <GatePanel>
              <Gate
                name="Conformité"
                state="ok"
                by={`Validé par ${people.compliance}`}
                locale={locale}
              />
              <Gate
                name="Second regard"
                state="second"
                by={`Demandé par ${people.compliance}`}
                second={`Attendu de ${people.compliance2}`}
                locale={locale}
              />
              <Gate
                name="Paiement"
                state="todo"
                by="Après la validation"
                actions={<Button size="sm">{'Rapprocher'}</Button>}
                locale={locale}
              />
            </GatePanel>
            <div className="iv-hstack">
              <GatePill name="Conformité" state="ok" locale={locale} />
              <GatePill name="Middle office" state="progress" locale={locale} />
              <GatePill name="Paiement" state="refused" locale={locale} />
            </div>
          </div>
        ),
      },
      {
        name: 'ReviewLayout',
        covers: ['ReviewLayout', 'ReadField', 'IdCardSpecimen'],
        wide: true,
        Demo: Review,
      },
      { name: 'RefusalReasons', Demo: Refusal },
      {
        name: 'RefusalReasons in the narrow FormPanel, no scrim, the piece live beside it (BO-41, D0 v70 to v72)',
        covers: ['RefusalReasons', 'FormPanel', 'IdCardSpecimen'],
        wide: true,
        Demo: RefusalOver,
      },
      {
        name: 'RemainingWork: what is left, on the tab and each block, and the mark further down (BO-41, D0 v71)',
        covers: ['RemainingWork', 'JumpMark', 'AppTabsNav'],
        wide: true,
        Demo: Remaining,
      },
      {
        name: 'ScreeningHit',
        Demo: ({ locale }) => (
          <ScreeningHit
            id="gallery-hit"
            title="Résultat de liste à examiner (exemple)"
            status={{ tone: 'warning', label: 'À décider' }}
            meta="Entrée de liste inventée pour l’exemple, aucune liste réelle"
            locale={locale}
            rows={[
              { label: 'Nom', person: people.client, entry: 'Mme Vaseur', match: 'close' },
              {
                label: 'Date de naissance',
                person: '12/04/1966',
                entry: '03/09/1961',
                match: 'differs',
              },
              { label: 'Nationalité', person: 'Française', entry: 'Française', match: 'same' },
            ]}
            decide={
              <>
                <TextArea
                  label="Motif de la décision"
                  help="Obligatoire. Il reste au dossier."
                  rows={2}
                  locale={locale}
                />
                <Button size="sm">{'Ce n’est pas elle'}</Button>
                <Button size="sm" variant="secondary">
                  {'Escalader'}
                </Button>
              </>
            }
          />
        ),
      },
      {
        name: 'PieceViewer (a piece full screen, BO-41, D0 v58 to v64)',
        covers: ['PieceViewer'],
        Demo: PieceFull,
      },
      {
        name: 'ScreeningHit compared full screen (BO-43, D0 v58 and v60)',
        covers: ['SideBySide'],
        wide: true,
        Demo: CompareHit,
      },
      {
        name: 'PipelineBoard with its tools (D0 v58)',
        covers: ['BoardTools'],
        wide: true,
        Demo: BoardWithTools,
      },
      {
        name: 'PipelineBoard and QueueTable (the design system’s QueueRow)',
        covers: ['PipelineBoard', 'QueueTable'],
        wide: true,
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <PipelineBoard
              locale={locale}
              label="Souscriptions par statut"
              empty="Aucune"
              columns={[
                { status: 'À vérifier', deals },
                { status: 'Second regard', deals: [] },
                { status: 'Paiement attendu', deals: deals.slice(0, 1) },
              ]}
            />
            <p className="gallery-note">
              {'Sept colonnes, comme D3 les dessine : le tableau défile.'}
            </p>
            <PipelineBoard
              locale={locale}
              label="Souscriptions institutionnelles par statut"
              empty="Aucune"
              columns={[
                'À inviter',
                'Invitation envoyée',
                'Dossier en cours',
                'En attente de signature',
                'À accepter',
                'Confirmée',
                'Refusée',
              ].map((status, i) => ({ status, deals: i % 3 === 0 ? deals.slice(0, 1) : [] }))}
            />
            <QueueTable
              id="gallery-queue"
              caption="Mes tâches"
              locale={locale}
              tasks={tasks.map((t) => ({ ...t, actions: <Button size="sm">{'Ouvrir'}</Button> }))}
            />
          </div>
        ),
      },
    ],
  },
  {
    id: 'institutional',
    title: 'Institutional',
    specimens: [
      { name: 'OwnershipGraph', wide: true, Demo: Graph },
      {
        name: 'OwnershipGraph: the links of a group, each node a link (D0 v49 and v51)',
        covers: [],
        wide: true,
        Demo: Links,
      },
      {
        name: 'Proposal',
        covers: ['Proposal', 'AiTag', 'Scope'],
        Demo: ({ locale }) => (
          <Proposal
            title="Bénéficiaire effectif proposé"
            source={`Lu dans les statuts du Groupe Quercine`}
            actions={
              <>
                <Button size="sm">{'Valider'}</Button>
                <Button size="sm" variant="secondary">
                  {'Corriger'}
                </Button>
              </>
            }
            locale={locale}
          >
            <p>
              <Scope icon="person" /> {people.lpAdmin} <AiTag locale={locale} />
            </p>
          </Proposal>
        ),
      },
      {
        name: 'Proposal: a choice refused (D3 v149, state 6)',
        covers: [],
        Demo: ({ locale }) => (
          <Proposal
            title="Brouillon de demande"
            source="Rédigé par le copilote à partir du dossier. Rien n’est envoyé sans vous."
            error="Le brouillon n’a pas pu être écarté. Réessayez."
            actions={
              <>
                <Button size="sm" variant="secondary">
                  {'Ouvrir dans une demande'}
                </Button>
                <Button size="sm" variant="tertiary">
                  {'Écarter'}
                </Button>
              </>
            }
            locale={locale}
          >
            {'Demander au client un document qui atteste le changement de nom de la rue.'}
          </Proposal>
        ),
      },
      { name: 'EntitySwitcher', Demo: Switcher },
      {
        name: 'SideNav with the scope (institutional mode, D0 v17)',
        covers: [],
        wide: true,
        Demo: ScopedNav,
      },
      {
        name: 'RightsTable',
        covers: ['RightsTable', 'RoleTag', 'Who'],
        wide: true,
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <RightsTable
              id="gallery-rights"
              caption="Équipe"
              note="Les droits sont vérifiés à chaque requête, côté serveur."
              members={team}
              onActions={() => undefined}
              locale={locale}
            />
            <div className="iv-hstack">
              <RoleTag access="reader" locale={locale} />
              <RoleTag access="admin" locale={locale} />
              <Who name={people.signatory1} sub={entities.vie} />
            </div>
          </div>
        ),
      },
      {
        name: 'PersonCard',
        covers: ['PersonCard', 'PersonRoles', 'People'],
        wide: true,
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <PersonRoles
              roles={[
                { kind: 'legal_rep' },
                { kind: 'signatory' },
                { kind: 'ubo' },
                { kind: 'contact' },
                { kind: 'signatory', pending: 'pouvoirs en cours de contrôle' },
              ]}
              locale={locale}
            />
            <People>
              <PersonCard
                name={people.lpAdmin}
                fn="Président"
                roles={[{ kind: 'legal_rep' }, { kind: 'signatory' }, { kind: 'ubo' }]}
                facts={[
                  { label: 'Pièce d’identité', value: 'Passeport, valide jusqu’au 08/2031' },
                  {
                    label: 'Détention, d’après le graphe',
                    value: `Usufruit de 60 % de ${entities.retraite} ; 20 % du capital, en direct`,
                  },
                  { label: 'Fonction publique importante', value: 'Non, ni pour un proche' },
                ]}
                onActions={() => undefined}
                onEdit={() => undefined}
                locale={locale}
              />
              <PersonCard
                name={people.signatory1}
                fn="Directrice générale"
                roles={[
                  { kind: 'signatory', pending: 'pouvoirs en cours de contrôle' },
                  { kind: 'ubo' },
                ]}
                facts={[
                  { label: 'Pièce d’identité', value: 'Aucune pièce reçue' },
                  { label: 'Fonction publique importante', value: 'À renseigner' },
                ]}
                need={{
                  text: `Il manque la pièce d’identité de ${people.signatory1}.`,
                  onAction: () => undefined,
                }}
                onActions={() => undefined}
                onEdit={() => undefined}
                locale={locale}
              />
              <PersonCard
                name={people.signatory2}
                fn="Directeur financier"
                roles={[{ kind: 'contact' }]}
                facts={[{ label: 'Pièce d’identité', value: 'Non demandée pour un contact' }]}
                onActions={() => undefined}
                onEdit={() => undefined}
                locale={locale}
              />
            </People>
          </div>
        ),
      },
      {
        name: 'WhoSees',
        covers: ['WhoSees', 'WhoSeesObject'],
        Demo: () => (
          <div className="iv-vstack">
            <WhoSees
              id="gallery-whosees"
              title="Qui voit ce document"
              subject={{ icon: 'document', title: 'Bulletin de souscription', sub: funds.vfc3 }}
              rows={[
                {
                  key: 'a',
                  lead: <Who name={people.lpAdmin} sub="Administrateur" />,
                  can: { icon: 'visibility', text: 'Lire et télécharger' },
                  why: { icon: 'graph', text: 'Administre le groupe' },
                },
                {
                  key: 'b',
                  lead: <Who name={people.signatory1} sub="Signataire" />,
                  can: { icon: 'signature', text: 'Lire et signer' },
                  why: { icon: 'entity', text: `Signataire de ${entities.vie}` },
                },
              ]}
              not="Personne d’autre, chez vous ou chez 1vest, hors l’équipe qui traite le dossier."
            />
            <WhoSeesObject
              icon="document"
              title="Avis d’imposition 2026"
              sub="Déposé le 12/11/2026"
            />
          </div>
        ),
      },
    ],
  },
  {
    id: 'assistant',
    title: 'Assistant',
    specimens: [
      { name: 'ChatPanel', Demo: Chat },
      {
        name: 'ChatPanel: the microphone refused in the app (D0 v116)',
        covers: ['ChatPanel'],
        Demo: DictationInApp,
      },
      {
        name: 'ChatPanel: during a turn, the step line and « Envoyer » waiting (D0 v124)',
        covers: ['ChatPanel'],
        Demo: TurnUnderWay,
      },
      {
        name: 'ChatPanel (welcome: the invitation to the video call, D0 v35)',
        covers: [],
        Demo: ({ locale }) => (
          <ChatPanel
            locale={locale}
            messages={[
              {
                id: 'w1',
                from: 'ai',
                // R11 opens the session, as D0's guide and the brand guide ask.
                paragraphs: [
                  tx('ui.chat.r11', locale),
                  'Je peux répondre à vos questions sur vos placements, vos souscriptions et les documents de vos fonds, en citant mes sources.',
                ],
              },
            ]}
            suggestions={['Où en est ma souscription ?', 'Que contient mon portefeuille ?']}
            onSuggest={() => undefined}
            input={{ value: '', onChange: () => undefined }}
            onSend={() => undefined}
            onVideo={() => undefined}
            onClose={() => undefined}
            photo={claireDisc}
          />
        ),
      },
      {
        name: 'ChatPanel (full screen, an answer that failed)',
        covers: [],
        wide: true,
        Demo: ({ locale }) => (
          <div style={{ height: 520, position: 'relative' }}>
            <ChatPanel
              fullScreen
              locale={locale}
              messages={[
                { id: 'u1', from: 'user', text: 'Quels sont mes prochains appels de fonds ?' },
                {
                  id: 'e1',
                  from: 'ai',
                  error: 'La réponse n’a pas pu être préparée.',
                  onRetry: () => undefined,
                },
              ]}
              input={{ value: '', onChange: () => undefined }}
              onSend={() => undefined}
              onClose={() => undefined}
              photo={claireDisc}
            />
          </div>
        ),
      },
      {
        name: 'ChatPanel (docked beside cards, D0 v14)',
        covers: [],
        wide: true,
        Demo: ({ locale }) => (
          <div style={{ height: 480 }}>
            <ChatPanel
              docked
              locale={locale}
              messages={chat}
              input={{ value: '', onChange: () => undefined }}
              onSend={() => undefined}
              photo={claireDisc}
            />
          </div>
        ),
      },
      {
        name: 'ChatPanel (dictation, D0 v52: press « Dicter », or type « micro » for a refused microphone)',
        covers: [],
        Demo: Dictation,
      },
      {
        name: 'ChatPanel (the floating pane of the companion, D0 v52)',
        covers: [],
        Demo: ({ locale }) => (
          <div style={{ display: 'flex', height: 600 }}>
            <ChatPanel
              float={{ onReduce: () => undefined, onExpand: () => undefined }}
              locale={locale}
              messages={chat}
              input={{ value: '', onChange: () => undefined }}
              onSend={() => undefined}
              onVideo={() => undefined}
              onClose={() => undefined}
              onDictate={() => undefined}
              photo={claireDisc}
            />
          </div>
        ),
      },
      {
        name: 'ChatPanel (the floating pane in the back office, D0 v84: no video, no tools row)',
        covers: [],
        Demo: ({ locale }) => (
          <div style={{ display: 'flex', height: 600 }}>
            <ChatPanel
              float={{ onReduce: () => undefined, onExpand: () => undefined, office: true }}
              locale={locale}
              messages={chat}
              input={{ value: '', onChange: () => undefined }}
              onSend={() => undefined}
              onClose={() => undefined}
              onDictate={() => undefined}
              photo={claireDisc}
            />
          </div>
        ),
      },
      {
        name: 'ChatPanel (D0 v103: a list and an action in an answer, the copilot of the back office)',
        covers: [],
        Demo: ({ locale }) => (
          <div style={{ display: 'flex', height: 600, maxWidth: 420 }}>
            <ChatPanel
              locale={locale}
              role={{ line: 'Copilote middle office', region: 'Claire, copilote middle office' }}
              office
              messages={[
                {
                  id: 'q',
                  from: 'user',
                  text: 'Quels dossiers attendent un contrôle depuis plus de cinq jours ?',
                },
                {
                  id: 'a',
                  from: 'ai',
                  paragraphs: [
                    'Trois souscriptions attendent un contrôle depuis plus de cinq jours :',
                    {
                      list: [
                        'Camille Vasseur, VCE 3. Justificatif de domicile à revoir, depuis 7 jours.',
                        'Hugo Castagné, Momentum Europe 2026. Origine des fonds à compléter, depuis 6 jours.',
                        'Inès Kervella, VFC 3. Second signataire attendu, depuis 6 jours.',
                      ],
                    },
                  ],
                  sources: [
                    { icon: 'folder', label: 'Dossiers en contrôle, ce jour à 10:40', href: '#' },
                  ],
                  actions: [{ label: 'Ouvrir la liste des souscriptions', href: '#' }],
                },
              ]}
              input={{ value: '', onChange: () => undefined }}
              onSend={() => undefined}
              onClose={() => undefined}
              onDictate={() => undefined}
              photo={claireDisc}
            />
          </div>
        ),
      },
      {
        name: 'ChatPanel (D0 v103, 390 px: « Vos conversations » in the head, the view in the thread)',
        covers: [],
        Demo: ({ locale }) => (
          <div className="iv-compact" style={{ display: 'flex', height: 760, maxWidth: 390 }}>
            <ChatPanel
              locale={locale}
              fullScreen
              onHistory={() => undefined}
              onVideo={() => undefined}
              messages={[
                {
                  id: 'q',
                  from: 'user',
                  text: 'Quelle part de mon portefeuille est investie dans la santé ?',
                },
                {
                  id: 'a',
                  from: 'ai',
                  paragraphs: [
                    'Au 30/09/2026, environ 22 % de votre portefeuille est investi dans des sociétés de santé. Voici la répartition par secteur.',
                  ],
                  sources: [
                    { icon: 'folder', label: 'Votre portefeuille au 30/09/2026', href: '#' },
                  ],
                },
                {
                  id: 'v',
                  from: 'view',
                  view: (
                    <ViewContainer
                      inThread
                      title="Votre exposition par secteur"
                      meta="Estimation au 30/09/2026."
                      onClose={() => undefined}
                      locale={locale}
                    />
                  ),
                },
              ]}
              input={{ value: '', onChange: () => undefined }}
              onSend={() => undefined}
              onDictate={() => undefined}
              photo={claireDisc}
            />
          </div>
        ),
      },
      {
        name: 'ChatPanel (D0 v103: the day’s cap reached, the field off until tomorrow)',
        covers: [],
        Demo: ({ locale }) => (
          <div style={{ display: 'flex', height: 600, maxWidth: 420 }}>
            <ChatPanel
              locale={locale}
              messages={chat}
              capped={
                <StatusBanner
                  className="iv-demolimit"
                  title="Limite du jour atteinte."
                  locale={locale}
                >
                  {
                    ' La démonstration limite le nombre de questions à l’assistante par jour. Elle vous répond de nouveau demain.'
                  }
                </StatusBanner>
              }
              suggestions={['Mes prochains appels de fonds']}
              input={{ value: 'Ma question', onChange: () => undefined }}
              onSend={() => undefined}
              onVideo={() => undefined}
              onDictate={() => undefined}
              photo={claireDisc}
            />
          </div>
        ),
      },
      { name: 'ConversationList', Demo: Conversations },
      {
        name: 'ConversationList (D0 v103: none yet, and the bare form of a phone’s sheet)',
        covers: [],
        Demo: ({ locale }) => (
          <div
            className="iv-hstack"
            style={{ alignItems: 'flex-start', gap: 24, flexWrap: 'wrap' }}
          >
            <div style={{ width: 320 }}>
              <ConversationList
                title="Conversations"
                groups={[]}
                onNew={() => undefined}
                searchable
                note="Vos conversations restent 90 jours. Personne d’autre ne les voit."
                locale={locale}
              />
            </div>
            <div className="iv-compact" style={{ width: 390 }}>
              <ConversationList
                title="Vos conversations"
                bare
                groups={convGroups.slice(0, 1)}
                current="c1"
                onDelete={async () => true}
                locale={locale}
              />
            </div>
          </div>
        ),
      },
      {
        name: 'VideoFrame (the bubble of the companion, D0 v52, v76)',
        covers: [],
        Demo: ({ locale }) => (
          <VideoFrame
            mini={{ onWrite: () => undefined, onExpand: () => undefined }}
            state="speaking"
            photo={claireDisc}
            captions="Votre souscription est en cours de contrôle. Rien n’est attendu de vous pour l’instant."
            showCaptions
            onToggleCaptions={() => undefined}
            muted={false}
            onToggleMute={() => undefined}
            onEnd={() => undefined}
            locale={locale}
          />
        ),
      },
      {
        name: 'AssistantCompanion (D0 v52): the pane, the bubble, the reduced form; a toast goes beside',
        covers: ['AssistantCompanion'],
        Demo: Companion,
      },
      { name: 'ViewContainer', Demo: View },
      {
        name: 'ViewContainer (D0 v108): the pin while core answers, its refusals and failures, the PDF in preparation and its failure, the view on a home',
        covers: [],
        Demo: ViewStates,
      },
      {
        name: 'ViewContainer (a table edge to edge, D0 v15)',
        covers: [],
        Demo: ({ locale }) => (
          <ViewContainer
            title="Vos engagements par fonds"
            meta="Chiffres d’exemple. Sources : rapports de vos fonds."
            onExport={() => undefined}
            locale={locale}
          >
            <DataTable
              id="gallery-view-table"
              caption="Engagements"
              rows={[
                { fund: funds.vce3, amount: 50_000 },
                { fund: funds.vfo3, amount: 30_000 },
              ]}
              rowKey={(row) => row.fund}
              columns={[
                { key: 'fund', header: 'Fonds', cell: (row) => row.fund },
                {
                  key: 'amount',
                  header: 'Engagé',
                  numeric: true,
                  cell: (row) => eur(row.amount, locale),
                },
              ]}
            />
          </ViewContainer>
        ),
      },
      { name: 'VideoFrame', Demo: Video },
    ],
  },
  {
    id: 'charts',
    title: 'Charts',
    specimens: [
      {
        name: 'ChartDonut',
        Demo: ({ locale }) => (
          <ChartDonut
            id="gallery-donut"
            title="Par zone géographique"
            note="Exemple."
            asOf="Chiffres d’exemple."
            labelHeader="Zone"
            valueHeader="Part"
            center={{ value: eur(98_500, locale), sub: 'investis' }}
            locale={locale}
            slices={[
              { label: 'France', value: 46, display: eur(45_310, locale) },
              { label: 'Europe hors France', value: 32, display: eur(31_520, locale) },
              { label: 'Amérique du Nord', value: 14, display: eur(13_790, locale) },
              { label: 'Autres', value: 8, display: eur(7_880, locale) },
            ]}
          />
        ),
      },
      {
        name: 'ChartDonut (a total of ten to twelve characters, D0 v14)',
        covers: [],
        Demo: ({ locale }) => (
          <ChartDonut
            id="gallery-donut-long"
            title="Par fonds"
            asOf="Chiffres d’exemple."
            labelHeader="Fonds"
            valueHeader="Part"
            center={{ value: eur(1_250_000, locale), sub: '6 fonds' }}
            locale={locale}
            slices={[
              { label: 'Fonds A', value: 60, display: eur(750_000, locale) },
              { label: 'Fonds B', value: 40, display: eur(500_000, locale) },
            ]}
          />
        ),
      },
      {
        name: 'ChartTreemap',
        Demo: ({ locale }) => (
          <ChartTreemap
            title="Par secteur, par transparence"
            note="Exemple."
            label="Secteurs"
            labelHeader="Secteur"
            asOf="Chiffres d’exemple."
            locale={locale}
            items={[
              { label: 'Santé', value: 28, display: '28 %' },
              { label: 'Logiciels', value: 24, display: '24 %' },
              { label: 'Industrie', value: 18, display: '18 %' },
              { label: 'Services', value: 16, display: '16 %' },
              { label: 'Consommation', value: 14, display: '14 %' },
            ]}
          />
        ),
      },
      {
        name: 'ChartTimeline',
        wide: true,
        Demo: ({ locale }) => (
          <ChartTimeline
            id="gallery-flows"
            title="Appels et distributions"
            note="En milliers d’euros, exemple."
            asOf="Chiffres d’exemple."
            periods={flows}
            format={(v) => formatNumber(v, locale)}
            headers={['Année', 'Appelé (k€)', 'Distribué (k€)']}
            locale={locale}
          />
        ),
      },
      {
        // A screen's own legend, a note inside the figure, the periods across the box (D1 v236
        // `Engagements`, #648).
        name: 'ChartTimeline, in a screen’s words',
        covers: ['ChartTimeline'],
        wide: true,
        Demo: ({ locale }) => (
          <ChartTimeline
            id="gallery-flows-spread"
            title="Appels et distributions"
            note="En milliers d’euros, exemple."
            asOf="Chiffres d’exemple."
            periods={flows.slice(2)}
            format={(v) => formatNumber(v, locale)}
            headers={['Année', 'Appels (k€)', 'Distributions (k€)']}
            legend={{
              calls: 'Appels de fonds payés',
              dists: 'Distributions reçues',
              planned: 'Appel de fonds à payer',
            }}
            footnote="Seuls les appels et les distributions annoncés figurent ici."
            spread
            locale={locale}
          />
        ),
      },
      {
        // On a phone, the open data table in place of bars that would scroll (D1 suite v9
        // `MPortefeuilleInstit`, #721 point 24): narrow the window to see it.
        name: 'ChartTimeline, its table on a phone',
        covers: ['ChartTimeline'],
        wide: true,
        Demo: ({ locale }) => (
          <ChartTimeline
            id="gallery-flows-compact"
            title="Appels et distributions"
            note="En milliers d’euros, exemple."
            asOf="Chiffres d’exemple."
            periods={flows}
            format={(v) => formatNumber(v, locale)}
            headers={['Année', 'Appels (k€)', 'Distributions (k€)']}
            spread
            compactTable
            locale={locale}
          />
        ),
      },
      { name: 'ChartLine', wide: true, Demo: Line },
      { name: 'ChartLine, its note', wide: true, Demo: LineNote },
      { name: 'ChartLine, by quarter', covers: ['ChartLine'], wide: true, Demo: LineQuarters },
    ],
  },
  {
    id: 'brand',
    title: 'Brand and illustration',
    specimens: [
      {
        name: 'EmailMessage and PushNotification (what the person receives, D0 v53)',
        covers: ['EmailMessage', 'MailView', 'PushNotification', 'AppIcon', 'LockScreen'],
        wide: true,
        Demo: Messages,
      },
      {
        // D0 v150: the cue at rest and frozen mid-ripple (`--spec`), the static ring of reduced
        // motion (`--specreduce`).
        name: 'ActionCue',
        Demo: ({ locale }) => (
          <div className="iv-hstack">
            <ActionCue name="spec-rest">
              <Button variant="primary" size="sm">
                {tx('ui.subcard.open', locale)}
              </Button>
            </ActionCue>
            <span className="iv-cue iv-cue--spec" style={{ '--f': 0.4, '--g': 0.1 } as never}>
              <Button variant="primary" size="sm">
                {tx('ui.subcard.open', locale)}
              </Button>
              <span className="iv-cue__ring" aria-hidden="true" />
              <span className="iv-cue__ring" aria-hidden="true" />
            </span>
            <span className="iv-cue iv-cue--specreduce">
              <Button variant="primary" size="sm">
                {tx('ui.quiz.continue', locale)}
              </Button>
              <span className="iv-cue__ring" aria-hidden="true" />
              <span className="iv-cue__ring" aria-hidden="true" />
            </span>
          </div>
        ),
      },
      {
        name: 'DemoBanner',
        covers: ['DemoBanner', 'CoBrandHeader', 'FirmLogo'],
        wide: true,
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <DemoBanner
              persona={people.client}
              onSwitch={() => undefined}
              home="https://1vest.app"
              locale={locale}
            />
            <CoBrandHeader
              app="Espace investisseur"
              firm={{ name: firm.name }}
              end={<IconButton icon="notifications" label="Notifications" />}
              locale={locale}
            />
            <CoBrandHeader
              app="Espace partenaires"
              firm={{ name: firm.name }}
              inverse
              locale={locale}
            />
            <FirmLogo name={firm.name} />
          </div>
        ),
      },
      {
        name: 'AdviserCard',
        Demo: ({ locale }) => (
          <AdviserCard
            name={people.adviser}
            title="Conseiller en gestion de patrimoine"
            firm={firm.name}
            color={firm.color}
            onMail={() => undefined}
            onCall={() => undefined}
            locale={locale}
          />
        ),
      },
      {
        name: 'AdviserCard (a light colour under navy text, no colour, D0 v30)',
        covers: [],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <AdviserCard
              name={people.adviser}
              title="Conseiller en gestion de patrimoine"
              firm={firm.name}
              color="#e0a526"
              locale={locale}
            />
            <AdviserCard
              name={people.adviser}
              title="Conseiller en gestion de patrimoine"
              firm={firm.name}
              locale={locale}
            />
          </div>
        ),
      },
      { name: 'ColorField (typed: try #3B82F6)', covers: ['ColorField'], Demo: FirmColor },
      {
        name: 'ColorField (read from the site, kept or adjusted; no colour)',
        covers: [],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            {(
              [
                ['#7A3E12', 'kept'],
                ['#24AA51', 'adjusted'],
                ['', undefined],
              ] as const
            ).map(([value, fromSite]) => (
              <ColorField
                key={value}
                value={value}
                fromSite={fromSite}
                onChange={() => undefined}
                onUseProposed={() => undefined}
                onReset={() => undefined}
                locale={locale}
              />
            ))}
          </div>
        ),
      },
      {
        name: 'DocumentBuilder',
        covers: ['DocumentBuilder', 'PagePreview'],
        wide: true,
        Demo: Builder,
      },
      {
        name: 'DocumentBuilder (PAR-71: aside, badge, why, titleAs)',
        covers: ['DocumentBuilder'],
        wide: true,
        Demo: MeetingBuilder,
      },
      {
        name: 'DocumentCover and DocumentPage (PAR-71, A4)',
        covers: ['DocumentCover', 'DocumentPage'],
        wide: true,
        Demo: ({ locale }) => (
          <div className="gallery-pages">
            <div className="gallery-page">
              <DocumentCover
                firm={{ name: firm.name }}
                kicker="Point annuel · 25/11/2026"
                title="Dossier de rendez-vous"
                recipient={people.client}
                adviser={{
                  name: people.adviser,
                  lines: [
                    `Conseiller, ${firm.name}`,
                    'j.abadie@helianthe-patrimoine.example',
                    '+33 4 00 00 00 00',
                    '1 rue de la Démonstration, 69000 Lyon (fictive)',
                  ],
                }}
                regulatory={[
                  'Conseiller en investissements financiers (CIF)',
                  'Immatriculé à l’ORIAS sous le numéro 00 000 000 (fictif)',
                ]}
                pages={7}
                locale={locale}
              />
            </div>
            <div className="gallery-page">
              <DocumentPage
                firm={{ name: firm.name }}
                title={`Fonds présenté : ${funds.vce3}`}
                page={5}
                pages={7}
                ai
                locale={locale}
              >
                <p className="iv-t-body">
                  {
                    'Part A, code ISIN FR1V63091634. Valeur liquidative : 158,51 € au 13/11/2026. Souscription minimale : 20 000 €.'
                  }
                </p>
                <p className="iv-t-footnote">
                  {
                    'Investir dans le capital-investissement présente des risques de perte en capital et d’illiquidité. Les rendements ne sont ni garantis ni contractuels et ne constituent qu’un objectif de gestion.'
                  }
                </p>
                <p className="iv-t-footnote">
                  {'Les performances passées ne préjugent pas des performances futures.'}
                </p>
              </DocumentPage>
            </div>
          </div>
        ),
      },
      { name: 'PersonaPicker', wide: true, Demo: Personas },
      {
        name: 'MobileAppCard',
        Demo: ({ locale }) => (
          <MobileAppCard
            id="gallery-app"
            title="L’application 1vest"
            sub="Signez avec Face ID, déposez une pièce en la photographiant."
            onOpen={() => undefined}
            onHide={() => undefined}
            locale={locale}
          >
            {'Disponible en test sur iPhone.'}
          </MobileAppCard>
        ),
      },
      {
        name: 'IllustrationSlot',
        covers: ['IllustrationSlot', 'PlaceholderObject', 'IlluHead', 'Outcome', 'Notification'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <div className="iv-hstack">
              <IllustrationSlot size="sm" />
              <IllustrationSlot size="md" state="progress" />
              <IllustrationSlot size="md" state="resolved">
                <PlaceholderObject />
              </IllustrationSlot>
            </div>
            <IlluHead title="Votre dossier est complet">
              {'1vest le vérifie. Vous serez prévenue à chaque étape.'}
            </IlluHead>
            <Outcome state="resolved" title="Parts émises">
              {'Vos parts de VCE 3 sont inscrites à votre nom.'}
            </Outcome>
            <Notification href="#n1" when="Il y a 2 h" state="idle" locale={locale}>
              {'Un document vous attend.'}
            </Notification>
            <Notification href="#n2" when="Hier" state="idle" read locale={locale}>
              {'Votre dossier a été vérifié.'}
            </Notification>
          </div>
        ),
      },
    ],
  },
]
