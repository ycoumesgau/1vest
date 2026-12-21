/**
 * BO-50 « Cabinets » and BO-51, the firm's record (#572, steps 3a and 3f), for the accessibility
 * test: two partner firms of the audit (no name of the seed), one with its agreement, rates,
 * advisers, clients and issued units as D3 v145 and v176 draw them, and the next version of its
 * agreement (step 3c), the other ended; a third, with no agreement, opens « Première convention »
 * (D3 v187 `BO-51-premiere-convention`). The firm
 * whose orders `subscriptions` lists is audited on « Souscriptions ». The shapes are
 * `apps/backoffice/src/lib/firms.ts`.
 */

export const FIRM_ID = '5a0c3e71-8b24-4d9f-a6e1-2c7b9f0d4e18'
/** The firm of the order that the stand-in's `subscriptions` lists, for « Souscriptions ». */
export const ORDERS_FIRM_ID = 'b41a5d92-6622-404f-a886-3fa791071879'
const ENDED_ID = '5a0c3e71-8b24-4d9f-a6e1-2c7b9f0d4e19'
/** A firm with no agreement yet, read by its address only (step 3c, D3 v187). */
export const NONE_ID = '5a0c3e71-8b24-4d9f-a6e1-2c7b9f0d4e1a'

const line = {
  id: FIRM_ID,
  name: 'Cabinet Orvalis Conseil',
  city: 'Lyon',
  regulatoryNumber: '00 000 091',
  clients: 4,
  assets: { amount: 84650000, currency: 'EUR', navTo: '2026-11-13' },
  inProgress: 3,
  agreement: { status: 'in_force', since: '2026-01-15', endsOn: null, version: 2 },
  held: 1,
  accountToCheck: false,
}

const rule = (feeBp, maxBp, pureRegistered, base) => ({
  feeBp,
  base,
  unit: 'pct_of_fee',
  maxBp,
  pureRegistered,
  source: 'Fund rules of the audit, art. 22.1 and 22.4',
  article: '22.4',
})
const rate = (id, name, shortName, code, open, entry, retro, r, check) => ({
  shareClassId: id,
  fund: { id: `fund-${id}`, name, shortName },
  classCode: code,
  open,
  entryFeeBp: open ? entry : null,
  entryFeeMaxBp: open ? entry : null,
  retrocessionBp: retro,
  rule: r,
  check,
})

const ended = {
  id: ENDED_ID,
  name: 'Cabinet Ternelle Finance',
  city: 'Nantes',
  regulatoryNumber: null,
  clients: 4,
  assets: { amount: 62000000, currency: 'EUR', navTo: '2026-09-30' },
  inProgress: 0,
  agreement: { status: 'ended', since: '2023-07-01', endsOn: '2026-06-30', version: 1 },
  held: 0,
}

const home = (id, name, holders) => ({ id, name, holders })
const ADVISERS = { 'adviser-1': 'Lucie Arnavon', 'adviser-2': 'Bastien Ollières' }
const client = (id, type, name, household, referent, fileStatus, amount, direct, inProgress, held = false) => ({
  id,
  type,
  name,
  household,
  referent: referent ? { id: referent, name: ADVISERS[referent] } : null,
  fileStatus,
  held: held || amount !== null,
  assets: amount === null ? null : { amount, currency: 'EUR', navTo: '2026-11-13' },
  direct,
  inProgress,
})

const record = {
  runsRemuneration: true,
  ...line,
  head: { name: 'Lucie Arnavon', civility: 'Mme' },
  profile: {
    legalForm: 'SAS',
    registrationNumber: '000 000 091',
    regulatedStatus: 'Conseiller en investissements financiers',
    email: 'contact@cabinet-exemple.example',
    contact: { name: 'Aubin Exemple', civility: 'M.', role: 'sales' },
  },
  advisers: 2,
  households: 3,
  terms: {
    version: 2,
    model: 'retrocession',
    frequency: 'quarterly',
    minimumAmount: 5000,
    invoicingMode: 'self_billing',
  },
  versions: [
    {
      id: 'terms-2',
      version: 2,
      signedOn: '2026-01-12',
      startsOn: '2026-01-15',
      endsOn: null,
      state: 'in_force',
    },
    {
      id: 'terms-1',
      version: 1,
      signedOn: '2024-03-04',
      startsOn: '2024-03-04',
      endsOn: '2026-01-14',
      state: 'replaced',
    },
  ],
  rates: [
    rate('c1', '1vest Capital Europe 3', 'VCE 3', 'A', true, 400, 81, rule(180, 5000, false, 'nav_share'), 'below'),
    rate('c2', '1vest Founders Club 3', 'VFC 3', 'A', true, 400, null, null, 'at'),
    rate('c3', '1vest Yield Credit', 'VYC', 'A1', true, 200, null, null, 'at'),
    rate('c4', 'Qorval Founders Club', 'QFC', 'A', false, null, 80, rule(250, 3600, true, 'subscriptions_net'), 'below'),
  ],
}

