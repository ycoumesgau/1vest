import type { Locale } from '@1vest/i18n'
import { useState } from 'react'
import {
  ActionBar,
  Badge,
  Button,
  ButtonLink,
  Check,
  CheckPoints,
  Compare,
  ConcentrationGauge,
  ConfirmCard,
  ConfirmPage,
  DemoQr,
  type DictationEngine,
  DictationProvider,
  FeeBar,
  FeeTable,
  FieldsNote,
  FileDrop,
  FileHead,
  FileRow,
  FundCard,
  groupIban,
  Handover,
  JourneyShell,
  KeyFacts,
  Mark,
  Note,
  OwnerBadge,
  PaymentCard,
  PaymentStatus,
  ProposedField,
  Questionnaire,
  QuizIntro,
  QuizQuestion,
  QuizRecall,
  QuizReview,
  RadioCard,
  ReqSection,
  RequestThread,
  RequirementItem,
  Requirements,
  RiskIndicator,
  SaveState,
  SegmentedControl,
  SignatureBlock,
  SignSheet,
  Skeleton,
  StatusBanner,
  StatusLine,
  StatusTimeline,
  TextField,
  tx,
  UploadList,
} from '../../src'
import { entities, eur, funds, iban, people, thread } from '../data'
import { countries } from '../places'
import type { Section } from '../types'

type P = { locale: Locale }

function Journey({ locale }: P) {
  const [amount, setAmount] = useState('50 000')
  return (
    <JourneyShell
      locale={locale}
      fields="required"
      railTitle="Souscription VCE 3"
      railLabel="Étapes"
      title="Quel montant souhaitez-vous investir ?"
      save={<SaveState state="saved" time="10:42" locale={locale} />}
      steps={[
        { label: 'Votre profil', state: 'done', href: '#profile' },
        { label: 'Le montant', state: 'current', meta: 'Minimum 20 000 €' },
        { label: 'Vos documents', state: 'todo' },
        { label: 'Le paiement', state: 'na', meta: 'Après la signature' },
      ]}
      later={{ label: 'Reprendre plus tard' }}
      mobile={{ label: 'Continuer sur mon téléphone' }}
      next={{ label: 'Continuer' }}
    >
      <TextField
        label="Montant"
        suffix="€"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        help="Minimum 20 000 €."
        locale={locale}
      />
    </JourneyShell>
  )
}

function Proposed({ locale }: P) {
  const [state, setState] = useState<'proposed' | 'accepted'>('proposed')
  const [country, setCountry] = useState<string | null>('DZ')
  const [countryState, setCountryState] = useState<'proposed' | 'accepted'>('proposed')
  const [band, setBand] = useState('300k_1m')
  const [origins, setOrigins] = useState<string[]>(['work', 'savings'])
  return (
    <div className="iv-vstack">
      <ProposedField
        label="Nom de naissance"
        state={state}
        source="Carte d’identité"
        read="lu à 98 %"
        defaultValue="GARNIER"
        onAccept={() => setState('accepted')}
        onUndo={() => setState('proposed')}
        locale={locale}
      />
      <ProposedField
        label="Date d’expiration"
        state="proposed"
        confidence="low"
        source="Carte d’identité"
        defaultValue="12/05/2031"
        locale={locale}
      />
      <ProposedField
        label="Lieu de naissance"
        state="unread"
        source="Carte d’identité"
        locale={locale}
      />
      <ProposedField label="Nom d’usage" state="empty" source="Carte d’identité" locale={locale} />
      <ProposedField
        label="Pays de naissance"
        state={countryState}
        source="Carte d’identité"
        combo={{ entries: countries, value: country, onChange: setCountry, first: ['FR'] }}
        onAccept={() => setCountryState('accepted')}
        onUndo={() => setCountryState('proposed')}
        locale={locale}
      />
      <ProposedField
        label="Dont placements financiers"
        state={band === '300k_1m' ? 'proposed' : 'corrected'}
        confidence="low"
        source="Lu page 3 : 420 000 €, manuscrit"
        select={{
          options: [
            { value: '150k_300k', label: 'De 150 000 à 300 000 €' },
            { value: '300k_1m', label: 'De 300 000 à 1 000 000 €' },
            { value: 'over_1m', label: 'Plus de 1 000 000 €' },
          ],
          value: band,
          onChange: setBand,
        }}
        onAccept={() => undefined}
        onUndo={() => setBand('300k_1m')}
        locale={locale}
      />
      <ProposedField
        label="Origine des fonds"
        state={origins.join() === 'work,savings' ? 'proposed' : 'corrected'}
        source="Lu page 3 : « revenus professionnels, épargne »"
        choices={{
          options: [
            { value: 'work', label: 'Revenus professionnels' },
            { value: 'savings', label: 'Épargne' },
            { value: 'other', label: 'Autre' },
          ],
          values: origins,
          onChange: setOrigins,
          hint: 'Plusieurs réponses possibles.',
        }}
        onAccept={() => undefined}
        onUndo={() => setOrigins(['work', 'savings'])}
        locale={locale}
      />
    </div>
  )
}

