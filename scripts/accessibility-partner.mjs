import { COMPANY_ID, companyRead } from './accessibility-company.mjs'
import { readFileSync } from 'node:fs'
import { LINES, PACK, PACK_ID } from './accessibility-partner-meeting-packs.mjs'
import {
  AID_FILE,
  AID_IDENTITY_DRAFT,
  AID_IDENTITY_FILE,
  UPDATES_DUE,
} from './accessibility-partner-updates.mjs'
/**
 * The partner portal's reads for the accessibility test (issue #136): what the stand-in of `core`
 * (`scripts/accessibility-core.mjs`) answers for the dashboard, a client's record and an order, so
 * that each screen is audited drawn, not empty. Invented data, with names the seed does not use;
 * the shapes are the domain API's (`apps/partner/src/lib/core.ts`).
 *
 * A route with an `[id]` is reached with one of the ids below (`AUDIT_IDS`): the client's record
 * with its holder, the tracking with an order waiting on a request, the journey's steps with a
 * draft, the attestation with an order whose client asked a change (D2 v116, PAR-32 state 5),
 * « Remplir pour le client » with an order waiting for its client (D2 PAR-33-remplir, #183).
 */

const AT = '2026-11-20T09:30:00.000Z'
const LATER = '2026-11-24T15:05:00.000Z'
const ME = 'user-adviser-admin'
const CLIENT_USER = 'user-audit-client'

export const HOLDER_ID = 'holder-audit'
export const ORDER_ID = 'sub-audit-review'
export const DRAFT_ID = 'sub-audit-draft'
export const CHANGE_ID = 'sub-audit-change'
export const RELATION_ID = 'relation-audit'
export const HOUSEHOLD_ID = 'household-audit'
export const FILL_ID = 'sub-audit-fill'
const DIRECT_ID = 'sub-audit-direct'

/** The id each dynamic route of the partner portal is audited with. */
// Lot 8 (#148): PAR-52 and PAR-53 read what `core`'s services read on the seed (D2 v145).
const PAY = JSON.parse(
  readFileSync(
    new URL(
      '../apps/partner/src/app/(espace)/cabinet/remuneration/remuneration.fixture.json',
      import.meta.url,
    ),
    'utf8',
  ),
)

// PAR-62 and PAR-60's « Attestations annuelles » read what `core` reads on the seed (D2 v148).
const ATTEST = JSON.parse(
  readFileSync(
    new URL('../apps/partner/src/app/(parcours)/attestation/attestation.fixture.json', import.meta.url),
    'utf8',
  ),
)

export const AUDIT_IDS = {
  '/attestation/[year]': String(ATTEST.view.year),
  '/cabinet/remuneration/[id]': PAY.q3.id,
  '/clients/[id]': HOLDER_ID,
  '/souscriptions/[id]': ORDER_ID,
  // PAR-31 step 1 of a draft (« Précédent » from step 2, « Modifier le client ou le fonds »).
  '/souscriptions/[id]/client': DRAFT_ID,
  '/souscriptions/[id]/montant': DRAFT_ID,
  '/souscriptions/[id]/envoi': DRAFT_ID,
  '/souscriptions/[id]/attestation': CHANGE_ID,
  '/clients/[id]/remplir': HOLDER_ID,
  // PAR-21 « Préparer un rachat » on the client's advised class (#439 step 2).
  '/clients/[id]/rachat': `${HOLDER_ID}?part=class-audit-2a`,
  '/clients/relations/[id]': RELATION_ID,
  '/clients/foyers/[id]': HOUSEHOLD_ID,
  '/souscriptions/[id]/remplir': FILL_ID,
  '/fonds/[id]': 'fund-audit-1',
  // PAR-71 « Dossier de rendez-vous » (#437 step 3): the audit's pack, and a new one for each.
  '/rendez-vous/[id]': PACK_ID,
  '/rendez-vous/nouveau/client/[id]': HOLDER_ID,
  '/rendez-vous/nouveau/foyer/[id]': HOUSEHOLD_ID,
}

/** The company a route with a `[company]` is audited on (PAR-22, `accessibility-company.mjs`). */
export const AUDIT_COMPANY = COMPANY_ID

/** PAR-24's steps (`apps/partner/src/lib/client-file.ts`), each audited on the client's file. */
export const AUDIT_STEPS = {
  '/clients/[id]/remplir/[step]': [
    'identite',
    'coordonnees',
    'situation',
    'fiscalite',
    'banque',
    'envoi',
  ],
  // PAR-22's steps (`apps/partner/src/lib/company-file.ts`), each on the client's company.
  '/clients/[id]/societe/[company]/[step]': [
    'identite',
    'detention',
    'personnes',
    'fiscalite',
    'origine',
    'envoi',
  ],
}

const shareClass = (id, code) => ({
  id,
  code,
  isin: null,
  currency: 'EUR',
  minimumAmount: 1_000_000,
  entryFeeCapBp: 300,
  subscriberKinds: ['natural_person', 'legal_person'],
  retailJourneys: true,
  unitDecimals: 4,
})
const FUNDS = [
  {
    id: 'fund-audit-1',
    name: 'Fonds Audit Croissance',
    shortName: 'FAC',
    status: 'open',
    openForSubscription: true,
    shareClasses: [shareClass('class-audit-1a', 'A')],
  },
  // PAR-40: an open fund the firm's agreement does not cover (« Non ouvert à votre cabinet »).
  {
    id: 'fund-audit-3',
    name: 'Fonds Audit Secondaire',
    shortName: 'FAS',
    status: 'open',
    openForSubscription: true,
    shareClasses: [shareClass('class-audit-3a', 'A')],
  },
  {
    id: 'fund-audit-2',
    name: 'Fonds Audit Dette',
    shortName: null,
    status: 'harvesting',
    openForSubscription: false,
    shareClasses: [shareClass('class-audit-2a', 'A')],
  },
]

/**
 * PAR-41: a fund as `GET funds/{id}` gives it, every block of the page filled: its terms, facts,
 * curve, documents (the kit's included), fees and video.
 */
