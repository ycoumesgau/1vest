import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { KEY } from '../suitability/appropriateness'
import type { Space } from './journeys'
import { J9_QUARTER, READ } from './run-group'

/**
 * The steps of the journeys (PRD 50, section 3; step G3), as the owner validated them on
 * 7 December 2026. A step names the application and the demo profile it is played in, the page
 * the guide opens there (`at`), and the pages that validate it (`reach`): an exploration's step
 * is done when the visitor has reached what it shows (PRD 4.1 rule 3, on the state of the
 * screen: nothing is written). Its texts are keys of `packages/i18n`:
 * `demo.journey.<id>.step.<n>` (the instruction) and `demo.journey.<id>.step.<n>.label` (the
 * short line of « Puis : »).
 */
export type JourneyStep = {
  app: Space
  /** The demo profile's key (`DEMO_PROFILES`, `domain/auth/demo.ts`). */
  profile: string
  /**
   * The page the guide opens when the step is played from its start (a resume, a relay), with
   * its query when the page opens on a tab. It shows a way to the step (a link that `reach`
   * accepts, or what `points` names): from any other page, the guide's bubble points the way
   * back to it (`gestureOf`, the portals' guide).
   */
  at: string
  /** The pathnames that validate the step, as one regular expression's source. */
  reach: string
  /**
   * A step done on the state of its page, not on the page alone (a question asked, a source
   * opened): on a page `reach` names, the kit's selector of what must be shown (`shows`) or
   * clicked (`clicks`). The guide reads the screen; nothing is written.
   */
  shows?: string
  clicks?: string
  /**
   * The step's texts when an entry plays it its own way (J5 from the adviser): the key between
   * `demo.journey.<id>.` and `.label`, `step.<n>` by default.
   */
  text?: string
  /** Where the bubble points on the step's page (the kit's selector); `clicks` by default. */
  points?: string
  /**
   * A journey to play's step, done on the state of its file as `core` reads it (PRD 4.1, rule 3:
   * « The guide moves on when the order is signed, whatever path led there »), not on the screen
   * (`run-file.ts`). Its `at` and `reach` may name the file (`:holder`, `:order`, `:hit`), which
   * `core` fills in for the run; `:file`, the client's current file; `:intro`, her request to be
   * put in touch with a firm (J4); `:redemption`, her redemption request (J5); `:event`, the
   * distribution the group announced (J8); `:statement`, the firm's statement of the quarter the
   * group launched (J9).
   */
  file?: FileCheck
  /**
   * « Remplir avec un exemple » (DL-08, PRD 4.1 rule 2): on a page of the step (`page`, a
   * pathname's expression), the fields the guide fills, by their `name`, and the sample piece it
   * hands for a file field (`piece`). It fills the page shown only, never submits it. Values may
   * name the run (`:email`, the client's address; `:today`, the day in Paris; `:in30`, the day in
   * thirty days as a date field takes it, `dd/mm/yyyy`; `:day`, today as the partner portal
   * writes a day) or its client as
   * the examples make them (`exampleOf`, `run-file.ts`). On a page that saves the file's
   * blocks as they are typed (INV-41 to INV-45), the blocks it fills (`blocks`), whose values
   * `core` makes for the run's client.
   */
  examples?: readonly StepExample[]
}

export type StepExample = {
  page: string
  fields?: Readonly<Record<string, string | boolean>>
  /** The page's file field (its `name`, or the drop zone's), and the sample piece put in it. */
  piece?: { kind: 'identity' | 'address' | 'bank' | 'suitability' | 'notice' }
  /** The blocks of the file the page saves as they are typed; `core` gives their values, but
   * for a block whose values the step gives (`data`). */
  blocks?: readonly { kind: ExampleBlock; data?: Readonly<Record<string, unknown>> }[]
}

/** The blocks of the file an example fills (INV-41 to INV-45). */
export type ExampleBlock =
  /** BO-25-relation's firm and adviser (J4), given by the step itself (`data`). */
  | 'introduction'
  | 'identity'
  | 'contact'
  | 'wealth_and_source_of_funds'
  | 'tax_residence'
  | 'pep_status'
  | 'bank_details'
  /** INV-46's answers (J3), given by the step itself: they are no block of the file. */
  | 'suitability_test'

/** What a step of a journey to play waits for in its file (`run-file.ts`). */
export type FileCheck =
  | 'ordered'
  | 'attested'
  | 'sent'
  | 'signed'
  | 'checked'
  | 'cleared'
  | 'issued'
  | 'tested'
  | 'declared'
  | 'reminded'
  | 'updated'
  | 'renewed'
  | 'created'
  | 'invited'
  | 'entered'
  | 'submitted'
  | 'decided'
  | 'asked'
  | 'proposed'
  | 'welcomed'
  | 'shown'
  | 'prepared'
  | 'received'
  | 'executed'
  | 'confirmed'
  | 'distributed'
  | 'launched'
  | 'validated'
  | 'settled'
  | 'sections_sent'
  | 'graph_validated'
  | 'committed'
  | 'first_signed'
  | 'cosigned'
  | 'accepted'

/** A pathname under `base` with one segment more, but `but` (the list's other pages). */
const one = (base: string, but: readonly string[] = []) =>
  `^${base}/(?!(?:${[...but, 'nouveau'].join('|')})(?:/|$))[^/]+$`
const page = (path: string) => `^${path === '/' ? '/' : path}$`

/**
 * BO-80, the payment of the run's order (J1, J3): while its row's link says the transfer
 * simulation offers it (`data-awaits`), that row, then its panel's « Simuler un virement reçu »
 * (D3 v214), whose dialog folds the guide (D0 v120, ruling 2) with the order already chosen: the
 * visitor never looks for it in a list (the owner, 12 December 2026); paid (`data-paid`, funded),
 * the « Centralisation » tab, never the simulation again (the thirteenth replay). The back
 * office's `operations/guide-way.dom.test.ts` holds a copy, which `steps.test.ts` reads.
 */
const SETTLE = [
  'body:has(a[data-paid][href$="ordre=:order"]) .iv-apptab[href="/operations/centralisation"]',
  'a[href$="ordre=:order&simuler=virement"]',
  'a[data-awaits][href$="ordre=:order"]',
].join(' || ')

/** BO-43: « Écarter (faux positif) », the clearing of a namesake (J1). */
const CLEAR = 'button[name="action"][value="clear"]'

/** BO-81's first step: the class of the file's order (`:class`), its cut-off left as proposed. */
const CENTRALISE: StepExample = {
  page: page('/operations/centralisation'),
  fields: { part: ':class' },
}
/**
 * BO-81's own way on, once the class is chosen and its preview shown: the run's « Centraliser »
 * (J1, J3). Without it, the guide took the page's « Modifier » or the menu (the eleventh replay's
 * review); the redemptions' run is pointed the same way (`CENTRALISE_GO`).
 */
const RUN_GO = 'form.iv-run__go button[type="submit"]'

const CLIENT = 'client-1'
const LP = 'montclar-hugues'
const ADVISER = 'adviser'
const HEAD = 'adviser-admin'
const OTHER_ADVISER = 'other-adviser'
const MIDDLE = 'staff-middle-office'
/** Théo Mallet, the middle office's second approver (BO-84). */
const SECOND = 'staff-middle-office-second'
const SALES = 'staff-sales'
const COMPLIANCE = 'staff-compliance'
const ADMIN = 'staff-admin'
/**
 * The client of a journey's file (PRD 50, 6.4): no demo profile. The guide opens no session for
 * them: the visitor enters as them from the demo mailbox, with the code sent to their address.
 */