function Signature({ locale, compact }: P & { compact?: boolean }) {
  const [code, setCode] = useState('')
  const [signed, setSigned] = useState(false)
  return (
    <SignatureBlock
      id={compact ? 'gallery-sign-compact' : 'gallery-sign'}
      compact={compact}
      title="Signer votre bulletin"
      locale={locale}
      summary={[
        { label: 'Fonds', value: funds.vce3 },
        { label: 'Montant', value: eur(50_000, locale) },
      ]}
      warning="La signature engage votre souscription. Démonstration : aucune valeur juridique."
      code={{
        value: code,
        onChange: setCode,
        hint: 'Code envoyé par e-mail.',
        onResend: () => undefined,
      }}
      onSign={() => setSigned(true)}
      signed={
        signed
          ? {
              title: 'Bulletin signé',
              text: 'Une copie est dans vos documents.',
              document: { label: 'bulletin-signe.pdf', href: '#doc' },
            }
          : undefined
      }
    />
  )
}

// The composer's dictation (D0 v90, v91): a few words, then, once stopped, the last ones come
// 1.5 s later, so that « Envoyer » shows its wait.
const lastWords: DictationEngine = (on) => {
  const timer = setTimeout(() => on.words('Ci-joint ma facture'), 600)
  return () => {
    clearTimeout(timer)
    setTimeout(() => {
      on.words('d’électricité.')
      on.end()
    }, 1_500)
  }
}

function Thread({ locale }: P) {
  const [reply, setReply] = useState('')
  return (
    <DictationProvider engine={lastWords}>
      <RequestThread
        id="gallery-thread"
        title="Justificatif de domicile"
        meta="Demandé par 1vest le 20/11/2026"
        status={{ tone: 'warning', label: 'À compléter' }}
        messages={thread}
        reply={{ value: reply, onChange: setReply }}
        onReply={() => setReply('')}
        onAttach={() => undefined}
        locale={locale}
      />
    </DictationProvider>
  )
}

/** A form outside a journey: the required fields said above its first field (D0 v156). */
function FormNote({ locale }: P) {
  return (
    <form className="iv-vstack" onSubmit={(event) => event.preventDefault()}>
      <FieldsNote locale={locale} />
      <TextField label="Adresse e-mail" type="email" locale={locale} />
    </form>
  )
}