const ISSUED = [
  {
    subscriptionId: 'issued-1',
    reference: 'SOU-2026-0412',
    holder: { id: 'h-1', name: 'Aurore Delvaux' },
    adviser: 'Lucie Arnavon',
    fund: { id: 'fund-c1', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
    classCode: 'A',
    amount: 3953500,
    currency: 'EUR',
    unitsScaled: 250000,
    unitDecimals: 3,
    nav: '158.140000',
    issuedOn: '2026-10-16',
  },
]

// « Historique » (step 3e, D3 v201 `BO-51-historique`): the canvas's ten lines of the 12 months,
// each kind of « Par », and a day of effect. The shapes are `apps/backoffice/src/lib/firm-history.ts`.
const SARAH = {
  type: 'user',
  id: 'staff-mo',
  name: 'Sarah Benali',
  civility: 'Mme',
  audience: 'backoffice',
  staffRoles: ['middle_office'],
  firmRole: null,
}
const NADIA = {
  type: 'user',
  id: 'adviser-admin',
  name: 'Nadia Ferrand',
  civility: 'Mme',
  audience: 'partner',
  staffRoles: [],
  firmRole: 'firm_admin',
}
const ORG = { type: 'organisation', id: 'firm' }
const hist = (id, occurredAt, action, kind, actor, detail, subject) => ({
  id,
  occurredAt,
  timed: true,
  action,
  kind,
  by: actor === NADIA ? 'firm' : 'onevest',
  source: actor === NADIA ? 'in_app' : 'backoffice',
  actor,
  reason: null,
  subject: subject ?? { type: 'retro_statement', id: `st-${id}` },
  detail,
})
const HISTORY = {
  items: [
    hist('a26', '2026-11-28T09:14:00.000Z', 'quality_attestation.sent', 'attestations', NADIA, { year: 2026, version: 1, toRead: true }, ORG),
    hist('t3', '2026-10-15T07:12:00.000Z', 'retro_statement.issued', 'statements', SARAH, { number: 'HEL-2026-T3', amount: 271928, holdReasons: ['attestation_missing'], periodStart: '2026-07-01', periodEnd: '2026-09-30' }),
    hist('t2p', '2026-08-20T08:30:00.000Z', 'retro_statement.paid', 'statements', SARAH, { number: 'HEL-2026-T2', amount: 262302, ibanEnd: '0042' }),
    hist('t2', '2026-07-15T07:05:00.000Z', 'retro_statement.issued', 'statements', SARAH, { number: 'HEL-2026-T2', amount: 262302, periodStart: '2026-04-01', periodEnd: '2026-06-30' }),
    hist('t1p', '2026-05-20T08:30:00.000Z', 'retro_statement.paid', 'statements', SARAH, { number: 'HEL-2026-T1', amount: 217410 }),
    hist('t1', '2026-04-15T07:20:00.000Z', 'retro_statement.issued', 'statements', SARAH, { number: 'HEL-2026-T1', amount: 217410, periodStart: '2026-01-15', periodEnd: '2026-03-31' }),
    hist('a25r', '2026-01-22T15:10:00.000Z', 'quality_attestation.read', 'attestations', SARAH, { year: 2025 }, ORG),
    hist('a25', '2026-01-22T08:30:00.000Z', 'quality_attestation.sent', 'attestations', NADIA, { year: 2025, version: 1 }, ORG),
    {
      id: 'v2-in-force',
      occurredAt: '2026-01-15T00:00:00.000Z',
      timed: false,
      action: 'distribution_terms.in_force',
      kind: 'agreement',
      by: 'auto',
      source: 'agreement',
      actor: { type: 'system' },
      reason: null,
      subject: { type: 'distribution_terms', id: 'v2' },
      detail: { version: 2, startsOn: '2026-01-15', previousVersion: 1, previousEndsOn: '2026-01-14' },
    },
    hist('v2', '2026-01-12T14:20:00.000Z', 'distribution_terms.version_saved', 'agreement', SARAH, { version: 2, signedOn: '2026-01-12', startsOn: '2026-01-15', rates: [{ fund: 'VCE 3', field: 'retro', from: 4000, to: 4500 }] }, { type: 'distribution_terms', id: 'v2' }),
  ],
  total: 10,
  inPeriod: 10,
  all: 38,
  openedOn: '2024-03-04',
  lastOn: '2026-11-28',
  kinds: ['agreement', 'statements', 'attestations', 'advisers', 'clients', 'suspension', 'profile'],
  page: 1,
  perPage: 25,
}

// « Rémunération » (step 3b, D3 v145 `BO-51-remuneration`, `BO-51-compte`; 3b2, v182): a statement held by
// the firm's new account alone, two paid (one on the former account), the attestation received
// and its joined list. The shapes are `apps/backoffice/src/lib/firm-remuneration.ts`.
const BILLING = {
  state: 'to_check',
  country: 'FR',
  ibanEnd: '0091',
  iban: 'FR7600000000000000000000091',
  ibanValid: true,
  sepa: true,
  elsewhere: false,
  changedOn: '2026-10-02',
  verified: null,
  change: {
    at: '2026-10-02T10:00:00.000Z',
    userId: 'adviser-1',
    name: 'Lucie Arnavon',
    civility: 'Mme',
    documentId: '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e42',
    method: 'email_code',
    asRead: true,
    read: { accountHolder: 'Cabinet Orvalis Conseil', ibanEnd: '0091' },
    previous: { ibanEnd: '0057', country: 'FR', verifiedOn: '2026-01-20' },
  },
  refused: null,
}
const statement = (q, start, end, issuedOn, amount, status, paidOn, holdReasons, holds = []) => ({
  id: `5a0c3e71-8b24-4d9f-a6e1-2c7b9f0d4e2${q}`,
  number: `ORV-2026-T${q}`,
  period: { start, end, year: 2026, q },
  issuedOn,
  amountBeforeTax: amount,
  status,
  holdReasons,
  paidOn,
  firm: { id: FIRM_ID, name: line.name },
  lineCount: 3,
  vatBp: 2000,
  vat: Math.round(amount / 5),
  amountWithTax: amount + Math.round(amount / 5),
  invoice: {
    number: `AF-2026-T${q}-0091`,
    issuer: 'onevest',
    mode: 'self_billing',
    documentId: null,
    receivedAt: null,
    receivedBy: null,
  },
  approvedAt: null,
  payment: { vatRegime: 'standard' },
  firmName: line.name,
  issuedBy: null,
  threshold: 500000,
  secondNeeded: false,
  approvals: { first: null, second: null },
  secondRight: { yours: false, holders: [] },
  paid: null,
  deposit: null,
  agreement: { status: 'in_force', startsOn: '2026-01-15', endsOn: null },
  attestation: { year: 2026, status: 'sent', signedAt: '2026-01-14T09:00:00.000Z' },
  billing: BILLING,
  // Step 3b2 (#770): every reason it waits, derived by `core`, and the day its attestation lifted it.
  holds,
  released: null,
})
const review = (outcome, reviewedOn, channel) => ({ outcome, reviewedOn, channel })
const household = (id, name, sortName, people, lines, referent, reportId) => ({
  householdId: `home-${id}`,
  name,
  sortName,
  grouped: people.length > 1,
  clients: people.map(([first, last, r], i) => ({
    personId: `p-${id}-${i}`,
    name: `${first} ${last}`,
    ...r,
  })),
  subscribers: lines.length,
  referent,
  lines,
  holderId: `h-${id}`,
  people: people.map(([first, last], i) => ({ personId: `p-${id}-${i}`, firstNames: first, lastName: last })),
  reportId,
})
const DONE = review('done', '2026-06-23', 'video')
/** The report a household answered with (step 3d): its answer and its thread's only message. */
const REPORT_ANSWER = {
  id: 'message-1',
  on: '2026-12-04',
  by: 'Lucie Arnavon',
  role: 'firm_admin',
  body: 'Compte rendu de la revue du 23/06/2026.',
  documents: [{ id: '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e43', name: 'Compte rendu Delvaux', pages: 2 }],
}

const LIST = [
  household('1', 'Foyer Delvaux', 'Delvaux', [['Aurore', 'Delvaux', DONE], ['Gaspard', 'Delvaux', DONE]], [
    { name: 'Aurore Delvaux', company: false, report: true, ...DONE },
    { name: 'Delvaux Holding', company: true, report: false, ...DONE },
  ], 'Lucie Arnavon', '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e41'),
  household('4', 'Maïwenn Corlay', 'Corlay', [['Maïwenn', 'Corlay', review('offered_no_answer', '2026-10-02', 'mail')]], [
    { name: 'Maïwenn Corlay', company: false, report: false, ...review('offered_no_answer', '2026-10-02', 'mail') },
  ], 'Bastien Ollières', null),
  household('5', 'Odilon Fréville', 'Fréville', [['Odilon', 'Fréville', review('offered_declined', '2026-09-05', 'phone')]], [
    { name: 'Odilon Fréville', company: false, report: false, ...review('offered_declined', '2026-09-05', 'phone') },
  ], null, null),
]
const REMUNERATION = {
  firm: { id: FIRM_ID, name: line.name, vatRegime: 'standard' },
  statements: [
    statement(3, '2026-07-01', '2026-09-30', '2026-10-15', 31845, 'issued', null, ['bank_details_unverified'], [
      { code: 'account_to_check', since: '2026-10-02', changedOn: '2026-10-02' },
    ]),
    statement(2, '2026-04-01', '2026-06-30', '2026-07-15', 29410, 'paid', '2026-08-18', []),
    statement(1, '2026-01-15', '2026-03-31', '2026-04-15', 18230, 'paid', '2026-05-20', []),
  ],
  held: { count: 1, since: '2026-10-15' },
  acts: true,
  paid: { year: 2026, amount: 47640 },
  year: 2026,
  attestation: {
    id: 'attestation-2026',
    year: 2026,
    version: 1,
    status: 'sent',
    signedAt: '2026-11-28T15:00:00.000Z',
    signer: { name: 'Lucie Arnavon', civility: 'Mme' },
    read: null,
    services: { statement: true, range: true, other: null },
    correctionReason: null,
    replaced: null,
    counts: { households: 3, clients: 4, subscribers: 4, done: 1, declined: 1, noAnswer: 1 },
    list: LIST,
    // Step 3d (D3 v200 `BO-51-sondage-suivi`): one check of two households, one answered by
    // its report, one late; the third never asked. The shapes are `apps/backoffice/src/lib/spot-check.ts`.
    spotChecks: {
      settings: { draw: 3, horizonDays: 60, defaultDays: 14 },
      checks: [
        {
          id: 'check-1',
          requestedOn: '2026-12-01',
          requestedBy: 'Sarah Benali',
          dueOn: '2026-12-07',
          closed: false,
          closedOn: null,
          closedBy: null,
          reopenedOn: null,
          relaunched: [],
          households: 2,
          waiting: 0,
          late: 1,
          reports: 1,
          messages: 0,
          unanswered: 0,
          lastAnswerOn: '2026-12-04',
          closable: true,
        },
      ],
      households: {
        'home-1': {
          requestId: 'request-1',
          checkId: 'check-1',
          state: 'report',
          requestedOn: '2026-12-01',
          requestedBy: 'Sarah Benali',
          dueOn: '2026-12-07',
          answer: REPORT_ANSWER,
          relaunchedOn: null,
          thread: [REPORT_ANSWER],
        },
        'home-4': {
          requestId: 'request-4',
          checkId: 'check-1',
          state: 'late',
          requestedOn: '2026-12-01',
          requestedBy: 'Sarah Benali',
          dueOn: '2026-12-07',
          answer: null,
          relaunchedOn: null,
          thread: [],
        },
      },
      requested: ['home-1', 'home-4'],
    },
  },
  previous: {
    year: 2025,
    version: 1,
    signedAt: '2026-01-22T10:00:00.000Z',
    read: { at: '2026-01-26T09:00:00.000Z', name: 'Sarah Benali' },
  },
  billing: BILLING,
}

export const FIRM_READS = {
  firms: [
    line,
    ended,
  ],
  [`firms/${FIRM_ID}`]: record,
  [`firms/${ORDERS_FIRM_ID}`]: { ...record, id: ORDERS_FIRM_ID, name: 'Ardéval Patrimoine' },
  // The ended firm's record, read when its line on BO-50 is opened (« Profil », state 1 of
  // D3 v176 `BO-51-onglets-etats`); the audit's « Profil » is the firm in force.
  [`firms/${ENDED_ID}`]: {
    ...ended,
    head: { name: 'Hervé Tanguy', civility: 'M.' },
    profile: {
      legalForm: 'SARL',
      registrationNumber: '000 000 092',
      regulatedStatus: null,
      email: null,
      contact: null,
    },
    advisers: 1,
    households: 4,
    terms: { ...record.terms, version: 1 },
    versions: [
      {
        id: 'terms-ended-1',
        version: 1,
        signedOn: '2023-06-20',
        startsOn: '2023-07-01',
        endsOn: '2026-06-30',
        state: 'ended',
      },
    ],
    rates: [],
  },
  [`firms/${FIRM_ID}/advisers`]: [
    {
      id: 'adviser-1',
      name: 'Lucie Arnavon',
      email: 'lucie.arnavon@example.test',
      civility: 'Mme',
      role: 'firm_admin',
      head: true,
      clients: 2,
      households: 1,
      assets: { amount: 66200000, currency: 'EUR', navTo: '2026-11-13' },
      held: true,
      inProgress: 1,
      lastSignInAt: '2026-12-04T09:12:00.000Z',
      accountCreatedAt: '2026-09-14T08:00:00.000Z',
    },
    {
      id: 'adviser-2',
      name: 'Bastien Ollières',
      email: '•••@example.test',
      civility: 'M.',
      role: 'adviser',
      head: false,
      clients: 1,
      households: 1,
      assets: { amount: 18450000, currency: 'EUR', navTo: '2026-11-13' },
      held: true,
      inProgress: 2,
      lastSignInAt: null,
      accountCreatedAt: '2026-12-02T10:30:00.000Z',
    },
  ],
  [`firms/${FIRM_ID}/clients`]: {
    readsFiles: true,
    clients: [
      client('h-1', 'person', 'Aurore Delvaux', home('home-1', 'Foyer Delvaux', 3), 'adviser-1', 'approved', 41200000, null, 1),
      client('h-2', 'legal_entity', 'Delvaux Holding', home('home-1', 'Foyer Delvaux', 3), 'adviser-1', 'approved', 25000000, null, 0),
      client('h-3', 'person', 'Gaspard Delvaux', home('home-1', 'Foyer Delvaux', 3), 'adviser-1', 'in_review', null, null, 0, true),
      client('h-4', 'person', 'Maïwenn Corlay', home('home-4', null, 1), 'adviser-2', 'restricted', 18450000, { amount: 2000000, currency: 'EUR', navTo: '2026-11-13' }, 2),
      client('h-5', 'person', 'Odilon Fréville', null, null, null, null, null, 0),
    ],
  },
  [`firms/${ORDERS_FIRM_ID}/issued`]: ISSUED,
  [`firms/${FIRM_ID}/remuneration`]: REMUNERATION,
  [`firms/${FIRM_ID}/history`]: HISTORY,
  // « Nouvelle version de la convention » as it opens (step 3c, D3 v176
  // `BO-51-nouvelle-version`): the version followed's classes, each rate as its rule counts it.
  [`firms/${FIRM_ID}/agreements`]: {
    version: 3,
    follows: { version: 2, startsOn: '2026-01-15', endsOn: null },
    readingCap: 30,
    classes: record.rates.map((r) => ({
      shareClassId: r.shareClassId,
      fund: r.fund,
      classCode: r.classCode,
      open: r.open,
      entryFeeCapBp: r.entryFeeBp,
      entryFeeMaxBp: r.entryFeeMaxBp,
      retrocessionBp:
        r.retrocessionBp === null ? null : Math.round((r.retrocessionBp * 10_000) / r.rule.feeBp),
      takesRetro: r.retrocessionBp !== null,
      rule: r.rule,
    })),
  },
  [`firms/${NONE_ID}`]: {
    ...record,
    id: NONE_ID,
    name: 'Cabinet Vauclain Conseil',
    city: 'Dijon',
    clients: 0,
    assets: null,
    inProgress: 0,
    held: 0,
    agreement: { status: 'none' },
    head: { name: 'Hugo Exemple', civility: 'M.' },
    advisers: 1,
    households: 0,
    terms: null,
    versions: [],
    rates: [],
  },
  // « Première convention » (D3 v187): the classes open to subscription, none rated yet.
  [`firms/${NONE_ID}/agreements`]: {
    version: 1,
    follows: null,
    readingCap: 30,
    classes: record.rates
      .filter((r) => r.open)
      .map((r) => ({
        shareClassId: r.shareClassId,
        fund: r.fund,
        classCode: r.classCode,
        open: true,
        entryFeeCapBp: null,
        entryFeeMaxBp: r.entryFeeMaxBp,
        retrocessionBp: null,
        takesRetro: r.rule !== null,
        rule: r.rule,
      })),
  },
}