export const RUN_CLIENT = 'run-client'

const investor = (profile: string, at: string, reach: string): JourneyStep => ({
  app: 'investor',
  profile,
  at,
  reach,
})
const partner = (profile: string, at: string, reach: string): JourneyStep => ({
  app: 'partner',
  profile,
  at,
  reach,
})
const backoffice = (profile: string, at: string, reach: string): JourneyStep => ({
  app: 'backoffice',
  profile,
  at,
  reach,
})

/** The kit's question field in a conversation: typed, or filled by a dictation. */
export const QUESTION_FIELD = '.iv-chat__composer input, .iv-chat__composer textarea'

/**
 * Claire's three steps (X2), in the space of the entry: her page and the mention that she is an
 * AI; a question asked (the visitor's own bubble shown, the bubble on her suggestions); one of her
 * sources opened.
 */
const claire = (app: Space, profile: string, path: string): JourneyStep[] => {
  const here = { app, profile, at: path, reach: page(path) }
  return [
    here,
    // The back office's welcome proposes no question (D3 v152): the bubble is on the question
    // field, a line to type in or the area a dictation fills (the kit's `ChatPanel`).
    app === 'backoffice'
      ? { ...here, shows: '.iv-bubble--user', points: QUESTION_FIELD, text: 'backoffice.step.2' }
      : { ...here, shows: '.iv-bubble--user', points: '.iv-suggest button' },
    { ...here, clicks: '.iv-source' },
  ]
}

/**
 * A client's page in the partner space (PAR-21) or a household's (a client of two or more is
 * listed as its household), and their tabs: never « Nouveau client » nor a client's redemption
 * or file to fill (forms that leave the space), nor the lists beside the clients'.
 */
const CLIENT_PAGE =
  '^/clients/(?:foyers/[^/]+(?:/(?:activite|documents|dossiers|portefeuille|souscriptions))?|(?!(?:nouveau|relations|mises-a-jour|foyers)(?:/|$))[^/]+(?:/(?:activite|documents|dossier|portefeuille|souscriptions))?)$'

/** A file of the seed's cases (#574) in the back office: its investor's page, its review's. */
const holderPath = (key: string) => `/investisseurs/${seedId('holder', key)}`
const reviewPath = (key: string) => `/conformite/dossiers/${seedId('investor_file', key)}`
const holderPage = (key: string) => page(holderPath(key))
/** BO-41's decision on the run's file: approved at the level proposed. */
const APPROVE = {
  page: page('/conformite/dossiers/:file'),
  fields: { decision: 'approve' },
} as const

/** A fund's page in the back office (BO-61). */
const FUND = `/fonds/${seedId('fund', 'onevest-capital-europe-3')}`

/**
 * The back office at a glance (X6), for the middle office or the sales. A fund's page and its
 * NAVs are the middle office's (`fund.manage`, #897): the sales read the funds' list (BO-60) and
 * the subscriptions instead, with their own texts.
 */
const glance = (profile: string): JourneyStep[] => [
  backoffice(profile, '/', page('/')),
  backoffice(profile, '/investisseurs', one('/investisseurs')),
  ...(profile === SALES
    ? [
        { ...backoffice(profile, '/fonds', page('/fonds')), text: 'sales.step.3' },
        { ...backoffice(profile, '/souscriptions', page('/souscriptions')), text: 'sales.step.4' },
      ]
    : [
        backoffice(profile, FUND, page(FUND)),
        backoffice(profile, FUND, '^/fonds/[^/]+/valeurs-liquidatives$'),
      ]),
  backoffice(profile, '/', page('/partenaires')),
]

/**
 * J1, « Souscrire pour un client existant », as the owner validated it on 7 December 2026: one
 * list of eight steps, entered at the step of the profession (`journeys.ts`). The file is the
 * run's (`prepare.ts`): its client, their order, the possible match their signature finds.
 */
const ORDER = '/souscriptions/:order'
/**
 * INV-52's declarations, each accepted, the source of the money her savings, an order she asked
 * for herself (J1, J3): the guide ticks them as she would, she sends.
 */
const DECLARATIONS = {
  page: '^/souscrire/[^/]+/declarations$',
  fields: {
    'sof-savings': true,
    solicited: 'no',
    'accept-risks': true,
    'accept-documents': true,
    'accept-fees': true,
    'accept-tax': true,
    'accept-source_of_funds': true,
    'accept-advice': true,
  },
} as const
/**
 * INV-51 from the client: the amount her adviser typed is read only, the tax regime is hers alone
 * (« Régime fiscal de faveur »): without an example, the page had no gesture (the replay after
 * #1028). « Non »: the example takes on none of the regime's commitments.
 */
const TAX_REGIME = { page: '^/souscrire/[^/]+/montant$', fields: { taxRegime: 'no' } } as const
/** INV-55's signature, from its last gesture back to its first (the kit's `SignatureBlock`). */
const SIGN =
  '.iv-sign__code ~ .iv-button:not([aria-disabled="true"]) || .iv-sign__code input || .iv-sign__go .iv-button'
/**
 * The file's summary (INV-48), the step's one page with a gesture of its own: a block's « Confirmer »
 * (« Compléter » where it lacks an answer) while one is left, then a block confirmed that still
 * lacks one, its « Modifier » (J3's account, its IBAN not read off the RIB), « Je certifie… »,
 * then « Confirmer avec un code », the code, its « Envoyer » once typed (the replay after #1032).
 * Every other page of the step is a page of blocks, led as without it.
 */
const RECAP =
  '.inv-recap .iv-confirm .iv-box__foot > .iv-button:first-child || .inv-recap .iv-confirm:has(.iv-badge--info) .iv-box__foot > .iv-button || #inv-recap-certify:not(:checked) || body:has(#inv-recap-certify:checked) .iv-journey__next:not([aria-disabled="true"]) || .iv-sign__code + div > .iv-button:not([aria-disabled="true"]) || .iv-sign__code input'
/**
 * BO-40, the compliance queue: the run's file's « Ouvrir », a link, or the form that takes the task
 * then opens it. A file sent (J2, J3) or updated (J10) opens a `review_file` task, listed there;
 * BO-45 lists only files with a review date, and its other actions (« Lever la restriction »)
 * were pointed instead (the replay after #1032).
 */
const QUEUE =
  'a[href$="/conformite/dossiers/:file"] || form:has(input[name="to"][value$="/conformite/dossiers/:file"]) .iv-button'
/**
 * BO-41, the file's review, after the queue: a block changed to validate (J10's « Valider le
 * bloc »), a piece to accept (« Accepter »), the next piece to decide once the one shown is (its
 * accept comes back to it), a tab with work left, then « Décision », where the
 * example fills the decision. Without them, the page's « Copilote » was pointed (J10, the replay
 * after #1033).
 */
const REVIEW = [
  QUEUE,
  'form:has(input[name="action"][value="validate_block"]) button[type="submit"]',
  '.iv-review__decide button[value="accept"]',
  '.iv-review__item[data-open]:not([aria-current])',
  '.iv-apptab:not([aria-current]):has(.iv-apptab__count--todo)',
  '.iv-apptab[href*="onglet=decision"]:not([aria-current])',
].join(' || ')
/**
 * BO-21's control of a signed order (J1, J3), in its order: « Contrôler l'ordre » once nothing is
 * left to look at; the open line's « Marquer comme vu » while it is not seen; a line to look at,
 * not seen, its « Ouvrir »; on another tab of the order, « Contrôle ». Without them, the guide
 * pointed the order's tabs in turn, « Contrôle » then « Ordre » (J1, the eleventh replay).
 */