export const journeySections: Section[] = [
  {
    id: 'journey',
    title: 'Journey',
    specimens: [
      { name: 'JourneyShell', covers: ['JourneyShell', 'SaveState'], wide: true, Demo: Journey },
      { name: 'FieldsNote', covers: ['FieldsNote'], Demo: FormNote },
      {
        name: 'JourneyShell (what the step still waits for, before « Continuer », D0 v35)',
        covers: [],
        wide: true,
        Demo: JourneyLeft,
      },
      {
        name: 'Handover',
        covers: ['Handover', 'DemoQr'],
        Demo: ({ locale }) => (
          <Handover
            title="Continuer sur votre téléphone"
            state={{ kind: 'waiting', text: 'En attente du téléphone…' }}
            qr={<DemoQr seed="gallery" locale={locale} />}
          >
            {'Scannez ce code avec l’appareil photo de votre téléphone.'}
          </Handover>
        ),
      },
      {
        name: 'ConfirmCard',
        covers: ['ConfirmCard', 'Mark', 'Note'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <ConfirmCard
              id="gallery-confirm"
              title="Votre identité"
              status={{ tone: 'success', label: 'Lu sur la pièce' }}
              by={<Mark icon="id-card" text="Lu sur votre carte d’identité" />}
              items={[
                {
                  label: 'Nom',
                  value: 'Vasseur',
                  from: { icon: 'id-card', text: 'Pièce' },
                },
                { label: 'Prénom', value: 'Camille' },
                {
                  label: 'Adresse',
                  value: '12 rue des Lilas, 69003 Lyon',
                  from: { icon: 'person', text: 'Vous' },
                },
              ]}
              onEdit={() => undefined}
              locale={locale}
            />
            <Note icon="info">{'Vérifiez chaque ligne : une seule action confirme la page.'}</Note>
          </div>
        ),
      },
      {
        name: 'ConfirmCard by its width: 360 px stacks, 520 px keeps two columns (D0 v28)',
        covers: [],
        Demo: ({ locale }) => (
          <div className="iv-hstack" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
            {[360, 520].map((width) => (
              <div key={width} style={{ width }}>
                <ConfirmCard
                  id={`gallery-confirm-${width}`}
                  title="Votre situation"
                  status={{ tone: 'warning', label: 'À confirmer' }}
                  items={[
                    { label: 'Situation familiale', value: 'Mariée' },
                    { label: 'Profession', value: 'Architecte' },
                  ]}
                  onEdit={() => undefined}
                  locale={locale}
                />
              </div>
            ))}
          </div>
        ),
      },
      {
        name: 'ConfirmPage with an ActionBar (something is due: the count, the next block, the final action, D0 v35)',
        covers: ['ConfirmPage', 'ActionBar'],
        wide: true,
        Demo: Confirms,
      },
      {
        name: 'ConfirmPage (pairs, banner with the main action, D0 v25)',
        covers: [],
        Demo: ({ locale }) => (
          <ConfirmPage
            pairs
            banner={
              <StatusBanner
                tone="warning"
                title="Votre pièce d’identité expire le 12/01/2027"
                actions={
                  <ButtonLink href="#replace" size="sm">
                    {'Remplacer la pièce'}
                  </ButtonLink>
                }
                locale={locale}
              >
                {'Remplacez-la pour que votre dossier reste à jour.'}
              </StatusBanner>
            }
            bannerAction
            summary={{
              title: 'Rien n’a changé ?',
              text: ' « Tout est exact » confirme vos informations à la date d’aujourd’hui.',
            }}
            onConfirm={() => undefined}
            locale={locale}
          >
            <ConfirmCard
              id="gallery-pairs-identity"
              title="Identité"
              status={{ tone: 'success', label: 'À jour' }}
              items={[
                {
                  label: 'Nom',
                  value: people.client,
                  from: { icon: 'document', text: 'Lu sur un document' },
                },
                {
                  label: 'Nationalité',
                  value: 'Française',
                  from: { icon: 'document', text: 'Lu sur un document' },
                },
              ]}
              onEdit={() => undefined}
              locale={locale}
            />
            <ConfirmCard
              id="gallery-pairs-address"
              title="Adresse et résidence fiscale"
              status={{ tone: 'success', label: 'À jour' }}
              items={[
                {
                  label: 'Adresse',
                  value: '12 rue des Lilas, 69003 Lyon',
                  from: { icon: 'edit', text: 'Saisi par vous' },
                },
              ]}
              onEdit={() => undefined}
              locale={locale}
            />
          </ConfirmPage>
        ),
      },
      {
        name: 'Compare',
        covers: ['Compare', 'CheckPoints'],
        Demo: ({ locale }) => (
          <CheckPoints
            title="Deux points à vérifier"
            summary="Nous avons comparé vos réponses et vos pièces."
            locale={locale}
            points={[
              {
                id: 'addr',
                title: 'Adresse',
                compare: (
                  <Compare
                    sides={[
                      { icon: 'person', source: 'Vous avez écrit', value: '12 rue des Lilas' },
                      {
                        icon: 'document',
                        source: 'Le justificatif',
                        value: '12 bis rue des Lilas',
                      },
                    ]}
                  />
                ),
                actions: (
                  <>
                    <Button size="sm">{'Garder ma réponse'}</Button>
                    <Button size="sm" variant="secondary">
                      {'Prendre le justificatif'}
                    </Button>
                  </>
                ),
              },
              {
                id: 'name',
                title: 'Nom d’usage',
                resolved: { text: 'Vous avez gardé votre réponse.', onUndo: () => undefined },
              },
            ]}
          />
        ),
      },
      {
        name: 'CheckPoints (none left)',
        covers: [],
        Demo: ({ locale }) => (
          <CheckPoints
            title="Points à vérifier"
            summary="Vos déclarations correspondent à vos documents."
            points={[]}
            locale={locale}
          />
        ),
      },
      {
        name: 'FileDrop',
        covers: ['FileDrop', 'FileRow'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <FileDrop
              title="Déposez votre justificatif"
              overTitle="Relâchez pour déposer"
              hint="PDF, JPG ou PNG, 20 Mo au plus."
              accept=".pdf,image/jpeg,image/png"
              maxBytes={20 * 1024 * 1024}
              onFiles={() => undefined}
              locale={locale}
            />
            <FileDrop
              title="Glissez ici un document"
              overTitle="Glissez ici un document"
              hint="Un fichier, PDF, JPEG, PNG ou HEIC, 20 Mo au plus"
              accept=".pdf,image/jpeg,image/png"
              onFiles={() => undefined}
              chooseLabel={tx('ui.file.choose_another', locale)}
              plain
              locale={locale}
            />
            <FileRow name="facture-octobre.pdf" state="sending" progress={42} locale={locale} />
            <FileRow name="carte-identite.jpg" state="reading" locale={locale} />
            <FileRow
              name="bulletin-signe.pdf"
              state="reading"
              message="Lecture du bulletin… · 2,1 Mo"
              onRemove={() => undefined}
              locale={locale}
            />
            <FileRow
              name="releve.pdf"
              state="error"
              message="Le fichier dépasse 20 Mo."
              locale={locale}
            />
            <FileRow
              name="avis-imposition.pdf"
              state="ok"
              onRemove={() => undefined}
              locale={locale}
            />
          </div>
        ),
      },
      {
        name: 'UploadList (several files, BO-71, D0 v58)',
        covers: ['UploadList'],
        Demo: ({ locale }) => (
          <div className="iv-vstack" style={{ maxWidth: 560 }}>
            <FileDrop
              title="Déposez les documents du fonds"
              overTitle="Déposez les documents pour les envoyer"
              hint="PDF ou XLSX, 20 Mo au plus."
              accept=".pdf,.xlsx"
              multiple
              onFiles={() => undefined}
              locale={locale}
            />
            <UploadList
              locale={locale}
              files={[
                { key: '1', name: 'Rapport-annuel-2025-VCE3.pdf', state: 'done' },
                { key: '2', name: 'Lettre-aux-investisseurs-T3-2026.pdf', state: 'done' },
                {
                  key: '3',
                  name: 'Valeurs-liquidatives-30-09-2026.xlsx',
                  state: 'sending',
                  progress: 64,
                },
                { key: '4', name: 'Rapport-de-gestion-VFC3-S1-2026.pdf', state: 'waiting' },
              ]}
            />
          </div>
        ),
      },
      { name: 'ProposedField', Demo: Proposed },
    ],
  },
  {
    id: 'subscription',
    title: 'Subscription',
    specimens: [
      {
        name: 'FundCard',
        covers: ['FundCard', 'RiskIndicator'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <FundCard
              name={funds.vce3}
              href="#vce3"
              assetClass="FCPR · Evergreen"
              status={{ tone: 'success', label: 'Souscription ouverte' }}
              description="Capital-investissement européen, valorisé chaque semaine."
              facts={[
                { label: 'Minimum', value: '20 000 €' },
                { label: 'Valeur de la part A', value: '158,51 €' },
              ]}
              asOf="Valeur au 13/11/2026 (registre public)."
            />
            <p className="gallery-note">
              {'Indicateur de risque : niveau d’exemple, sans lien avec le fonds ci-dessus.'}
            </p>
            <RiskIndicator level={4} locale={locale} />
            <RiskIndicator level={4} compact locale={locale} />
            <RiskIndicator level={null} locale={locale} />
          </div>
        ),
      },
      {
        name: 'KeyFacts',
        Demo: () => (
          <KeyFacts
            facts={[
              { label: 'Forme', value: 'FCPR' },
              { label: 'Minimum', value: '20 000 €' },
              { label: 'Valorisation', value: 'Hebdomadaire' },
              { label: 'Valeur de la part A', value: '158,51 €', sub: 'au 13/11/2026' },
              { label: 'Société de gestion', value: '1vest Asset Management' },
            ]}
          />
        ),
      },
      {
        name: 'KeyFacts (as rows, D0 v14)',
        covers: [],
        Demo: () => (
          <KeyFacts
            rows
            facts={[
              { label: 'Forme', value: 'FCPR' },
              { label: 'Minimum', value: '20 000 €' },
              { label: 'Durée conseillée', value: '8 ans' },
              { label: 'Valorisation', value: 'Hebdomadaire' },
            ]}
          />
        ),
      },
      {
        name: 'FeeTable',
        Demo: ({ locale }) => (
          <FeeTable
            id="gallery-fees"
            caption="Frais (exemple de démonstration)"
            note="Ces taux illustrent le composant ; ceux d’un fonds sont dans son document d’informations clés."
            fees={[
              { name: 'Frais d’entrée', rate: '3 %', base: 'du montant souscrit' },
              { name: 'Frais de gestion', rate: '2 %', base: 'par an, de l’actif net' },
            ]}
            locale={locale}
          />
        ),
      },
      {
        name: 'FeeTable (share classes compared)',
        covers: [],
        Demo: ({ locale }) => (
          <FeeTable
            id="gallery-fees-parts"
            caption="Frais par part (exemple de démonstration)"
            note="Ces taux illustrent le composant ; ceux d’un fonds sont dans son document d’informations clés."
            parts={['Part A', 'Part B']}
            fees={[
              {
                name: 'Frais d’entrée',
                rate: '3 %',
                rates: ['3 %', '0 %'],
                base: 'du montant souscrit',
              },
              {
                name: 'Frais de gestion',
                rate: '2 %',
                rates: ['2 %', '1,5 %'],
                base: 'par an, de l’actif net',
              },
            ]}
            locale={locale}
          />
        ),
      },
      {
        name: 'StatusTimeline',
        covers: ['StatusTimeline', 'StatusLine', 'OwnerBadge'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <StatusTimeline
              title="Où en est votre souscription"
              locale={locale}
              steps={[
                { label: 'Dossier envoyé', state: 'done', meta: '12/11/2026' },
                {
                  label: 'Vérification des pièces',
                  state: 'current',
                  meta: '1vest',
                  extra: <OwnerBadge owner="other" label="1vest" locale={locale} />,
                },
                { label: 'Paiement', state: 'todo' },
                { label: 'Parts émises', state: 'todo' },
              ]}
            />
            <StatusLine label="Vérification des pièces" owner="1vest" steps={5} current={2} />
            <div className="iv-hstack">
              <OwnerBadge owner="me" locale={locale} />
              <OwnerBadge owner="other" label={people.adviser} locale={locale} />
              <OwnerBadge owner="none" locale={locale} />
            </div>
          </div>
        ),
      },
      {
        name: 'Requirements',
        covers: ['Requirements', 'RequirementItem'],
        Demo: ({ locale }) => (
          <Requirements>
            <RequirementItem
              icon="id-card"
              title="Pièce d’identité en cours de validité"
              meta="Reçue le 18/11/2026"
              state="accepted"
              locale={locale}
            />
            <RequirementItem
              icon="home"
              title="Justificatif de domicile de moins de trois mois"
              meta="Demandé à vous"
              state="refused"
              reason={{ title: 'Trop ancien.', text: 'Le document date de plus de trois mois.' }}
              action={
                <Button size="sm" variant="secondary">
                  {'Remplacer'}
                </Button>
              }
              locale={locale}
            />
            <RequirementItem
              icon="document"
              title="Relevé d’identité bancaire"
              meta="Demandé à vous, avant le 02/12/2026"
              state="todo"
              action={<Button size="sm">{'Fournir'}</Button>}
              locale={locale}
            />
            <RequirementItem
              icon="document"
              title="Dernier avis d’imposition"
              meta="Reçu le 24/11/2026"
              state="received"
              locale={locale}
            />
            <RequirementItem
              icon="document"
              title="Justificatif d’origine des fonds"
              meta="Demandé à votre conseiller. Reçu le 24/11/2026"
              state="checking"
              locale={locale}
            />
            <RequirementItem
              icon="id-card"
              title="Passeport"
              meta="Validité dépassée depuis le 01/10/2026"
              state="expired"
              action={
                <Button size="sm" variant="secondary">
                  {'Remplacer'}
                </Button>
              }
              locale={locale}
            />
            <RequirementItem
              icon="document"
              title="Attestation de l’employeur"
              meta="Dispensé par 1vest, le 20/11/2026"
              state="waived"
              locale={locale}
            />
            <RequirementItem
              icon="graph"
              title="Organigramme de détention, signé par le représentant légal"
              meta="Déposé le 24/11/2026"
              detail="Pour établir qui détient l’entité."
              state="received"
              locale={locale}
            />
            <RequirementItem
              icon="document"
              title="Clause des statuts sur les droits de vote"
              meta="le 08/12/2026 · 1 message"
              state="waiver_requested"
              locale={locale}
            />
          </Requirements>
        ),
      },
      { name: 'FileHead', covers: ['FileHead', 'ReqSection'], wide: true, Demo: EntityFile },
      { name: 'RequestThread', covers: ['RequestThread', 'ThreadPieces'], Demo: Thread },
      {
        name: 'RequestThread (closed)',
        covers: [],
        Demo: ({ locale }) => (
          <RequestThread
            id="gallery-thread-closed"
            title="Avis d’imposition"
            meta="Demandé par 1vest le 02/11/2026"
            status={{ tone: 'success', label: 'Reçu' }}
            messages={thread.slice(0, 1).map((message) => ({
              ...message,
              attachments: [
                {
                  name: 'avis-imposition.pdf',
                  href: '#avis',
                  review: { onAccept: () => undefined, onRefuse: () => undefined },
                },
                {
                  name: 'releve-novembre-2026.pdf',
                  href: '#releve',
                  verdict: { time: '25/11/2026 à 09:02' },
                },
                {
                  name: 'photo-releve.jpg',
                  href: '#photo',
                  verdict: { refused: true, reason: 'illisible', time: '25/11/2026 à 09:03' },
                },
                {
                  name: 'justificatif-domicile.pdf',
                  href: '#domicile',
                  wait: {
                    label: 'À décider par la conformité',
                    detail:
                      'Pièce du dossier : Isabelle K. l’accepte ou la refuse dans la revue du dossier.',
                  },
                },
              ],
            }))}
            closed="Demande close le 21/11/2026."
            locale={locale}
          />
        ),
      },
      { name: 'SignatureBlock', Demo: Signature },
      {
        name: 'SignatureBlock (compact, beside cards, D0 v14)',
        covers: [],
        Demo: ({ locale }) => <Signature locale={locale} compact />,
      },
      {
        name: 'SignSheet (MOB-04, D0 v23)',
        covers: ['SignSheet'],
        Demo: ({ locale }) => {
          return (
            <div
              className="iv-hstack iv-compact"
              style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}
            >
              {(['ask', 'failed', 'done'] as const).map((state) => (
                <div key={state} className="iv-sheetframe" style={{ height: 600 }}>
                  <div className="iv-sheetframe__content" aria-hidden="true">
                    <Skeleton height={120} />
                  </div>
                  <SignSheet
                    fund="1vest Capital Europe 3, part A"
                    amount={20_000}
                    total={20_800}
                    state={state}
                    signedAt={state === 'done' ? { date: '26/11/2026', time: '10:52' } : undefined}
                    onFaceId={() => undefined}
                    onCode={() => undefined}
                    locale={locale}
                  />
                </div>
              ))}
            </div>
          )
        },
      },
      {
        name: 'FeeBar and ConcentrationGauge (D0 v23)',
        covers: ['FeeBar', 'ConcentrationGauge'],
        Demo: Fees,
      },
      {
        name: 'Questionnaire (one question per screen, automatic step, D0 v30)',
        covers: ['Questionnaire', 'QuizQuestion', 'QuizRecall'],
        Demo: Quiz,
      },
      {
        name: 'Questionnaire (intro, points to review, grouped, fill)',
        covers: ['QuizIntro', 'QuizReview'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <QuizIntro
              title="Avant de commencer"
              points={[
                'La loi nous demande de vérifier que ce type de placement correspond à vos connaissances et à votre expérience.',
                '1vest ne vous donne pas de conseil et ne vous recommande aucun fonds.',
                'Il n’y a pas de piège. Si vous ne savez pas, répondez « Je ne sais pas ».',
                'Le résultat peut être un avertissement, ou un refus de la souscription en ligne.',
              ]}
              note="Douze questions, environ cinq minutes. Vos réponses sont enregistrées à mesure."
              onStart={() => undefined}
              locale={locale}
            />
            <QuizReview
              title="Deux points à revoir avant de reprendre"
              items={[
                {
                  question: 'Le capital investi est-il garanti ?',
                  answer: 'Oui, il est garanti à la fin de la vie du fonds',
                  explanation:
                    'Aucun fonds de capital-investissement ne garantit le capital. La valeur des parts dépend des sociétés financées : elle peut baisser, et la perte peut être totale.',
                },
                {
                  question: 'Quel est l’effet des frais sur le rendement ?',
                  answer: 'Je ne sais pas',
                  explanation:
                    'Les frais sont prélevés chaque année sur le fonds. Ils réduisent d’autant ce que le placement vous rapporte, que le fonds gagne ou perde de la valeur.',
                },
              ]}
              note={
                <>
                  <b>{'Il vous reste un essai.'}</b> {'Vos deux essais sont conservés.'}
                </>
              }
              onLater={() => undefined}
              onRetry={() => undefined}
              locale={locale}
            />
            <Questionnaire
              label="Test du caractère approprié"
              part="Expérience"
              position={{ n: 6, to: 8, total: 12 }}
              grouped
              save={<SaveState state="saved" time="10:47" locale={locale} />}
              onPrevious={() => undefined}
              onNext={() => undefined}
              next="continue"
              locale={locale}
            >
              <QuizQuestion
                legend="Combien d’investissements non cotés avez-vous réalisés ?"
                number={7}
                locale={locale}
              >
                {['Aucun', '1 ou 2', '3 à 5', 'Plus de 5'].map((answer) => (
                  <Check key={answer} type="radio" name="gallery-quiz-7" label={answer} />
                ))}
              </QuizQuestion>
              <QuizQuestion legend="Pour quel montant habituel ?" number={8} locale={locale}>
                {['Moins de 10 000 €', 'De 10 000 € à 50 000 €', 'Plus de 50 000 €'].map(
                  (answer) => (
                    <Check key={answer} type="radio" name="gallery-quiz-8" label={answer} />
                  ),
                )}
              </QuizQuestion>
            </Questionnaire>
            <Questionnaire
              label="Test du caractère approprié"
              part="Connaissances"
              position={{ n: 1, total: 12 }}
              fill
              onNext={() => undefined}
              locale={locale}
            >
              <QuizQuestion legend="Le capital investi est-il garanti ?" unanswered locale={locale}>
                {['Oui', 'Non', 'Je ne sais pas'].map((answer) => (
                  <RadioCard key={answer} name="gallery-quiz-fill" label={answer} />
                ))}
              </QuizQuestion>
            </Questionnaire>
          </div>
        ),
      },
      {
        name: 'PaymentCard',
        covers: ['PaymentCard', 'PaymentStatus'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <PaymentCard
              id="gallery-pay"
              title="Virement à faire"
              status={{ tone: 'info', label: 'Attendu' }}
              amount={eur(50_000, locale)}
              rows={[
                { label: 'Bénéficiaire', value: 'VCE 3 (démonstration)' },
                {
                  label: 'IBAN',
                  value: groupIban(iban.replace(/ /g, '')),
                  copyLabel: 'Copier l’IBAN',
                  copyValue: iban.replace(/ /g, ''),
                },
                { label: 'Référence', value: 'SOUS-2026-0412', copyLabel: 'Copier la référence' },
              ]}
              onDownloadRib={() => undefined}
              locale={locale}
            />
            <PaymentStatus state="matched" title="Paiement rapproché">
              {'Reçu le 18/11/2026. Démonstration : aucun virement réel.'}
            </PaymentStatus>
          </div>
        ),
      },
    ],
  },
]

