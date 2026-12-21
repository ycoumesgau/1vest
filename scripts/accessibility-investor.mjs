/**
 * The investor screens' reads for the accessibility test's stand-in for `core`
 * (`accessibility-core.mjs`, issue #137): one holder with one position, an order in its journey
 * (prepared by the adviser, one document read and one still to read), an approved order with its
 * transfer expected and a request whose piece was refused, one fund with its share class and
 * documents, each document a one-page PDF the stand-in serves. Invented names and figures the
 * seed does not use; visibly fictitious IBANs (check digits 00, AGENTS.md rule 9). Each route
 * with an `[id]` is reached with these objects (`investorPath`).
 */

import { COMPANY_DUE, COMPANY_SIGN, companyReads } from './accessibility-investor-company.mjs'

export const INVESTOR_IDS = {
  holder: 'audit-holder-morvan',
  journey: 'audit-order-journey',
  order: 'audit-order-approved',
  request: 'audit-request-1',
  /** A request on her file (BO-24, #934): its answer page, `/profil/dossier/demandes/{id}`. */
  fileRequest: 'audit-file-request',
  requirement: 'audit-requirement-1',
  position: 'audit-position-1',
  /** INV-25: a distribution to receive on the audit's fund (`GET calendar/{id}`). */
  event: 'audit-event-1',
  /** INV-25 for an LP team, under Engagements: a capital call to pay, two transfers. */
  call: 'audit-event-call',
  fund: 'audit-fund-1',
  shareClass: 'audit-class-a',
  document: 'audit-document-rules',
  kid: 'audit-document-kid',
  piece: 'audit-document-statement',
  cancelled: 'audit-order-cancelled',
  refused: 'audit-order-refused',
  /** A direct order of a client whose file is still to make: the direct rail (INV-40 to INV-48). */
  direct: 'audit-order-direct',
  newHolder: 'audit-holder-new',
  /**
   * The same client's holder of the direct order, its pieces filed: the fields they open, and
   * D1 v214's boxes (a second nationality, an account outside the EU), are audited on the direct
   * rail; the file on its own keeps the steps before a piece (D1 v201 `…NonLue`).
   */
  directHolder: 'audit-holder-direct',
  /**
   * D1 v215 `DossierEnvoyeHorsLigne`: a direct order `core` holds with the team (a United States
   * person), its holder's file sent after the order was made.
   */
  held: 'audit-order-held',
  heldHolder: 'audit-holder-held',
  /** INV-106 (D1 v228 `MiseAJour`): an approved client whose update is open, a move abroad declared. */
  updateHolder: 'audit-holder-update',
  /** D1 v217 `SouscriptionConseilleeBloquee`: an advised order `core` holds (her account outside the EEA). */
  heldAdvised: 'audit-order-held-advised',
  /** INV-03: an adviser's invitation still open (a token as `core` issues one). */
  invitation: 'auditinvitationtoken0000000000000000000000',
  /** MOB-06: a capture link still open (32 bytes in base64url, as `core` issues one). */
  capture: 'auditcapturetoken00000000000000000000000000',
  /** INV-26 (#439 step 2): a redemption request she confirmed, waiting for its centralisation. */
  redemption: 'audit-redemption-1',
  /** INV-60 (#573 step 3a): an institutional order whose entity the reader is to choose. */
  institutional: 'audit-order-institutional',
  /** INV-67 (D1 v248 `Engagement`): an institutional order at phase 3, its file in review. */
  commitment: 'audit-order-commitment',
  /** INV-68 (D1 v269 `SignaturesEntite`): an institutional order at phase 4, the reader to sign. */
  signatures: 'audit-order-signatures',
  /** INV-28 (D1 v269 `Consultation`): a consultation open, one entity to vote, one signed by others. */
  consultation: 'audit-consultation-1',
}
const I = INVESTOR_IDS
/** The steps of the direct rail that only a file still to make reaches. */
const FILE_STEPS = [
  'avant-de-commencer',
  'identite',
  'coordonnees',
  'situation',
  'residence-fiscale',
  'banque',
  'test',
  'recapitulatif',
]
const AT = '2026-11-20T09:30:00.000Z'

/**
 * Whether an audited address is a client's whose file is still to make (`FILE_TOKEN`): the file
 * on its own (D1 v201), and the direct order's steps, whose holder is that session's.
 */
export const filingPath = (path) =>
  path.startsWith('/dossier/') ||
  path.startsWith(`/souscrire/${I.direct}/`) ||
  path.startsWith(`/souscrire/${I.held}/`)

/** Whether an audited address is INV-106's, drawn for a client whose update is open (`UPDATE_TOKEN`). */
export const updatePath = (path) => path === '/profil/dossier/mise-a-jour'

/**
 * Whether an audited address is a retail investor's calendar (`UPDATE_TOKEN`, one holder and no
 * group): the default session is an LP team's, whose calendar is under Engagements (PRD 9.3), and
 * its Portefeuille's calendar would only send it there.
 */
export const retailPath = (path) => path.startsWith('/portefeuille/calendrier')

/** The address an investor route is audited at: its `[id]` and `[requestId]` filled in. */
export function investorPath(route) {
  // INV-03 is reached by the e-mail's link, its token in the query.
  if (route === '/invitation') return `/invitation?token=${I.invitation}`
  // MOB-06's phone page is reached by the QR code's address, the token in the path.
  if (route === '/capture/[token]') return `/capture/${I.capture}`
  // INV-60 and the page after an LP's answer: the institutional order still at phase 1.
  if (route === '/engagement/[id]/entite') return `/engagement/${I.institutional}/entite`
  // INV-61: the same order's entity file, a piece refused, two to provide, others reviewed.
  if (route === '/engagement/[id]/dossier') return `/engagement/${I.commitment}/dossier`
  // INV-62: the same file's identity section, an answer still owed, the form audited.
  if (route === '/engagement/[id]/dossier/identite')
    return `/engagement/${I.commitment}/dossier/identite`
  // INV-64: the same file's people, a card owing its piece.
  if (route === '/engagement/[id]/dossier/personnes')
    return `/engagement/${I.commitment}/dossier/personnes`
  // INV-63: the same file's ownership graph, a link read still to validate.
  if (route === '/engagement/[id]/dossier/detention')
    return `/engagement/${I.commitment}/dossier/detention`
  // INV-66: the same file's source of funds, an answer and the payment's reason owed.
  if (route === '/engagement/[id]/dossier/origine')
    return `/engagement/${I.commitment}/dossier/origine`
  // INV-65: the same file's tax section, a person's number still owed.
  if (route === '/engagement/[id]/dossier/fiscalite')
    return `/engagement/${I.commitment}/dossier/fiscalite`
  // INV-65's form signed by the legal representative: the order whose form waits for her.
  if (route === '/engagement/[id]/dossier/fiscalite/signer')
    return `/engagement/${I.signatures}/dossier/fiscalite/signer`
  // INV-65's form outside any order, signed by its legal representative, who is not of the group
  // (#1176): her entity's file read by herself.
  if (route === '/entites/[holderId]/dossier/fiscalite/signer')
    return '/entites/audit-entity-sign/dossier/fiscalite/signer'
  // INV-61 to INV-66 outside any order (#1176): the group's validated entity, its own file.
  if (route.startsWith('/entites/[holderId]/dossier'))
    return route.replace('[holderId]', 'audit-entity-b')
  // INV-67: the order whose commitment is filled while its entity's file is reviewed.
  if (route === '/engagement/[id]/engagement') return `/engagement/${I.commitment}/engagement`
  // INV-68: the order whose signatures are open, one given, the reader's left to give.
  if (route === '/engagement/[id]/signatures') return `/engagement/${I.signatures}/signatures`
  if (route === '/invitation/reponse')
    return `/invitation/reponse?choix=take&souscription=${I.institutional}`
  // INV-21 of one entity's line in one fund (D1 v257 `PositionInstit`): the stand-in group's.
  if (route === '/engagements/[entite]/[fonds]') return `/engagements/audit-entity-b/${I.fund}`
  // INV-71: the update of the stand-in group's entity, its file approved and its review past.
  if (route === '/entites/[holderId]/mise-a-jour') return '/entites/audit-entity-a/mise-a-jour'
  // INV-28: the stand-in group's open consultation, the reader to vote for one entity.
  if (route === '/engagements/assemblees/[id]') return `/engagements/assemblees/${I.consultation}`
  // A company's file to confirm (D1 (suite) v64 2 a to 2 e); another's, to sign (3 a).
  if (route === '/profil/societes/[holderId]') return `/profil/societes/${COMPANY_DUE}`
  if (route === '/profil/societes/[holderId]/signer') return `/profil/societes/${COMPANY_SIGN}/signer`
  // The answer page of a request on her file (D1 suite v11 `DossierDemande`, #934).
  if (route === '/profil/dossier/demandes/[id]') return `/profil/dossier/demandes/${I.fileRequest}`
  const step = route.split('/').at(-1)
  const order =
    route === '/souscrire/[id]/dossier-envoye'
      ? I.held
      : route === '/souscrire/[id]/avec-votre-conseiller'
        ? I.heldAdvised
        : route.startsWith('/souscrire/[id]/') && FILE_STEPS.includes(step)
      ? I.direct
      : route.startsWith('/souscrire/')
        ? I.journey
        : I.order
  const id = route.startsWith('/portefeuille/calendrier/')
    ? I.event
    : route.startsWith('/engagements/calendrier/')
    ? I.call
    : route.startsWith('/portefeuille/rachats/')
    ? I.redemption
    : route.startsWith('/portefeuille/')
    ? I.position
    : route.startsWith('/documents/')
      ? I.document
      : route.startsWith('/souscrire/fonds/')
        ? I.fund
        : order
  // The confirmation follows a signature: the signed order's.
  const filled = route === '/souscrire/[id]/confirmation' ? route.replace('[id]', I.order) : route
  // INV-51's branch, with a situation chosen: its box and its request are audited too.
  const query = route.endsWith('/autre-situation') ? '?cas=joint' : ''
  return `${filled.replace('[id]', id).replace('[requestId]', I.request)}${query}`
}