const CHECK = [
  'form:has(input[name="action"][value="check"]) button[type="submit"]:not(:disabled)',
  'button[form="bo21-vu"]:not([data-seen])',
  '.iv-checkrow .bo-ack:not(.bo-ack--done) a.iv-button',
  '.iv-apptab[href*="onglet=controle"]:not([aria-current])',
].join(' || ')
const J1: readonly JourneyStep[] = [
  {
    ...partner(ADVISER, '/clients/:holder', page('/souscriptions/nouvelle')),
    file: 'ordered',
    // The fund and class the step names (VCE 3, part A), the client already chosen by the link.
    examples: [
      {
        page: page('/souscriptions/nouvelle'),
        fields: { shareClass: seedId('share_class', 'onevest-capital-europe-3:A') },
      },
    ],
  },
  {
    // « Client et fonds », where the order opens once created, is the step's too: off its pages,
    // the guide pointed « Fermer », out of the tunnel (the review of 16 December 2026).
    ...partner(ADVISER, `${ORDER}/montant`, `^${ORDER}/(?:client|montant|envoi|attestation)$`),
    file: 'attested',
    // « Envoi à la cliente » has no form of its own: the way on is « Attester », never the rail's
    // step before it (the replay of 8 December).
    points: '.iv-button[href$="/attestation"]',
    examples: [
      {
        page: page(`${ORDER}/montant`),
        fields: { amount: '30 000', entryFee: '2', paymentMethod: 'transfer' },
      },
      {
        page: page(`${ORDER}/attestation`),
        fields: {
          assessedOn: ':today',
          assessed: true,
          suitable: true,
          delivered: true,
          solicitation: 'no',
        },
        piece: { kind: 'suitability' },
      },
    ],
  },
  { ...partner(ADVISER, ORDER, page(ORDER)), file: 'sent' },
  {
    ...investor(RUN_CLIENT, ORDER, `^(?:${ORDER}|/souscrire/:order/[a-z-]+)$`),
    file: 'signed',
    // INV-55: « Signer » once the code is typed, the code once asked, else « Recevoir le code »,
    // which opens the first document left to read while locked. With no way named, the page had
    // no bubble (the replay after #1030).
    points: SIGN,
    examples: [{ page: page('/connexion'), fields: { email: ':email' } }, TAX_REGIME, DECLARATIONS],
  },
  { ...backoffice(MIDDLE, ORDER, page(ORDER)), file: 'checked', points: CHECK },
  {
    ...backoffice(
      COMPLIANCE,
      // BO-43 reads the match from its file (`?dossier=`): without it, the page is not found
      // (the twelfth replay).
      '/conformite/correspondances/:hit?dossier=:file',
      page('/conformite/correspondances/:hit'),
    ),
    file: 'cleared',
    // The namesake of J1 (`files/namesakes.ts`) has another day of birth: compliance clears it,
    // by « Écarter », not by the form's last button, « Confirmer ».
    points: CLEAR,
    examples: [
      {
        page: page('/conformite/correspondances/:hit'),
        fields: {
          // A text in the visitor's language: a key the portal says (`t:`, rule 1).
          reason: 't:demo.example.clearing',
        },
      },
    ],
  },
  {
    ...backoffice(MIDDLE, '/operations', '^/operations(?:/centralisation)?$'),
    file: 'issued',
    points: `${SETTLE} || ${RUN_GO}`,
    examples: [CENTRALISE],
  },
  {
    ...investor(
      RUN_CLIENT,
      '/portefeuille',
      one('/portefeuille', ['transparence', 'operations', 'calendrier', 'rachats']),
    ),
    examples: [{ page: page('/connexion'), fields: { email: ':email' } }],
  },
]

/**
 * J10, « Renouveler une pièce d'identité expirée », as the owner validated it on 7 December 2026:
 * the run's client, their file approved, their identity document ended two days before, its
 * update open (`prepare.ts`). The adviser reminds them (PAR-26), the client enters by the
 * reminder's e-mail (INV-106), drops the new piece and sends the update with their code, and
 * compliance validates the block and approves (BO-40, BO-41); the adviser sees it up to date.
 */
const UPDATE = '/profil/dossier/mise-a-jour'
const SIGN_IN = { page: page('/connexion'), fields: { email: ':email' } } as const
const J10: readonly JourneyStep[] = [
  {
    ...partner(ADVISER, '/clients/mises-a-jour', page('/clients/mises-a-jour')),
    file: 'reminded',
    // « Relancer » on the run's client's row, never « Aider le client », which opens the drawer
    // where the adviser deposits the piece himself (the replay of 8 December).
    points: '[data-remind=":holder"]',
  },
  { ...investor(RUN_CLIENT, UPDATE, page(UPDATE)), examples: [SIGN_IN] },
  {
    ...investor(RUN_CLIENT, UPDATE, page(UPDATE)),
    file: 'updated',
    // The new piece read, the one answer it cannot give (« une autre nationalité ? »); then its
    // « Confirmer » on the identity, « Tout est exact » for the rest, the update sent, its code (the
    // replay of 8 December); the code typed, its « Envoyer » (the replay after #1028: the bubble
    // stayed on the code).
    points:
      '#u-identity .iv-button--primary || .iv-confirmbar .iv-button || .iv-actionbar .iv-button--primary || #u-code .iv-button--primary:not([aria-disabled="true"]) || #u-code input',
    examples: [
      SIGN_IN,
      { page: page(UPDATE), piece: { kind: 'identity' }, fields: { 'inv-id-other': 'no' } },
    ],
  },
  {
    ...backoffice(COMPLIANCE, '/conformite', '^/conformite(?:/dossiers/:file)?$'),
    file: 'renewed',
    points: REVIEW,
    examples: [APPROVE],
  },
  partner(ADVISER, '/clients/:holder', page('/clients/:holder')),
]

/**
 * J6, « Déclarer un déménagement » (S-E): the run's client, their file approved (`prepare.ts`),
 * declares a new country from « Modifier vos coordonnées » (INV-100, D1 v228
 * `ProfilCoordonnees`), which opens their update; on INV-106 they drop the proof of the new
 * address (the guide's sample bears the address in the country declared, `moved.ts`), certify
 * their tax residence there anew, confirm the rest and send with their code; compliance
 * validates the changed blocks and approves, the risk level and the review date computed again
 * (BO-40, BO-41); the adviser sees the client up to date (PAR-21). The window of INV-100 folds
 * the guide (D0 v120, ruling 2): its two choices are the visitor's.
 */
const J6_MOVE =
  '#u-contact .iv-button--primary:not(:disabled) || #u-contact .iv-drop || #u-tax input[id^="inv-tax-tin-"]:placeholder-shown || #u-tax .inv-tax > .iv-check input[type="checkbox"]:not(:checked) || main .iv-listitem__trail .iv-button--secondary:not(:disabled) || .iv-confirmbar .iv-button || .iv-actionbar .iv-button--primary:not([aria-disabled="true"]) || #u-code .iv-button--primary:not([aria-disabled="true"]) || #u-code input'