/** A step that asks for two documents: the foot says how many are left, « Continuer » locked. */
function JourneyLeft({ locale }: P) {
  const pieces = [
    { key: 'id', name: 'Pièce d’identité' },
    { key: 'home', name: 'Justificatif de domicile' },
  ]
  const [dropped, setDropped] = useState<string[]>([])
  const left = pieces.filter((piece) => !dropped.includes(piece.key))
  const first = left[0]
  return (
    <JourneyShell
      locale={locale}
      railTitle="Votre dossier"
      railLabel="Étapes du dossier"
      title="Vos justificatifs"
      steps={[
        { label: 'Identité', state: 'done', href: '#identity' },
        { label: 'Vos justificatifs', state: 'current' },
        { label: 'Signature', state: 'todo' },
      ]}
      later={{ label: 'Reprendre plus tard' }}
      next={{ label: 'Continuer', onClick: () => undefined }}
      left={{
        left: left.length,
        nature: 'documents',
        next: first && { name: first.name, href: `#gallery-piece-${first.key}` },
      }}
    >
      <div className="iv-vstack">
        {pieces.map((piece) => (
          <section
            key={piece.key}
            className="iv-box"
            aria-labelledby={`gallery-piece-${piece.key}`}
          >
            <div className="iv-box__head">
              <h3 className="iv-box__title" id={`gallery-piece-${piece.key}`}>
                {piece.name}
              </h3>
              {dropped.includes(piece.key) ? (
                <Badge tone="success">{'Déposée'}</Badge>
              ) : (
                <Badge tone="warning">{'À déposer'}</Badge>
              )}
            </div>
            {!dropped.includes(piece.key) && (
              <Button
                variant="secondary"
                size="sm"
                icon="upload"
                onClick={() => setDropped((was) => [...was, piece.key])}
              >
                {'Déposer (démonstration)'}
              </Button>
            )}
          </section>
        ))}
      </div>
    </JourneyShell>
  )
}