const fundDetail = (fund) => ({
  ...fund,
  code: 'fonds-audit',
  legalForm: 'FCPR',
  fundType: 'evergreen',
  isEltif: false,
  assetClass: 'private_equity',
  texts: { card: { fr: 'Fonds de l’audit, ouvert en continu.', en: 'The audit’s fund, open at all times.' } },
  // PAR-40: the closed fund is held by the firm's clients.
  heldByClients: !fund.openForSubscription,
  sfdrArticle: 8,
  riskIndicator: 6,
  horizonYears: 8,
  lockUpYears: null,
  liquidity: { redemption: 'quarterly', capBp: 500, from: null },
  valuationFrequency: 'monthly',
  dealingCalendar: { rule: { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' } },
  dealing: {
    cutOff: '2026-12-03T11:00:00.000Z',
    dealingDate: '2026-12-03T11:00:00.000Z',
    rule: { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' },
  },
  video: {
    provider: 'vimeo',
    id: '1',
    url: 'https://vimeo.com/1',
    embedUrl: 'https://player.vimeo.com/video/1',
  },
  managementCompany: { id: 'mc-audit', legalName: 'Société de gestion Audit' },
  shareClasses: fund.shareClasses.map((c) => ({
    ...c,
    // The firm's agreement covers the first fund's class only (D2 v137).
    openToFirm: c.id === 'class-audit-1a',
    isin: 'FR0000000001',
    nav: { date: '2026-11-13', value: '112.40' },
    navHistory: [
      { date: '2024-11-14', value: '100.00' },
      { date: '2025-11-13', value: '106.10' },
      { date: '2026-11-13', value: '112.40' },
    ],
    fees: [
      { kind: 'entry', rateBp: 300, basis: 'amount_subscribed', hurdleBp: null, perYear: false, example: false, documentId: null },
      { kind: 'management', rateBp: 200, basis: 'net_assets', hurdleBp: null, perYear: true, example: false, documentId: null },
    ],
    retrocessionBp: c.id === 'class-audit-2a' ? 90 : null,
  })),
  // PAR-41 on a closed fund (D2 v138): the adviser's own client in it, and the firm's others.
  clients: {
    lines: fund.openForSubscription
      ? []
      : [
          {
            holderId: HOLDER_ID,
            name: 'Élise Tramontane',
            shareClassId: 'class-audit-2a',
            code: 'A',
            unitsScaled: 319_000,
            unitDecimals: 3,
            currency: 'EUR',
            nav: { date: '2026-11-13', value: '112.40' },
            value: 3_585_560,
          },
        ],
    otherAdvisers: ['Nadia Ferrand'],
  },
  documents: [
    { id: 'doc-audit-reg', title: 'Règlement', category: 'regulation', mimeType: 'application/pdf', publishedAt: '2026-10-20T10:00:00.000Z', periodEnd: null, shareClassId: null },
    { id: 'doc-audit-kid', title: 'DIC', category: 'kid', mimeType: 'application/pdf', publishedAt: '2026-02-10T10:00:00.000Z', periodEnd: null, shareClassId: fund.shareClasses[0]?.id ?? null },
  ],
})

const HOLDER = {
  id: HOLDER_ID,
  type: 'person',
  adviserFirmId: 'firm-ardeval',
  referentAdviserId: ME,
  referent: { id: ME, name: 'Antoine Bréval', email: 'antoine.breval@example.test' },
  adviserFirm: { id: 'firm-ardeval', name: 'Ardéval Patrimoine', city: 'Nantes' },
  person: { civility: 'Mme', firstNames: 'Élise', lastName: 'Tramontane' },
  organisation: null,
  file: { id: 'file-audit', status: 'approved' },
  // She shows the firm what she subscribed alone (D2 v133).
  directOrdersShownAt: LATER,
  // A household of one: her « Revue annuelle » box (D2 v150 PAR-21, state 1).
  personId: 'person-audit',
  householdId: 'household-audit-1',
}

/** PAR-20's lines: the holder, and a client of another adviser whose review is overdue. */
// A household of two clients, on one line of PAR-20 (D2 v148) and in its file (PAR-21-foyer).
const HOUSEHOLD_LINE = {
  id: HOUSEHOLD_ID,
  name: 'Foyer Valombre',
  members: [
    { firstNames: 'Hector', lastName: 'Valombre' },
    { firstNames: 'Iris', lastName: 'Valombre' },
  ],
}
const HECTOR = {
  id: 'holder-audit-4',
  type: 'person',
  name: 'Hector Valombre',
  referent: { id: ME, name: 'Antoine Bréval' },
  file: { id: 'file-audit-4', status: 'approved', nextReviewAt: '2027-03-01', dueOn: '2027-03-01', due: null, overdue: false },
  awaiting: null,
  value: { amount: 2_400_000, currency: 'EUR', navTo: '2026-09-30' },
  funds: [{ id: 'fund-audit-2', name: 'Fonds Audit Dette', shortName: null }],
  household: HOUSEHOLD_LINE,
}
const VALOMBRE_SAS = {
  ...HECTOR,
  id: 'holder-audit-5',
  type: 'legal_entity',
  name: 'Valombre Conseil',
  file: { id: 'file-audit-5', status: 'update_due', nextReviewAt: '2026-12-20', dueOn: '2026-12-20', due: 'identity', overdue: true },
  value: { amount: 1_100_000, currency: 'EUR', navTo: '2026-09-30' },
}
const HOUSEHOLD = {
  id: HOUSEHOLD_ID,
  name: 'Foyer Valombre',
  referent: { id: ME, name: 'Antoine Bréval' },
  members: [
    {
      personId: 'person-audit-4',
      name: 'Hector Valombre',
      firstNames: 'Hector',
      lastName: 'Valombre',
      civility: 'M.',
      mainContact: true,
      holderId: HECTOR.id,
      signs: [{ holderId: VALOMBRE_SAS.id, name: 'Valombre Conseil', type: 'legal_representative' }],
      owns: [{ holderId: VALOMBRE_SAS.id, name: 'Valombre Conseil', percentBp: 7000 }],
    },
    {
      personId: 'person-audit-6',
      name: 'Iris Valombre',
      firstNames: 'Iris',
      lastName: 'Valombre',
      civility: 'Mme',
      mainContact: false,
      holderId: null,
      signs: [],
      owns: [{ holderId: VALOMBRE_SAS.id, name: 'Valombre Conseil', percentBp: 3000 }],
    },
  ],
  subscribers: [
    {
      holderId: HECTOR.id,
      type: 'person',
      name: 'Hector Valombre',
      legalForm: null,
      registrationNumber: null,
      signatory: { personId: 'person-audit-4', name: 'Hector Valombre', civility: 'M.', type: 'self' },
      owners: [],
      line: HECTOR,
    },
    {
      holderId: VALOMBRE_SAS.id,
      type: 'legal_entity',
      name: 'Valombre Conseil',
      legalForm: 'SAS',
      registrationNumber: '000 000 095 (fictif)',
      signatory: { personId: 'person-audit-4', name: 'Hector Valombre', civility: 'M.', type: 'legal_representative' },
      owners: [
        { name: 'Hector Valombre', percentBp: 7000 },
        { name: 'Iris Valombre', percentBp: 3000 },
      ],
      line: VALOMBRE_SAS,
    },
  ],
  review: {
    year: 2026,
    rows: [
      { personId: 'person-audit-4', outcome: 'done', reviewedOn: '2026-06-23', channel: 'video', report: true, reportId: 'doc-audit-review', recordedBy: 'Antoine Bréval' },
    ],
  },
}
const HOUSEHOLD_OF_ONE = {
  ...HOUSEHOLD,
  id: 'household-audit-1',
  name: null,
  members: [{ ...HOUSEHOLD.members[1], personId: 'person-audit', name: 'Élise Tramontane', firstNames: 'Élise', lastName: 'Tramontane', mainContact: true, holderId: HOLDER_ID, owns: [] }],
  subscribers: [],
  review: { year: 2026, rows: [] },
}

const CLIENTS = {
  scope: 'firm',
  inScope: 4,
  total: 4,
  next: null,
  items: [
    {
      id: HOLDER_ID,
      type: 'person',
      name: 'Élise Tramontane',
      referent: { id: ME, name: 'Antoine Bréval' },
      file: { id: 'file-audit', status: 'approved', nextReviewAt: '2027-11-20', dueOn: '2026-12-15', due: 'wealth_and_source_of_funds', overdue: false },
      awaiting: 'me',
      value: { amount: 5_320_000, currency: 'EUR', navTo: '2026-09-30' },
      funds: [{ id: 'fund-audit-2', name: 'Fonds Audit Dette', shortName: null }],
    },
    {
      id: 'holder-audit-2',
      type: 'person',
      name: 'Basile Orvanne',
      referent: { id: 'user-audit-adviser', name: 'Lucie Montagnac' },
      file: { id: 'file-audit-2', status: 'restricted', nextReviewAt: '2026-10-02', dueOn: '2026-10-02', due: 'identity', overdue: true },
      awaiting: 'client',
      value: null,
      funds: [],
    },
    HECTOR,
    VALOMBRE_SAS,
  ],
}

const FILE = {
  id: 'file-audit',
  status: 'approved',
  approvedAt: AT,
  nextReviewAt: '2027-11-20',
  blocks: [
    { id: 'b1', kind: 'contact', status: 'up_to_date', validUntil: null, data: {} },
    { id: 'b2', kind: 'wealth_and_source_of_funds', status: 'to_update', validUntil: null, data: {} },
    { id: 'b3', kind: 'tax_residence', status: 'up_to_date', validUntil: null, data: { residences: [{ country: 'FR' }] } },
    { id: 'b4', kind: 'identity', status: 'up_to_date', validUntil: '2031-05-02', data: { idDocument: { type: 'id_card', expiresOn: '2031-05-02' } } },
    // The company's account refused (D2 v121, PAR-24 state 6), audited on the bank step.
    { id: 'b5', kind: 'bank_details', status: 'to_update', validUntil: null, data: {}, points: [{ field: 'accountHolder', code: 'company_account', level: 'blocking' }] },
  ],
  // The evidence 1vest asks (PAR-24 state 5), audited on the situation step.
  requirements: [
    { id: 'req-audit', kind: 'wealth_origin_evidence', status: 'requested', createdAt: AT, expiresOn: null, documentId: null, reason: null },
  ],
}

// BO-94's lists of a file as core serves them (`GET file-choices`), its defaults.
const FILE_CHOICES = {
  bands: {
    income: ['under_25k', '25k_to_50k', '50k_to_100k', '100k_to_150k', '150k_to_300k', 'over_300k'],
    netWealth: ['under_50k', '50k_to_100k', '100k_to_150k', '150k_to_300k', '300k_to_1m', 'over_1m'],
    financialAssets: ['under_50k', '50k_to_100k', '100k_to_150k', '150k_to_300k', '300k_to_1m', 'over_1m'],
    debtService: ['none', 'under_5k', '5k_to_10k', '10k_to_20k', '20k_to_50k', 'over_50k'],
  },
  sectors: [...'abcdefghijklmnopqrstu'.split('').map((l) => `naf_${l}`), 'art_antiques', 'precious_metals', 'gambling', 'weapons', 'crypto_assets'],
  proofTypes: ['energy_bill', 'water_bill', 'internet_or_landline_bill', 'tax_notice', 'home_insurance'],
  proofMaxMonths: 3,
  homeInsuranceMonths: 3,
}

const figures = (paidIn, value) => ({
  invested: paidIn,
  entryFees: 0,
  paidIn,
  distributed: 0,
  redeemed: 0,
  value,
  gain: value - paidIn,
  multiple: value / paidIn,
  dpi: 0,
  rvpi: value / paidIn,
  yearlyReturnBp: 410,
})
const POSITIONS = {
  holderId: HOLDER_ID,
  totals: {
    ...figures(7_000_000, 7_400_000),
    currency: 'EUR',
    positions: 2,
    funds: 2,
    directValue: 2_080_000,
  },
  positions: [
    {
      ...figures(5_000_000, 5_320_000),
      id: 'pos-audit-1',
      fund: { id: 'fund-audit-2', name: 'Fonds Audit Dette', shortName: null, status: 'harvesting' },
      shareClass: { id: 'class-audit-2a', code: 'A', isin: null, unitDecimals: 4 },
      unitsScaled: 500_000_000,
      nav: { date: '2026-09-30', value: '106.40' },
      operations: [
        { id: 'op-1', type: 'subscription', unitsScaled: 500_000_000, amount: 5_000_000, currency: 'EUR', valueDate: '2024-03-12', subscriptionId: null },
      ],
      direct: null,
    },
    {
      // Hers alone, shown to the firm (D2 v133): every unit from her direct order.
      ...figures(2_000_000, 2_080_000),
      id: 'pos-audit-2',
      fund: { id: 'fund-audit-1', name: 'Fonds Audit Croissance', shortName: 'FAC', status: 'closed' },
      shareClass: { id: 'class-audit-1a', code: 'A', isin: null, unitDecimals: 0 },
      unitsScaled: 200,
      nav: { date: '2026-09-30', value: '104.00' },
      operations: [
        { id: 'op-2', type: 'subscription', unitsScaled: 200, amount: 2_000_000, currency: 'EUR', valueDate: '2021-07-15', subscriptionId: DIRECT_ID },
      ],
      direct: { unitsScaled: 200, value: 2_080_000 },
    },
  ],
}

const subscription = (id, status, extra = {}) => ({
  id,
  reference: id === ORDER_ID ? 'SOUS-AUDIT-0001' : 'SOUS-AUDIT-0002',
  holderId: HOLDER_ID,
  holderName: 'Élise Tramontane',
  fund: { id: 'fund-audit-1', name: 'Fonds Audit Croissance', shortName: 'FAC' },
  fundId: 'fund-audit-1',
  shareClassId: 'class-audit-1a',
  channel: 'advised',
  amount: 2_500_000,
  currency: 'EUR',
  entryFeeBp: 200,
  status,
  statusKey: `status.partner.${status}`,
  ownerRole: 'initiator',
  ownerUserId: ME,
  initiatorUserId: ME,
  adviserUserId: ME,
  kidOpenedAt: null,
  kidOpenedVersion: null,
  declarationsAccepted: [],
  answers: {},
  signedAt: null,
  statusChangedAt: LATER,
  createdAt: AT,
  actions: [],
  payment: null,
  paymentMethod: {
    method: 'direct_debit',
    directDebitOffered: true,
    threshold: 5_000_000,
    mandate: { reference: 'RUM-AUDIT-1', signedAt: LATER, accountHolder: 'Élise Tramontane', ibanLast4: '0042' },
  },
  ...extra,
})
const ORDER = subscription(ORDER_ID, 'info_requested', {
  ownerRole: 'request_addressee',
  ownerUserId: CLIENT_USER,
  signedAt: LATER,
  actions: ['cancel'],
})
const DRAFT = subscription(DRAFT_ID, 'draft', {
  amount: 2_500_000,
  actions: ['send_to_client', 'complete', 'attest', 'cancel'],
})

const CHANGE = subscription(CHANGE_ID, 'awaiting_adviser', {
  reference: 'SOUS-AUDIT-0003',
  entryFeeBp: 250,
  actions: ['attest', 'send_back', 'cancel'],
})

const FILL = subscription(FILL_ID, 'awaiting_investor', {
  reference: 'SOUS-AUDIT-0004',
  ownerRole: 'investor',
  ownerUserId: CLIENT_USER,
  declarationsAccepted: [{ key: 'risks' }],
  actions: ['send_back', 'cancel'],
})

/** What she subscribed alone and shows the firm (D2 v133): listed, marked, never linked. */
const DIRECT = subscription(DIRECT_ID, 'units_issued', {
  reference: 'SOUS-AUDIT-0005',
  channel: 'direct',
  amount: 2_000_000,
  entryFeeBp: null,
  ownerRole: null,
  ownerUserId: null,
  adviserUserId: null,
  statusChangedAt: '2021-07-15T10:00:00.000Z',
  createdAt: '2021-07-01T10:00:00.000Z',
})

const line = (id, action, actorName, occurredAt, onBehalfOfHolderId = null) => ({
  id,
  action,
  actorUserId: null,
  actorName,
  onBehalfOfHolderId,
  source: 'in_app',
  before: null,
  after: null,
  reason: null,
  occurredAt,
})
const TIMELINE = [
  line('l1', 'subscription.created', 'Antoine Bréval', AT),
  line('l2', 'subscription.attest', 'Antoine Bréval', AT),
  line('l3', 'subscription.signed', 'Élise Tramontane', LATER),
  line('l4', 'subscription.info_requested', '1vest', LATER),
]

/** The order whose client asked a change before signing (INV-52), with their message. */
const CHANGE_TIMELINE = [
  line('c1', 'subscription.created', 'Antoine Bréval', AT),
  line('c1b', 'subscription.attest', 'Antoine Bréval', AT),
  {
    ...line('c2', 'subscription.ask_change', 'Élise Tramontane', LATER),
    before: { status: 'awaiting_signature' },
    after: { status: 'awaiting_adviser' },
    reason: 'Bonjour, nous avions parlé de frais d’entrée à 2 % en rendez-vous, et je lis 2,50 %.',
  },
]

const about = (id, reference) => ({
  type: 'subscription',
  id,
  reference,
  fund: { id: 'fund-audit-1', name: 'Fonds Audit Croissance', shortName: 'FAC' },
})
/** The client's history (PAR-21 « Activité »): the orders' lines, each naming its subject. */
const HOLDER_TIMELINE = {
  items: [
    // Her consent to show the firm her direct orders (D2 v133).
    { ...line('t-consent', 'holder.direct_orders_shown', 'Élise Tramontane', LATER), subject: { type: 'holder', id: HOLDER_ID }, onBehalfOfName: null },
    { ...CHANGE_TIMELINE[2], subject: about(CHANGE_ID, 'SOUS-AUDIT-0003'), onBehalfOfName: null },
    ...TIMELINE.map((l) => ({ ...l, subject: about(ORDER_ID, 'SOUS-AUDIT-0001'), onBehalfOfName: null })),
  ],
  next: null,
}

const REQUEST = {
  id: 'req-audit-1',
  subscriptionId: ORDER_ID,
  investorFileId: null,
  subject: 'Justificatif de domicile de moins de trois mois',
  status: 'open',
  addresseeRole: 'investor',
  addresseeUserId: CLIENT_USER,
  dueOn: '2026-12-08',
  answeredAt: null,
  createdAt: LATER,
  messages: [
    {
      id: 'm1',
      authorUserId: 'user-staff',
      authorName: '1vest',
      onBehalfOfHolderId: null,
      body: 'Le justificatif transmis date de plus de trois mois. Merci d’en déposer un plus récent.',
      documentIds: [],
      createdAt: LATER,
    },
  ],
}

const DOCUMENTS = [
  {
    id: 'doc-audit-1',
    class: 'personal',
    category: 'suitability_report',
    title: 'Déclaration d’adéquation',
    subscriptionId: ORDER_ID,
    mimeType: 'application/pdf',
    sizeBytes: 120_000,
    source: 'in_app',
    publishedAt: null,
  },
]

// A sampling check's requests on the household (#572 step 3d, D2 v194 to v196): one late with
// the report recorded with the review, one answered. The shapes are `apps/partner/src/lib/core.ts`.
const SPOT_REQUESTS = [
  {
    id: 'a5d0c1e2-0000-4000-8000-000000000851',
    checkId: 'a5d0c1e2-0000-4000-8000-000000000850',
    year: 2026,
    householdId: HOUSEHOLD_ID,
    householdName: 'Foyer Tramontane',
    holderId: null,
    state: 'late',
    requestedAt: '2026-12-04T09:15:00.000Z',
    dueOn: '2026-12-06',
    answeredOn: null,
    answeredBy: null,
    thread: [],
    recorded: {
      documentId: 'a5d0c1e2-0000-4000-8000-000000000852',
      title: 'Dossier de rendez-vous du 20/11/2026',
      reviewedOn: '2026-11-20',
    },
    head: 'Mme',
  },
  {
    id: 'a5d0c1e2-0000-4000-8000-000000000853',
    checkId: 'a5d0c1e2-0000-4000-8000-000000000850',
    year: 2026,
    householdId: HOUSEHOLD_ID,
    householdName: 'Foyer Tramontane',
    holderId: null,
    state: 'sent',
    requestedAt: '2026-12-04T09:15:00.000Z',
    dueOn: '2026-12-18',
    answeredOn: '2026-12-05',
    answeredBy: 'Julien Abadie',
    thread: [
      {
        id: 'a5d0c1e2-0000-4000-8000-000000000854',
        at: '2026-12-05T08:40:00.000Z',
        by: 'Julien Abadie',
        from: 'firm',
        body: 'La revue s’est faite par téléphone le 20/11/2026, sans compte rendu écrit.',
        documents: [],
      },
    ],
    recorded: null,
    head: 'Mme',
  },
  // On the client's own sheet (a household of one, D2 v194 9 a): a review with no report, so the
  // drop zone and the message alone (v195 9 b).
  {
    id: 'a5d0c1e2-0000-4000-8000-000000000855',
    checkId: 'a5d0c1e2-0000-4000-8000-000000000850',
    year: 2026,
    householdId: HOUSEHOLD_ID,
    householdName: 'Foyer Tramontane',
    holderId: HOLDER_ID,
    state: 'to_provide',
    requestedAt: '2026-12-04T09:15:00.000Z',
    dueOn: '2026-12-18',
    answeredOn: null,
    answeredBy: null,
    thread: [],
    recorded: null,
    head: 'Mme',
  },
]

const DASHBOARD = {
  scope: 'firm',
  since: AT,
  waiting: [
    {
      kind: 'spot_check_request',
      requestId: SPOT_REQUESTS[0].id,
      householdId: HOUSEHOLD_ID,
      holderId: null,
      name: 'Foyer Tramontane',
      year: 2026,
      dueOn: '2026-12-06',
      late: true,
      subscriptionId: null,
      holderName: null,
      fund: null,
      amount: null,
      currency: null,
      since: '2026-12-04T09:15:00.000Z',
    },
    {
      kind: 'request_from_onevest',
      subscriptionId: ORDER_ID,
      requestId: REQUEST.id,
      subject: REQUEST.subject,
      dueOn: REQUEST.dueOn,
      status: 'info_requested',
      holderId: HOLDER_ID,
      holderName: 'Élise Tramontane',
      fund: ORDER.fund,
      amount: ORDER.amount,
      currency: 'EUR',
      since: LATER,
    },
    {
      kind: 'subscription_to_act',
      subscriptionId: DRAFT_ID,
      status: 'draft',
      holderId: HOLDER_ID,
      holderName: 'Élise Tramontane',
      fund: DRAFT.fund,
      amount: DRAFT.amount,
      currency: 'EUR',
      since: AT,
    },
  ],
  pipeline: [
    { status: 'draft', count: 1, amount: 2_500_000, currency: 'EUR' },
    { status: 'info_requested', count: 1, amount: 2_500_000, currency: 'EUR' },
  ],
  updatesDue: {
    overdue: 0,
    within30Days: 1,
    within90Days: 0,
    clients: [{ holderId: HOLDER_ID, dueOn: '2026-12-15', bucket: 'within30Days', what: 'wealth_and_source_of_funds' }],
  },
  assets: {
    currency: 'EUR',
    total: 5_320_000,
    clients: 1,
    funds: 1,
    navFrom: '2026-09-30',
    navTo: '2026-09-30',
    byFund: [
      { id: 'fund-audit-2', name: 'Fonds Audit Dette', shortName: null, value: 5_320_000, currency: 'EUR' },
      { id: 'fund-audit-1', name: 'Fonds Audit Croissance', shortName: 'FAC', value: 2_080_000, currency: 'EUR', direct: 2_080_000 },
    ],
    direct: 2_080_000,
    directClients: 1,
  },
  activity: [
    {
      kind: 'line',
      id: 'a1',
      action: 'subscription.signed',
      subjectType: 'subscription',
      subjectId: ORDER_ID,
      holderId: HOLDER_ID,
      holderName: 'Élise Tramontane',
      fundId: 'fund-audit-1',
      title: null,
      occurredAt: LATER,
    },
    {
      kind: 'line',
      id: 'a2',
      action: 'holder.direct_orders_shown',
      subjectType: 'holder',
      subjectId: HOLDER_ID,
      holderId: HOLDER_ID,
      holderName: 'Élise Tramontane',
      fundId: null,
      title: null,
      occurredAt: LATER,
    },
  ],
}

/** « Être mis en relation » (PAR-20-relation, D2 v123): a person 1vest proposes, to invite. */
const RELATION = {
  id: RELATION_ID,
  status: 'proposed',
  holderId: null,
  person: {
    civility: 'Mme',
    firstNames: 'Solène',
    lastName: 'Audrain',
    email: 'solene.audrain@example.test',
  },
  requestedAt: AT,
  proposedAt: LATER,
  proposalMessage:
    'Vous avez demandé à être mise en relation avec un conseiller en gestion de patrimoine.',
  adviser: { id: ME, name: 'Antoine Bréval' },
  invitation: null,
}

/** The partner reads of a signed-in session: a status and a body, or null when unknown. */
const ACCOUNT = {
  locale: 'fr',
  appearance: 'auto',
  detailedPortfolio: false,
  contactPhone: '+33 6 39 98 00 90',
  contactEmail: 'conseil@cabinet-audit.example',
  demoProfile: false,
  account: {
    email: 'conseil@cabinet-audit.example',
    firm: { name: 'Cabinet Audit', city: 'Lyon', role: 'adviser' },
    head: 'Responsable Audit',
  },
}
const SETTINGS = {
  categories: [
    ['client_subscriptions', true, true],
    ['onevest_requests', true, true],
    ['payments_units', true, false],
    ['client_files', true, false],
    ['fund_documents', true, false],
    ['security', true, true],
  ].map(([category, inApp, email]) => ({ category, inApp, email, locked: category === 'security' })),
  dailySummaryHour: 8,
}
const SESSIONS = {
  demoProfile: false,
  sessions: [
    {
      id: '00000000-0000-4000-8000-0000000000a1',
      kind: 'web',
      device: 'Windows',
      city: null,
      current: true,
      firstSeenAt: '2026-11-20T08:00:00.000Z',
      lastSeenAt: '2026-11-20T09:30:00.000Z',
    },
    {
      id: '00000000-0000-4000-8000-0000000000a2',
      kind: 'web',
      device: 'iPhone',
      city: null,
      current: false,
      firstSeenAt: '2026-11-18T18:00:00.000Z',
      lastSeenAt: '2026-11-18T18:40:00.000Z',
    },
  ],
}

// PAR-60 « Cabinet », as its head sees it (D2 v144, v145): an only head, a demonstration
// profile, an adviser who may leave, an invitation sent, a household with no referent.
const FIRM = {
  id: 'firm-audit',
  legalName: 'Cabinet Audit',
  registrationNumber: '999 000 009',
  role: 'firm_admin',
  agreement: { signedOn: '2026-01-15', validUntil: '2029-01-14', inForce: true },
  regulatory: { status: 'Conseiller en investissements financiers (CIF)', number: '00 000 009', association: null },
  contact: { address: '1 rue de l’Audit, 69000 Lyon', phone: '+33 4 00 00 00 09', website: null },
  // PAR-61: a colour that was adjusted (state 1) and no logo, so that no image is fetched.
  brand: {
    logo: null,
    accent: { color: '#2a70db', original: '#2f80ed', on: 'white', adjusted: true, fromSite: true },
    prepared: true,
  },
  city: 'Lyon',
  team: [
    { userId: ME, name: 'Responsable Audit', email: 'responsable@cabinet-audit.example', role: 'firm_admin', households: 5, me: true, demoProfile: true },
    { userId: 'user-audit-adviser', name: 'Conseiller Audit', email: 'conseil@cabinet-audit.example', role: 'adviser', households: 8, me: false, demoProfile: true },
    { userId: 'user-audit-invited', name: 'Invité Audit', email: 'invite@cabinet-audit.example', role: 'adviser', households: 0, me: false, demoProfile: false },
  ],
  invitations: [
    { id: '00000000-0000-4000-8000-0000000000b1', name: 'Nouvel Audit', email: 'nouvel@cabinet-audit.example', role: 'adviser', sentAt: AT },
  ],
  unassigned: [{ holderId: 'holder-audit-3', name: 'Foyer Audit' }],
}

/**
 * PAR-27, PAR-10 and PAR-25 (lot 7, #439): the agenda's dates, a few days from the audit's day so
 * that each screen draws its rows, a distribution's « Fonds ouverts pour ce montant », a date to
 * confirm, a file to update and a redemption's centralisation.
 */
const soon = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
const dated = (key, days, over) => ({
  key,
  kind: 'distribution',
  date: soon(days),
  status: 'to_receive',
  subjectId: `event-audit-${key}`,
  holder: { id: HOLDER_ID, name: 'Élise Tramontane', gender: 'female' },
  fund: { id: 'fund-audit-1', name: 'Fonds Audit Croissance', shortName: 'FAC' },
  amount: 250_000,
  currency: 'EUR',
  perUnit: '25.000000',
  units: null,
  tranche: null,
  first: false,
  example: true,
  reason: null,
  adviser: { id: ME, name: 'Antoine Bréval' },
  restricted: false,
  ...over,
})
const CALENDAR = [
  dated('a', 2),
  dated('b', 9, { status: 'announced', amount: null, first: true }),
  dated('c', 20, { kind: 'file_update', status: 'to_do', amount: null, perUnit: null, fund: null, example: false, reason: 'review' }),
  // #439: a redemption the firm prepared, in units, its amount « à confirmer ».
  dated('d', 25, { kind: 'redemption', status: 'redemption_requested', amount: null, perUnit: null, units: { scaled: 5_000, decimals: 3 }, example: false }),
]

/**
 * PAR-21 « Préparer un rachat » (#439 step 2): the terms on the client's advised position, open,
 * and her requests on the « Synthèse », one waiting for her code, one confirmed and the firm's
 * draft (D2 v153 `PAR-21-rachat-etats`, states 5 and 6; D2 v166 8 and 8 bis: « Reprendre »,
 * « Retirer le brouillon », « Un autre brouillon »). Another client's terms are closed: no
 * action drawn.
 */
const REDEEM_CLASS = 'class-audit-2a'
const REDEEM_DATES = { lastDay: soon(20), centralisation: soon(21), cutOffAt: `${soon(21)}T16:00:00.000Z` }
const redeemTerms = (holderId, open) => ({
  holderId,
  origin: 'firm',
  open,
  fund: { id: 'fund-audit-2', name: 'Fonds Audit Dette', shortName: 'FAD' },
  shareClass: { id: REDEEM_CLASS, code: 'A', isin: 'FR0000000000', unitDecimals: 3, rounding: 'down' },
  heldScaled: 50_000,
  availableScaled: 35_000,
  // D2 v166 8 bis: the firm's two open requests and its draft hold the other 15 units.
  inRequests: [
    { id: 'rach-audit-1', reference: 'RACH-2026-90001', status: 'awaiting_confirmation', unitsScaled: 5_000 },
    { id: 'rach-audit-2', reference: 'RACH-2026-90002', status: 'requested', unitsScaled: 5_000 },
    { id: 'rach-audit-3', reference: null, status: 'draft', unitsScaled: 5_000 },
  ],
  nav: { date: '2026-09-30', value: '106.40' },
  availableValue: 372_400,
  positionValue: 532_000,
  recentUnits: true,
  capBp: 500,
  dates: REDEEM_DATES,
  account: { iban: null, ibanEnd: '042' },
})
const redeemLine = (id, status, reference) => ({
  id,
  reference,
  status,
  kind: 'units',
  unitsScaled: 5_000,
  amount: null,
  currency: 'EUR',
  requestedAt: AT,
  confirmedAt: status === 'awaiting_confirmation' || status === 'draft' ? null : LATER,
  shareClass: { id: REDEEM_CLASS, code: 'A', unitDecimals: 3 },
  fund: { id: 'fund-audit-2', name: 'Fonds Audit Dette', shortName: 'FAD' },
})
const REDEEM_LINES = [
  redeemLine('rach-audit-1', 'awaiting_confirmation', 'RACH-2026-90001'),
  redeemLine('rach-audit-2', 'requested', 'RACH-2026-90002'),
  // A draft has no reference until it is sent (D2 v166 8).
  redeemLine('rach-audit-3', 'draft', null),
]
const redeemDetail = (line) => ({
  ...line,
  allUnits: false,
  cancelledAt: null,
  executedAt: null,
  servedScaled: null,
  paidAmount: null,
  holder: { id: HOLDER_ID, name: 'Élise Tramontane' },
  preparedBy: { userId: ME, name: 'Antoine Bréval', firmId: 'firm-audit', firmName: 'Cabinet Audit' },
  shareClass: { ...line.shareClass, isin: 'FR0000000000' },
  position: { heldScaled: 50_000, value: 532_000 },
  nav: { date: '2026-09-30', value: '106.40' },
  estimate: { unitsScaled: 5_000, amount: 53_200 },
  dates: REDEEM_DATES,
  execution: null,
  outcome: null,
  cancellable: line.status !== 'awaiting_confirmation',
  editable: line.status === 'draft',
  updatedAt: '2026-11-16T09:00:00.000Z',
  account: { iban: null, ibanEnd: '042' },
  capped: false,
  codeTo: null,
})

/** PAR-51 as D2 v172 draws Hélianthe's: the agreement in force, three quarters issued. */
const FIRM_DOCUMENTS = {
  firm: { id: 'firm-audit', name: 'Hélianthe Patrimoine' },
  agreements: [
    {
      id: 'terms-audit-1',
      version: 1,
      signedOn: '2026-01-15',
      startsOn: '2026-01-15',
      endsOn: '2029-01-14',
      status: 'in_force',
      signedBy: 'Nadia Ferrand',
      replacedBy: null,
    },
  ],
  statements: [
    ['statement-audit-q3', 'HEL-2026-T3', 3, '2026-07-01', '2026-09-30', '2026-10-15', 271_928, 'issued', null],
    ['statement-audit-q2', 'HEL-2026-T2', 2, '2026-04-01', '2026-06-30', '2026-07-15', 262_302, 'paid', '2026-08-20'],
    ['statement-audit-q1', 'HEL-2026-T1', 1, '2026-01-01', '2026-03-31', '2026-04-15', 217_410, 'paid', '2026-05-20'],
  ].map(([id, number, q, start, end, issuedOn, amountBeforeTax, status, paidOn]) => ({
    id,
    number,
    period: { start, end, year: 2026, q },
    issuedOn,
    amountBeforeTax,
    status,
    paidOn,
    invoice: status === 'issued' ? null : { issuer: 'onevest', documentId: null },
  })),
  nextIssuedOn: '2027-01-15',
}

export function partnerRead(path) {
  const ok = (body) => ({ status: 200, body })
  const p = path.replace(/^\/v1\/partner\//, '')
  if (p === 'dashboard') return ok(DASHBOARD)
  if (p === 'spot-check-requests') return ok(SPOT_REQUESTS)
  // The companies whose file holds a report the adviser answers (#1247, D2 v212): none here.
  if (p === 'company-reports') return ok([])
  // PAR-26 « Mises à jour à obtenir » (#574).
  if (p === 'updates-due') return ok(UPDATES_DUE)
  if (p === `meeting-packs/${PACK_ID}`) return ok(PACK(HOLDER_ID, 'Élise Tramontane'))
  if (p === `clients/${HOLDER_ID}/meeting-packs`) return ok(LINES())
  if (p === `households/${HOUSEHOLD_ID}/meeting-packs`) return ok(LINES())
  if (p === 'calendar') return ok({ items: CALENDAR, next: null, pending: [] })
  if (p === 'funds') return ok({ items: FUNDS.map(fundDetail) })
  if (p === 'holders') return ok(CLIENTS)
  if (p === 'subscriptions') return ok({ items: [ORDER, DRAFT, CHANGE, DIRECT] })
  if (p === `holders/${HOLDER_ID}`) return ok(HOLDER)
  // PAR-80-aide (D2 v146): the firm's 1vest contact, the messages kept in the demo.
  if (p === 'contact-requests/channel') {
    return ok({
      forwarded: false,
      contact: {
        name: 'Contact Audit',
        role: 'partner_relations',
        email: 'relations.audit@exemple-demo.fr',
        phone: null,
      },
    })
  }
  // Step 1 of a draft (#1241): the audit's client, file in order, every published part open to it.
  if (p === `holders/${HOLDER_ID}/start-options`) {
    return ok({
      fileRestricted: false,
      restrictedAt: null,
      classes: FUNDS.flatMap((f) => f.shareClasses.map((c) => ({ shareClassId: c.id, refused: null }))),
    })
  }
  // PAR-21 « Messages » (D2 v214 state 1, #1258): one message, read, with its attachment.
  if (p === `clients/${HOLDER_ID}/messages`) {
    return ok({
      unread: 0,
      items: [
        {
          id: '00000000-0000-4000-8000-000000001258',
          reference: 'DEM-2026-00021',
          createdAt: '2026-12-15T15:05:00.000Z',
          subject: 'subscription',
          message: 'Bonjour, je ne retrouve pas le bulletin signé dans mon espace.',
          attachment: { name: 'capture-espace.png', mimeType: 'image/png', sizeBytes: 245760 },
          author: {
            name: 'Corentin Mercadier',
            email: 'c.mercadier@exemple-demo.fr',
            phone: null,
            member: false,
            role: null,
          },
          subscription: null,
          unread: false,
          recipient: true,
        },
      ],
      // #1307 state 5: the client writes for no company.
      entities: [],
    })
  }
  // #1307 (D2 v217): the companies a client or household page hosts, with no message yet.
  if (/^clients\/holder-audit-\d+\/messages$/.test(p)) {
    return ok({ items: [], unread: 0, entities: [], page: null })
  }
  // PAR-21 « Contact » (D2 v178 `PAR-26-suite` state 15 a): invited, « Renvoyer » held.
  if (p === `holders/${HOLDER_ID}/contact`) {
    return ok({
      person: {
        name: 'Corentin Mercadier',
        lastName: 'Mercadier',
        civility: 'M.',
        email: 'c.mercadier@exemple-demo.fr',
        phone: '+33 6 00 00 00 58',
        holderId: null,
      },
      for: null,
      firm: 'Cabinet Abadie Patrimoine',
      pending: null,
      space: 'invited',
      invitedAt: '2026-12-06T09:12:00.000Z',
      resendAt: '2026-12-08T09:12:00.000Z',
      lastSignInAt: null,
      account: false,
      editable: true,
      invite: 'update',
    })
  }
  // PAR-21 state 4, « Rémunération perçue sur ce client » (D2 v203 4 c): the firm head's (#148).
  if (p === `holders/${HOLDER_ID}/remuneration`)
    return ok({
      year: 2026,
      entryFees: 0,
      retrocessions: 3_231,
      pending: 3_231,
      quarters: [3],
      feeToCome: false,
      since: { on: '2026-08-16', by: 'arrival' },
    })
  if (p === `holders/${HOLDER_ID}/positions`) return ok(POSITIONS)
  if (p === `holders/${HOLDER_ID}/documents`) return ok(DOCUMENTS)
  // PAR-50 opens on the first client by name, who has no document yet (its state 1).
  if (p === 'holders/holder-audit-2/documents') return ok([])
  // PAR-80 « Profil et préférences » and PAR-11's side box: the account, its devices, its settings.
  if (p === 'me/preferences') return ok(ACCOUNT)
  if (p === 'me/notification-preferences') return ok(SETTINGS)
  if (p === 'me/sessions') return ok(SESSIONS)
  if (p === 'firm') return ok(FIRM)
  if (p === 'firm/remuneration') return ok(PAY.remuneration)
  if (p === `firm/statements/${PAY.q3.id}`) return ok(PAY.q3)
  // PAR-51 « Documents du cabinet » on PAR-50, for the firm's head (#575, D2 v172).
  if (p === 'firm/documents') return ok(FIRM_DOCUMENTS)
  if (p === 'firm/attestations') return ok(ATTEST.list)
  if (p === `firm/attestations/${ATTEST.view.year}`) return ok(ATTEST.view)
  if (p === 'me/summary') return ok({ subscriptions: 3, requests: 1, unread: 2 })
  if (p === 'files/file-audit') return ok(FILE)
  // « Aider le client » on PAR-26 (#574, D2 v173 `PAR-26-suite` state 3).
  if (p === `files/${AID_FILE.id}`) return ok(AID_FILE)
  // On an identity piece, from the adviser's draft (D2 v184 `PAR-26-aide` 18 e).
  if (p === `files/${AID_IDENTITY_FILE.id}`) return ok(AID_IDENTITY_FILE)
  if (p === `files/${AID_IDENTITY_FILE.id}/aid-draft/identity`) return ok(AID_IDENTITY_DRAFT)
  if (p === 'file-choices') return ok(FILE_CHOICES)
  if (p === `holders/${HOLDER_ID}/timeline`) return ok(HOLDER_TIMELINE)
  if (p === `subscriptions/${ORDER_ID}`) return ok(ORDER)
  if (p === `subscriptions/${DRAFT_ID}`) return ok(DRAFT)
  if (p === `subscriptions/${CHANGE_ID}`) return ok(CHANGE)
  if (p === `subscriptions/${CHANGE_ID}/timeline`) return ok(CHANGE_TIMELINE)
  if (p === `subscriptions/${CHANGE_ID}/requests`) return ok([])
  if (p === `subscriptions/${FILL_ID}`) return ok(FILL)
  if (p === `subscriptions/${FILL_ID}/timeline`) return ok(TIMELINE.slice(0, 1))
  if (p === `subscriptions/${ORDER_ID}/timeline`) return ok(TIMELINE)
  if (p === `subscriptions/${DRAFT_ID}/timeline`) return ok(TIMELINE.slice(0, 1))
  if (p === `subscriptions/${ORDER_ID}/requests`) return ok([REQUEST])
  if (p === `subscriptions/${DRAFT_ID}/requests`) return ok([])
  // PAR-31 step 2 before the entry (#897): the class's minimum, no maximum, fees taken.
  if (p === `subscriptions/${DRAFT_ID}/amount-limits`)
    return ok({
      minimum: 1_000_000,
      minimumUnits: null,
      minimumBasis: 'initial',
      floor: 0,
      maximum: null,
      subscribedInFund: 0,
      pendingInFund: 0,
      inClass: false,
      inFund: false,
      waived: false,
      least: 1_000_000,
      most: null,
      noDistributionFee: false,
    })
  if (p === `requests/${REQUEST.id}`) return ok(REQUEST)
  if (p === `adviser-requests/${RELATION_ID}`) return ok(RELATION)
  if (p === `households/${HOUSEHOLD_ID}`) return ok(HOUSEHOLD)
  if (p === 'households/household-audit-1') return ok(HOUSEHOLD_OF_ONE)
  // « Foyer à rejoindre » (D2 v150 state 4), behind « Rattacher à un foyer » on a client's file.
  if (p === 'households') {
    return ok([
      {
        id: HOUSEHOLD_ID,
        name: 'Foyer Valombre',
        clients: [
          { personId: 'person-audit-4', firstNames: 'Hector', lastName: 'Valombre', civility: 'M.' },
          { personId: 'person-audit-6', firstNames: 'Iris', lastName: 'Valombre', civility: 'Mme' },
        ],
        referent: { id: ME, name: 'Antoine Bréval' },
      },
    ])
  }
  if (p === `holders/${HECTOR.id}/timeline` || p === `holders/${VALOMBRE_SAS.id}/timeline`) {
    return ok([])
  }
  // The household's tabs read each subscriber's own file (D2 v148 PAR-21-foyer).
  const member = /^holders\/(holder-audit-[45])(\/positions|\/documents)?$/.exec(p)
  if (member) {
    const company = member[1] === VALOMBRE_SAS.id
    if (member[2] === '/positions') return ok(POSITIONS)
    if (member[2] === '/documents') return ok([])
    return ok({
      ...HOLDER,
      id: member[1],
      type: company ? 'legal_entity' : 'person',
      person: company ? null : { civility: 'M.', firstNames: 'Hector', lastName: 'Valombre' },
      organisation: company ? { legalName: 'Valombre Conseil', legalForm: 'SAS' } : null,
      file: { id: `file-${member[1].slice(7)}`, status: company ? 'update_due' : 'approved' },
      directOrdersShownAt: null,
      personId: company ? null : 'person-audit-4',
      householdId: HOUSEHOLD_ID,
    })
  }
  const redeem = /^holders\/([^/]+)\/redemption-(terms|requests)$/.exec(p)
  if (redeem?.[2] === 'terms') return ok(redeemTerms(redeem[1], redeem[1] === HOLDER_ID))
  if (redeem) return ok({ items: redeem[1] === HOLDER_ID ? REDEEM_LINES : [], next: null })
  const request = REDEEM_LINES.find((l) => p === `redemption-requests/${l.id}`)
  if (request) return ok(redeemDetail(request))
  const memberFile = /^files\/(file-audit-[45])$/.exec(p)
  if (memberFile) return ok({ ...FILE, id: memberFile[1] })
  const fund = /^funds\/([^/]+)$/.exec(p)
  if (fund) {
    const found = FUNDS.find((f) => f.id === fund[1])
    return found ? ok(fundDetail(found)) : null
  }
  return companyRead(p, HOLDER, FILE)
}