const J6: readonly JourneyStep[] = [
  {
    ...investor(RUN_CLIENT, '/profil', '^(?:/|/profil)$'),
    file: 'declared',
    // « Modifier » on « Coordonnées », the window where the move is declared.
    points: 'section[aria-labelledby="c-contact"] .iv-box__foot .iv-button',
    examples: [SIGN_IN],
  },
  {
    ...investor(RUN_CLIENT, UPDATE, page(UPDATE)),
    file: 'updated',
    points: J6_MOVE,
    examples: [
      SIGN_IN,
      { page: page(UPDATE), piece: { kind: 'address' }, blocks: [{ kind: 'tax_residence' }] },
    ],
  },
  {
    ...backoffice(COMPLIANCE, '/conformite', '^/conformite(?:/dossiers/:file)?$'),
    file: 'renewed',
    points: REVIEW,
    examples: [APPROVE],
  },
  partner(ADVISER, '/clients/:holder', page('/clients/:holder')),
]

/**
 * J2, « Créer un nouveau client », as the owner validated it on 7 December 2026: Julien Abadie
 * creates the client (PAR-22), fills the first page of their file for them and sends it, which
 * invites them (PAR-24); the client enters by the invitation of the mailbox (INV-03, INV-04),
 * completes their file with the guide's sample pieces and sends it with their code (INV-41 to
 * INV-48); compliance reviews it and decides (BO-40, BO-41). The client is the run's: their
 * address is the run's, their name the one the examples give (`runPerson`, `example.ts`).
 */
const NEW_CLIENT = '/clients/nouveau'
const FILL = '/clients/:holder/remplir'
const FILE = '/dossier'
/** The file's pages that save as they are typed (INV-41 to INV-45): their blocks and pieces. */
const FILE_PAGES: readonly StepExample[] = [
  {
    page: page(`${FILE}/identite`),
    piece: { kind: 'identity' },
    blocks: [{ kind: 'identity' }],
    // The one answer neither the block nor the piece gives (the replay after #1028).
    fields: { 'inv-id-other': 'no' },
  },
  {
    page: page(`${FILE}/coordonnees`),
    piece: { kind: 'address' },
    blocks: [{ kind: 'contact' }],
  },
  { page: page(`${FILE}/situation`), blocks: [{ kind: 'wealth_and_source_of_funds' }] },
  {
    page: page(`${FILE}/residence-fiscale`),
    blocks: [{ kind: 'tax_residence' }, { kind: 'pep_status' }],
  },
  { page: page(`${FILE}/banque`), piece: { kind: 'bank' }, blocks: [{ kind: 'bank_details' }] },
]

const J2: readonly JourneyStep[] = [
  {
    ...partner(ADVISER, NEW_CLIENT, page(NEW_CLIENT)),
    file: 'created',
    examples: [
      {
        page: page(NEW_CLIENT),
        fields: {
          // « Saisir les informations » first: the reading of a document is the default where it
          // runs, and its fields are the typed ones' (the replay of 8 December).
          entryMode: 'type',
          civility: ':civility',
          lastName: ':lastName',
          firstNames: ':firstNames',
          email: ':email',
          mobilePhone: ':phone',
        },
      },
    ],
  },
  {
    ...partner(ADVISER, `${FILL}/identite`, `^(?:${FILL}/[a-z]+|/clients/:holder)$`),
    file: 'invited',
    // The first page filled, the way on is « Vérification et envoi », then its « Envoyer au
    // client »: never the rail's first page again (the replay of 8 December).
    points: 'a[href$="/remplir/envoi"] || .iv-journey__next',
    examples: [
      {
        page: page(`${FILL}/identite`),
        fields: {
          docType: 'identity_card',
          docNumber: ':idNumber',
          // The day the adviser received the piece: today, as the partner portal writes a day.
          'document.receivedOn': ':day',
          docCountry: 'FR',
          issuedOn: ':idIssuedOn',
          expiresOn: ':idExpiresOn',
          civility: ':civility',
          lastName: ':lastName',
          birthName: ':lastName',
          firstNames: ':firstNames',
          birthDate: ':birthDate',
          birthPlace: ':birthPlace',
          nationality: 'FR',
        },
        piece: { kind: 'identity' },
      },
    ],
  },
  { ...investor(RUN_CLIENT, '/', `^(?:/|${FILE}/[a-z-]+)$`), file: 'entered' },
  {
    ...investor(RUN_CLIENT, `${FILE}/avant-de-commencer`, `^${FILE}/[a-z-]+$`),
    file: 'submitted',
    points: RECAP,
    examples: [SIGN_IN, ...FILE_PAGES],
  },
  {
    ...backoffice(COMPLIANCE, '/conformite', '^/conformite(?:/dossiers/:file)?$'),
    file: 'decided',
    points: REVIEW,
    examples: [APPROVE],
  },
]

/**
 * J3, « Ouvrir un compte seul », as the owner validated it on 7 December 2026: a new client signs
 * up and enters with their code (INV-05, INV-02), makes their file with the guide's sample pieces
 * and sends it (INV-40 to INV-48), chooses a fund, opens its key information and takes the test
 * (INV-30, INV-31, INV-51, INV-46, INV-47), subscribes and signs (INV-52 to INV-55); compliance reviews the new file (BO-40,
 * BO-41); the middle office checks the order, matches the payment and issues the units (BO-21,
 * BO-80, BO-81). Played at the run's address or at the visitor's own (PRD 50, 5.7).
 */
const SIGN_UP = '/inscription'
const SUBSCRIBE = '/souscrire'
const DIRECT = '/souscrire/:order'
/**
 * INV-46's example (J3): her experience and objectives, and the knowledge answers of an evergreen
 * fund (VCE 3's), so that no step blocks (the owner, 8 December 2026: « aucune étape bloquante »):
 * on a closed-ended fund, K1 and K5 differ, three of five are still right, a warning she
 * acknowledges, never a refusal. Only a run of J3 is handed the key.
 */