/**
 * A page of cards where something is due (D0 v35): « Confirmer » on each card brings the
 * ActionBar's count down; at zero its final action is freed. The page is a frame that scrolls,
 * the bar its last child.
 */
function Confirms({ locale }: { locale: Locale }) {
  const [done, setDone] = useState<string[]>(['identity'])
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  // Natures mixed: a block to complete beside the blocks to confirm (D0 v35 « points à traiter »).
  const [mixed, setMixed] = useState(false)
  const [fails, setFails] = useState(false)
  const [failed, setFailed] = useState(false)
  const cards = [
    { key: 'identity', title: 'Identité' },
    { key: 'address', title: 'Adresse et résidence fiscale' },
    { key: 'job', title: 'Profession' },
    { key: 'family', title: 'Situation familiale' },
    ...(mixed ? [{ key: 'wealth', title: 'Situation financière', complete: true }] : []),
  ]
  const left = cards.filter((card) => !done.includes(card.key))
  const confirm = (key: string) => () => setDone((was) => (was.includes(key) ? was : [...was, key]))
  // « Modifier » reopens a block: the count goes back up (D0 v35).
  const reopen = (key: string) => () => setDone((was) => was.filter((item) => item !== key))
  const state = (key: string) =>
    done.includes(key)
      ? {
          status: { tone: 'success' as const, label: 'À jour' },
          confirmedNow: key !== 'identity',
          onEdit: reopen(key),
        }
      : {
          status: { tone: 'warning' as const, label: 'À confirmer' },
          onConfirm: confirm(key),
          onEdit: () => undefined,
        }
  const first = left[0]
  const send = () => {
    setFailed(false)
    setBusy(true)
    window.setTimeout(() => {
      setBusy(false)
      if (fails) setFailed(true)
      else setSent(true)
    }, 800)
  }
  return (
    <div className="iv-vstack">
      <div className="iv-pageframe" style={{ height: 560 }}>
        <div className="iv-pageframe__content">
          {failed && (
            <StatusBanner tone="error" title="Votre mise à jour n’a pas pu être envoyée.">
              {'Vos réponses sont gardées. Réessayez dans un instant.'}
            </StatusBanner>
          )}
          <h2>{'Mise à jour de vos informations'}</h2>
          <p>{'Confirmez chaque bloc, ou modifiez-le. Rien n’est envoyé avant votre accord.'}</p>
          <ConfirmPage due locale={locale}>
            <ConfirmCard
              id="gallery-confirm-identity"
              title="Identité"
              items={[
                {
                  label: 'Nom',
                  value: people.client,
                  from: { icon: 'document', text: 'Lu sur un document' },
                },
                {
                  label: 'Date de naissance',
                  value: '14/03/1978',
                  from: { icon: 'document', text: 'Lu sur un document' },
                },
              ]}
              {...state('identity')}
              locale={locale}
            />
            <ConfirmCard
              id="gallery-confirm-address"
              title="Adresse et résidence fiscale"
              items={[
                {
                  label: 'Adresse',
                  value: '12 rue des Lilas, 69003 Lyon',
                  from: { icon: 'edit', text: 'Saisi par vous' },
                },
                {
                  label: 'Pays de résidence fiscale',
                  value: 'France',
                  from: { icon: 'edit', text: 'Saisi par vous' },
                },
              ]}
              {...state('address')}
              locale={locale}
            />
            <ConfirmCard
              id="gallery-confirm-job"
              title="Profession"
              items={[
                {
                  label: 'Situation',
                  value: 'Salariée',
                  from: { icon: 'edit', text: 'Saisi par vous' },
                },
                {
                  label: 'Secteur',
                  value: 'Santé',
                  from: { icon: 'edit', text: 'Saisi par vous' },
                },
              ]}
              {...state('job')}
              locale={locale}
            />
            <ConfirmCard
              id="gallery-confirm-family"
              title="Situation familiale"
              items={[
                {
                  label: 'Situation',
                  value: 'Mariée',
                  from: { icon: 'edit', text: 'Saisi par vous' },
                },
              ]}
              {...state('family')}
              locale={locale}
            />
            {mixed && (
              <ConfirmCard
                id="gallery-confirm-wealth"
                title="Situation financière"
                status={
                  done.includes('wealth')
                    ? { tone: 'success', label: 'À jour' }
                    : { tone: 'info', label: 'À compléter' }
                }
                items={[
                  {
                    label: 'Placements financiers',
                    value: done.includes('wealth') ? 'Entre 100 000 et 250 000 €' : 'À renseigner',
                  },
                ]}
                // In the demonstration, « Modifier » stands for filling the block in.
                onEdit={confirm('wealth')}
                locale={locale}
              />
            )}
          </ConfirmPage>
        </div>
        <ActionBar
          left={left.length}
          total={cards.length}
          nature={mixed ? 'points' : 'blocks'}
          next={
            first && {
              name: 'complete' in first ? `${first.title}, à compléter` : first.title,
              href: `#gallery-confirm-${first.key}`,
            }
          }
          hint="Vous pouvez envoyer votre mise à jour."
          action={{ label: 'Envoyer la mise à jour', onClick: send, busy }}
          width={720}
          locale={locale}
        />
      </div>
      <div className="iv-hstack">
        <Button
          variant="tertiary"
          size="sm"
          onClick={() => {
            setDone(['identity'])
            setSent(false)
            setFailed(false)
          }}
        >
          {'Recommencer la démonstration'}
        </Button>
        <Button
          variant="tertiary"
          size="sm"
          onClick={() => {
            setMixed((was) => !was)
            setDone((was) => was.filter((key) => key !== 'wealth'))
          }}
        >
          {mixed ? 'Sans bloc à compléter' : 'Avec un bloc à compléter'}
        </Button>
        <Button variant="tertiary" size="sm" onClick={() => setFails((was) => !was)}>
          {fails ? 'L’envoi réussit' : 'L’envoi échoue'}
        </Button>
        {sent && <span role="status">{'Mise à jour envoyée (démonstration).'}</span>}
      </div>
    </div>
  )
}