const nav = (value, date) => ({ value, date })
/** A line of INV-23 as `core` gives it, before what each line says of itself. */
const OPERATION = {
  type: 'subscription',
  fund: { id: I.fund, name: 'Fonds Horizon Audit' },
  positionId: I.position,
  entity: null,
  subscriptionId: null,
  requestId: null,
  status: null,
  unitsScaled: null,
  heldScaled: null,
  unitDecimals: 3,
  navValue: null,
  amount: null,
  currency: 'EUR',
  cumulative: null,
  example: false,
  navKind: null,
}
const FUND = {
  id: I.fund,
  code: 'audit-fund',
  name: 'Fonds Horizon Audit',
  shortName: 'FHA',
  legalForm: 'FCPR',
  status: 'open',
  fundType: 'evergreen',
  strategy: null,
  isEltif: false,
  riskIndicator: 6,
  lockUp: null,
  horizonYears: 8,
  withdrawalPeriodDays: null,
  dealingCalendar: { valuationFrequency: 'Hebdomadaire' },
  openForSubscription: true,
  simulated: true,
  reservedClasses: 2,
  reservedClassCodes: ['C', 'I'],
  managementCompany: { id: 'audit-manager', legalName: 'Société de gestion Audit' },
  // INV-31's fields (#238): the page's lead and strategy, liquidity, examples and sectors.
  texts: {
    lead: { fr: 'Un fonds d’audit ouvert en continu.', en: 'An audit fund open at all times.' },
    strategy: { fr: 'Stratégie du fonds d’audit.', en: 'The audit fund’s strategy.' },
  },
  sfdrArticle: 8,
  liquidity: { redemption: 'monthly' },
  dealing: {
    cutOff: '2026-11-26T11:00:00.000Z',
    dealingDate: '2026-11-26T11:00:00.000Z',
    rule: { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' },
  },
  holdings: {
    asOf: '2026-06-30',
    documentId: null,
    items: [
      {
        name: 'Société Audit',
        sector: { fr: 'Industrie', en: 'Industrials' },
        country: { fr: 'France', en: 'France' },
        activity: { fr: 'Une activité d’audit', en: 'An audit business' },
      },
    ],
  },
  sectors: {
    asOf: '2026-06-30',
    documentId: null,
    items: [
      { label: { fr: 'Industrie', en: 'Industrials' }, weightBp: 6000 },
      { label: { fr: 'Finance', en: 'Financials' }, weightBp: 4000 },
    ],
  },
  shareClasses: [
    {
      id: I.shareClass,
      code: 'A',
      isin: 'FR0000000AUD',
      currency: 'EUR',
      minimumAmount: 1_000_000,
      entryFeeCapBp: 300,
      entryFeeDirectBp: 300,
      ongoingCostsBp: 250,
      unitDecimals: 3,
      nav: nav('104.200000', '2026-11-13'),
      navHistory: [nav('100.000000', '2025-11-14'), nav('104.200000', '2026-11-13')],
      fees: [
        { kind: 'entry', rateBp: 300, basis: 'amount_subscribed' },
        { kind: 'management', rateBp: 250, basis: 'net_assets', perYear: true },
      ],
    },
  ],
  documents: [
    {
      id: I.document,
      class: 'generic',
      category: 'regulation',
      title: 'Règlement',
      mimeType: 'application/pdf',
      sizeBytes: 1_200_000,
      publishedAt: '2026-10-20',
      shareClassId: null,
      subscriptionId: null,
      source: 'audit',
    },
    {
      id: I.kid,
      class: 'generic',
      category: 'kid',
      title: 'DIC',
      mimeType: 'application/pdf',
      sizeBytes: 240_000,
      publishedAt: '2026-02-01',
      shareClassId: I.shareClass,
      subscriptionId: null,
      source: 'audit',
    },
  ],
}

const order = (id, status, signedAt) => ({
  id,
  reference:
    { [I.order]: 'SOUS-2026-90001', [I.cancelled]: 'SOUS-2026-90003', [I.refused]: 'SOUS-2026-90004' }[id] ??
    'SOUS-2026-90002',
  holderId: I.holder,
  fundId: I.fund,
  shareClassId: I.shareClass,
  channel: 'advised',
  amount: 2_000_000,
  currency: 'EUR',
  entryFeeBp: 300,
  holdingForm: 'pure_registered',
  kidOpenedVersion: '2026-02',
  kidOpenedAt: AT,
  status,
  ownerRole: 'investor',
  initiatorUserId: 'audit-adviser',
  adviserUserId: 'audit-adviser',
  declarationsAccepted: null,
  answers: {},
  signedAt,
  withdrawalEndsAt: null,
  rejectionReasonShared: null,
  statusChangedAt: AT,
  createdAt: AT,
  updatedAt: AT,
  statusKey: null,
  // The actions core opens: an advised order waiting for the signature can also go back to the
  // adviser (INV-52 « Demander une modification ») or be cancelled (INV-34).
  actions: status === 'awaiting_signature' ? ['sign', 'ask_change', 'cancel'] : [],
  payment: null,
  fund: { id: I.fund, name: FUND.name },
  shareClass: { id: I.shareClass, code: 'A' },
  adviser: { id: 'audit-adviser', name: 'Bastien Lerouge' },
  firm: { id: 'audit-firm', name: 'Cabinet Audit Patrimoine' },
  paymentMethod: {
    method: 'transfer',
    directDebitOffered: true,
    threshold: 5_000_000,
    mandate: null,
    mandateToSign: false,
  },
  funds: null,
})

const PAYMENT = {
  id: 'audit-payment-1',
  status: 'expected',
  method: 'transfer',
  direction: 'incoming',
  reference: 'SOUS-2026-90001',
  expectedAmount: 2_060_000,
  receivedAmount: null,
  currency: 'EUR',
  // `dedicatedIbanOf('SOUS-2026-90001')` (core): check digits 00, which no IBAN can have.
  dedicatedIban: 'FR00 0000 0000 0000 0269 0001 000',
  payerName: null,
  mandate: null,
  plannedOn: null,
  clearsOn: null,
  receivedAt: null,
  matchedAt: null,
  createdAt: AT,
}

const REQUIREMENT = {
  id: I.requirement,
  investorFileId: null,
  subscriptionId: I.order,
  kind: 'wealth_origin_evidence',
  addresseeRole: 'investor',
  status: 'rejected',
  rejectionReason: 'Le relevé joint ne montre pas l’origine des fonds.',
  expiresOn: null,
  documentId: I.piece,
  createdAt: AT,
  updatedAt: AT,
}

const REQUEST = {
  id: I.request,
  subscriptionId: I.order,
  requirementId: I.requirement,
  investorFileId: null,
  templateKey: null,
  subject: 'Justificatif de l’origine des fonds',
  addresseeUserId: null,
  addresseeRole: 'investor',
  dueOn: '2026-12-04',
  status: 'open',
  answeredAt: null,
  createdAt: AT,
}

/** The piece the client sent for the request, refused: the request asks for another. */
const PIECE = {
  id: I.piece,
  class: 'personal',
  category: 'proof',
  title: 'Relevé de compte',
  mimeType: 'application/pdf',
  sizeBytes: 310_000,
  publishedAt: '2026-11-18',
  shareClassId: null,
  subscriptionId: I.order,
  source: 'investor',
}

/** The order's history: the adviser prepared it; the approved one was signed, then approved. */
const line = (id, action, before, after, actor = 'audit-adviser', name = 'Bastien Lerouge') => ({
  id,
  action,
  actorUserId: actor,
  actorName: name,
  onBehalfOfHolderId: null,
  source: actor === 'audit-adviser' ? 'partner' : 'investor',
  before: before && { status: before },
  after: after && { status: after },
  reason: null,
  occurredAt: AT,
})
const timeline = (id) => [
  line(`${id}-created`, 'subscription.created', null, 'awaiting_investor'),
  line(`${id}-ready`, 'subscription.filled', 'awaiting_investor', 'awaiting_signature', 'audit-client', 'Élise Morvan'),
  ...(id === I.order
    ? [
        line(`${id}-signed`, 'subscription.signed', 'awaiting_signature', 'under_review', 'audit-client', 'Élise Morvan'),
        line(`${id}-approved`, 'subscription.approved', 'under_review', 'approved', 'audit-staff', 'Service investisseurs'),
      ]
    : []),
]

/** The orders that ended without units (INV-33 « Terminées »): the client cancelled one before
 * signing, our team refused the other and refunded it. As core keeps them, the shared reason on
 * the order. The signed-in client is the stand-in's `user-lp2-admin`. */
const ended = {
  [I.cancelled]: {
    ...order(I.cancelled, 'cancelled', null),
    rejectionReasonShared: 'Je préfère attendre le printemps avant d’investir.',
  },
  [I.refused]: {
    ...order(I.refused, 'rejected', AT),
    rejectionReasonShared: 'votre justificatif d’origine des fonds n’a pas été reçu.',
  },
}
const endedTimeline = {
  [I.cancelled]: [
    ...timeline(I.cancelled),
    line(`${I.cancelled}-cancelled`, 'subscription.cancelled', 'awaiting_signature', 'cancelled', 'user-lp2-admin', 'Hugo Castagné'),
  ],
  // core writes the shared reason on the refusal's line (`reject`).
  [I.refused]: [
    ...timeline(I.refused),
    line(`${I.refused}-signed`, 'subscription.signed', 'awaiting_signature', 'under_review', 'audit-client', 'Élise Morvan'),
    {
      ...line(`${I.refused}-rejected`, 'subscription.rejected', 'under_review', 'rejected', 'audit-staff', 'Service investisseurs'),
      reason: 'votre justificatif d’origine des fonds n’a pas été reçu.',
    },
  ],
}
const endedPayments = {
  [I.cancelled]: [],
  [I.refused]: [
    {
      id: 'audit-payment-refunded',
      status: 'refunded',
      method: 'transfer',
      direction: 'incoming',
      reference: 'SOUS-2026-90004',
      expectedAmount: 2_060_000,
      receivedAmount: 2_060_000,
      currency: 'EUR',
      dedicatedIban: null,
      mandate: null,
      plannedOn: null,
      clearsOn: null,
      receivedAt: AT,
      matchedAt: null,
    },
  ],
}

/** One sheet of PDF: what the viewer counts to draw its pages. */
export const AUDIT_PDF = [
  '%PDF-1.4',
  '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
  '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
  '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >> endobj',
  'trailer << /Root 1 0 R >>',
  '%%EOF',
].join('\n')
/**
 * The documents whose file the stand-in serves, as storage serves a signed address; the direct
 * file's pieces too, which the file's piece preview reads beside the fields to confirm.
 */
export const DOCUMENTS = [
  I.document,
  I.kid,
  I.piece,
  'audit-piece-id',
  'audit-piece-id-back',
  'audit-piece-proof',
  'audit-piece-rib',
]

const block = (kind, data) => ({
  id: `audit-block-${kind}`,
  kind,
  version: 1,
  data,
  validUntil: null,
  status: 'validated',
  source: 'investor',
  enteredBy: null,
  confirmedByHolderAt: AT,
  validatedAt: AT,
  createdAt: AT,
})

/** A block typed by the client after its piece, not confirmed yet (`core`'s draft). */
const typed = (kind, data) => ({
  ...block(kind, data),
  id: `audit-block-direct-${kind}`,
  status: 'draft',
  source: 'holder',
  confirmedByHolderAt: null,
  validatedAt: null,
})
/** The pieces of the direct order's file, as `core` lists a holder's documents. */
const FILED = {
  id: 'audit-piece-id',
  back: 'audit-piece-id-back',
  proof: 'audit-piece-proof',
  rib: 'audit-piece-rib',
}
const filed = (id, category, title) => ({
  id,
  class: 'personal',
  category,
  title,
  mimeType: 'application/pdf',
  sizeBytes: 210_000,
  publishedAt: '2026-11-20',
  shareClassId: null,
  subscriptionId: null,
  source: 'investor',
  uploadedBySide: 'investor',
})

const FIGURES = {
  invested: 1_000_000,
  entryFees: 30_000,
  paidIn: 1_030_000,
  distributed: 0,
  redeemed: 0,
  value: 1_042_000,
  gain: 12_000,
  multiple: 1.01,
  dpi: 0,
  rvpi: 1.01,
  yearlyReturnBp: 115,
}

/** A line of INV-27 as `core`'s `GET calendar` gives it: a distribution to receive by default. */
const calendarLine = (over) => ({
  key: 'audit-line',
  kind: 'distribution',
  date: '2026-12-23',
  status: 'to_receive',
  subjectId: 'audit-event-other',
  holder: { id: I.holder, name: 'Élise Morvan' },
  fund: { id: I.fund, name: FUND.name, shortName: 'FHA' },
  amount: 500_000,
  currency: 'EUR',
  perUnit: '50.000000',
  commitmentShareBp: null,
  units: null,
  tranche: null,
  first: false,
  example: true,
  reason: null,
  ...over,
})

/**
 * INV-70, INV-24 and INV-10's « Portefeuille du groupe » (#573, step 2b): the audit's LP team
 * (`group-quercine`) as `GET client-groups/{id}` gives it, two invented entities, one with figures
 * at a simulated NAV and one with a commitment to sign. Invented names and figures the seed does
 * not use.
 */
const NO_SIGNATURE = {
  needed: 2,
  done: 0,
  yoursAt: null,
  youLeft: false,
  left: [],
  lastAt: null,
  lastBy: null,
}

const GROUP_FIGURES = {
  committed: 200_000_000,
  called: 80_000_000,
  uncalled: 120_000_000,
  paidIn: 80_000_000,
  distributed: 1_600_000,
  value: 84_000_000,
  unvalued: [],
  dpi: 0.02,
  rvpi: 1.05,
  tvpi: 1.07,
  yearlyReturnBp: 812,
}
// A line whose fund has communicated no value yet (D1 v257 `GroupeSansValeur`): « Non
// communiquée », its ratios « — » read « pas encore calculé ».
const UNVALUED_FIGURES = {
  committed: 100_000_000,
  called: 20_000_000,
  uncalled: 80_000_000,
  paidIn: 20_000_000,
  distributed: 0,
  value: null,
  unvalued: [{ id: 'audit-fund-unvalued', name: 'Fonds Audit Sans Valeur' }],
  dpi: 0,
  rvpi: null,
  tvpi: null,
  yearlyReturnBp: null,
}
const GROUP = {
  group: { id: 'group-quercine', name: 'Groupe Audit' },
  reader: { groupRole: 'team_admin' },
  figuresAt: { from: '2026-09-30', to: '2026-09-30' },
  today: '2026-12-16',
  entities: [
    {
      holderId: 'audit-entity-a',
      name: 'Audit Holding SAS',
      legalForm: 'SAS',
      registration: { number: '900000999', siren: true },
      city: 'Nantes',
      // Its review past (INV-71 « Revue à faire »): the update the team opened.
      file: {
        status: 'update_due',
        approvedAt: '2025-06-12T09:00:00.000Z',
        nextReviewAt: '2026-06-12T09:00:00.000Z',
      },
      committed: 0,
      pending: [
        // One commitment in each state (D1 v257 `GroupeEngagementEtats`, #644), and D1 v258
        // `GroupeEngagementCas`'s: no signature given yet, an amount not yet set.
        {
          subscriptionId: 'audit-order-group',
          fund: { id: I.fund, name: FUND.name },
          amount: 300_000_000,
          currency: 'EUR',
          state: 'to_sign',
          missing: null,
          signatures: {
            needed: 2,
            done: 1,
            yoursAt: AT,
            youLeft: false,
            left: ['Odile Audit'],
            lastAt: AT,
            lastBy: { name: 'Audit Signataire', you: true },
          },
        },
        {
          subscriptionId: 'audit-order-group-open',
          fund: { id: I.fund, name: FUND.name },
          amount: 300_000_000,
          currency: 'EUR',
          state: 'to_sign',
          missing: null,
          signatures: {
            needed: 2,
            done: 0,
            yoursAt: null,
            youLeft: true,
            left: ['Odile Audit'],
            lastAt: null,
            lastBy: null,
          },
        },
        {
          subscriptionId: 'audit-order-group-incomplete',
          fund: { id: I.fund, name: FUND.name },
          amount: 100_000_000,
          currency: 'EUR',
          state: 'to_complete',
          missing: { documents: 2, declarations: 1, shareClass: false, amount: false },
          signatures: NO_SIGNATURE,
        },
        {
          subscriptionId: 'audit-order-group-unset',
          fund: { id: I.fund, name: FUND.name },
          amount: null,
          currency: 'EUR',
          state: 'to_complete',
          missing: { documents: 1, declarations: 0, shareClass: false, amount: true },
          signatures: NO_SIGNATURE,
        },
        {
          subscriptionId: 'audit-order-group-signed',
          fund: { id: I.fund, name: FUND.name },
          amount: 100_000_000,
          currency: 'EUR',
          state: 'to_accept',
          missing: null,
          signatures: {
            needed: 2,
            done: 2,
            yoursAt: AT,
            youLeft: false,
            left: [],
            lastAt: AT,
            lastBy: { name: 'Odile Audit', you: false },
          },
        },
      ],
      value: 0,
      unitsHeld: false,
      people: 3,
    },
    {
      holderId: 'audit-entity-b',
      name: 'SC Audit Patrimoine',
      legalForm: 'Société civile',
      registration: { number: '900000998', siren: true },
      city: 'Nantes',
      file: { status: 'approved', approvedAt: AT, nextReviewAt: '2029-11-20' },
      committed: 200_000_000,
      // One signature engages it, given: its fund's row under its figures (D1 v258).
      pending: [
        {
          subscriptionId: 'audit-order-group-one',
          fund: { id: I.fund, name: FUND.name },
          amount: 50_000_000,
          currency: 'EUR',
          state: 'to_accept',
          missing: null,
          signatures: {
            needed: 1,
            done: 1,
            yoursAt: AT,
            youLeft: false,
            left: [],
            lastAt: AT,
            lastBy: { name: 'Audit Signataire', you: true },
          },
        },
      ],
      value: 84_000_000,
      unitsHeld: true,
      people: 2,
    },
  ],
  lines: [
    {
      holderId: 'audit-entity-b',
      fund: { id: I.fund, name: FUND.name, shortName: FUND.shortName },
      figuresAt: '2026-09-30',
      simulated: true,
      ...GROUP_FIGURES,
    },
    {
      holderId: 'audit-entity-b',
      fund: { id: 'audit-fund-unvalued', name: 'Fonds Audit Sans Valeur', shortName: null },
      figuresAt: null,
      simulated: false,
      ...UNVALUED_FIGURES,
    },
  ],
  byEntity: [
    {
      holderId: 'audit-entity-b',
      ...GROUP_FIGURES,
      committed: 300_000_000,
      called: 100_000_000,
      uncalled: 200_000_000,
      paidIn: 100_000_000,
      unvalued: UNVALUED_FIGURES.unvalued,
      rvpi: null,
      tvpi: null,
      yearlyReturnBp: null,
    },
  ],
  total: {
    ...GROUP_FIGURES,
    committed: 300_000_000,
    called: 100_000_000,
    uncalled: 200_000_000,
    paidIn: 100_000_000,
    unvalued: UNVALUED_FIGURES.unvalued,
    rvpi: null,
    tvpi: null,
    yearlyReturnBp: null,
  },
  simulated: true,
  contact: {
    name: 'Bérénice Audit',
    role: 'investor_relations',
    email: 'b.audit@exemple.fr',
    phone: '01 00 00 00 99',
  },
}

/**
 * INV-60's tunnel and entities (#573 step 3a), as `GET subscriptions/{id}/tunnel` and `/vehicle`
 * give them: the stand-in group's two invented entities, one known by the register only (its file
 * to constitute, its kind proposed), the other's file approved.
 */
const TUNNEL = {
  subscriptionId: I.institutional,
  reference: 'S-AUDIT-INSTIT',
  status: 'invited',
  fund: { id: I.fund, name: 'Fonds Horizon Audit' },
  entity: null,
  phases: [
    { key: 'vehicle', state: 'current', lockedBy: null },
    { key: 'entity_file', state: 'locked', lockedBy: 'vehicle' },
    { key: 'commitment', state: 'locked', lockedBy: 'vehicle' },
    { key: 'signatures', state: 'locked', lockedBy: 'file_approval' },
    { key: 'acceptance', state: 'locked', lockedBy: 'signatures' },
  ],
  current: 'vehicle',
  expected: { party: 'you', phase: 'vehicle', items: { vehicle: 1 } },
  contact: { name: 'Gaëlle Audit', email: 'g.audit@exemple.fr', phone: '01 00 00 00 99' },
}
const VEHICLE = {
  subscriptionId: I.institutional,
  chosen: null,
  choosing: true,
  /** INV-60 « Une autre société » (#573 step 3b): the reader may add an entity. */
  adding: true,
  entities: [
    {
      holderId: 'audit-entity-new',
      name: 'Audit Participations SAS',
      legalForm: 'Société par actions simplifiée',
      registration: { number: '900000990', siren: true },
      registeredOn: '2015-03-02',
      address: { line1: '1 rue de l’Audit', postalCode: '44000', city: 'Nantes', country: 'FR' },
      officers: [{ name: 'Lise Audit', civility: 'Mme', role: 'president' }],
      file: { status: 'draft', approvedAt: null, nextReviewAt: null },
      kind: null,
      proposed: { kind: 'holding', from: 'holding_activity' },
      open: true,
    },
    {
      holderId: 'audit-entity-b',
      name: 'Audit Patrimoine SC',
      legalForm: 'Société civile',
      registration: { number: '900000991', siren: true },
      registeredOn: null,
      address: { city: 'Nantes', country: 'FR' },
      officers: [],
      file: { status: 'approved', approvedAt: '2025-06-12', nextReviewAt: '2028-06-12' },
      kind: 'holding',
      proposed: { kind: 'holding', from: 'holding_activity' },
      open: false,
    },
  ],
}

/**
 * INV-60 « Une autre société » (#573 step 3b), as `GET subscriptions/{id}/vehicle/companies`
 * answers whatever is typed: the demonstration's two invented companies, then one standing for
 * the register's (its number passes the SIREN check, as a real one does; the name is invented).
 */
const demoCompany = (registration, name, legalForm, city, registeredOn) => ({
  origin: 'demo',
  registration,
  name,
  legalForm,
  legalFormCode: null,
  city,
  seat: { line1: '2 rue de l’Audit', postalCode: '44000', city },
  registeredOn,
  proposed: { kind: 'holding', from: 'holding_activity' },
  selectable: true,
  reason: null,
  holderId: null,
})
const VEHICLE_COMPANIES = {
  companies: [
    demoCompany('900000992', 'Audit Holding SAS', 'SAS', 'Nantes', '2018-04-09'),
    demoCompany('900000994', 'Audit Immobilier', 'Société civile immobilière', 'Rennes', null),
    {
      origin: 'register',
      registration: '900000100',
      name: 'AUDIT REGISTRE',
      legalForm: null,
      legalFormCode: '5710',
      city: 'Angers',
      seat: null,
      registeredOn: '1999-01-04',
      proposed: { kind: 'operating', from: null },
      selectable: false,
      reason: 'real_company',
      holderId: null,
    },
  ],
  registerUnavailable: false,
}

/**
 * INV-67's order (D1 v248 `Engagement`): phase 3 filled while compliance reviews the entity's
 * file; the rules opened, the KID to open, four groups of six accepted by the reader.
 */
const COMMITMENT_LEFT = ['opened:kid', 'declaration:documents', 'declaration:investor_category']
const COMMITMENT_TUNNEL = {
  ...TUNNEL,
  subscriptionId: I.commitment,
  reference: 'S-AUDIT-ENGAGEMENT',
  status: 'kyb_in_progress',
  entity: { holderId: 'audit-entity-new', name: 'Audit Participations SAS' },
  phases: [
    { key: 'vehicle', state: 'done', lockedBy: null },
    { key: 'entity_file', state: 'waiting', lockedBy: null },
    { key: 'commitment', state: 'current', lockedBy: null },
    { key: 'signatures', state: 'locked', lockedBy: 'file_approval' },
    { key: 'acceptance', state: 'locked', lockedBy: 'signatures' },
  ],
  current: 'commitment',
  // The reader fills it, as the frame draws (#721 point 20): the editable variant is audited.
  shareClass: { id: 'audit-class-i', code: 'I', name: null, professionalOnly: false },
  commitment: {
    complete: false,
    missing: COMMITMENT_LEFT,
    can: { fill: true, sign: false, frozen: false },
    category: 'retail',
  },
  expected: { party: 'you', phase: 'commitment', items: { commitment: COMMITMENT_LEFT } },
}
const COMMITMENT_VEHICLE = {
  subscriptionId: I.commitment,
  chosen: 'audit-entity-new',
  chosenAt: AT,
  chosenBy: 'Lise Audit',
  chosenByYou: true,
  choosing: false,
  entities: [
    {
      ...VEHICLE.entities[0],
      file: {
        status: 'in_review',
        approvedAt: null,
        nextReviewAt: null,
        sentAt: '2026-11-24T09:00:00.000Z',
        rejectedAt: null,
      },
      kind: 'holding',
      open: false,
    },
  ],
}
/**
 * INV-61's file (D1 v269 `DossierEntite`, (suite) v20): the commitment order's entity, a piece
 * refused with its reason, two to provide (one with its « … »), a waiver asked, others reviewed or
 * accepted, a section that asks nothing. Invented names.
 */
const EF_TEAM = [
  { userId: 'user-lp2-admin', name: 'Lise Audit', role: 'team_admin', officer: 'president', civility: 'Mme', until: null, fills: true, you: true },
  { userId: 'audit-preparer', name: 'Marc Essai', role: 'preparer', officer: null, civility: 'M.', until: null, fills: true, you: false },
]
const EF_CAN = { provide: false, replace: false, assign: false, waive: false, write: false }
const efItem = (id, kind, section, status, over = {}) => ({
  id,
  kind,
  on: 'file',
  section,
  status,
  addressee: EF_TEAM[0],
  dueOn: null,
  dueWhen: null,
  providedAt: status === 'requested' ? null : AT,
  acceptedAt: status === 'accepted' ? AT : null,
  source: 'upload',
  rejection: null,
  messages: 0,
  waiverAsked: null,
  waiverRefused: null,
  linksProposed: 0,
  partial: null,
  can: EF_CAN,
  ...over,
})
const efTotals = (items) => ({
  total: items.length,
  provided: items.filter((i) => !['requested', 'refused', 'waiver_requested'].includes(i.status)).length,
  toProvide: items.filter((i) => i.status === 'requested').length,
  toProvideMine: items.filter((i) => i.status === 'requested' && i.addressee?.you).length,
  refused: items.filter((i) => i.status === 'refused').length,
  inReview: items.filter((i) => i.status === 'in_review').length,
  waiverRequested: items.filter((i) => i.status === 'waiver_requested').length,
})
const efSection = (key, items, over = {}) => ({
  key,
  totals: efTotals(items),
  items,
  canSend: false,
  sendRefusal: 'items_missing',
  state: 'open',
  sentAt: null,
  acceptedAt: null,
  ...over,
})
const EF_SECTIONS = [
  efSection('ownership', [
    efItem('audit-req-deed', 'dismemberment_deed', 'ownership', 'refused', {
      dueOn: '2026-12-18',
      messages: 2,
      rejection: { code: 'incomplete', message: 'Document incomplet. Les pages de signature manquent.' },
      can: { ...EF_CAN, replace: true },
    }),
    efItem('audit-req-vote', 'voting_rights_clause', 'ownership', 'requested', {
      addressee: EF_TEAM[1],
      dueOn: '2026-12-18',
      can: { ...EF_CAN, provide: true, assign: true, waive: true },
    }),
    efItem('audit-req-register', 'share_register', 'ownership', 'in_review'),
  ]),
  efSection('people', [
    efItem('audit-req-ids', 'people_identity_documents', 'people', 'waiver_requested', {
      messages: 1,
      waiverAsked: { reason: 'Société sans autre signataire.', at: AT },
    }),
  ], { sendRefusal: 'waiver_pending' }),
  efSection('identity', [efItem('audit-req-kbis', 'registration_extract', 'identity', 'accepted', { source: 'register', addressee: null })], {
    state: 'complete',
    acceptedAt: AT,
    sendRefusal: 'nothing_to_send',
  }),
  efSection('tax', [], { sendRefusal: 'nothing_to_send' }),
  efSection('funds_and_account', [efItem('audit-req-bank', 'bank_statement_header', 'funds_and_account', 'received')], { sendRefusal: null }),
]
/** A file's read as its entity reads it outside any order (#1176): no order named. */
const OWN = (read) => ({ ...read, subscriptionId: null, holderId: 'audit-entity-b' })
/** The same, for the signatory of an entity she is not a member of (#1176). */
const SIGNER_OWN = (read) => ({ ...read, subscriptionId: null, holderId: 'audit-entity-sign' })

const ENTITY_FILE = {
  subscriptionId: I.commitment,
  holderId: 'audit-entity-new',
  fileId: 'audit-file-new',
  status: 'in_review',
  kind: 'holding',
  savedAt: AT,
  totals: efTotals(EF_SECTIONS.flatMap((s) => s.items)),
  sections: EF_SECTIONS,
  team: EF_TEAM,
  canFill: true,
}

// INV-62's read of the same file: an answer still owed, « Oui » to « Entité régulée ? » and the
// request to be treated as professional open, so that every field of the form is audited.
// INV-64: the same file's people, one card owing its piece (the zone audited), one complete.
const EP_PERSON = {
  civility: 'M',
  office: null,
  representative: false,
  signatory: null,
  owner: null,
  identity: { birthDate: null, birthPlace: null, birthCountry: null, nationalities: [], source: null },
  residence: { address: null, source: null },
  idDocument: null,
  piece: { status: 'requested', files: [] },
  publicFunction: null,
  missing: [],
  can: { provide: false, withdraw: false },
}
const ENTITY_PEOPLE = {
  itemId: 'audit-req-ids',
  persons: [
    {
      ...EP_PERSON,
      id: 'audit-person-paul',
      firstNames: 'Paul',
      lastName: 'Audit',
      owner: { shareBp: 3000, basis: 'capital', links: [{ type: 'owns_capital', percentBp: 3000, into: null }], proposed: true },
      identity: { ...EP_PERSON.identity, source: 'cap_table' },
      missing: ['id_document', 'identity', 'residence', 'public_function'],
      can: { provide: true, withdraw: false },
    },
    {
      ...EP_PERSON,
      id: 'audit-person-lise',
      civility: 'Mme',
      firstNames: 'Lise',
      lastName: 'Audit',
      office: 'president',
      representative: true,
      signatory: { pending: false },
      identity: { birthDate: '1975-02-11', birthPlace: 'Lyon (69)', birthCountry: 'FR', nationalities: ['FR'], source: 'document' },
      residence: { address: { line1: '1 rue de l’Audit', postalCode: '69002', city: 'Lyon', country: 'FR' }, source: 'team' },
      idDocument: { type: 'passport', number: 'DEMO00901', expiresOn: '2031-01-19', source: 'document' },
      piece: { status: 'received', files: [] },
      publicFunction: { isPep: false, closeToPep: false, source: 'team' },
    },
  ],
  rule: {
    kind: 'one_of_n',
    limit: null,
    signatories: ['Lise Audit'],
    reference: 'Statuts, article 12',
    document: null,
    status: 'in_review',
  },
  canFill: true,
}
const ENTITY_IDENTITY = {
  subscriptionId: I.commitment,
  fileId: 'audit-file-new',
  status: 'in_review',
  savedAt: AT,
  registry: {
    legalName: 'Audit Participations SAS',
    legalForm: 'SAS',
    registrationNumber: '900000017',
    registeredOn: '2014-05-14',
    address: { line1: '1 rue de l’Audit', postalCode: '69002', city: 'Lyon', country: 'FR' },
    activityCode: '64.20Z',
    shareCapital: 100_000_000,
    officers: [{ name: 'Lise Audit', role: 'president', civility: 'Mme' }],
    consultedOn: AT,
    reported: { officers: AT },
  },
  answers: {
    purpose: 'Détenir les participations du groupe.',
    regulated: 'yes',
    regulator: 'ACPR',
    listed: 'no',
    categoryRequest: { text: 'Expérience des investissements non cotés.', documentIds: [] },
  },
  answeredBy: { name: 'Lise Audit', you: true },
  sizes: { balanceSheet: 'above', turnover: 'below', equity: 'below' },
  accounts: { year: 2025, balanceSheet: 'above', turnover: 'below', equity: 'below' },
  missing: ['businessCountries', 'authorisation'],
  proposal: { category: 'per_se_professional', basis: 'regulated', reached: ['balanceSheet'] },
  requestPieces: [],
  section: { ...EF_SECTIONS[2], state: 'open', acceptedAt: null, sendRefusal: 'answers_missing' },
  can: { fill: true, report: true },
}

// INV-63's read of the same file (D1 v269 `Detention`): the president from the register, a link
// read on the cap table still to validate (its gestures audited), the person a candidate once it is.
const EO_CAN = { validate: false, correct: false, discard: false, edit: false, remove: false, correctRefused: false }
const eoLink = (id, from, type, over = {}) => ({
  id,
  from,
  to: 'audit-entity-new',
  type,
  percentBp: null,
  origin: 'register',
  state: 'register',
  startsOn: null,
  source: null,
  office: null,
  function: null,
  control: null,
  registeredAt: AT,
  readAt: null,
  addedAt: null,
  declared: null,
  validatedAt: null,
  refused: null,
  corrected: null,
  correctedAfterRefusal: null,
  can: EO_CAN,
  ...over,
})
const ENTITY_OWNERSHIP = {
  subject: 'audit-entity-new',
  nodes: [
    {
      id: 'audit-entity-new',
      kind: 'organisation',
      name: 'Audit Participations SAS',
      legalForm: 'SAS',
      place: { city: 'Lyon', country: 'FR' },
      subscriber: true,
      flags: null,
    },
    { id: 'audit-person-lise', kind: 'person', name: 'Lise Audit', firstNames: 'Lise', lastName: 'Audit' },
    { id: 'audit-person-paul', kind: 'person', name: 'Paul Audit', firstNames: 'Paul', lastName: 'Audit' },
  ],
  links: [
    eoLink('audit-link-lise', 'audit-person-lise', 'legal_representative', { office: 'president' }),
    eoLink('audit-link-paul', 'audit-person-paul', 'owns_capital', {
      percentBp: 3000,
      origin: 'read',
      state: 'proposed',
      source: { documentId: 'audit-doc-cap', title: 'table-capitalisation.pdf', page: 1 },
      registeredAt: null,
      readAt: AT,
      can: { ...EO_CAN, validate: true, correct: true, discard: true },
    }),
  ],
  discarded: [],
  removed: [],
  candidates: [
    {
      personId: 'audit-person-paul',
      name: 'Paul Audit',
      shareBp: 3000,
      capitalBp: 3000,
      votesBp: 0,
      basis: 'capital',
      paths: [['audit-link-paul']],
      linkIds: ['audit-link-paul'],
      toValidate: true,
    },
  ],
  incomplete: [],
  proposals: ['audit-link-paul'],
  toCorrect: [],
  linksOwed: [],
  declared: 0,
  unlinked: [],
  documents: [{ id: 'audit-doc-cap', title: 'table-capitalisation.pdf' }],
  canFill: true,
  open: true,
}

// INV-65's read of the same file (D1 v269 `Fiscalite`): a passive entity, France and its SIREN,
// the status confirmed, a person's number still owed, the form to sign; read as a file gone whole.
const TAX_SECTION = EF_SECTIONS.find((s) => s.key === 'tax')
const TAX_REP = {
  personId: 'audit-person-lise',
  name: 'Lise Audit',
  office: 'president',
  you: true,
  reachable: true,
  powers: 'validated',
  email: null,
}
// INV-66: the same file's source of funds, an answer owed, the RIB read with a value to accept,
// another entity of the group declared, its reason still owed. The file being in review, the page
// opens its form (`can.fill`, the section open) but not the bar nor the phone's capture, which a
// draft file shows: not audited here.
const ENTITY_FUNDS = {
  subscriptionId: I.commitment,
  fileId: 'audit-file-new',
  status: 'draft',
  savedAt: AT,
  answeredBy: { name: 'Lise Audit', you: true },
  answers: {
    origin: 'subsidiary_dividends',
    explanation: null,
    otherPayer: { entityId: 'audit-org-parent', reason: null },
  },
  evidence: { itemId: 'audit-req-funds', status: 'requested', document: null },
  rib: {
    itemId: 'audit-req-bank',
    status: 'received',
    document: { id: 'audit-doc-rib', name: 'rib-audit.pdf', receivedAt: AT },
  },
  account: {
    documentId: 'audit-doc-rib',
    mode: 'read',
    proposed: { iban: 'FR7630006000011234567890189', bic: 'BDEMFRPP', accountHolder: 'Audit Entité SAS' },
    iban: 'FR7630006000011234567890189',
    accountHolder: null,
    bic: 'BDEMFRPP',
    accepted: { iban: true, accountHolder: false },
    outside: null,
    fictitious: true,
    otherHolder: null,
    complete: false,
  },
  payers: [
    { id: 'audit-org-parent', name: 'Audit Holding SC', validated: true },
    { id: 'audit-org-other', name: 'Audit Participations SA', validated: true },
  ],
  payersState: 'listed',
  payerProblem: null,
  missing: ['explanation', 'payer_reason', 'evidence', 'rib'],
  callback: null,
  legalName: 'Audit Entité SAS',
  section: EF_SECTIONS.find((x) => x.key === 'funds_and_account'),
  can: { fill: true, edit: true, callback: false },
}
const ENTITY_TAX = {
  subscriptionId: I.commitment,
  fileId: 'audit-file-new',
  status: 'draft',
  savedAt: AT,
  answeredBy: { name: 'Lise Audit', you: true },
  answers: { us: 'no', controlling: [{ personId: 'audit-person-lise', tin: '1 23 45 678 901 23' }] },
  register: { country: 'FR', tin: '900 000 017' },
  residences: [{ country: 'FR', tin: '900 000 017', tinFrom: 'register' }],
  questions: { financialInstitution: 'no', investmentIncome: 'yes', investmentAssets: 'yes' },
  proposal: {
    answers: { financialInstitution: 'no', investmentIncome: 'yes', investmentAssets: 'yes' },
    activityCode: '64.20Z',
    year: 2025,
  },
  taxStatus: 'passive_nfe',
  confirmed: { at: AT, by: { name: 'Lise Audit', you: true } },
  controlling: {
    state: 'list',
    persons: [
      { personId: 'audit-person-lise', name: 'Lise Audit', shareBp: 7000, basis: 'capital', country: 'FR' },
      { personId: 'audit-person-paul', name: 'Paul Audit', shareBp: 3000, basis: 'capital', country: 'FR' },
    ],
  },
  missing: [{ key: 'person_number', personId: 'audit-person-paul', name: 'Paul Audit' }],
  callback: null,
  form: {
    state: 'to_sign',
    representatives: [TAX_REP],
    signer: TAX_REP,
    sent: null,
    signed: null,
    resign: false,
    invitation: null,
    previous: null,
  },
  section: { ...TAX_SECTION, state: 'open', acceptedAt: null, sendRefusal: 'answers_missing' },
  can: {
    fill: true,
    edit: true,
    confirm: true,
    send: false,
    cancel: false,
    resend: false,
    sign: false,
    callback: false,
  },
}
// INV-65's form sent to the reader, the legal representative, who reads and signs it (v31 21 e).
const SIGNATURES_TAX = {
  ...ENTITY_TAX,
  subscriptionId: I.signatures,
  status: 'draft',
  missing: [],
  form: {
    ...ENTITY_TAX.form,
    state: 'sent',
    sent: { at: AT, by: { name: 'Paul Audit', you: false } },
  },
  can: { ...ENTITY_TAX.can, fill: false, edit: false, confirm: false, sign: true },
}

const COMMITMENT_ORDER = {
  ...order(I.commitment, 'kyb_in_progress', null),
  reference: 'S-AUDIT-ENGAGEMENT',
  holderId: 'audit-entity-new',
  channel: 'institutional',
  amount: 500_000_000,
  entryFeeBp: null,
  kidOpenedVersion: null,
  kidOpenedAt: null,
  ownerRole: 'investor',
  initiatorUserId: 'audit-sales',
  adviserUserId: null,
  declarationsAccepted: ['risks', 'capital_calls', 'tax', 'source_of_funds'].map((key) => ({
    key,
    acceptedAt: AT,
    version: '2026-12',
    userId: 'user-lp2-admin',
  })),
  answers: {
    fundDocumentsOpened: {
      regulation: { version: '2026-10-20', at: AT, userId: 'user-lp2-admin' },
    },
  },
  adviser: null,
  firm: null,
}

/**
 * INV-72 « Équipe et droits » (#146, D1 v269 `Equipe`, D1 suite v52): the team of the audited
 * group as `GET client-groups/{id}/team` gives its administrator. The session's own row, a
 * member of the group, a right on one entity ending within 30 days, an outside adviser on one
 * commitment, an open invitation, an ended right and a review due. Invented names only.
 */
const member = (grantId, user, name, role, scope, extra = {}) => ({
  grantId,
  user: { id: user, name, email: `${user}@exemple-demo.fr`, personId: null },
  position: null,
  role,
  scope,
  since: '2026-06-02T09:00:00.000Z',
  grantedBy: { kind: 'onevest' },
  changed: null,
  endsAt: null,
  outside: false,
  reaches: { holderIds: ['audit-entity-a'], subscriptionIds: [] },
  manageable: true,
  powers: [],
  ...extra,
})
// Ends counted from the run's day, as the page counts them: an outside adviser's right ending in
// 16 days (its banner and its badge), a colleague's in 107 days, one ended 15 days ago, an
// invitation sent 4 days ago, a right changed 2 days ago.
const dayFromRun = (days) => `${new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)}T00:00:00.000Z`
const ON_GROUP = { kind: 'client_group', id: 'group-quercine', name: 'Groupe Audit', holder: null }
const ON_ENTITY = {
  kind: 'holder',
  id: 'audit-entity-a',
  name: 'Audit Holding SAS',
  holder: { id: 'audit-entity-a', name: 'Audit Holding SAS' },
}
const TEAM = {
  group: { id: 'group-quercine', name: 'Groupe Audit' },
  reader: { managesGroup: true, managesHolders: ['audit-entity-a'] },
  members: [
    member('audit-grant-me', 'user-lp2-admin', 'Hugo Castagné', 'team_admin', ON_GROUP, {
      position: 'Directeur financier',
      manageable: false,
    }),
    member('audit-grant-2', 'user-audit-2', 'Odile Audit', 'signatory', ON_ENTITY, {
      powers: [{ holderId: 'audit-entity-a', type: 'legal_representative' }],
      grantedBy: { kind: 'member', name: 'Hugo Castagné' },
      changed: { at: dayFromRun(-2), by: { kind: 'member', name: 'Hugo Castagné' } },
    }),
    member('audit-grant-3', 'user-audit-3', 'Basile Audit', 'preparer', ON_ENTITY, {
      endsAt: dayFromRun(107),
    }),
    member(
      'audit-grant-4',
      'user-audit-4',
      'Inès Audit',
      'viewer',
      {
        kind: 'subscription',
        id: 'audit-order-group',
        name: FUND.name,
        holder: { id: 'audit-entity-a', name: 'Audit Holding SAS' },
      },
      { outside: true, endsAt: dayFromRun(16), reaches: { holderIds: [], subscriptionIds: ['audit-order-group'] } },
    ),
  ],
  ended: [
    member('audit-grant-5', 'user-audit-5', 'Gaspard Audit', 'viewer', ON_ENTITY, {
      endsAt: dayFromRun(-15),
    }),
  ],
  invitations: [
    {
      id: 'audit-team-invitation',
      name: 'Romane Audit',
      email: 'r.audit@exemple-demo.fr',
      role: 'viewer',
      scope: { kind: 'holder', id: 'audit-entity-a' },
      outside: false,
      endsOn: null,
      state: 'open',
      sentAt: dayFromRun(-4),
      expiresAt: dayFromRun(10),
      invitedBy: { kind: 'member', name: 'Hugo Castagné' },
    },
  ],
  entities: [
    {
      holderId: 'audit-entity-a',
      name: 'Audit Holding SAS',
      subscriptions: [{ id: 'audit-order-group', fund: FUND.name, status: 'to_sign' }],
      people: [
        { personId: 'audit-person-1', name: 'Odile Audit', email: null, powersAccepted: true },
        { personId: 'audit-person-2', name: 'Lazare Audit', email: null, powersAccepted: false },
      ],
    },
  ],
  review: { holderId: 'audit-entity-a', holderName: 'Audit Holding SAS', fileApprovedAt: '2025-12-01T09:00:00.000Z', changes: 1 },
  lastReview: null,
}

/**
 * INV-68's order (D1 v269 `SignaturesEntite`): the file approved, the commitment complete, a
 * joint signature with one given; the reader signs, the form left to read.
 */
const SIGNATURES_TUNNEL = {
  ...COMMITMENT_TUNNEL,
  subscriptionId: I.signatures,
  reference: 'S-AUDIT-SIGNATURES',
  status: 'compliance_approved',
  phases: [
    { key: 'vehicle', state: 'done', lockedBy: null },
    { key: 'entity_file', state: 'done', lockedBy: null },
    { key: 'commitment', state: 'done', lockedBy: null },
    { key: 'signatures', state: 'current', lockedBy: null },
    { key: 'acceptance', state: 'locked', lockedBy: 'signatures' },
  ],
  current: 'signatures',
  commitment: { complete: true, missing: [] },
  expected: { party: 'you', phase: 'signatures', items: { toRead: 1, signature: 1 } },
}
const SIGNATURES_VEHICLE = {
  ...COMMITMENT_VEHICLE,
  subscriptionId: I.signatures,
  entities: [
    {
      ...COMMITMENT_VEHICLE.entities[0],
      file: { ...COMMITMENT_VEHICLE.entities[0].file, status: 'approved', approvedAt: AT },
    },
  ],
}
const SIGNATURES_ORDER = {
  ...COMMITMENT_ORDER,
  id: I.signatures,
  reference: 'S-AUDIT-SIGNATURES',
  status: 'compliance_approved',
  declarationsAccepted: [
    'risks',
    'documents',
    'capital_calls',
    'tax',
    'source_of_funds',
    'investor_category',
  ].map((key) => ({ key, acceptedAt: AT, version: '2026-12', userId: 'user-lp2-admin' })),
}
const SIGNATORIES = {
  rule: { needed: 2, done: 1 },
  signers: [
    { name: 'Hugo Audit', role: 'president', civility: 'M.', you: false, state: 'signed', signedAt: AT, method: 'face_id' },
    { name: 'Lise Audit', role: 'chief_executive', civility: 'Mme', you: true, state: 'to_sign', signedAt: null, method: null },
  ],
  paper: null,
  engagement: {
    amountConfirmedBy: { name: 'Lise Audit', at: AT },
    categoryDecidedAt: AT,
    declarationsAcceptedAt: AT,
    declarationsAcceptedBy: { name: 'Lise Audit', you: true },
  },
  // Core's summary to a `file.read` reader (#721 point 21): « Le dossier de l'entité » audited.
  fileSummary: {
    approvedAt: AT,
    identity: { legalForm: 'SAS', city: 'Lyon', siren: '900000017', origin: { kind: 'register', names: ['Lise Audit'] } },
    control: { beneficialOwners: 2, dismembered: false, origin: { kind: 'person', names: ['Lise Audit'] } },
    people: { count: 3, signatories: 2, joint: true },
    tax: { country: 'FR', kind: 'passive', origin: { kind: 'person', names: ['Lise Audit'] } },
    account: { iban: 'FR7600000000000000000000101', origin: { kind: 'document', names: [] } },
  },
  signedForm: null,
  acceptance: null,
}

/**
 * INV-29 and INV-28 (D1 v269 `AssembleesVotes`, `Consultation`): the stand-in group's open
 * consultation, the reader signing for one entity and not the other, a closed one with its
 * result, an assembly to come with its convocation and one held with its minutes. Invented,
 * marked as examples like a simulated fund's (AGENTS.md rule 9).
 */
const PERSON = (id, name, me = false) => ({ id, name, me })
const ASSEMBLIES = {
  consultations: [
    {
      id: I.consultation,
      fund: { id: I.fund, name: 'Fonds Horizon Audit' },
      assemblyId: 'audit-assembly-1',
      state: 'open',
      opensOn: '2026-12-01',
      closesAt: '2099-01-15T16:00:00.000Z',
      resolutions: 2,
      example: true,
      holders: [
        { id: 'audit-entity-a', name: 'Audit Holding SAS', canVote: false, voted: null },
        { id: 'audit-entity-b', name: 'SC Audit Patrimoine', canVote: true, voted: null },
      ],
      result: null,
    },
    {
      id: 'audit-consultation-closed',
      fund: { id: I.fund, name: 'Fonds Horizon Audit' },
      assemblyId: null,
      state: 'closed',
      opensOn: '2026-06-01',
      closesAt: '2026-06-20T15:00:00.000Z',
      resolutions: 3,
      example: true,
      holders: [
        { id: 'audit-entity-b', name: 'SC Audit Patrimoine', canVote: true, voted: { at: '2026-06-10T09:00:00.000Z' } },
      ],
      result: { adopted: 3, of: 3 },
    },
  ],
  assemblies: [
    {
      id: 'audit-assembly-1',
      fund: { id: I.fund, name: 'Fonds Horizon Audit' },
      holders: [
        { id: 'audit-entity-a', name: 'Audit Holding SAS' },
        { id: 'audit-entity-b', name: 'SC Audit Patrimoine' },
      ],
      date: '2099-01-20',
      status: 'announced',
      type: 'annual',
      example: true,
      convocation: { id: I.document },
      minutes: null,
      cancelled: null,
    },
    {
      id: 'audit-assembly-held',
      fund: { id: I.fund, name: 'Fonds Horizon Audit' },
      holders: [{ id: 'audit-entity-b', name: 'SC Audit Patrimoine' }],
      date: '2026-06-25',
      status: 'held',
      type: 'annual',
      example: true,
      convocation: { id: I.document },
      minutes: { id: I.kid },
      cancelled: null,
    },
  ],
  funds: [{ id: I.fund, name: 'Fonds Horizon Audit' }],
  entities: [
    { id: 'audit-entity-a', name: 'Audit Holding SAS', ongoing: ['Fonds Horizon Audit'] },
    { id: 'audit-entity-b', name: 'SC Audit Patrimoine', ongoing: ['Fonds Horizon Audit'] },
  ],
  toVote: 1,
}
const CONSULTATION = {
  id: I.consultation,
  fund: { id: I.fund, name: 'Fonds Horizon Audit' },
  assembly: { id: 'audit-assembly-1', date: '2099-01-20' },
  state: 'open',
  opensOn: '2026-12-01',
  closesAt: '2099-01-15T16:00:00.000Z',
  openedAt: '2026-12-01T09:00:00.000Z',
  example: true,
  letter: { id: I.document },
  commitmentsTotal: 50_000_000_00,
  voters: [
    {
      holderId: 'audit-entity-b',
      name: 'SC Audit Patrimoine',
      commitmentAmount: 2_000_000_00,
      weightPpm: 40_000,
      signatory: true,
      canVote: true,
      signatories: [PERSON('user-lp2-admin', 'Hugo Castagné', true)],
      teamAdmins: [],
      vote: null,
    },
    {
      holderId: 'audit-entity-a',
      name: 'Audit Holding SAS',
      commitmentAmount: 3_000_000_00,
      weightPpm: 60_000,
      signatory: false,
      canVote: false,
      signatories: [PERSON('user-audit-signer', 'Lise Audit')],
      teamAdmins: [PERSON('user-lp2-admin', 'Hugo Castagné', true)],
      vote: null,
    },
  ],
  notConcerned: [{ id: 'audit-entity-new', name: 'Audit Participations SAS' }],
  resolutions: [
    {
      id: 'audit-resolution-1',
      rank: 1,
      title: 'Approbation des comptes de l’exercice',
      text: 'Les porteurs de parts approuvent les comptes annuels de l’exercice clos.',
      textDocument: null,
      majority: 'simple',
      choices: {},
      result: null,
    },
    {
      id: 'audit-resolution-2',
      rank: 2,
      title: 'Prorogation de la durée du fonds',
      text: 'Les porteurs de parts approuvent la prorogation de la durée du fonds d’une année.',
      textDocument: { id: I.document },
      majority: 'two_thirds',
      choices: {},
      result: null,
    },
  ],
}

/**
 * INV-71 « Entités » (#146, D1 v249 `Entites`, D1 suite v52 `EntitesEtats`): each stand-in
 * entity's file as `GET client-groups/{id}/entity-files` gives it — one to update, one returned
 * with 1vest's request — and the open update of the first, its cards in their three states, a
 * piece expired (D1 v249 `EntitesMiseAJour`). Invented names only.
 */
const ENTITY_FILES = [
  {
    holderId: 'audit-entity-a',
    status: 'update_due',
    sentAt: '2025-11-20T09:00:00.000Z',
    sentAsUpdate: false,
    returned: null,
    rejectedAt: null,
    sectionsLeft: null,
    mayAct: true,
    updateOpen: true,
  },
  {
    holderId: 'audit-entity-b',
    status: 'info_requested',
    sentAt: '2026-12-10T09:00:00.000Z',
    sentAsUpdate: false,
    returned: {
      at: '2026-12-12T09:00:00.000Z',
      subject: 'Statuts',
      message: 'Les statuts déposés ne sont pas signés. Déposez la version signée.',
    },
    rejectedAt: null,
    sectionsLeft: null,
    mayAct: true,
    updateOpen: false,
  },
]
const ENTITY_UPDATE = {
  holderId: 'audit-entity-a',
  fileId: 'audit-entity-file-a',
  name: 'Audit Holding SAS',
  status: 'update_due',
  openedAt: '2026-12-01T09:00:00.000Z',
  mayAct: true,
  canSend: false,
  cards: [
    {
      key: 'identity',
      state: 'confirmed',
      at: '2026-12-02T09:00:00.000Z',
      byYou: true,
      owed: [],
      renewed: [],
      summary: {
        card: 'identity',
        legalName: 'Audit Holding SAS',
        address: { line1: '4 rue de l’Audit', postalCode: '44000', city: 'Nantes', country: 'FR' },
        purpose: 'Gestion de son patrimoine',
      },
    },
    {
      key: 'ownership',
      state: 'to_confirm',
      at: null,
      byYou: false,
      owed: [],
      renewed: [],
      summary: { card: 'ownership', owners: [{ name: 'Odile Audit', shareBp: 6000, basis: 'direct' }] },
    },
    {
      key: 'people',
      state: 'to_confirm',
      at: null,
      byYou: false,
      owed: [
        { kind: 'person_id_document', personId: 'audit-person-1', name: 'Odile Audit', expiresOn: '2026-09-08' },
      ],
      renewed: [],
      summary: { card: 'people', persons: 2 },
    },
    {
      key: 'tax',
      state: 'changed',
      at: '2026-12-02T09:00:00.000Z',
      byYou: true,
      owed: [],
      renewed: [],
      summary: { card: 'tax', country: 'FR', crs: 'passive_nfe', fatca: 'passive_nffe' },
    },
    {
      key: 'funds_and_account',
      state: 'in_progress',
      at: null,
      byYou: false,
      owed: [],
      renewed: [],
      edit: {
        startedAt: '2026-12-15T14:00:00.000Z',
        byYou: true,
        changes: [{ kind: 'field', block: 'bank_details', field: 'iban', readOnNew: true }],
      },
      summary: { card: 'funds_and_account', iban: 'FR76 0000 DEMO 0000 0000 0000 999 (fictif)' },
    },
  ],
}

const READS = {
  // The lexicon (ADR `2026-11-30-lexicon.md`): the seed's entries the audited screens mark.
  glossary: {
    locale: 'fr',
    entries: [
      {
        "slug": "dpi",
        "term": "DPI",
        "aliases": [],
        "short": "Ce qui vous est déjà revenu, divisé par ce que vous avez versé. Un DPI de 0,3x signifie que 30 % de vos versements vous sont revenus.",
        "long": "Ce qui vous est revenu compte les distributions et les rachats reçus.",
        "related": [
          "distribue",
          "verse",
          "rvpi",
          "multiple"
        ]
      },
      {
        "slug": "rvpi",
        "term": "RVPI",
        "aliases": [],
        "short": "La valeur de vos parts encore détenues, divisée par ce que vous avez versé.",
        "long": "Elle dépend de la dernière valorisation des parts.",
        "related": [
          "valeur-restante",
          "verse",
          "dpi",
          "multiple"
        ]
      },
      {
        "slug": "multiple",
        "term": "Multiple",
        "aliases": [
          "TVPI",
          "multiplicateur d’investissement"
        ],
        "short": "Ce que vaut aujourd’hui 1 euro versé : la valeur totale de votre investissement, divisée par ce que vous avez versé. Un multiple de 1,5x correspond à une hausse de 50 %.",
        "long": "La valeur totale additionne ce qui vous est revenu et la valeur de vos parts. Pour un investisseur institutionnel, on l’appelle TVPI.",
        "related": [
          "dpi",
          "rvpi",
          "rendement-annuel-net",
          "verse"
        ]
      },
      {
        "slug": "valeur-liquidative",
        "term": "Valeur liquidative",
        "aliases": [
          "VL",
          "valeur de la part"
        ],
        "short": "Le prix d’une part à une date donnée. C’est la valeur de ce que détient le fonds, frais et dettes déduits, divisée par le nombre de parts.",
        "long": "Un fonds non coté l’établit aux dates prévues par son règlement. Pour 1vest Capital Europe 3, elle est établie chaque vendredi. Celles du 30 juin et du 31 décembre sont certifiées par le commissaire aux comptes.",
        "related": [
          "part",
          "centralisation",
          "date-de-prise-en-compte",
          "valeur-restante"
        ]
      },
      {
        "slug": "date-de-prise-en-compte",
        "term": "Date de prise en compte",
        "aliases": [
          "prise en compte"
        ],
        "short": "La date à laquelle votre ordre est centralisé. Il est ensuite exécuté à la valeur liquidative qui suit cette date.",
        "long": null,
        "related": [
          "centralisation",
          "valeur-liquidative",
          "part"
        ]
      },
      {
        "slug": "indicateur-de-risque",
        "term": "Indicateur de risque",
        "aliases": [
          "ISR",
          "indicateur synthétique de risque"
        ],
        "short": "Une note de 1 à 7, donnée dans le DIC, qui compare le risque d’un produit à celui d’autres produits. 1 est la classe la plus basse, 7 la plus haute.",
        "long": "La classe la plus basse ne signifie pas un placement sans risque.",
        "related": [
          "dic"
        ]
      }
    ],
  },
  [`holders/${I.holder}`]: {
    id: I.holder,
    type: 'person',
    adviserFirmId: 'audit-firm',
    referentAdviserId: 'audit-adviser',
    person: {
      civility: 'Mme',
      firstNames: 'Élise',
      lastName: 'Morvan',
      email: 'elise.morvan@exemple.fr',
    },
    file: { id: 'audit-file', status: 'approved' },
    referent: { id: 'audit-adviser', name: 'Bastien Lerouge', email: 'bastien.lerouge@exemple.fr' },
    adviserFirm: { id: 'audit-firm', name: 'Cabinet Audit Patrimoine', city: 'Rennes' },
  },
  // D1 suite v66 2 b (#1258): « Vos messages à … » under the adviser's card of INV-102.
  [`holders/${I.holder}/adviser-messages`]: {
    items: [
      {
        id: 'audit-adviser-message',
        reference: 'DEM-2026-00099',
        createdAt: AT,
        subject: 'investor_file',
        message: 'Bonjour, pouvez-vous m’appeler au sujet de mon dossier ?',
        attachment: null,
        firm: { id: 'audit-firm', name: 'Cabinet Audit Patrimoine' },
        subscription: null,
        mine: true,
      },
    ],
  },
  [`holders/${I.holder}/file`]: {
    id: 'audit-file',
    status: 'approved',
    approvedAt: AT,
    nextReviewAt: '2027-11-20',
    blocks: [
      block('identity', {
        civility: 'Mme',
        lastName: 'Morvan',
        firstNames: 'Élise',
        birthDate: '1971-06-02',
        birthPlace: 'Rennes',
        birthCountry: 'FR',
        nationalities: ['FR'],
        idDocument: { type: 'identity_card', number: 'AUDIT0000001', expiresOn: '2029-01-10' },
      }),
      block('contact', {
        email: 'audit@example.test',
        phone: '+33 6 00 00 00 00',
        address: { line1: '1 rue de l’Audit', postalCode: '35000', city: 'Rennes', country: 'FR' },
      }),
      block('wealth_and_source_of_funds', {
        professionalStatus: 'employee',
        incomeBand: '50k_to_100k',
        netWealthBand: '300k_to_1m',
        financialAssetsBand: '100k_to_150k',
        sourceOfFunds: ['professional_income', 'savings'],
      }),
      block('tax_residence', { residences: [{ country: 'FR', tin: '0000000000001' }], usPerson: false }),
      block('pep_status', { isPep: false, closeToPep: false }),
      block('bank_details', {
        iban: 'FR00 0000 0000 0000 0000 0000 000',
        bic: 'AUDTFRPPXXX',
        accountHolder: 'Élise Morvan',
      }),
    ],
    requirements: [],
    requests: [],
    // INV-101 (`core`'s PR H): the next update, the debit a change of account suspends, and the
    // adviser's statement of suitability.
    nextUpdate: { dueOn: '2027-11-20', reason: 'review' },
    plannedDebit: {
      amount: 2_040_000,
      date: '2026-12-01',
      fundName: 'Fonds d’audit',
      subscriptionId: I.order,
    },
    suitability: {
      type: 'adviser_attestation',
      doneAt: AT,
      validUntil: '2028-11-20',
      by: { name: 'Bastien Lerouge', firm: 'Cabinet Audit Patrimoine' },
      subscription: { id: I.order, fundName: 'Fonds d’audit' },
    },
  },
  [`holders/${I.holder}/documents`]: [PIECE],
  // The lists of INV-43 as BO-94 holds them by default (`apps/core/src/domain/files/fields.ts`).
  'file-choices': {
    bands: {
      income: ['under_25k', '25k_to_50k', '50k_to_100k', '100k_to_150k', '150k_to_300k', 'over_300k'],
      netWealth: ['under_50k', '50k_to_100k', '100k_to_150k', '150k_to_300k', '300k_to_1m', 'over_1m'],
      financialAssets: ['under_50k', '50k_to_100k', '100k_to_150k', '150k_to_300k', '300k_to_1m', 'over_1m'],
      debtService: ['none', 'under_5k', '5k_to_10k', '10k_to_20k', '20k_to_50k', 'over_50k'],
    },
    sectors: [
      ...'abcdefghijklmnopqrstu'.split('').map((letter) => `naf_${letter}`),
      'art_antiques',
      'precious_metals',
      'gambling',
      'weapons',
      'crypto_assets',
    ],
    proofTypes: ['energy_bill', 'water_bill', 'internet_or_landline_bill', 'tax_notice', 'home_insurance'],
    proofMaxMonths: 3,
  },
  [`holders/${I.holder}/positions`]: {
    holderId: I.holder,
    positions: [
      {
        ...FIGURES,
        id: I.position,
        fund: { id: I.fund, name: FUND.name, shortName: 'FHA', status: 'open', fundType: 'evergreen' },
        shareClass: { id: I.shareClass, code: 'A', isin: 'FR0000000AUD', unitDecimals: 3 },
        unitsScaled: 100_000,
        currency: 'EUR',
        nav: nav('104.200000', '2026-11-13'),
        figuresAt: '2026-11-13',
        firstInvestedOn: '2025-11-14',
        navHistory: FUND.shareClasses[0].navHistory,
        operations: [
          {
            id: 'audit-operation-1',
            type: 'subscription',
            unitsScaled: 100_000,
            amount: 1_000_000,
            currency: 'EUR',
            navValue: '100.000000',
            valueDate: '2025-11-14',
            subscriptionId: 'audit-order-issued',
          },
        ],
      },
    ],
    totals: { ...FIGURES, currency: 'EUR', positions: 1, funds: 1 },
  },
  // INV-26 (#439 step 2): what she may ask on the audit's class, her direct units.
  [`holders/${I.holder}/redemption-terms`]: {
    holderId: I.holder,
    origin: 'direct',
    open: true,
    fund: { id: I.fund, name: FUND.name, shortName: 'FHA' },
    shareClass: {
      id: I.shareClass,
      code: 'A',
      isin: 'FR0000000AUD',
      unitDecimals: 3,
      rounding: 'down',
    },
    heldScaled: 100_000,
    availableScaled: 100_000,
    inRequests: [],
    nav: nav('104.200000', '2026-11-13'),
    availableValue: 1_042_000,
    positionValue: 1_042_000,
    recentUnits: true,
    capBp: 500,
    dates: {
      lastDay: '2026-11-30',
      centralisation: '2026-12-31',
      cutOffAt: '2026-12-31T16:00:00.000Z',
    },
    account: { iban: 'FR0000000000000000000000042', ibanEnd: '042' },
  },
  // INV-26 (D1 `RachatRecue`): her request received, « Annuler ma demande » until 5 pm.
  [`redemption-requests/${I.redemption}`]: {
    id: I.redemption,
    reference: 'RACH-2026-90001',
    status: 'requested',
    kind: 'units',
    allUnits: false,
    unitsScaled: 50_000,
    amount: null,
    currency: 'EUR',
    requestedAt: '2026-11-26T10:00:00.000Z',
    confirmedAt: '2026-11-27T17:42:00.000Z',
    cancelledAt: null,
    executedAt: null,
    servedScaled: null,
    paidAmount: null,
    holder: { id: I.holder, name: 'Audit' },
    preparedBy: { userId: 'audit-adviser', name: 'Julien Abadie', firmId: 'audit-firm', firmName: 'Hélianthe Patrimoine' },
    fund: { id: I.fund, name: FUND.name, shortName: 'FHA' },
    shareClass: { id: I.shareClass, code: 'A', isin: 'FR0000000AUD', unitDecimals: 3 },
    position: { heldScaled: 100_000, value: 1_042_000 },
    nav: nav('104.200000', '2026-11-13'),
    estimate: { unitsScaled: 50_000, amount: 521_000 },
    dates: {
      lastDay: '2026-11-30',
      centralisation: '2026-12-31',
      cutOffAt: '2026-12-31T16:00:00.000Z',
    },
    execution: null,
    outcome: null,
    cancellable: true,
    editable: false,
    updatedAt: '2026-11-16T09:00:00.000Z',
    account: { iban: 'FR0000000000000000000000042', ibanEnd: '042' },
    capped: false,
    codeTo: null,
  },
  // INV-22 (#437, step 2): what the audit's fund names, invented: a company with an estimate, a
  // code-named transaction without a weight.
  [`holders/${I.holder}/look-through`]: {
    lines: [
      {
        name: 'Société Audit Nord',
        isCodeName: false,
        sector: 'Industrie',
        country: 'France',
        exposureCents: 125_040,
        funds: [
          {
            fund: { id: I.fund, name: FUND.name },
            weightBp: 1200,
            weightBasis: 'nav',
            exposureCents: 125_040,
            asOf: '2026-06-30',
            page: 4,
            documentId: I.document,
          },
        ],
      },
      {
        name: 'Projet Audit',
        isCodeName: true,
        sector: null,
        country: null,
        exposureCents: null,
        funds: [
          {
            fund: { id: I.fund, name: FUND.name },
            weightBp: null,
            weightBasis: null,
            exposureCents: null,
            asOf: '2026-06-30',
            page: 5,
            documentId: I.document,
          },
        ],
      },
    ],
    coverage: [
      {
        fund: { id: I.fund, name: FUND.name },
        lines: 2,
        codeNames: false,
        asOf: '2026-06-30',
        document: { id: I.document, title: 'Règlement' },
      },
    ],
    documents: [{ id: I.document, title: 'Règlement' }],
    weightsAsOf: { from: '2026-06-30', to: '2026-06-30' },
    valuesAsOf: { from: '2026-11-13', to: '2026-11-13' },
  },
  // The retail calendar (`UPDATE_TOKEN`) reads its one holder's positions for its fund filter.
  [`holders/${I.updateHolder}/positions`]: {
    holderId: I.updateHolder,
    positions: [],
    totals: { ...FIGURES, currency: 'EUR', positions: 0, funds: 0 },
  },
  // INV-27 and INV-10 (`GET calendar`): a distribution to receive, one announced, a file update,
  // and a past one cancelled; INV-25 (`GET calendar/{id}`): the first one's detail.
  calendar: {
    items: [
      calendarLine({ key: 'audit-line-cancelled', date: '2026-11-18', status: 'cancelled', amount: null, reason: 'Distribution reportée.' }),
      calendarLine({ key: 'audit-line-receive', subjectId: I.event }),
      calendarLine({ key: 'audit-line-announced', date: '2027-01-03', status: 'announced', amount: null }),
      calendarLine({
        key: 'audit-line-file',
        kind: 'file_update',
        date: '2027-02-14',
        status: 'to_do',
        fund: null,
        amount: null,
        perUnit: null,
        example: false,
        reason: 'identity',
      }),
    ],
    next: null,
  },
  [`calendar/${I.event}`]: {
    id: I.event,
    kind: 'distribution',
    eventStatus: 'confirmed',
    status: 'to_receive',
    announcedOn: '2026-11-20',
    dueDate: '2026-12-23',
    example: true,
    tranche: null,
    first: false,
    cancelReason: null,
    fund: { id: I.fund, name: FUND.name, shortName: 'FHA', legalForm: 'FCPR' },
    holder: { id: I.holder, name: 'Élise Morvan' },
    amount: 500_000,
    currency: 'EUR',
    perUnit: '50.000000',
    commitmentShareBp: null,
    lines: [
      {
        shareClass: { id: I.shareClass, code: 'A', unitDecimals: 3 },
        origin: 'advised',
        unitsScaled: 100_000,
        commitmentAmount: null,
        amount: 500_000,
      },
    ],
    commitment: null,
    payments: [
      {
        id: 'audit-event-payment',
        status: 'expected',
        direction: 'outgoing',
        reference: 'DEMO-DIST-AUDIT-1',
        dedicatedIban: null,
        bic: null,
        expectedAmount: 500_000,
        receivedAt: null,
        sentAt: null,
      },
    ],
    holdings: [{ shareClassId: I.shareClass, code: 'A', unitsScaled: 100_000 }],
    notice: { documentId: I.document, title: 'Avis de distribution', publishedAt: '2026-11-20T09:00:00.000Z' },
  },
  // INV-25 for an LP team (D1 `EcheanceAppel`): a call to pay on two commitments, two transfers.
  [`calendar/${I.call}`]: {
    id: I.call,
    kind: 'capital_call',
    eventStatus: 'confirmed',
    status: 'to_pay',
    announcedOn: '2026-11-20',
    dueDate: '2026-12-18',
    example: true,
    tranche: 4,
    first: false,
    cancelReason: null,
    fund: { id: I.fund, name: FUND.name, shortName: 'FHA', legalForm: 'SLP' },
    holder: { id: I.holder, name: 'Élise Morvan' },
    amount: 3_000_000,
    currency: 'EUR',
    perUnit: null,
    commitmentShareBp: 1000,
    lines: [
      { shareClass: null, origin: null, unitsScaled: null, commitmentAmount: 20_000_000, amount: 2_000_000 },
      { shareClass: null, origin: null, unitsScaled: null, commitmentAmount: 10_000_000, amount: 1_000_000 },
    ],
    commitment: { committed: 30_000_000, calledBefore: 9_000_000, calledWith: 12_000_000 },
    payments: [
      {
        id: 'audit-call-payment-1',
        status: 'expected',
        direction: 'incoming',
        reference: 'DEMO-CALL-AUDIT-1',
        dedicatedIban: 'FR00 0000 0000 0000 0269 0101 000',
        bic: 'DEMOFRPPXXX',
        expectedAmount: 2_000_000,
        receivedAt: null,
        sentAt: null,
      },
      {
        id: 'audit-call-payment-2',
        status: 'expected',
        direction: 'incoming',
        reference: 'DEMO-CALL-AUDIT-2',
        dedicatedIban: 'FR00 0000 0000 0000 0269 0102 000',
        bic: 'DEMOFRPPXXX',
        expectedAmount: 1_000_000,
        receivedAt: null,
        sentAt: null,
      },
    ],
    holdings: [],
    notice: null,
  },
  // INV-23: an order to sign, distributions the reports give as a cumul, a subscription done.
  [`holders/${I.holder}/operations`]: {
    items: [
      {
        ...OPERATION,
        id: 'audit-op-order',
        date: '2026-11-24',
        subscriptionId: I.journey,
        status: 'awaiting_signature',
        amount: 2_000_000,
      },
      {
        ...OPERATION,
        id: 'audit-op-distribution',
        date: '2026-06-30',
        type: 'distribution',
        heldScaled: 100_000,
        amount: 15_000,
        cumulative: { asOf: '2026-06-30', perUnit: '150.000000' },
      },
      {
        ...OPERATION,
        id: 'audit-op-subscription',
        date: '2025-11-14',
        subscriptionId: 'audit-order-issued',
        unitsScaled: 100_000,
        navValue: '100.000000',
        amount: 1_000_000,
        example: true,
        navKind: 'nav',
      },
    ],
    filters: {
      funds: [{ id: I.fund, name: FUND.name }],
      types: ['subscription', 'distribution'],
      years: [2026, 2025],
      entities: [],
    },
    next: null,
  },
  subscriptions: {
    items: [order(I.journey, 'awaiting_signature', null), order(I.order, 'approved', AT), ...Object.values(ended)],
  },
  ...Object.fromEntries(
    Object.keys(ended).flatMap((id) => [
      [`subscriptions/${id}`, ended[id]],
      [`subscriptions/${id}/timeline`, endedTimeline[id]],
      [`subscriptions/${id}/payments`, endedPayments[id]],
    ]),
  ),
  [`subscriptions/${I.journey}`]: order(I.journey, 'awaiting_signature', null),
  [`subscriptions/${I.order}`]: order(I.order, 'approved', AT),
  [`subscriptions/${I.direct}`]: {
    ...order(I.direct, 'awaiting_investor', null),
    holderId: I.directHolder,
    channel: 'direct',
    amount: null,
    initiatorUserId: 'audit-client',
    adviserUserId: null,
    kidOpenedAt: null,
    kidOpenedVersion: null,
    actions: ['cancel'],
    // As core holds it from its holder's answers (a United States person, a Swiss account).
    blockedBy: ['us_person', 'outside_eea'],
  },
  // INV-46: the direct order's test as `core` reads it, a first one, every question asked.
  [`subscriptions/${I.direct}/appropriateness`]: {
    regime: 'appropriateness',
    profile: 'evergreen',
    ask: ['K1', 'K2', 'K3', 'K4', 'K5', 'E1', 'E2', 'E3', 'E4', 'O1', 'O2', 'O3'],
    attemptsLeft: 2,
    blocked: false,
    latest: null,
  },
  [`subscriptions/${I.direct}/timeline`]: [
    line(`${I.direct}-created`, 'subscription.created', null, 'awaiting_investor', 'audit-client', 'Élise Morvan'),
  ],
  [`holders/${I.newHolder}`]: {
    id: I.newHolder,
    type: 'person',
    adviserFirmId: null,
    referentAdviserId: null,
    // Her own address and mobile, as `core` gives them to the holder (#284): « Pour vous joindre ».
    person: {
      civility: 'Mme',
      firstNames: 'Élise',
      lastName: 'Morvan',
      email: 'elise.morvan@exemple.fr',
      phone: '+33 6 00 00 00 42',
    },
    file: { id: 'audit-file-new', status: 'draft' },
    referent: null,
    adviserFirm: null,
  },
  [`holders/${I.newHolder}/file`]: {
    id: 'audit-file-new',
    status: 'draft',
    approvedAt: null,
    nextReviewAt: null,
    // INV-43 half answered, with what « Dirigeante d'entreprise » and « Autre » open (D1 v201);
    // the address INV-44 proposes its country from.
    blocks: [
      block('contact', {
        address: { line1: '4 rue des Tanneurs', postalCode: '35000', city: 'Rennes', country: 'FR' },
      }),
      block('wealth_and_source_of_funds', {
        professionalStatus: 'executive',
        company: 'Atelier Morvan',
        profession: 'Gérante de société',
        sector: 'naf_j',
        sourceOfFunds: ['professional_income', 'other'],
        sourceOfFundsDetail: 'Indemnité de départ, en 2024.',
        incomeBand: '50k_to_100k',
      }),
    ],
    requirements: [],
    requests: [],
  },
  [`holders/${I.newHolder}/documents`]: [],
  [`holders/${I.directHolder}`]: {
    id: I.directHolder,
    type: 'person',
    adviserFirmId: null,
    referentAdviserId: null,
    person: {
      civility: 'Mme',
      firstNames: 'Élise',
      lastName: 'Morvan',
      email: 'elise.morvan@exemple.fr',
      phone: '+33 6 00 00 00 42',
    },
    file: { id: 'audit-file-direct', status: 'draft' },
    referent: null,
    adviserFirm: null,
  },
  [`holders/${I.directHolder}/file`]: {
    id: 'audit-file-direct',
    status: 'draft',
    approvedAt: null,
    nextReviewAt: null,
    // Every block typed after its piece, none confirmed yet: INV-48's cards « À confirmer ».
    blocks: [
      typed('identity', {
        civility: 'Mme',
        lastName: 'Morvan',
        firstNames: 'Élise Anne',
        birthDate: '1971-06-02',
        birthPlace: 'Rennes',
        birthDepartment: '35',
        birthCountry: 'FR',
        nationalities: ['FR', 'US'],
        idDocument: {
          type: 'identity_card',
          number: 'AUDIT0000002',
          expiresOn: '2031-06-02',
          documentId: FILED.id,
          backDocumentId: FILED.back,
        },
      }),
      typed('contact', {
        address: { line1: '4 rue des Tanneurs', postalCode: '35000', city: 'Rennes', country: 'FR' },
        proof: { documentId: FILED.proof },
        phone: '+33 6 00 00 00 42',
        email: 'elise.morvan@exemple.fr',
      }),
      typed('wealth_and_source_of_funds', {
        professionalStatus: 'executive',
        company: 'Atelier Morvan',
        profession: 'Gérante de société',
        sector: 'naf_j',
        sourceOfFunds: ['professional_income', 'savings'],
        incomeBand: '50k_to_100k',
        netWealthBand: '150k_to_300k',
        financialAssetsBand: '100k_to_150k',
      }),
      typed('tax_residence', {
        residences: [{ country: 'FR', tin: 'AUDIT0000003' }],
        usPerson: true,
        sameAddress: true,
        selfCertification: true,
      }),
      typed('pep_status', { isPep: false, closeToPep: false }),
      // A visibly fictitious Swiss IBAN: the account outside the EU and the EEA (D1 v214).
      typed('bank_details', {
        iban: 'CH0000000000000000000',
        bic: 'DEMOCHZZXXX',
        accountHolder: 'Élise Morvan',
        documentId: FILED.rib,
      }),
    ],
    requirements: [],
    requests: [],
  },
  [`holders/${I.directHolder}/documents`]: [
    filed(FILED.id, 'identity_document', 'Carte d’identité, recto'),
    filed(FILED.back, 'identity_document', 'Carte d’identité, verso'),
    filed(FILED.proof, 'proof_of_address', 'Facture d’électricité, octobre 2026'),
    filed(FILED.rib, 'bank_statement_header', 'RIB Élise Morvan'),
  ],
  [`subscriptions/${I.held}`]: {
    ...order(I.held, 'awaiting_investor', null),
    reference: 'SOUS-2026-90005',
    holderId: I.heldHolder,
    channel: 'direct',
    initiatorUserId: 'audit-client',
    adviserUserId: null,
    actions: ['cancel'],
    blockedBy: ['us_person'],
  },
  // Her own writes refused by core (409 `holder_case`): neither « sign » nor « ask_change ».
  [`subscriptions/${I.heldAdvised}`]: {
    ...order(I.heldAdvised, 'awaiting_signature', null),
    reference: 'SOUS-2026-90006',
    actions: ['cancel'],
    blockedBy: ['outside_eea'],
  },
  [`subscriptions/${I.heldAdvised}/timeline`]: timeline(I.heldAdvised),
  [`subscriptions/${I.held}/timeline`]: [
    line(`${I.held}-created`, 'subscription.created', null, 'awaiting_investor', 'audit-client', 'Élise Morvan'),
  ],
  [`holders/${I.heldHolder}`]: {
    id: I.heldHolder,
    type: 'person',
    adviserFirmId: null,
    referentAdviserId: null,
    person: {
      civility: 'Mme',
      firstNames: 'Élise',
      lastName: 'Morvan',
      email: 'elise.morvan@exemple.fr',
      phone: '+33 6 00 00 00 42',
    },
    file: { id: 'audit-file-held', status: 'submitted' },
    referent: null,
    adviserFirm: null,
  },
  // Sent after the order was made (each card confirmed then): the order keeps the direct rail.
  [`holders/${I.heldHolder}/file`]: {
    id: 'audit-file-held',
    status: 'submitted',
    approvedAt: null,
    nextReviewAt: null,
    blocks: [
      { ...typed('identity', { civility: 'Mme', firstNames: 'Élise', lastName: 'Morvan', nationalities: ['FR', 'US'] }), confirmedByHolderAt: '2026-11-21T10:12:00.000Z' },
    ],
    requirements: [],
    requests: [],
  },
  // INV-106: her file approved, its update open by a move to Belgium declared on the profile;
  // the proof of address and the new self-certification still owed.
  [`holders/${I.updateHolder}`]: {
    id: I.updateHolder,
    type: 'person',
    adviserFirmId: 'audit-firm',
    referentAdviserId: 'audit-adviser',
    person: {
      civility: 'Mme',
      firstNames: 'Élise',
      lastName: 'Morvan',
      email: 'elise.morvan@exemple.fr',
    },
    file: { id: 'audit-file-update', status: 'update_due' },
    referent: { id: 'audit-adviser', name: 'Bastien Lerouge', email: 'bastien.lerouge@exemple.fr' },
    adviserFirm: { id: 'audit-firm', name: 'Cabinet Audit Patrimoine', city: 'Rennes' },
  },
  [`holders/${I.updateHolder}/file`]: {
    id: 'audit-file-update',
    status: 'update_due',
    approvedAt: AT,
    // As `core` opens it (`openChange`): the review set to the declaration's day, the answer 60
    // days after it, the tax block reopened for a new self-certification.
    nextReviewAt: '2026-11-25',
    blocks: [
      block('identity', {
        civility: 'Mme',
        lastName: 'Morvan',
        birthName: 'Morvan',
        firstNames: 'Élise',
        birthDate: '1971-06-02',
        birthPlace: 'Rennes',
        birthCountry: 'FR',
        nationalities: ['FR'],
        idDocument: { type: 'identity_card', number: 'AUDIT0000001', expiresOn: '2029-01-10' },
      }),
      block('contact', {
        email: 'audit@example.test',
        phone: '+33 6 00 00 00 00',
        address: { line1: '1 rue de l’Audit', postalCode: '35000', city: 'Rennes', country: 'FR' },
      }),
      block('wealth_and_source_of_funds', {
        professionalStatus: 'employee',
        incomeBand: '50k_to_100k',
        netWealthBand: '300k_to_1m',
        financialAssetsBand: '100k_to_150k',
        sourceOfFunds: ['professional_income', 'savings'],
      }),
      {
        ...block('tax_residence', {
          residences: [{ country: 'FR', tin: '0000000000001' }],
          usPerson: false,
          certificationDue: true,
        }),
        version: 2,
      },
      block('pep_status', { isPep: false, closeToPep: false }),
      block('bank_details', {
        iban: 'FR00 0000 0000 0000 0000 0000 000',
        bic: 'AUDTFRPPXXX',
        accountHolder: 'Élise Morvan',
      }),
    ],
    requirements: ['proof_of_address', 'tax_self_certification'].map((kind) => ({
      id: `audit-update-${kind}`,
      investorFileId: 'audit-file-update',
      subscriptionId: null,
      kind,
      addresseeRole: 'investor',
      status: 'requested',
      rejectionReason: null,
      expiresOn: null,
      documentId: null,
      createdAt: '2026-11-25T09:00:00.000Z',
      updatedAt: '2026-11-25T09:00:00.000Z',
    })),
    requests: [],
    update: {
      since: '2026-11-25T09:00:00.000Z',
      change: { kind: 'country', residenceCountry: 'BE', previousCountry: 'FR', declaredOn: '2026-11-25' },
      answerBy: '2027-01-24',
      sentAt: null,
    },
  },
  [`holders/${I.updateHolder}/documents`]: [],
  [`subscriptions/${I.journey}/timeline`]: timeline(I.journey),
  [`subscriptions/${I.order}/timeline`]: timeline(I.order),
  // As core serves them (#68): the form is not stored before its signature (no documentId).
  [`subscriptions/${I.journey}/readings`]: {
    frozen: false,
    documents: [
      { category: 'kid', documentId: I.kid, title: 'DIC', version: '2026-02', pages: 1, page: 1, readAt: AT },
      { category: 'regulation', documentId: I.document, title: 'Règlement', version: '2026-10', pages: 1, page: null, readAt: null },
      { category: 'subscription_form', documentId: null, title: 'Bulletin', version: 'audit-print', pages: 1, page: null, readAt: null },
    ],
  },
  [`subscriptions/${I.order}/payments`]: [PAYMENT],
  [`subscriptions/${I.order}/requests`]: [REQUEST],
  [`subscriptions/${I.order}/requirements`]: [REQUIREMENT],
  [`requests/${I.request}`]: {
    ...REQUEST,
    messages: [
      {
        id: 'audit-message-1',
        authorUserId: 'audit-staff',
        authorName: 'Service investisseurs',
        onBehalfOfHolderId: null,
        body: 'Pouvez-vous joindre un relevé qui montre l’origine des fonds ?',
        documentIds: null,
        createdAt: AT,
      },
    ],
  },
  // A question on her file (BO-24, #934), with no piece: answered by a message, a document or both.
  [`requests/${I.fileRequest}`]: {
    ...REQUEST,
    id: I.fileRequest,
    subscriptionId: null,
    requirementId: null,
    investorFileId: 'audit-file',
    // Hers alone: the page answers 404 a request addressed to anyone but the session's user
    // (`ME.investor` of accessibility-core.mjs, which imports this file).
    addresseeUserId: 'user-lp2-admin',
    subject: 'Précisez l’origine de votre dernier versement',
    messages: [
      {
        id: 'audit-message-file',
        authorUserId: 'audit-staff',
        authorName: 'Service investisseurs',
        onBehalfOfHolderId: null,
        body: 'Pouvez-vous nous préciser l’origine de votre dernier versement ?',
        documentIds: null,
        createdAt: AT,
      },
    ],
  },
  // INV-103 « Sécurité et préférences » (D1 v219): three devices, the notifications as drawn.
  'me/preferences': {
    locale: 'fr',
    appearance: 'auto',
    detailedPortfolio: false,
    demoProfile: false,
  },
  // INV-103 « Supprimer mon compte » (#1105): an account of its own, one order not yet signed.
  'me/erase': { state: 'open', orders: [{ fate: 'cancelled', startedAt: AT }] },
  'me/sessions': {
    demoProfile: false,
    sessions: [
      {
        id: 'audit-session-1',
        kind: 'web',
        device: 'Mac',
        city: null,
        current: true,
        biometrics: null,
        firstSeenAt: AT,
        lastSeenAt: AT,
      },
      {
        id: 'audit-session-2',
        kind: 'app',
        device: 'iPhone',
        city: null,
        current: false,
        biometrics: true,
        firstSeenAt: '2026-09-12T06:41:00.000Z',
        lastSeenAt: '2026-11-19T07:00:00.000Z',
      },
      {
        id: 'audit-session-3',
        kind: 'web',
        device: 'iPad',
        city: null,
        current: false,
        biometrics: null,
        firstSeenAt: '2026-10-02T18:00:00.000Z',
        lastSeenAt: '2026-11-18T20:15:00.000Z',
      },
    ],
  },
  'me/notification-preferences': {
    categories: [
      ['team_requests', true, true],
      ['subscriptions', true, true],
      ['documents', true, false],
      ['calendar', true, true],
      ['redemptions', true, true],
      ['reminders', false, true],
      ['security', true, true],
    ].map(([category, email, push]) => ({ category, email, push, locked: category === 'security' })),
  },
  // INV-03 « Un conseiller vous invite » (#253, #577): a firm's open invitation on her request,
  // so that `/conseiller` and the home's banner are audited. Invented names the seed does not use.
  'adviser-requests': [
    {
      id: 'audit-adviser-request',
      status: 'invited',
      fund: { id: I.fund, name: 'Fonds Horizon Audit', shortName: null },
      requestedAt: '2026-11-28T10:00:00.000Z',
      to: 'firm',
      lastInvitation: {
        id: 'audit-firm-invitation',
        status: 'pending',
        firm: { name: 'Cabinet Audit Conseil', city: 'Nantes' },
        adviser: {
          name: 'Maëlle Quintard',
          gender: 'female',
          email: 'm.quintard@exemple.fr',
          phone: '01 00 00 00 98',
        },
        message:
          'Bonjour Madame,\nSuite à votre demande, je vous propose de vous accompagner.\nMaëlle Quintard',
        sentAt: '2026-12-01T09:30:00.000Z',
        expiresAt: '2099-01-01T00:00:00.000Z',
        answeredAt: null,
      },
    },
  ],
  funds: { items: [FUND] },
  [`funds/${I.fund}`]: FUND,
  assemblies: ASSEMBLIES,
  [`consultations/${I.consultation}`]: CONSULTATION,
  'client-groups/group-quercine': GROUP,
  'client-groups/group-quercine/team': TEAM,
  'client-groups/group-quercine/entity-files': ENTITY_FILES,
  'holders/audit-entity-a/entity-file/update': ENTITY_UPDATE,
  [`subscriptions/${I.institutional}/tunnel`]: TUNNEL,
  [`subscriptions/${I.institutional}/vehicle`]: VEHICLE,
  [`subscriptions/${I.institutional}/vehicle/companies`]: VEHICLE_COMPANIES,
  [`subscriptions/${I.commitment}`]: COMMITMENT_ORDER,
  [`subscriptions/${I.commitment}/tunnel`]: COMMITMENT_TUNNEL,
  [`subscriptions/${I.commitment}/vehicle`]: COMMITMENT_VEHICLE,
  [`subscriptions/${I.commitment}/entity-file`]: ENTITY_FILE,
  [`subscriptions/${I.commitment}/entity-file/identity`]: ENTITY_IDENTITY,
  [`subscriptions/${I.commitment}/entity-file/people`]: ENTITY_PEOPLE,
  [`subscriptions/${I.commitment}/entity-file/tax`]: ENTITY_TAX,
  [`subscriptions/${I.commitment}/entity-file/funds`]: ENTITY_FUNDS,
  [`subscriptions/${I.commitment}/entity-file/ownership`]: ENTITY_OWNERSHIP,
  [`subscriptions/${I.signatures}/entity-file/tax`]: SIGNATURES_TAX,
  // The same file, read by its entity outside any order (#1176): no order, the account alone.
  'holders/audit-entity-b/entity-file': OWN(ENTITY_FILE),
  'holders/audit-entity-b/entity-file/identity': OWN(ENTITY_IDENTITY),
  'holders/audit-entity-b/entity-file/people': OWN(ENTITY_PEOPLE),
  'holders/audit-entity-b/entity-file/tax': OWN(ENTITY_TAX),
  'holders/audit-entity-b/entity-file/funds': OWN(ENTITY_FUNDS),
  'holders/audit-entity-b/entity-file/ownership': OWN(ENTITY_OWNERSHIP),
  'holders/audit-entity-sign/entity-file': SIGNER_OWN(ENTITY_FILE),
  'holders/audit-entity-sign/entity-file/identity': SIGNER_OWN(ENTITY_IDENTITY),
  'holders/audit-entity-sign/entity-file/tax': SIGNER_OWN(SIGNATURES_TAX),
  // « Dossier de la société » (#1247): two companies of hers, their sections lent by this file.
  ...companyReads({
    identity: ENTITY_IDENTITY,
    people: ENTITY_PEOPLE,
    ownership: ENTITY_OWNERSHIP,
    tax: ENTITY_TAX,
    funds: ENTITY_FUNDS,
  }),
  [`subscriptions/${I.signatures}`]: SIGNATURES_ORDER,
  [`subscriptions/${I.signatures}/tunnel`]: SIGNATURES_TUNNEL,
  [`subscriptions/${I.signatures}/vehicle`]: SIGNATURES_VEHICLE,
  [`subscriptions/${I.signatures}/signatories`]: SIGNATORIES,
  [`subscriptions/${I.signatures}/timeline`]: [],
  [`subscriptions/${I.signatures}/readings`]: {
    frozen: true,
    documents: [
      { category: 'kid', documentId: I.kid, title: 'DIC', version: '2026-02', pages: 1, page: 1, readAt: AT },
      { category: 'regulation', documentId: I.document, title: 'Règlement', version: '2026-10', pages: 1, page: 1, readAt: AT },
      { category: 'subscription_form', documentId: null, title: 'Bulletin', version: 'audit-print', pages: 1, page: null, readAt: null },
    ],
  },
  [`subscriptions/${I.commitment}/timeline`]: [
    {
      ...line(`${I.commitment}-accepted`, 'subscription.declarations_accepted', null, null),
      actorUserId: 'user-lp2-admin',
      actorName: 'Lise Audit',
      source: 'investor',
      after: { groups: ['risks', 'capital_calls', 'tax', 'source_of_funds'], version: '2026-12' },
    },
  ],
}

/** Where the stand-in serves a document's file: its download address, as storage would sign it. */
export const filePath = (id) => `/audit-files/${id}.pdf`

/**
 * The answer to `GET /v1/investor/{read}`, or null for a read the fixtures do not hold. `origin`
 * is the stand-in's own address, for a document's download address.
 */
export function investorRead(read, origin) {
  const document = /^documents\/([^/]+)$/.exec(read)?.[1]
  if (document && DOCUMENTS.includes(document))
    return { status: 200, body: { url: `${origin}${filePath(document)}` } }
  return Object.hasOwn(READS, read) ? { status: 200, body: READS[read] } : null
}

/**
 * « Ajouter à mon agenda » (#439 step 1c, #541): `core`'s three calls of the window, as the
 * calendar's `?agenda=1` page makes them. Invented and fixed: a feed token of the right shape
 * that reaches nothing, a QR code's link that names no real address, and an end no run reaches.
 */
export const FEED_ANSWERS = {
  'POST calendar/feed': { status: 200, body: { token: `${'A'.repeat(22)}.${'u'.repeat(43)}` } },
  'GET calendar/feed/preview': {
    status: 200,
    body: {
      entries: [
        { date: '2026-12-23', title: '1vest : distribution (Exemple de démonstration)', detail: '' },
        { date: '2027-01-03', title: '1vest : distribution (Exemple de démonstration)', detail: '' },
      ],
      more: ['file_update'],
    },
  },
  'POST calendar/feed/links': {
    status: 201,
    body: { id: 'audit-link', token: 'q'.repeat(43), expiresAt: '2099-01-01T00:00:00.000Z' },
  },
}

/** The answer to one of the window's calls (`FEED_ANSWERS`), or null for any other. */
export const investorFeed = (method, read) => FEED_ANSWERS[`${method} ${read}`] ?? null

/** INV-03's landing (`core`'s anonymous `GET /v1/invitations/{token}`): an adviser's open invitation. */
export const INVITATION_LANDING = {
  kind: 'client_by_adviser',
  state: 'open',
  email: 'e•••@exemple-demo.fr',
  name: 'Étienne Rouvière',
  message:
    'Bonjour Monsieur Rouvière,\nComme convenu, je vous invite à remplir votre dossier investisseur dans l’espace sécurisé de 1vest. Je reste à votre disposition pour toute question.\nJulien Abadie, Hélianthe Patrimoine',
  invitedBy: 'Julien Abadie',
  byHouse: false,
  expiresAt: '2026-12-14T09:00:00.000Z',
  civility: 'M.',
  firm: { name: 'Hélianthe Patrimoine', city: 'Lyon' },
}