const TEST = {
  ...KEY.evergreen,
  E1: ['shares', 'funds'],
  E2: '1_2',
  E3: '5k_20k',
  E4: 'no',
  O1: 'yes',
  O2: 'limited',
  O3: 'long_term_growth',
  // #35: an ELTIF's thirteenth question; left out by any other fund's test.
  S1: 'no',
} as const
const J3: readonly JourneyStep[] = [
  {
    ...investor(RUN_CLIENT, SIGN_UP, `^(?:${SIGN_UP}|/connexion(?:/code)?|/bienvenue|/)$`),
    file: 'entered',
    // A visitor who left the sign-up page for « Modifier l'adresse e-mail » signs in at
    // /connexion: without an example there, the guide pointed the page's own space link (the
    // review of 16 December 2026).
    examples: [
      {
        page: page(SIGN_UP),
        fields: {
          email: ':email',
          firstNames: ':firstNames',
          lastName: ':lastName',
          phone: ':phone',
          // Ticked as the declarations are (J1, J3): she reads the page, then sends it. The
          // example writes the run's address too, so the consent is the invented client's, never
          // a visitor's own address (a visitor who keeps her own ticks it herself).
          consent: true,
        },
      },
      SIGN_IN,
    ],
  },
  {
    ...investor(RUN_CLIENT, `${FILE}/avant-de-commencer`, `^(?:/|${FILE}/[a-z-]+)$`),
    file: 'submitted',
    points: RECAP,
    examples: [SIGN_IN, ...FILE_PAGES],
  },
  {
    ...investor(
      RUN_CLIENT,
      SUBSCRIBE,
      // « Souscrire » opens the order at INV-50, which sends a file sent and waiting on to the fund
      // (`envoye`): a page of the step, never one away from it (the eleventh replay).
      `^(?:/|${SUBSCRIBE}|${SUBSCRIBE}/fonds/[^/]+|${SUBSCRIBE}/[^/]+/(?:informations|fonds|test))$`,
    ),
    file: 'tested',
    examples: [
      SIGN_IN,
      { page: `^${SUBSCRIBE}/[^/]+/test$`, blocks: [{ kind: 'suitability_test', data: TEST }] },
    ],
  },
  {
    ...investor(RUN_CLIENT, `${DIRECT}/montant`, `^(?:${DIRECT}/[a-z-]+|/souscriptions/:order)$`),
    file: 'signed',
    points: SIGN,
    examples: [
      SIGN_IN,
      {
        page: page(`${DIRECT}/montant`),
        fields: { amount: '30 000', paymentMethod: 'transfer', taxRegime: 'no' },
      },
      DECLARATIONS,
    ],
  },
  {
    ...backoffice(COMPLIANCE, '/conformite', '^/conformite(?:/dossiers/:file)?$'),
    file: 'decided',
    points: REVIEW,
    examples: [APPROVE],
  },
  {
    ...backoffice(MIDDLE, ORDER, `^(?:${ORDER}|/operations(?:/centralisation)?)$`),
    file: 'issued',
    // The control first; checked (no « Contrôler l'ordre » left), from the control, the way to
    // « Opérations », never the order's tabs in turn. Only there: on BO-81 the menu's link would
    // pass before its form (`CENTRALISE`). Then BO-80's payment (`SETTLE`), then BO-81's run.
    points: `${CHECK} || body:has(#bo21-checks):not(:has(input[name="action"][value="check"])) a[href="/operations"] || ${SETTLE} || ${RUN_GO}`,
    examples: [CENTRALISE],
  },
]

/**
 * J4, « Être mis en relation avec un cabinet », as the owner validated it on 7 December 2026: a
 * client who came alone asks to be put in touch with a firm (INV-102); sales opens her request and
 * picks the firm (BO-25); the firm's adviser receives it and invites her (PAR-20); she sees her
 * adviser, accepts, then chooses to show the firm her subscriptions made alone (INV-102).
 */
const RELATION = '/mises-en-relation/:intro'
/** J4's last step: show her own subscriptions to the firm, at the invitation or after it. */
const J4_SHOW =
  '.inv-switch-lead input[role="switch"]:not(:checked) || .inv-firminv-buttons .iv-button--primary || body:has(.inv-firminv-accepted) a[href="/profil"]'
const J4: readonly JourneyStep[] = [
  {
    ...investor(
      RUN_CLIENT,
      '/profil/conseiller',
      '^(?:/|/profil/conseiller|/souscrire/fonds/[^/]+)$',
    ),
    file: 'asked',
    examples: [SIGN_IN],
  },
  {
    ...backoffice(SALES, RELATION, `^(?:/|${RELATION})$`),
    file: 'proposed',
    // The firm and its adviser, taken by the form at once (its adviser's list opens once the
    // firm is chosen); the message follows the adviser.
    examples: [
      {
        page: page(RELATION),
        blocks: [
          {
            kind: 'introduction',
            data: {
              firm: seedId('organisation', 'firm-helianthe'),
              adviser: seedId('user', 'adviser'),
            },
          },
        ],
      },
    ],
  },
  {
    ...partner(ADVISER, '/clients/relations/:intro', '^(?:/|/clients/relations/:intro)$'),
    file: 'welcomed',
  },
  {
    ...investor(RUN_CLIENT, '/conseiller', '^(?:/|/conseiller|/profil/conseiller)$'),
    file: 'shown',
    // The invitation's switch, then « Accepter »; accepted without it, her profile, then « Mon
    // conseiller » (a link of the profile) and its switch. With no way named, the bubble had none
    // once the invitation was accepted (the replay after #1028).
    points: J4_SHOW,
    examples: [SIGN_IN],
  },
]

/**
 * J5, « Demander un rachat », as the owner validated it on 7 December 2026: the client asks back
 * units of VCE 3, the evergreen fund, and confirms (INV-26); the middle office sees the request
 * received, then centralises the month's requests and executes them at the NAV (BO-83); the
 * client sees the redemption in her operations (INV-23). From the adviser (PAR-21), the request
 * he prepares waits for her code: she confirms it at step 2, and the middle office sees and
 * executes it at step 3 (put to the owner on 8 December 2026).
 */
const REDEMPTIONS = '/operations/rachats'
const RAN = `^${REDEMPTIONS}(?:/centraliser|/[^/]+)?$`
const ALL_UNITS = { rachat: 'all' } as const
/** BO-83: VCE 3, the fund of the run's request; its day and its NAV left as proposed. */
const CENTRALISE_REDEMPTIONS: StepExample = {
  page: page(`${REDEMPTIONS}/centraliser`),
  fields: { fonds: seedId('fund', 'onevest-capital-europe-3') },
}
/**
 * BO-83 for a journey's requests: « Centraliser maintenant » on the redemptions, then the run's
 * own button, to centralise, then to execute (the replay after #1023: once filled, the bubble
 * left the run for the menu's « Opérations »).
 */
const CENTRALISE_GO = `form.iv-run__go button[type="submit"] || a.iv-button--primary[href^="${REDEMPTIONS}/centraliser"]`
/** J5 from the adviser, the client's way to the request he prepared: its row, else her fund's line. */
const J5_CLIENT_PATH =
  'a[href$="/rachats/:redemption"] || a.iv-rowlink[href^="/portefeuille/"]:not([href*="/rachats/"])'
const SEEN_REDEMPTION = {
  ...investor(
    RUN_CLIENT,
    '/portefeuille/operations',
    '^(?:/|/portefeuille(?:/operations|/rachats/:redemption))$',
  ),
  examples: [SIGN_IN],
}
const J5: readonly JourneyStep[] = [
  {
    ...investor(
      RUN_CLIENT,
      '/portefeuille',
      '^(?:/|/portefeuille|/portefeuille/[^/]+(?:/rachat)?)$',
    ),
    file: 'received',
    // The fund's line, then its « Demander un rachat »: not the tab of the page shown (replay).
    // On INV-79, the button that asks the code, then the one that confirms with it: the form has
    // none that sends it, and the guide pointed « Portefeuille », off the page, round and round
    // (the review of 16 December 2026).
    points:
      'a[href$="/rachat"] || a.iv-rowlink[href^="/portefeuille/"]:not([href*="/rachats/"]) || .inv-rach-go .iv-button--primary',
    examples: [SIGN_IN, { page: '^/portefeuille/[^/]+/rachat$', fields: ALL_UNITS }],
  },
  backoffice(MIDDLE, REDEMPTIONS, `^(?:/|${REDEMPTIONS})$`),
  {
    ...backoffice(MIDDLE, REDEMPTIONS, RAN),
    file: 'executed',
    points: CENTRALISE_GO,
    examples: [CENTRALISE_REDEMPTIONS],
  },
  SEEN_REDEMPTION,
]
const J5_ADVISER: readonly JourneyStep[] = [
  {
    ...partner(
      ADVISER,
      '/clients/:holder/portefeuille',
      '^/clients/:holder(?:/portefeuille|/rachat)?$',
    ),
    file: 'prepared',
    text: 'adviser.step.1',
    // On the portfolio, the fund's « Préparer un rachat », not the tab « Synthèse » before it
    // (the replay of 8 December, after #1019).
    points: '.par-pos-redeem a[href*="/rachat"]',
    examples: [{ page: page('/clients/:holder/rachat'), fields: ALL_UNITS }],
  },
  {
    ...investor(
      RUN_CLIENT,
      '/portefeuille/rachats/:redemption',
      '^(?:/|/portefeuille(?:/[^/]+)?|/portefeuille/rachats/:redemption)$',
    ),
    file: 'received',
    text: 'adviser.step.2',
    // Signed in from the e-mail's link, she lands on her home page: the request is reached by
    // her portfolio, the fund's line, then the request's row (the replay after #1023). The run's
    // client holds one line, the fund of its request (`hold`, prepare.ts): its first is that one.
    points: J5_CLIENT_PATH,
    examples: [SIGN_IN],
  },
  {
    ...backoffice(MIDDLE, REDEMPTIONS, `^(?:/|${REDEMPTIONS}(?:/centraliser|/[^/]+)?)$`),
    file: 'executed',
    text: 'adviser.step.3',
    points: CENTRALISE_GO,
    examples: [CENTRALISE_REDEMPTIONS],
  },
  SEEN_REDEMPTION,
]