function Fees({ locale }: { locale: Locale }) {
  const [amount, setAmount] = useState<number | undefined>(20_000)
  const [accepted, setAccepted] = useState(false)
  const minimum = 5_000
  const invalid = amount !== undefined && amount < minimum
  return (
    <div className="iv-vstack">
      <div className="iv-hstack">
        {[undefined, 1_000, 20_000, 50_000, 100_000].map((value) => (
          <Button
            key={value ?? 'none'}
            variant={value === amount ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setAmount(value)}
          >
            {value === undefined
              ? 'Avant la saisie'
              : value < minimum
                ? `${eur(value, locale)}, sous le minimum`
                : eur(value, locale)}
          </Button>
        ))}
      </div>
      <div className="iv-box" style={{ maxWidth: 440 }}>
        {/* Under the share's minimum the Amount field is in error: the bar says nothing. */}
        <FeeBar amount={amount} rate={4} invalid={invalid} locale={locale} />
      </div>
      <div className="iv-box" style={{ maxWidth: 440 }}>
        <FeeBar
          amount={amount}
          rate={2.5}
          invalid={invalid}
          by={`Frais fixés par votre conseiller, ${people.adviser}, le 24/11/2026. Le plafond de la part est de 4 %.`}
          locale={locale}
        />
      </div>
      <div className="iv-box" style={{ maxWidth: 440 }}>
        <FeeBar amount={100_000} rate={0} locale={locale} />
      </div>
      <div className="iv-box" style={{ maxWidth: 440 }}>
        <ConcentrationGauge
          amount={amount}
          base={{ amount: 300_000, date: '20/11/2026' }}
          accepted={accepted}
          onAccept={setAccepted}
          locale={locale}
        />
      </div>
    </div>
  )
}