/**
 * J7, « Souscrire comme investisseur institutionnel » (S-C), played once for everyone between two
 * resets, in the order the screens allow (the replay of 15 December 2026): its start opens the
 * Montclar group's order for Corbélie Participations SAS on Scale-up IV, its file filled,
 * « Détention et contrôle » sent (`institutional-run.ts`). Hugues Montclar sends « Personnes »,
 * « Identité » and « Origine des fonds » (INV-61, INV-62, INV-64, INV-66); compliance validates
 * the graph (BO-42), which the tax form waits on; Hugues answers the form with the example, signs
 * it by code and sends the section (INV-65), then fills the commitment (INV-67); compliance
 * approves the file (BO-42, BO-41); Hugues signs, then Aurélie Montclar, the second signatory the
 * statutes ask, from the mailbox (INV-68); the middle office accepts the commitment (BO-22);
 * Hugues sees it among the group's commitments.
 */
const TUNNEL = '/engagement/:order'
/** J7's second signatory, from her home: the order's row in « Souscriptions », else the way there. */
const COSIGN_WAY = `a.iv-rowlink[href$="/:order/signatures"] || main a[href="/souscriptions"]`
/**
 * INV-61: a section still to send but the tax (step 3), its « Ouvrir la section » (its card
 * folded, the card), then on its page the bar's « Envoyer en revue ».
 */
const NOT_TAX = ':not(:has(a[href$="/fiscalite"]))'
const SEND_SECTIONS = [
  `.iv-foldcard[open]${NOT_TAX} .inv-ef-foot a.iv-button`,
  `.iv-foldcard${NOT_TAX}:has(.inv-ef-foot a) > summary`,
  'body:not(:has(.iv-foldcard)) .iv-journey__next:not([aria-disabled="true"])',
].join(' || ')
/**
 * INV-65, once the example answered (`J7_TAX_EXAMPLE`): « Confirmer » the status, « Envoyer à
 * Hugues Montclar pour signature », « Lire et signer », the code (INV-68's), then the bar's
 * « Envoyer en revue »; from the file, its « Ouvrir la section ».
 */
const TAX = `${TUNNEL}/dossier/fiscalite`
const TAX_SIGN = [
  '#et-confirm:not(:disabled)',
  'button[aria-describedby~="et-form-why"]:not(:disabled)',
  'a[href$="/dossier/fiscalite/signer"]',
  SIGN,
  `body:not(:has(.iv-foldcard)) .iv-journey__next:not([aria-disabled="true"])`,
  '.inv-ef-foot a.iv-button[href$="/fiscalite"]',
].join(' || ')
/**
 * INV-65's answers the example gives (step 3): a holding of the group, not a financial
 * institution, its income and assets from its holdings (a passive entity); Hugues Montclar signs.
 */
export const J7_TAX_EXAMPLE = {
  financialInstitution: 'no',
  investmentIncome: 'yes',
  investmentAssets: 'yes',
  signerId: seedId('person', 'montclar-hugues'),
} as const
const TAX_EXAMPLE: StepExample = {
  page: page(TAX),
  fields: {
    'et-financialInstitution': J7_TAX_EXAMPLE.financialInstitution,
    'et-investmentIncome': J7_TAX_EXAMPLE.investmentIncome,
    'et-investmentAssets': J7_TAX_EXAMPLE.investmentAssets,
    'et-signer': J7_TAX_EXAMPLE.signerId,
  },
}
/** INV-67: the amount confirmed, each document opened, each group of declarations accepted. */
const COMMIT = [
  '#inv-commitment-amount input[type="checkbox"]:not(:checked)',
  '.iv-list--toread .iv-docrow:not(:has(.iv-badge)) .iv-button',
  '.inv-decl--next input[type="checkbox"]:not(:disabled)',
].join(' || ')
/**
 * BO-42 « Détention et contrôle » of the entity, each point in the page's order: block 1's
 * proposals « Valider » and the links the team declared « Accepter », block 2's candidates « Confirmer », block 4's powers « Accepter », block
 * 3's gap « Clore le point » and its panel, block 5's class saved; then BO-41's tabs with work
 * left, its pieces and its decision (`REVIEW`).
 */
const ENTITY = '/conformite/entites/:file'
/**
 * A node of BO-42's drawing holding a link still to decide: its « Accepter » or « Valider » is in
 * the node's box, drawn once the node is chosen; the node shown, if undecided, has its form first.
 * The kit marks it `data-undecided` (`OwnershipGraph`), whatever its state draws: the class
 * `iv-node--proposed` missed a node with one link decided and one not, or a beneficial owner, and
 * the bubble went on to the owners before the graph was whole (the replays after #1282 and #1304).
 */
const UNDECIDED_NODE = 'button.iv-node[data-undecided]'
/**
 * BO-42's graph (step 2), what INV-65's persons wait on: block 1's proposals « Valider » and the
 * links the team declared « Accepter ». The beneficial owners and the powers are step 5's.
 */
const GRAPH = [
  'form:has(input[name="action"][value="validate_link"]) button[type="submit"]',
  'form:has(input[name="action"][value="accept_link"]) button[type="submit"]',
  UNDECIDED_NODE,
].join(' || ')
/**
 * BO-42's panel « Clore le point » (`?clore=`): the kit's foot button, which submits `bo42-close` by
 * script, without a `form` attribute. Its fields come first, by the example (`ENTITY_EXAMPLES`).
 */
const CLOSE_GAP = '.iv-sidepanel:has(#bo42-close) .iv-sidepanel__foot .iv-button--primary'
/**
 * Step 5, in the pages' order. BO-41's link to BO-42 while BO-41 says BO-42's work is open
 * (`data-registers`), never BO-42's own tab: on the panel's address (`?clore=`) the tab leads to
 * the page without it, closing the panel, and once BO-42 was done BO-41's link sent the visitor
 * back there (the replay after #1304).
 */