const quizQuestions = [
  {
    id: 'q2',
    part: 'Connaissances',
    legend: 'Le capital investi est-il garanti ?',
    answers: [
      'Oui, il est garanti à la fin de la vie du fonds',
      'Non, je peux perdre tout ou partie de la somme investie',
      'Oui, dans la limite de 100 000 €',
      'Je ne sais pas',
    ],
  },
  {
    id: 'q6',
    part: 'Expérience',
    legend: 'Quels placements avez-vous détenus ces cinq dernières années ?',
    multiple: true,
    answers: ['Actions', 'Obligations', 'Fonds', 'Non coté', 'Aucun'],
  },
  {
    id: 'q10',
    part: 'Objectifs',
    legend:
      'Pouvez-vous laisser cet argent investi au moins 8 ans, puis attendre si un rachat est reporté ou réduit ?',
    answers: ['Oui', 'Non', 'Je ne suis pas sûr'],
    recall: true,
  },
]

function Quiz({ locale }: { locale: Locale }) {
  const [at, setAt] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string[]>>({})
  const [tried, setTried] = useState(false)
  const question = quizQuestions[at] ?? quizQuestions[0]
  if (!question) return null
  const chosen = answers[question.id] ?? []
  const choose = (answer: string) =>
    setAnswers({
      ...answers,
      [question.id]: question.multiple
        ? chosen.includes(answer)
          ? chosen.filter((a) => a !== answer)
          : [...chosen, answer]
        : [answer],
    })
  const last = at === quizQuestions.length - 1
  return (
    <Questionnaire
      label="Test du caractère approprié"
      part={question.part}
      position={{ n: [2, 6, 10][at] ?? 2, total: 12 }}
      save={<SaveState state="saved" time="10:47" locale={locale} />}
      onPrevious={at > 0 ? () => setAt(at - 1) : undefined}
      onNext={() => {
        if (chosen.length === 0) return setTried(true)
        setTried(false)
        setAt(last ? 0 : at + 1)
      }}
      next={last ? 'result' : 'next'}
      multiple={question.multiple}
      locale={locale}
    >
      {question.recall && (
        <QuizRecall title="Votre situation financière" onEdit={() => undefined} locale={locale}>
          {'Placements financiers entre 150 000 € et 300 000 €, déclarés le 20/11/2026.'}
        </QuizRecall>
      )}
      <QuizQuestion
        key={question.id}
        legend={question.legend}
        multiple={question.multiple}
        unanswered={tried && chosen.length === 0}
        locale={locale}
      >
        {question.answers.map((answer) => (
          <RadioCard
            key={answer}
            name={`gallery-quiz-${question.id}`}
            label={answer}
            multiple={question.multiple}
            checked={chosen.includes(answer)}
            onChange={() => choose(answer)}
          />
        ))}
      </QuizQuestion>
    </Questionnaire>
  )
}