const ENTITY_REVIEW = [
  'body:has([data-registers="open"]) a[href$="/conformite/entites/:file"]:not(.iv-apptab)',
  'form:has(input[name="action"][value="validate_link"]) button[type="submit"]',
  'form:has(input[name="action"][value="accept_link"]) button[type="submit"]',
  UNDECIDED_NODE,
  'form:has(input[name="action"][value="confirm_beneficial_owner"]) button[type="submit"]',
  'form:has(input[name="action"][value="accept_power"]) button[type="submit"]',
  CLOSE_GAP,
  'a[href*="?clore="]',
  'form:has(input[name="value"][type="radio"]) button[type="submit"]',
  REVIEW,
].join(' || ')
/** BO-41 and BO-42's examples: the gap explained, the class retained, the file approved. */
const ENTITY_EXAMPLES: readonly StepExample[] = [
  {
    page: page(ENTITY),
    // The gap's fields by their panel's form: BO-42's other panels hold a `reason` too.
    fields: {
      '#bo42-close outcome': 'explained',
      '#bo42-close reason': 't:demo.example.j7.gap',
      value: 'retail',
    },
  },
  APPROVE,
]
/** BO-22: its line to look at seen, then « Accepter l'engagement ». */
const ACCEPT = `form:has(input[name="action"][value="confirm_commitment"]) button[type="submit"]:not(:disabled) || ${CHECK}`
/** BO-42 of Corbélie's file, which the seed holds once (J7's reading). */
/** Corbélie's record (BO-30): a detail page, which the display filter does not hide (N3). */
const J7_HOLDER = `/investisseurs/${seedId('holder', 'montclar-sas')}`
const J7_REVIEW = `/conformite/entites/${seedId('investor_file', 'montclar-sas')}`
const J7: readonly JourneyStep[] = [
  {
    ...investor(LP, `${TUNNEL}/dossier`, `^${TUNNEL}/dossier(?:/[a-z]+)?$`),
    file: 'sections_sent',
    points: SEND_SECTIONS,
  },
  {
    ...backoffice(COMPLIANCE, ENTITY, page(ENTITY)),
    file: 'graph_validated',
    points: GRAPH,
  },
  {
    ...investor(LP, TAX, `^${TUNNEL}/dossier(?:/fiscalite(?:/signer)?)?$`),
    file: 'submitted',
    points: TAX_SIGN,
    examples: [TAX_EXAMPLE],
  },
  {
    ...investor(LP, `${TUNNEL}/engagement`, page(`${TUNNEL}/engagement`)),
    file: 'committed',
    points: COMMIT,
  },
  {
    // BO-40, BO-41 and BO-42: `ENTITY` is a whole path, not a suffix of `/conformite` (the replay
    // after #1282 went back and forth between BO-41 and BO-42).
    ...backoffice(COMPLIANCE, '/conformite', `^(?:/conformite(?:/dossiers/:file)?|${ENTITY})$`),
    file: 'decided',
    points: ENTITY_REVIEW,
    examples: ENTITY_EXAMPLES,
  },
  {
    ...investor(LP, `${TUNNEL}/signatures`, page(`${TUNNEL}/signatures`)),
    file: 'first_signed',
    points: SIGN,
  },
  {
    // Signed in by her code, she lands on her home, whose card leaves out the entity's order: its
    // « Voir toutes », then the order's row, lead to her signature (the replay after #1304 found
    // no bubble there).
    ...investor(RUN_CLIENT, `${TUNNEL}/signatures`, `^(?:/|/souscriptions|${TUNNEL}/signatures)$`),
    file: 'cosigned',
    points: `${SIGN} || ${COSIGN_WAY}`,
    examples: [SIGN_IN],
  },
  {
    ...backoffice(MIDDLE, ORDER, page(ORDER)),
    file: 'accepted',
    points: ACCEPT,
  },
  investor(LP, '/engagements', page('/engagements')),
]

/**
 * J8, « Annoncer et payer une distribution », as the owner validated it on 7 December 2026, played
 * once for everyone between two resets: the middle office announces a distribution and confirms
 * its amount (BO-82), the client sees it on her home and calendar and opens it (INV-10, INV-27,
 * INV-25), her adviser in the firm's agenda (PAR-27), the middle office pays it (BO-82), the client
 * sees the amount received (INV-23). The example announces again QP 2020's distribution put off,
 * on a fund Camille Vasseur holds, at an amount per unit entered for the demo (the owner, 8
 * December 2026), with its notice, a sample marked « Exemple de démonstration ».
 */
const EVENTS = '/operations/echeances'
const IP_2020 = seedId('fund', 'qorval-patrimoine-2020')
const J8: readonly JourneyStep[] = [
  {
    ...backoffice(MIDDLE, `${EVENTS}/annoncer`, `^${EVENTS}(?:/[^/]+)?$`),
    file: 'confirmed',
    // The amount filled, the button that confirms it, in step 3 below the preview (outside its
    // form, `form=`); else the announcement to fill, before the link to it, not « Retour ».
    points: `.bo-ev__go button[type="submit"] || form[aria-labelledby="bo82c-montant"] || form[aria-labelledby="bo82a-titre"] || a[href="${EVENTS}/annoncer"]`,
    examples: [
      {
        page: page(`${EVENTS}/annoncer`),
        fields: { fund: IP_2020, due: ':in30' },
        piece: { kind: 'notice' },
      },
      // The notice again where the amount is confirmed, if it was not deposited on announcing.
      { page: page(`${EVENTS}/:event`), fields: { amount: '10' }, piece: { kind: 'notice' } },
    ],
  },
  investor(CLIENT, '/', page('/portefeuille/calendrier/:event')),
  partner(ADVISER, '/agenda', page('/agenda')),
  {
    ...backoffice(MIDDLE, `${EVENTS}/:event`, `^${EVENTS}(?:/:event)?$`),
    file: 'distributed',
    points: '#bo82-payer button[type="submit"]',
  },
  investor(CLIENT, '/portefeuille/operations', page('/portefeuille/operations')),
]

/**
 * J9, « Rémunérer un cabinet pour un trimestre », as the owner validated it on 7 December 2026,
 * played once for everyone between two resets: the middle office launches the quarter the seed
 * leaves to the demo, 2026's third (#438), and reads its preview (BO-84); Hélianthe's head reads
 * her statement (PAR-52, PAR-53), sends the yearly attestation and validates the invoice (PAR-62,
 * PAR-53); the second middle office approves and pays it, under the threshold of a second
 * approval (BO-84); the head sees it paid (PAR-52).
 */
const RETRO = '/partenaires/retrocessions'
/** PAR-62's signature (its step 3): « Signer et envoyer » once the code is typed, else the code. */
const ATTEST_SIGN =
  '.par-attest__actions .iv-button--primary:not([aria-disabled="true"]) || .iv-otp input'
const PAY = '/cabinet/remuneration'
const J9: readonly JourneyStep[] = [
  {
    ...backoffice(MIDDLE, `${RETRO}/lancer`, `^${RETRO}(?:/[^/]+)?$`),
    file: 'launched',
    points: `form.iv-run__go button[type="submit"] || form[action="${RETRO}/lancer"] || a[href="${RETRO}/lancer"]`,
    examples: [{ page: page(`${RETRO}/lancer`), fields: { trimestre: J9_QUARTER } }],
  },
  partner(HEAD, PAY, page(`${PAY}/:statement`)),
  {
    ...partner(
      HEAD,
      '/attestation/2026',
      `^/(?:attestation/2026|cabinet/remuneration(?:/:statement)?)$`,
    ),
    file: 'validated',
    // PAR-62: the households without a review shown alone, all chosen, their review recorded at
    // once; then the rail's « Continuer », the services, the code; on the statement, the button
    // that validates the invoice (the replay of 8 December, after #1019). Its third step, the
    // summary, has no form: « Signer et envoyer » once the code is typed, else the code, never the
    // rail's link back to a step done (the replay of 12 December, after the reset).
    // Sent, the attestation's page points nothing of its own: « Voir la rémunération », then the
    // quarter's statement, where its invoice is validated (the review of 16 December 2026: the
    // guide showed no bubble there).
    points: `.par-attest__bulk button[type="submit"] || [data-only] thead input[type="checkbox"] || .par-attest__only || main form button[type="submit"] || ${ATTEST_SIGN} || a.iv-listitem[href^="${PAY}/"] || a.iv-button[href="${PAY}"]`,
    // PAR-62's second step, « Services rendus »: the statement and the range offered.
    examples: [
      {
        page: page('/attestation/2026'),
        fields: { 'services-statement': true, 'services-range': true },
      },
    ],
  },
  {
    ...backoffice(SECOND, `${RETRO}/:statement`, `^${RETRO}(?:/:statement)?$`),
    file: 'settled',
    points: '#bo84-pay button[type="submit"] || main form .iv-button--primary',
  },
  partner(HEAD, `${PAY}/:statement`, page(`${PAY}/:statement`)),
]

/**
 * J8 and J9 once played (PRD 6.6 [D]): « Lire le parcours » walks the same pages on what the
 * group's run produced (its distribution, its statement), each step done on reaching its page as
 * an exploration's; nothing is left to do and nothing is written. Its own texts
 * (`demo.journey.<id>.read.step.<n>`).
 */
const reading = (steps: readonly JourneyStep[], at: readonly string[]): JourneyStep[] =>
  steps.map(({ file: _file, examples: _examples, points: _points, ...s }, i) => ({
    ...s,
    at: at[i] ?? s.at,
    text: `read.step.${i + 1}`,
  }))

/**
 * Each journey's steps, by entry. A journey starts at its first step only (`journeys.ts`); the
 * entries that started further on (J1 `client`, `middle`, `compliance`, `payment`; J2 `client`,
 * `compliance`; J4 `sales`, `adviser`; J5 `middle`; J10 `client`, `compliance`) keep their list
 * for the runs started before 8 December 2026, which go on where they are.
 */
const STEPS: Record<string, Record<string, readonly JourneyStep[]>> = {
  J1: { adviser: J1, client: J1, middle: J1, compliance: J1, payment: J1 },
  J2: { adviser: J2, client: J2, compliance: J2 },
  J3: { client: J3 },
  J4: { client: J4, sales: J4, adviser: J4 },
  J5: { client: J5, adviser: J5_ADVISER, middle: J5 },
  J7: {
    lp: J7,
    // Once played, its pages on what the group's run left (`MONTCLAR`'s order, the seed's ids).
    [READ]: [
      { ...investor(LP, '/engagements', page('/engagements')), text: 'read.step.1' },
      {
        ...backoffice(COMPLIANCE, J7_REVIEW, page(J7_REVIEW)),
        text: 'read.step.2',
      },
      { ...backoffice(MIDDLE, J7_HOLDER, page(J7_HOLDER)), text: 'read.step.3' },
    ],
  },
  J8: {
    middle: J8,
    [READ]: reading(J8, [`${EVENTS}/:event`, '/portefeuille/calendrier/:event']),
  },
  J9: {
    middle: J9,
    [READ]: reading(J9, [`${RETRO}/:statement`, `${PAY}/:statement`, `${PAY}/:statement`]),
  },
  J6: { client: J6 },
  J10: { adviser: J10, client: J10, compliance: J10 },
  X1: {
    client: [
      investor(CLIENT, '/', page('/')),
      investor(CLIENT, '/', page('/portefeuille')),
      investor(
        CLIENT,
        '/portefeuille',
        one('/portefeuille', ['transparence', 'calendrier', 'operations']),
      ),
      investor(CLIENT, '/portefeuille', page('/portefeuille/transparence')),
      // On « Mes documents », the funds' tab: the reports are there (`points`).
      {
        ...investor(CLIENT, '/documents?onglet=fonds', one('/documents')),
        points: '.iv-apptab[id$="-tab-funds"]',
      },
      investor(CLIENT, '/portefeuille', page('/portefeuille/calendrier')),
    ],
  },
  X2: {
    client: claire('investor', CLIENT, '/assistante'),
    adviser: claire('partner', ADVISER, '/assistante'),
    backoffice: claire('backoffice', COMPLIANCE, '/copilote'),
  },
  X3: {
    lp: [
      investor(LP, '/groupe', page('/groupe')),
      investor(LP, '/', page('/engagements')),
      // An entity with no call nor distribution (« Voir cette entité » from the group, the replay
      // after #1323): the calendar's tab, then one of its events.
      {
        ...investor(LP, '/engagements', '^/engagements/calendrier/[^/]+$'),
        points: 'a[href^="/engagements/calendrier/"] || a[href="/engagements/calendrier"]',
      },
      investor(LP, '/', page('/equipe')),
    ],
  },
  X4: {
    adviser: [
      partner(ADVISER, '/', page('/')),
      partner(ADVISER, '/', page('/clients')),
      partner(ADVISER, '/clients', CLIENT_PAGE),
      partner(ADVISER, '/', page('/agenda')),
      partner(ADVISER, '/', page('/fonds')),
    ],
  },
  X5: {
    head: [
      partner(HEAD, '/cabinet', page('/cabinet/remuneration')),
      partner(HEAD, '/cabinet/remuneration', one('/cabinet/remuneration')),
      partner(HEAD, '/cabinet/remuneration', page('/cabinet/remuneration')),
    ],
  },
  X6: { middle: glance(MIDDLE), sales: glance(SALES) },
  X7: {
    compliance: [
      partner(OTHER_ADVISER, '/', page('/clients')),
      backoffice(ADMIN, '/', page('/')),
      backoffice(ADMIN, '/administration', page('/administration/journal-d-audit')),
      backoffice(ADMIN, '/administration', page('/administration/journal-des-e-mails')),
    ],
  },
  X8: {
    compliance: [
      backoffice(COMPLIANCE, '/conformite', page('/conformite/revues')),
      backoffice(COMPLIANCE, '/conformite/revues', page('/conformite/revues')),
      backoffice(COMPLIANCE, '/investisseurs', holderPage('client-lescure')),
      backoffice(
        COMPLIANCE,
        holderPath('client-delorme'),
        `^(?:${holderPath('client-delorme')}|${reviewPath('client-delorme')})$`,
      ),
      // The entity's restriction, its motive in the panel « Lever la restriction » (BO-45): an
      // entity's row of the investors' list opens no page.
      {
        ...backoffice(COMPLIANCE, '/conformite/revues', page('/conformite/revues')),
        clicks: `.iv-button[href*="lever=${seedId('investor_file', 'company-santerre-participations')}"]`,
      },
      backoffice(
        COMPLIANCE,
        '/conformite',
        '^/(?:conformite/criblage|administration/parametres/conformite)$',
      ),
    ],
  },
}

/** A journey's steps from one of its entries, or none (a journey G3 has not written yet). */
export function stepsOf(journey: string, entry: string): readonly JourneyStep[] {
  // Own keys only: `constructor` or `__proto__` is no entry.
  const entries = Object.hasOwn(STEPS, journey) ? STEPS[journey] : undefined
  return entries && Object.hasOwn(entries, entry) ? (entries[entry] ?? []) : []
}

/** The journeys whose steps are written, with each entry's. */
export const WRITTEN: ReadonlySet<string> = new Set(Object.keys(STEPS))