function EntityFile({ locale }: { locale: Locale }) {
  const [filter, setFilter] = useState<'all' | 'mine'>('all')
  return (
    <div className="iv-vstack">
      <FileHead
        title={`Dossier de ${entities.ormelune}`}
        state={<Badge tone="info">{'En cours'}</Badge>}
        filter={
          <SegmentedControl
            label="Filtrer les pièces"
            options={[
              { value: 'all', label: 'Tout' },
              { value: 'mine', label: 'À moi' },
            ]}
            value={filter}
            onChange={setFilter}
          />
        }
        done={8}
        total={13}
        note="Holding patrimoniale ou familiale."
        remains={[
          { icon: 'upload', count: 3, text: 'pièces à fournir' },
          { icon: 'cancel', count: 1, text: 'pièce refusée' },
          { icon: 'hourglass', count: 2, text: 'pièces en cours de revue' },
          { icon: 'mail', count: 1, text: 'demande attend votre réponse' },
        ]}
        locale={locale}
      />
      <ReqSection
        title="Identité de l’entité"
        count="1 pièce sur 3 fournie"
        action={
          <Button variant="secondary" size="sm">
            {'Envoyer pour revue'}
          </Button>
        }
      >
        <RequirementItem
          title="Extrait d’immatriculation de moins de trois mois"
          assignee={people.lp}
          meta="Reçu le 24/11/2026"
          state="accepted"
          locale={locale}
        />
        <RequirementItem
          title="Statuts à jour"
          assignee={people.lp}
          meta="Avant le 05/12/2026"
          state="todo"
          action={<Button size="sm">{'Fournir'}</Button>}
          locale={locale}
        />
      </ReqSection>
      <ReqSection
        title="Bénéficiaires effectifs"
        count="2 pièces. Envoyée le 26/11/2026"
        action={<Badge tone="info">{'En cours de revue'}</Badge>}
      >
        <RequirementItem
          title="Déclaration des bénéficiaires effectifs"
          assignee={people.lpAdmin}
          meta="Reçue le 25/11/2026"
          state="checking"
          locale={locale}
        />
      </ReqSection>
    </div>
  )
}
