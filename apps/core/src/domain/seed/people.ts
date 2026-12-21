import {
  APP_CARD_INSTALL_PARAMETER,
  APP_CARD_RESHOW_DEFAULT,
  APP_CARD_RESHOW_PARAMETER,
} from '../account/app-card'
import { MINIMUM_APP_VERSION_PARAMETER, MINIMUM_APP_VERSION_SEED } from '../account/app-version'
import {
  APP_SESSION_IDLE_DEFAULT_DAYS,
  APP_SESSION_IDLE_PARAMETER,
  SESSION_IDLE_DEFAULT_MINUTES,
  SESSION_IDLE_PARAMETER,
} from '../auth/signIn'
import type {
  accessGrant,
  appUser,
  commitment,
  fileBlock,
  filePerson,
  firmMembership,
  holder,
  holderParty,
  investorFile,
  operation,
  organisation,
  parameter,
  payment,
  person,
  position,
  redemptionRequest,
  registerBeneficialOwner,
  relationship,
  screeningRun,
  staffRole,
  subscription,
  suitability,
  task,
  timelineEvent,
} from '../db/schema'
import {
  DICTATION_LONGEST_DEFAULT,
  DICTATION_LONGEST_PARAMETER,
  DICTATION_OFFERED_PARAMETER,
} from '../dictation/settings'
import { CAPTURE_MINUTES, CAPTURE_MINUTES_PARAMETER } from '../documents/capture'
import { ADDRESS_DEFAULTS, ADDRESS_PROVIDERS_PARAMETER } from '../files/addresses'
import {
  BANDS_PARAMETER,
  CARD_EXTENSION_PARAMETER,
  FILE_DEFAULTS,
  PROOF_MONTHS_PARAMETER,
  SECTORS_PARAMETER,
  VALIDITY_PARAMETER,
} from '../files/parameters'
import {
  REFUSAL_TEXTS_DEFAULT,
  REFUSAL_TEXTS_PARAMETER,
  SHAREABLE_REASONS_DEFAULT,
  SHAREABLE_REASONS_PARAMETER,
} from '../files/refusal-texts'
import { DEFAULT_RULES, RULES_PARAMETER } from '../files/requirements'
import {
  RISK_COUNTRIES_DEFAULT,
  RISK_COUNTRIES_PARAMETER,
  RISK_GRID_DEFAULT,
  RISK_GRID_PARAMETER,
} from '../files/risk'
import { RESCREEN_DEFAULT, RESCREEN_PARAMETER } from '../files/screening-monitor'
import {
  QUIET_HOURS_DEFAULT,
  QUIET_HOURS_PARAMETER,
  REMINDERS_DEFAULT,
  REMINDERS_PARAMETER,
} from '../outbox/push-parameters'
import {
  DEBIT_CLEARING_DEFAULT,
  DEBIT_CLEARING_PARAMETER,
  DEBIT_THRESHOLD_DEFAULT,
  DEBIT_THRESHOLD_PARAMETER,
} from '../payments/debit'
import { dedicatedIbanOf, paymentReference } from '../payments/expected'
import { PAYER_NAME_PARAMETER } from '../payments/payer'
import {
  CONCENTRATION_DEFAULT,
  CONCENTRATION_PARAMETER,
  SUITABILITY_RECENT_DEFAULT,
  SUITABILITY_RECENT_PARAMETER,
  WEALTH_SHARE_DEFAULT,
  WEALTH_SHARE_PARAMETER,
} from '../subscriptions/checks'
import { HELIANTHE_BRANDING } from './firm-brand'
import { shareClassId } from './funds'
import { seedId } from './ids'
import {
  ADVISER_FIRM,
  aliasAddress,
  BRISENAC,
  CLIENT_1,
  FIRM_CLIENTS,
  LP_1,
  LP_2,
  LP_3,
  OTHER_FIRM,
  type Persona,
  SECOND_APPROVERS,
  STAFF,
} from './personas'
import {
  CLIENT_1_PIECES,
  FIRM_PIECES,
  proofDate,
  SEED_PIECE_OWNERS,
  type SeedPieceOwner,
  seedPieceId,
  seedPieceRows,
} from './pieces'
import { FIRM_BILLING_IBAN, FIRM_BILLING_VERIFIED_ON } from './remuneration'

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert']

const day = (iso: string) => new Date(`${iso}T09:00:00.000Z`)
/** A time of a day, in UTC. */
const at = (iso: string, hour: number, minute = 0) =>
  new Date(`${iso}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`)
/** The weekday `days` calendar days before a day, or the Friday before when that is a weekend. */
function weekdayBefore(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() - days)
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

/** A file whose pieces the seed holds (#920, INV-A2): complete, and confirmed by its holder. */
const owned = (key: string) => SEED_PIECE_OWNERS.some((o) => o.key === key)

/**
 * The work of a firm's client, in their grammatical gender: retired from 64 in 2026, working
 * otherwise, in the sector of their working life (NAF sections: C « Industrie manufacturière »,
 * G « Commerce », K « Activités financières et d'assurance », M « Activités spécialisées,
 * scientifiques et techniques »). Olivier Santerre presides his family holding.
 */
const workOf = (key: string, civility: 'M.' | 'Mme', born: number, i: number) => {
  const she = civility === 'Mme'
  if (key === 'client-olivier-santerre')
    return {
      professionalStatus: 'executive',
      profession: 'Président de société',
      sector: 'naf_k',
      company: 'Santerre Participations',
    }
  if (born <= 1962)
    return {
      professionalStatus: 'retired',
      profession: she ? 'Ancienne cadre bancaire' : 'Ancien cadre bancaire',
      sector: 'naf_k',
    }
  const jobs = [
    { profession: she ? 'Ingénieure' : 'Ingénieur', sector: 'naf_c' },
    { profession: 'Juriste', sector: 'naf_m' },
    { profession: she ? 'Consultante' : 'Consultant', sector: 'naf_m' },
    { profession: she ? 'Responsable commerciale' : 'Responsable commercial', sector: 'naf_g' },
  ]
  return { professionalStatus: 'employee', ...jobs[i % jobs.length] }
}
const userId = (key: string) => seedId('user', key)
const personId = (key: string) => seedId('person', key)
const orgId = (key: string) => seedId('organisation', key)
const holderId = (key: string) => seedId('holder', key)
const fileId = (key: string) => seedId('investor_file', key)

/**
 * A visibly fictitious IBAN: check digits 00 never validate, so it can never be a real account
 * (AGENTS.md, rule 9).
 */
export const FICTITIOUS_IBAN = 'FR00 0000 0000 0000 0000 0000 000'
/** A French mobile number from the range ARCEP keeps for fiction (06 39 98 xx xx). */
const fictitiousPhone = (n: number) => `+33 6 39 98 00 ${String(n).padStart(2, '0')}`

/**
 * Client 1's six holdings, as pass D2 draws Camille Vasseur's portfolio (PAR-21, PAR-25; project
 * file `design/passes/D2/camille-vasseur.md`): the units and the dates are the canvas's. The
 * closed-ended funds were subscribed at the unit's published nominal (`share_class.nominal`),
 * each within the fund's published subscription period; the evergreen VCE 3 in units, at the NAV
 * The public register publishes for the day (151,12 € on 14/11/2025, D2 v126). Amounts are invested amounts,
 * entry fees excluded, as centralisation writes them. Each holding comes from a past order through
 * Julien Abadie, whose entry fee is the canvas's: the « versé » of PAR-25 is the amount with its
 * fee (185 555,84 € in all).
 */
export const CLIENT_1_HOLDINGS: readonly {
  fund: string
  shareClass: string
  valueDate: string
  units: number
  /** Minor units, when the unit was not bought at its nominal. */
  amount?: number
  /** The published NAV it was bought at, when not the nominal (euros per unit). */
  nav?: string
  /** The past order's entry fee, in basis points of the amount (D2: « 3 % »). */
  entryFeeBp: number
}[] = [
  {
    fund: 'onevest-capital-europe-3',
    shareClass: 'A',
    valueDate: '2025-11-14',
    units: 331,
    // 331 × 151,12 €, the register’s NAV of 14/11/2025.
    amount: 5_002_072,
    nav: '151.120000',
    entryFeeBp: 300,
  },
  // The canvas says 15/07/2022, before the fund opened (15/09/2022): its first day is kept.
  {
    fund: 'onevest-flexible-opportunities-3',
    shareClass: 'A',
    valueDate: '2022-09-15',
    units: 319,
    entryFeeBp: 300,
  },
  {
    fund: 'qorval-founders-club',
    shareClass: 'A',
    valueDate: '2021-07-15',
    units: 353,
    entryFeeBp: 250,
  },
  {
    fund: 'cap-innovation-2018',
    shareClass: 'A',
    valueDate: '2018-12-20',
    units: 37,
    entryFeeBp: 500,
  },
  {
    fund: 'qorval-patrimoine-2020',
    shareClass: 'A',
    valueDate: '2020-12-15',
    units: 279,
    entryFeeBp: 500,
  },
  {
    fund: 'cap-innovation-patrimoine-n-10',
    shareClass: 'A',
    valueDate: '2017-05-15',
    units: 31,
    entryFeeBp: 500,
  },
]

type Holding = (typeof CLIENT_1_HOLDINGS)[number]

const VCE_3 = 'onevest-capital-europe-3'
/**
 * The units of the firm's other subscribers (D2 v130, `helianthe-positions.md`, « Units per
 * subscriber »), by fund. Each line is bought as client 1's of the same fund: a closed-ended fund
 * at the unit's published nominal, the same day; VCE 3 at the NAV The register publishes, on 14/11/2025
 * (151,12 €) for a position held the whole of 2026, on 16/10/2026 (158,14 €) for the four positions
 * the canvas issues that day.
 */
const FIRM_UNITS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'client-barthes': {
    [VCE_3]: 300,
    'onevest-flexible-opportunities-3': 700,
    'qorval-founders-club': 800,
    'cap-innovation-2018': 24,
  },
  'client-vetelay': {
    [VCE_3]: 1_000,
    'onevest-flexible-opportunities-3': 650,
    'qorval-founders-club': 1_000,
    'qorval-patrimoine-2020': 300,
  },
  'client-ravier': { [VCE_3]: 500, 'onevest-flexible-opportunities-3': 500 },
  'client-lescure': { [VCE_3]: 300, 'onevest-flexible-opportunities-3': 150 },
  'client-antoine-mercadier': { [VCE_3]: 200 },
  'client-corentin-mercadier': { 'onevest-flexible-opportunities-3': 200 },
  'client-delorme': { [VCE_3]: 469 },
  'client-olivier-santerre': {
    'qorval-founders-club': 1_170,
    'cap-innovation-patrimoine-n-10': 60,
  },
  'company-santerre-participations': { [VCE_3]: 965 },
  'company-alcyon-invest': { 'onevest-flexible-opportunities-3': 967 },
  'client-quintrel': { [VCE_3]: 250 },
  'client-lestrade': { [VCE_3]: 130 },
  'client-jaouen': { [VCE_3]: 180 },
  'client-castagnet': { [VCE_3]: 140 },
}
/** The four VCE 3 positions subscribed in units and issued on Friday 16/10/2026 (D2 v130). */
const ISSUED_16_OCTOBER = new Set([
  'client-quintrel',
  'client-lestrade',
  'client-jaouen',
  'client-castagnet',
])

/**
 * The Mercadier household joined the firm on 16/08/2026, a change of firm 1vest handled
 * (`helianthe-positions.md`; coordinator, 30/11): their units were bought through their former
 * firm, so Hélianthe placed no order for them. The seed writes the units coming in that day, a
 * transfer at their cost, and the firm's statements count them from then.
 */
const TRANSFERRED_IN: Readonly<Record<string, string>> = {
  'client-antoine-mercadier': '2026-08-16',
  'client-corentin-mercadier': '2026-08-16',
}

/** A line of a subscriber's book: a holding, how it came, and the key of its order. */
export type FirmHolding = Holding & {
  /** The order's key beside the subscriber's: the fund, or the fund and the day of issue. */
  orderKey: string
  /** Units in the class's smallest fraction, when the amount bought a fraction of a unit. */
  unitsScaled?: number
  /** The day the order's units were issued, when after the NAV's day. */
  issuedOn?: string
  /** The day the units came in from the subscriber's former firm: no order of the firm. */
  transferredOn?: string
}

/**
 * Florent Vételay's second VCE 3 order: 20 000 €, units issued on Friday 27/11/2026
 * (`helianthe-positions.md`, PAR-52; coordinator, 30/11). Centralisation prices units at the NAV
 * of its cut-off date, which must be published: the register’s latest for part A is 158,70 € on
 * 20/11/2026 (`funds.json`). 2 000 000 cents buy 126,023 units, rounded down as `unitsFor` does.
 */
const VETELAY_27_NOVEMBER: FirmHolding = {
  fund: VCE_3,
  shareClass: 'A',
  orderKey: `${VCE_3}:2026-11-27`,
  valueDate: '2026-11-20',
  issuedOn: '2026-11-27',
  units: 126,
  unitsScaled: 126_023,
  amount: 2_000_000,
  nav: '158.700000',
  entryFeeBp: 300,
}

/** The wealth the firm's persons declared: client 1's bands (invented, as the persons). */
const WEALTH = {
  incomeBand: '100k_to_150k',
  netWealthBand: 'over_1m',
  financialAssetsBand: '300k_to_1m',
  sourceOfFunds: ['savings'],
}

/** A subscriber's holdings, bought as `FIRM_UNITS` says. */
export function firmHoldings(key: string): FirmHolding[] {
  const lines = Object.entries(FIRM_UNITS[key] ?? {}).map(([fund, units]): FirmHolding => {
    const like = CLIENT_1_HOLDINGS.find((h) => h.fund === fund)
    if (!like) throw new Error(`seed: no purchase of ${fund} to follow`)
    const transferredOn = TRANSFERRED_IN[key]
    const how = transferredOn ? { orderKey: fund, transferredOn } : { orderKey: fund }
    if (fund !== VCE_3) return { ...like, ...how, units }
    // 158,14 € and 151,12 € are the register’s NAVs of part A on those days (`funds.json`).
    const [valueDate, nav] = ISSUED_16_OCTOBER.has(key)
      ? ['2026-10-16', '158.140000']
      : ['2025-11-14', '151.120000']
    const cents = Math.round(Number(nav) * 100)
    return { ...like, ...how, units, valueDate, nav, amount: units * cents }
  })
  return key === 'client-vetelay' ? [...lines, VETELAY_27_NOVEMBER] : lines
}

/** The past orders of client 1, one by holding: done, and kept by a reset. */
export const CLIENT_1_ORDERS: readonly string[] = CLIENT_1_HOLDINGS.map((h) =>
  seedId('subscription', `${CLIENT_1.key}:${h.fund}`),
)

/** Every past order the seed writes: client 1's and the firm's other subscribers'. */
export const SEED_ORDERS: readonly string[] = [
  ...CLIENT_1_ORDERS,
  ...FIRM_CLIENTS.flatMap((c) =>
    firmHoldings(c.key)
      .filter((h) => !h.transferredOn)
      .map((h) => seedId('subscription', `${c.key}:${h.orderKey}`)),
  ),
]

/**
 * What the two funds in pre-liquidation have distributed per unit, in minor units, as their
 * reports of 30/06/2026 publish it: a cumulative amount with no date of payment. The seed writes
 * one line at the report's date, the day the amount is known (PAR-25: « au rapport du
 * 30/06/2026 »).
 */
export const CLIENT_1_DISTRIBUTIONS = [
  { fund: 'cap-innovation-2018', shareClass: 'A', perUnit: 15_000, asOf: '2026-06-30' },
  {
    fund: 'cap-innovation-patrimoine-n-10',
    shareClass: 'A',
    perUnit: 7_500,
    asOf: '2026-06-30',
  },
] as const

/** Institutional commitments of LP 1 to LP 3, to the simulated institutional funds. */
const COMMITMENTS = [
  {
    key: 'lp2-vie',
    fund: 'onevest-scale-up-fund-iv',
    committed: 1_000_000_000,
    called: 300_000_000,
  },
  {
    key: 'lp2-retraite',
    fund: 'onevest-climate-transition-fund',
    committed: 500_000_000,
    called: 100_000_000,
  },
  {
    key: 'lp3-entity',
    fund: 'onevest-direct-lending-viii',
    committed: 500_000_000,
    // 45 %: the three tranches paid of the seed's events (20, 15 and 10 %).
    called: 225_000_000,
  },
  // Groupe Montclar's SC (D1 `Groupe`: « 3 000 000 €, confirmé »; `Engagements`: « 1 350 000 €,
  // soit 45 % »), the same three tranches.
  {
    key: 'montclar-sc',
    fund: 'onevest-direct-lending-viii',
    committed: 300_000_000,
    called: 135_000_000,
  },
] as const

export function peopleRows(
  nominals: Map<string, { nominal: number | null; unitDecimals: number }>,
  box = { local: 'demo', domain: 'example.test' },
) {
  const persons: Insert<typeof person>[] = []
  const organisations: Insert<typeof organisation>[] = []
  const users: Insert<typeof appUser>[] = []
  const holders: Insert<typeof holder>[] = []
  const holderParties: Insert<typeof holderParty>[] = []
  const grants: Insert<typeof accessGrant>[] = []
  const memberships: Insert<typeof firmMembership>[] = []
  const staffRoles: Insert<typeof staffRole>[] = []
  const relationships: Insert<typeof relationship>[] = []
  const investorFiles: Insert<typeof investorFile>[] = []
  const fileBlocks: Insert<typeof fileBlock>[] = []
  const filePersons: Insert<typeof filePerson>[] = []
  const suitabilities: Insert<typeof suitability>[] = []
  const screeningRuns: Insert<typeof screeningRun>[] = []
  const documents: ReturnType<typeof seedPieceRows> = []
  const registerBeneficialOwners: Insert<typeof registerBeneficialOwner>[] = []
  const subscriptions: Insert<typeof subscription>[] = []
  const operations: Insert<typeof operation>[] = []
  const payments: Insert<typeof payment>[] = []
  const redemptionRequests: Insert<typeof redemptionRequest>[] = []
  const positions: Insert<typeof position>[] = []
  const commitments: Insert<typeof commitment>[] = []
  const parameters: Insert<typeof parameter>[] = []
  const timeline: Insert<typeof timelineEvent>[] = []
  const tasks: Insert<typeof task>[] = []

  const email = (p: Persona) => aliasAddress(p.alias, box)
  const addPerson = (p: Persona, extra: Partial<Insert<typeof person>> = {}) => {
    persons.push({
      id: personId(p.key),
      civility: p.civility,
      firstNames: p.firstNames,
      lastName: p.lastName,
      email: email(p),
      nationalities: ['FR'],
      ...extra,
    })
  }
  const addUser = (
    p: Persona,
    audience: 'investor' | 'partner' | 'backoffice',
    linkPerson: boolean,
    /**
     * INV-04: the day an investor already client read the notice « Bienvenue », the day their
     * access began, so that a reset does not show it to them again. Only a persona who discovers
     * the space would leave it empty; the seed has none.
     */
    noticeOn?: string,
  ) => {
    users.push({
      id: userId(p.key),
      email: email(p),
      personId: linkPerson ? personId(p.key) : null,
      audience,
      displayName: `${p.firstNames} ${p.lastName}`,
      ...(noticeOn ? { noticeAcceptedAt: day(noticeOn) } : {}),
    })
  }

  // Back office.
  for (const s of STAFF) {
    addUser(s, 'backoffice', false)
    staffRoles.push({ id: seedId('staff_role', s.key), userId: userId(s.key), role: s.role })
  }
  // BO-84's second approval, on the middle office role of the personas that hold it (#675).
  for (const row of staffRoles) {
    if (SECOND_APPROVERS.some((key) => row.id === seedId('staff_role', key))) {
      row.secondApproval = true
    }
  }
  const compliance = userId('staff-compliance')
  // « Votre contact 1vest » of the LP teams (D1 v239 `EcheanceAppel*`, #471): the sales user
  // who owns their client groups, with the address and phone shown to clients, visibly fictitious.
  const sales = userId('staff-sales')
  Object.assign(users.find((u) => u.id === sales) ?? {}, {
    contactEmail: 'g.aubertin-lesueur@exemple.fr',
    contactPhone: '01 00 00 00 17',
  })

  // The adviser firm and its two advisers.
  organisations.push({
    id: orgId(ADVISER_FIRM.key),
    kind: 'adviser_firm',
    legalName: ADVISER_FIRM.legalName,
    legalForm: ADVISER_FIRM.legalForm,
    registrationNumber: ADVISER_FIRM.registrationNumber,
    jurisdiction: 'FR',
    address: ADVISER_FIRM.address,
    // PAR-60 as D2 v144 draws it: its status and its ORIAS number, visibly fictitious, its phone
    // and its site; no professional association yet, which its head fills in.
    regulatedStatus: ADVISER_FIRM.regulatedStatus,
    regulatoryNumber: ADVISER_FIRM.regulatoryNumber,
    phone: ADVISER_FIRM.phone,
    website: ADVISER_FIRM.website,
    // BO-51 « Identité » (D3 v176): its address, and Grégoire A. (sales) as its contact.
    contactEmail: ADVISER_FIRM.email,
    ownerUserId: sales,
    // « Facturation » (D2 v145 PAR-60): the account its statements are paid to, visibly
    // fictitious, checked by 1vest on 20/01/2026; subject to VAT at 20 %.
    billingIban: FIRM_BILLING_IBAN,
    billingIbanVerifiedOn: FIRM_BILLING_VERIFIED_ON,
    vatRegime: 'standard',
    // PAR-61 (D2 v165): its logo and colour, read from its site.
    branding: HELIANTHE_BRANDING,
  })
  for (const [p, role] of [
    [ADVISER_FIRM.admin, 'firm_admin'],
    [ADVISER_FIRM.adviser, 'adviser'],
  ] as const) {
    addUser(p, 'partner', false)
    memberships.push({
      id: seedId('firm_membership', p.key),
      userId: userId(p.key),
      adviserFirmId: orgId(ADVISER_FIRM.key),
      role,
    })
  }
  const adviser = userId(ADVISER_FIRM.adviser.key)
  // PAR-80 as D2 v144 draws Julien: the phone his clients see, the daily summary at 8.
  Object.assign(users.find((u) => u.id === adviser) ?? {}, {
    contactPhone: fictitiousPhone(90),
    dailySummaryHour: 8,
  })

  // The second firm and its adviser: no client of its own.
  organisations.push({
    id: orgId(OTHER_FIRM.key),
    kind: 'adviser_firm',
    legalName: OTHER_FIRM.legalName,
    legalForm: OTHER_FIRM.legalForm,
    jurisdiction: 'FR',
    address: OTHER_FIRM.address,
    // The account its statement of 2026 Q3 is paid to (S-G, D3 v145 `BO-84-apercu`: « Prêt »),
    // visibly fictitious, checked by 1vest.
    billingIban: OTHER_FIRM.billing.iban,
    billingIbanVerifiedOn: OTHER_FIRM.billing.verifiedOn,
    vatRegime: 'standard',
    // Its « Contact 1vest » (BO-51): the only sales user of the demo, as for every firm.
    ownerUserId: sales,
  })
  addUser(OTHER_FIRM.adviser, 'partner', false)
  memberships.push({
    id: seedId('firm_membership', OTHER_FIRM.adviser.key),
    userId: userId(OTHER_FIRM.adviser.key),
    adviserFirmId: orgId(OTHER_FIRM.key),
    role: 'adviser',
  })

  // Retail client 1: existing, advised, approved file, six funds.
  const address = {
    line1: '12 rue de la Démonstration',
    postalCode: '69002',
    city: 'Lyon',
    country: 'FR',
  }
  addPerson(CLIENT_1, {
    birthDate: CLIENT_1.birthDate,
    birthPlace: CLIENT_1.birthPlace,
    birthCountry: CLIENT_1.birthCountry,
    taxResidences: ['FR'],
    address,
    phone: fictitiousPhone(1),
  })
  addUser(CLIENT_1, 'investor', true, '2026-02-20')
  const client1Holder = holderId(CLIENT_1.key)
  holders.push({
    id: client1Holder,
    type: 'person',
    personId: personId(CLIENT_1.key),
    channelOfOrigin: 'advised',
    adviserFirmId: orgId(ADVISER_FIRM.key),
    referentAdviserId: adviser,
  })
  holderParties.push({
    id: seedId('holder_party', CLIENT_1.key),
    holderId: client1Holder,
    personId: personId(CLIENT_1.key),
    role: 'sole',
  })
  grants.push({
    id: seedId('access_grant', CLIENT_1.key),
    userId: userId(CLIENT_1.key),
    scope: 'holder',
    holderId: client1Holder,
    role: 'signatory',
    startsAt: day('2026-02-20'),
  })

  const approvedFile = (
    key: string,
    holder: string,
    vigilance: 'simplified' | 'standard',
    approvedOn: string,
    nextReviewOn: string,
    blocks: {
      kind: Insert<typeof fileBlock>['kind']
      data: Record<string, unknown>
      validUntil?: string
      /** A block the holder declared themselves, in a file the adviser entered otherwise. */
      source?: Insert<typeof fileBlock>['source']
    }[],
    source: Insert<typeof fileBlock>['source'],
    enteredBy: string | null,
  ) => {
    investorFiles.push({
      id: fileId(key),
      holderId: holder,
      version: 1,
      isCurrent: 'yes',
      status: 'approved',
      vigilanceLevel: vigilance,
      riskScore: vigilance === 'simplified' ? 5 : 20,
      riskReasons: [],
      approvedAt: day(approvedOn),
      approvedBy: compliance,
      nextReviewAt: nextReviewOn,
    })
    for (const b of blocks) {
      fileBlocks.push({
        id: seedId('file_block', `${key}:${b.kind}`),
        investorFileId: fileId(key),
        kind: b.kind,
        version: 1,
        data: b.data,
        validUntil: b.validUntil,
        status: 'up_to_date',
        source: b.source ?? source,
        enteredBy: b.source && b.source !== source ? null : enteredBy,
        validatedBy: compliance,
        validatedAt: day(approvedOn),
        // A file whose pieces the seed holds was confirmed by its holder the day it was approved
        // (D1 `InfosAJourFin`: « Vos informations, confirmées le 12/03/2026 · À jour »).
        ...(owned(key) ? { confirmedByHolderAt: day(approvedOn) } : {}),
      })
    }
    screeningRuns.push({
      id: seedId('screening_run', key),
      investorFileId: fileId(key),
      provider: 'simulated',
      trigger: 'file_submitted',
      ranAt: day(approvedOn),
      hitCount: 0,
      // A person's file screens the person; an entity's, the organisation.
      ...(persons.some((p) => p.id === personId(key))
        ? { personId: personId(key) }
        : { organisationId: orgId(key) }),
    })
  }

  /**
   * The pieces an approved person file names (#920, INV-A2): filed by the adviser who met the
   * person, and what each block takes of them, as the field rules ask (`files/fields.ts`).
   */
  const piecesOf = (owner: SeedPieceOwner, holder: string, uploadedBy: string) => {
    documents.push(
      ...seedPieceRows(owner, { holderId: holder, fileId: fileId(owner.key), uploadedBy }),
    )
    const handed = { source: 'meeting', receivedOn: owner.receivedOn }
    return {
      idDocument: {
        documentId: seedPieceId(owner.key, 'identity'),
        // « Recto et verso réunis sur une page pour la démonstration »: one page, both sides.
        backDocumentId: seedPieceId(owner.key, 'identity'),
        ...handed,
      },
      proof: {
        type: 'energy_bill',
        date: proofDate(owner),
        documentId: seedPieceId(owner.key, 'address'),
        ...handed,
      },
      bank: { bic: owner.client.bic, documentId: seedPieceId(owner.key, 'bank'), ...handed },
    }
  }

  // Standard vigilance; the dates are pass D2's (PAR-20, PAR-21): approved on 12/03/2026, next
  // review on 12/03/2027, an identity card valid until 14/02/2027, so an update comes before.
  const client1Pieces = piecesOf(CLIENT_1_PIECES, client1Holder, adviser)
  approvedFile(
    CLIENT_1.key,
    client1Holder,
    'standard',
    '2026-03-12',
    '2027-03-12',
    [
      {
        kind: 'identity',
        data: {
          civility: CLIENT_1.civility,
          firstNames: CLIENT_1.firstNames,
          lastName: CLIENT_1.lastName,
          birthName: CLIENT_1.lastName,
          birthDate: CLIENT_1.birthDate,
          birthPlace: CLIENT_1.birthPlace,
          birthCountry: CLIENT_1.birthCountry,
          // Lyon in the official geographic code (`@1vest/places`), and its department.
          birthCommune: '69123',
          birthDepartment: '69',
          nationalities: ['FR'],
          idDocument: {
            type: 'identity_card',
            number: 'DEMO00000001',
            issuingCountry: 'FR',
            issuedOn: '2017-02-15',
            expiresOn: '2027-02-14',
            effectiveExpiresOn: '2027-02-14',
            ...client1Pieces.idDocument,
          },
        },
        validUntil: '2027-02-14',
      },
      {
        kind: 'contact',
        data: {
          email: email(CLIENT_1),
          phone: fictitiousPhone(1),
          address,
          proof: client1Pieces.proof,
        },
      },
      {
        kind: 'wealth_and_source_of_funds',
        data: {
          // Employed, as D1 draws her (« Salariée »): a quality engineer in industry, NAF
          // section C, « Industrie manufacturière ».
          professionalStatus: 'employee',
          profession: 'Ingénieure qualité',
          sector: 'naf_c',
          debtServiceBand: 'none',
          incomeBand: '100k_to_150k',
          netWealthBand: 'over_1m',
          financialAssetsBand: '300k_to_1m',
          sourceOfFunds: ['savings'],
        },
      },
      {
        kind: 'tax_residence',
        // A French tax number has 13 digits (INV-44); this one is visibly fictitious.
        data: {
          residences: [{ country: 'FR', tin: '0000000000001' }],
          usPerson: false,
          selfCertification: true,
        },
      },
      {
        kind: 'bank_details',
        data: {
          accountHolder: `${CLIENT_1.firstNames} ${CLIENT_1.lastName}`,
          iban: FICTITIOUS_IBAN,
          ...client1Pieces.bank,
        },
      },
      // The PEP status and the beneficial owner, « Déclaré par vous » on INV-50's card (D1 v171):
      // declared by Camille herself, not to confirm again. A person's beneficial owner is the
      // holder, investing for their own account (« Vous-même, pour votre propre compte »).
      { kind: 'pep_status', data: { isPep: false, closeToPep: false }, source: 'holder' },
      { kind: 'beneficial_owners', data: { ownAccount: true }, source: 'holder' },
    ],
    'adviser_on_behalf',
    adviser,
  )
  suitabilities.push({
    id: seedId('suitability', CLIENT_1.key),
    holderId: client1Holder,
    type: 'adviser_attestation',
    result: 'attested',
    doneBy: adviser,
    doneAt: day('2026-02-20'),
    validUntil: '2028-02-20',
  })

  // The past orders that issued a subscriber's units, advised by its referent: done, owned by no
  // one; or the units it brought from its former firm. One position by class, their sum.
  const addHoldings = (
    key: string,
    holder: string,
    held: readonly (Holding & Partial<FirmHolding>)[],
    advisedBy: string,
    payer: string,
  ) => {
    const byClass = new Map<string, { unitsScaled: number; cost: number }>()
    for (const h of held) {
      const classId = shareClassId(h.fund, h.shareClass)
      const share = nominals.get(classId)
      if (!share?.nominal)
        throw new Error(`seed: ${h.fund} ${h.shareClass} has no published nominal`)
      const unitsScaled = h.unitsScaled ?? h.units * 10 ** share.unitDecimals
      const amount = h.amount ?? h.units * share.nominal
      const lineKey = `${key}:${h.orderKey ?? h.fund}`
      if (h.transferredOn) {
        // Units, not money: the transfer carries their cost, at no NAV of the day.
        operations.push({
          id: seedId('operation', lineKey),
          holderId: holder,
          shareClassId: classId,
          type: 'transfer',
          unitsScaled,
          amount,
          navValue: null,
          valueDate: h.transferredOn,
        })
      } else {
        const orderId = seedId('subscription', lineKey)
        const issued = day(h.issuedOn ?? h.valueDate)
        const reference = `SOUS-${orderId.slice(0, 8).toUpperCase()}`
        // Signed two weeks before its centralisation, paid by transfer a week before it, matched
        // by the middle office the same day (#919, the owner on 8 December 2026).
        const signed = weekdayBefore(h.valueDate, 14)
        const received = weekdayBefore(h.valueDate, 7)
        const asked = amount + Math.round((amount * h.entryFeeBp) / 10_000)
        payments.push({
          id: seedId('payment', lineKey),
          subscriptionId: orderId,
          direction: 'incoming',
          expectedAmount: asked,
          receivedAmount: asked,
          method: 'transfer',
          reference: paymentReference(reference, 0),
          dedicatedIban: dedicatedIbanOf(reference),
          payerName: payer,
          payerIban: FICTITIOUS_IBAN,
          status: 'matched',
          receivedAt: at(received, 10),
          matchedAt: at(received, 11),
          matchedBy: seedId('user', 'staff-middle-office'),
          createdAt: at(signed, 10),
          updatedAt: at(received, 11),
        })
        subscriptions.push({
          id: orderId,
          reference,
          holderId: holder,
          fundId: seedId('fund', h.fund),
          shareClassId: classId,
          channel: 'advised',
          amount,
          entryFeeBp: h.entryFeeBp,
          status: 'units_issued',
          ownerRole: 'none',
          initiatorUserId: advisedBy,
          adviserFirmId: orgId(ADVISER_FIRM.key),
          adviserUserId: advisedBy,
          signedAt: at(signed, 8, 58),
          statusChangedAt: issued,
          createdAt: at(signed, 8, 30),
        })
        operations.push({
          id: seedId('operation', lineKey),
          holderId: holder,
          shareClassId: classId,
          type: 'subscription',
          unitsScaled,
          amount,
          // At the published nominal, or the published NAV of the day, in euros per unit.
          navValue: h.nav ?? (h.amount === undefined ? (share.nominal / 100).toFixed(6) : null),
          valueDate: h.valueDate,
          subscriptionId: orderId,
        })
      }
      const sum = byClass.get(classId) ?? { unitsScaled: 0, cost: 0 }
      byClass.set(classId, { unitsScaled: sum.unitsScaled + unitsScaled, cost: sum.cost + amount })
    }
    for (const [classId, sum] of byClass) {
      const fund = held.find((h) => shareClassId(h.fund, h.shareClass) === classId)?.fund
      positions.push({
        id: seedId('position', `${key}:${fund}`),
        holderId: holder,
        shareClassId: classId,
        ...sum,
      })
    }
  }
  addHoldings(
    CLIENT_1.key,
    client1Holder,
    CLIENT_1_HOLDINGS,
    adviser,
    `${CLIENT_1.firstNames} ${CLIENT_1.lastName}`,
  )
  // INV-23 (D1 v220 `DocOperations`): 50 units of VCE 3 asked back on 27/11/2026, received,
  // waiting for the next centralisation (foundations 7.5, « Demande reçue »). D2 v153
  // `PAR-21-rachat-etats` and D1 v236 `Rachat*`: RACH-2026-00007, prepared by Julien on 26/11,
  // confirmed by her on 27/11 at 18:42, for the centralisation of 31/12/2026.
  const vce = CLIENT_1_HOLDINGS.find((h) => h.fund === 'onevest-capital-europe-3')
  const vceClass = vce && nominals.get(shareClassId(vce.fund, vce.shareClass))
  if (!vce || !vceClass) throw new Error('seed: client 1 holds no VCE 3')
  redemptionRequests.push({
    id: seedId('redemption_request', `${CLIENT_1.key}:onevest-capital-europe-3`),
    holderId: client1Holder,
    shareClassId: shareClassId('onevest-capital-europe-3', vce.shareClass),
    kind: 'units',
    unitsScaled: 50 * 10 ** vceClass.unitDecimals,
    status: 'requested',
    reference: 'RACH-2026-00007',
    adviserFirmId: orgId(ADVISER_FIRM.key),
    requestedBy: adviser,
    requestedAt: new Date('2026-11-26T10:02:00Z'),
    confirmedAt: new Date('2026-11-27T17:42:00Z'),
    cutOffDate: '2026-12-31',
  })
  // What a fund in pre-liquidation distributed, to each subscriber that holds it.
  const addDistributions = (key: string, holder: string, held: readonly Holding[]) => {
    for (const d of CLIENT_1_DISTRIBUTIONS) {
      const line = held.find((h) => h.fund === d.fund && h.shareClass === d.shareClass)
      if (!line) continue
      operations.push({
        id: seedId('operation', `${key}:${d.fund}:distribution:${d.asOf}`),
        holderId: holder,
        shareClassId: shareClassId(d.fund, d.shareClass),
        type: 'distribution',
        unitsScaled: 0,
        amount: line.units * d.perUnit,
        valueDate: d.asOf,
      })
    }
  }
  addDistributions(CLIENT_1.key, client1Holder, CLIENT_1_HOLDINGS)

  // The firm's other subscribers (D2 v130, `helianthe-positions.md`): advised, with an approved
  // file, no account of their own, their units bought through their referent.
  FIRM_CLIENTS.forEach((c, i) => {
    const referent = userId(c.referent)
    const holder = holderId(c.key)
    const address = {
      line1: `${20 + i} rue de la Démonstration`,
      postalCode: '69006',
      city: 'Lyon',
      country: 'FR',
    }
    if (c.kind === 'person') {
      addPerson(c, { taxResidences: ['FR'], address, phone: fictitiousPhone(40 + i) })
      holders.push({
        id: holder,
        type: 'person',
        personId: personId(c.key),
        channelOfOrigin: 'advised',
        adviserFirmId: orgId(ADVISER_FIRM.key),
        referentAdviserId: c.lostReferentOn ? null : referent,
      })
      if (c.lostReferentOn) {
        // D2 v145, state 4: the line that dates « Sans référent depuis ». The adviser who left is
        // not seeded (an account would be one more profile), so the line is the system's.
        timeline.push({
          id: seedId('timeline_event', `${c.key}:referent-lost`),
          subjectType: 'holder',
          subjectId: holder,
          holderId: holder,
          source: 'system',
          action: 'holder.referent_changed',
          after: { referentAdviserId: null },
          visibleToClient: 'no',
          occurredAt: new Date(`${c.lostReferentOn}T10:00:00Z`),
        })
      }
      holderParties.push({
        id: seedId('holder_party', c.key),
        holderId: holder,
        personId: personId(c.key),
        role: 'sole',
      })
    } else {
      organisations.push({
        id: orgId(c.key),
        kind: 'legal_entity',
        legalName: c.legalName,
        legalForm: c.legalForm,
        companyKind: c.companyKind,
        jurisdiction: 'FR',
        ...(c.registryExtract ? { registrationNumber: c.registryExtract.registrationNumber } : {}),
        address,
      })
      holders.push({
        id: holder,
        type: 'legal_entity',
        organisationId: orgId(c.key),
        mifidCategory: 'retail',
        channelOfOrigin: 'advised',
        adviserFirmId: orgId(ADVISER_FIRM.key),
        referentAdviserId: referent,
      })
    }
    const name = c.kind === 'person' ? `${c.firstNames} ${c.lastName}` : c.legalName
    const owner = FIRM_PIECES.find((o) => o.key === c.key)
    const pieces = c.kind === 'person' && owner ? piecesOf(owner, holder, referent) : null
    const contact = {
      kind: 'contact' as const,
      data: {
        email: aliasAddress(c.alias, box),
        phone: fictitiousPhone(40 + i),
        address,
        ...(pieces ? { proof: pieces.proof } : {}),
      },
    }
    const bank = {
      kind: 'bank_details' as const,
      data: { accountHolder: name, iban: FICTITIOUS_IBAN, ...(pieces?.bank ?? {}) },
    }
    const born = 1956 + 2 * i
    approvedFile(
      c.key,
      holder,
      'standard',
      '2026-03-12',
      '2029-03-12',
      c.kind === 'person'
        ? [
            {
              kind: 'identity',
              data: {
                civility: c.civility,
                firstNames: c.firstNames,
                lastName: c.lastName,
                birthName: c.lastName,
                // Invented, as the person: born in Lyon, an identity card valid past 2030, so no
                // update falls due in the demo's window (PAR-10). `FIRM_PIECES` holds the same.
                birthDate: `${born}-0${(i % 9) + 1}-1${i % 10}`,
                birthPlace: 'Lyon',
                birthCountry: 'FR',
                birthCommune: '69123',
                birthDepartment: '69',
                nationalities: ['FR'],
                idDocument: {
                  type: 'identity_card',
                  number: `DEMO000000${String(40 + i).padStart(2, '0')}`,
                  issuingCountry: 'FR',
                  issuedOn: '2021-06-01',
                  expiresOn: '2031-05-31',
                  effectiveExpiresOn: '2031-05-31',
                  ...pieces?.idDocument,
                },
              },
              validUntil: '2031-05-31',
            },
            contact,
            {
              kind: 'wealth_and_source_of_funds',
              // Retired from 64 in 2026, working otherwise: the sector of their working life
              // (NAF sections), in the grammatical gender of the person.
              data: {
                ...workOf(c.key, c.civility, born, i),
                debtServiceBand: 'none',
                ...WEALTH,
              },
            },
            {
              kind: 'tax_residence',
              // 13 digits, visibly fictitious, as client 1's.
              data: {
                residences: [
                  { country: 'FR', tin: `00000000000${String(40 + i).padStart(2, '0')}` },
                ],
                usPerson: false,
                selfCertification: true,
              },
            },
            bank,
            // Declared by the client, as client 1's: no PEP, investing for their own account.
            { kind: 'pep_status', data: { isPep: false, closeToPep: false }, source: 'holder' },
            { kind: 'beneficial_owners', data: { ownAccount: true }, source: 'holder' },
          ]
        : [
            {
              kind: 'identity',
              data: {
                legalName: c.legalName,
                legalForm: c.legalForm,
                country: 'FR',
                // The extract its file was approved on, which « Aider le client » renews (D2
                // v184 `PAR-26-aide` 20 b, « Avant »): its day only, no piece in the seed.
                ...(c.registryExtract
                  ? {
                      registryExtract: { on: c.registryExtract.on },
                      // Its president, as the register holds him: the extract is checked against
                      // it (« même dénomination, même président », 20 a).
                      officers: [{ personId: personId(c.owner), role: 'president' }],
                    }
                  : {}),
              },
            },
            contact,
            {
              kind: 'tax_residence',
              data: { country: 'FR', fatca: 'non_us_entity', crs: 'passive_nfe' },
            },
            bank,
            // The Santerres' companies (« Foyer Santerre », D2 v148): Santerre Participations
            // 60 % his and 40 % hers, Alcyon Invest hers in full.
            {
              kind: 'beneficial_owners',
              data: {
                owners: Object.entries(c.owners).map(([k, bp]) => ({
                  personId: personId(k),
                  percentageBp: bp,
                })),
              },
            },
          ],
      'adviser_on_behalf',
      referent,
    )
    suitabilities.push({
      id: seedId('suitability', c.key),
      holderId: holder,
      type: 'adviser_attestation',
      result: 'attested',
      doneBy: referent,
      doneAt: day('2026-03-12'),
      validUntil: '2028-03-12',
    })
    const held = firmHoldings(c.key)
    addHoldings(c.key, holder, held, referent, name)
    addDistributions(c.key, holder, held)
  })

  // LP 1, Groupe Montclar (D1 `Groupe`, `Equipe`, `Engagements`): the group, the family, the
  // team before S-C and its first entity, an LP of Direct Lending VIII since June 2025, and the SAS
  // that subscribes to Scale-up IV, known by its register's facts. Its file, its graph and Paul
  // Estève's account come with S-C or its checkpoint (`demo/montclar.ts`).
  organisations.push({
    id: orgId(LP_1.groupKey),
    kind: 'client_group',
    legalName: LP_1.groupName,
    ownerUserId: sales,
  })
  addPerson(LP_1.contact, { phone: fictitiousPhone(10) })
  const hugues = LP_1.representative
  // INV-64's cards (D1 v269 `Personnes`): the officers' birth as the register gives them and their
  // address as the team gave it; their answer on a public function is the SAS's file's (below);
  // their identity pieces are the team's to deposit. Bastien Montclar is known by name only.
  const lp1Facts: Record<string, Partial<Insert<typeof person>>> = {
    [hugues.key]: {
      birthDate: '1958-03-12',
      birthPlace: 'Lyon (69)',
      birthCountry: 'FR',
      address: {
        line1: '3 montée de la Démonstration',
        postalCode: '69001',
        city: 'Lyon',
        country: 'FR',
      },
    },
    'montclar-aurelie': {
      birthDate: '1986-06-27',
      birthPlace: 'Lyon (69)',
      birthCountry: 'FR',
      address: {
        line1: '41 cours de la Démonstration',
        postalCode: '69006',
        city: 'Lyon',
        country: 'FR',
      },
    },
  }
  for (const p of [hugues, ...LP_1.family])
    addPerson(p, { taxResidences: ['FR'], ...(lp1Facts[p.key] ?? {}) })
  addPerson(LP_1.accountant, { taxResidences: ['FR'] })
  // « Administrateur de l'équipe, Groupe Montclar, depuis le 12/06/2025, accordé par 1vest ».
  addUser(hugues, 'investor', true, '2025-06-12')
  grants.push({
    id: seedId('access_grant', `${hugues.key}:group`),
    userId: userId(hugues.key),
    scope: 'client_group',
    clientGroupId: orgId(LP_1.groupKey),
    role: 'team_admin',
    startsAt: day('2025-06-12'),
  })
  // The owner, 7 December 2026: he may start a subscription of the group himself (INV-60).
  grants.push({
    id: seedId('access_grant', `${hugues.key}:group:preparer`),
    userId: userId(hugues.key),
    scope: 'client_group',
    clientGroupId: orgId(LP_1.groupKey),
    role: 'preparer',
    startsAt: day('2025-06-12'),
  })
  const sc = LP_1.entity
  organisations.push({
    id: orgId(sc.key),
    kind: 'legal_entity',
    legalName: sc.legalName,
    legalForm: sc.legalForm,
    // « SIREN (fictif) »: it fails the SIREN's check digit, so it is no company's (rule 9).
    registrationNumber: sc.registrationNumber,
    jurisdiction: 'FR',
    address: {
      line1: '8 quai de la Démonstration',
      postalCode: '69002',
      city: 'Lyon',
      country: 'FR',
    },
    parentGroupId: orgId(LP_1.groupKey),
  })
  holders.push({
    id: holderId(sc.key),
    type: 'legal_entity',
    organisationId: orgId(sc.key),
    // A family holding that meets fewer than two of MiFID II's three sizes (annex II: a total
    // balance sheet of 20 M€, a turnover of 40 M€, own funds of 2 M€): not professional, so the
    // KID is asked (INV-67).
    mifidCategory: 'retail',
    channelOfOrigin: 'institutional',
    clientGroupId: orgId(LP_1.groupKey),
  })
  // D1 `Consultation` (INV-28): « Vous êtes signataire de cette entité ». Hugues Montclar is the
  // SC's manager (« gérant »), his powers accepted by compliance when its file was approved, so
  // he signs for it, as BO-34 rule 2 asks of a signatory.
  relationships.push({
    id: seedId('relationship', `${hugues.key}:legal_representative:${sc.key}`),
    fromPersonId: personId(hugues.key),
    toOrganisationId: orgId(sc.key),
    type: 'legal_representative',
    status: 'validated',
    validatedBy: compliance,
    validatedAt: day('2025-06-12'),
  })
  grants.push({
    id: seedId('access_grant', `${hugues.key}:${sc.key}`),
    userId: userId(hugues.key),
    scope: 'holder',
    holderId: holderId(sc.key),
    role: 'signatory',
    startsAt: day('2025-06-12'),
  })
  // « Lecteur, SC Montclar Patrimoine, depuis le 01/09/2025, accordé par Hugues Montclar ».
  addUser(LP_1.accountant, 'investor', true, '2025-09-01')
  grants.push({
    id: seedId('access_grant', `${LP_1.accountant.key}:${sc.key}`),
    userId: userId(LP_1.accountant.key),
    scope: 'holder',
    holderId: holderId(sc.key),
    role: 'viewer',
    grantedBy: userId(hugues.key),
    startsAt: day('2025-09-01'),
  })
  // « Validé le 12/06/2025, à revoir avant le 12/06/2028 »: standard vigilance, three years.
  approvedFile(
    sc.key,
    holderId(sc.key),
    'standard',
    '2025-06-12',
    '2028-06-12',
    [
      {
        kind: 'identity',
        data: {
          legalName: sc.legalName,
          legalForm: sc.legalForm,
          registrationNumber: sc.registrationNumber,
          country: 'FR',
          city: 'Lyon',
        },
      },
      {
        kind: 'tax_residence',
        data: { country: 'FR', fatca: 'non_us_entity', crs: 'passive_nfe' },
      },
      { kind: 'bank_details', data: { accountHolder: sc.legalName, iban: FICTITIOUS_IBAN } },
    ],
    'backoffice_from_email',
    userId('staff-middle-office'),
  )
  // The group's second entity, known before S-C (D1 v269 `Groupe`, `Vehicule`): « Corbélie
  // Participations SAS · À compléter, Dossier à constituer », its register's facts only, so that
  // INV-60 proposes it with its kind read from its activity (« activité de holding »). Its file
  // waits for its preparer; S-C, or BO-94's checkpoint (`demo/montclar.ts`), fills it.
  const sas = LP_1.subscriber
  organisations.push({
    id: orgId(sas.key),
    kind: 'legal_entity',
    legalName: sas.legalName,
    legalForm: sas.legalForm,
    // « SIREN (fictif) 900 000 017 »: it fails the SIREN's check digit (rule 9).
    registrationNumber: sas.registrationNumber,
    jurisdiction: 'FR',
    address: {
      line1: '8 quai de la Démonstration',
      postalCode: '69002',
      city: 'Lyon',
      country: 'FR',
    },
    parentGroupId: orgId(LP_1.groupKey),
  })
  holders.push({
    id: holderId(sas.key),
    type: 'legal_entity',
    organisationId: orgId(sas.key),
    // Not yet retained (BO-42, « Catégorie retenue »): a client is not professional until
    // classified, and the entity asked to be one on option.
    mifidCategory: 'retail',
    channelOfOrigin: 'institutional',
    clientGroupId: orgId(LP_1.groupKey),
    // « Deux signataires, conjointement »: the SAS's statutes, article 14.
    signatureRule: 'two_of_n',
  })
  investorFiles.push({
    id: fileId(sas.key),
    holderId: holderId(sas.key),
    version: 1,
    isCurrent: 'yes',
    status: 'draft',
    vigilanceLevel: 'standard',
    createdAt: day('2025-06-12'),
  })
  fileBlocks.push({
    id: seedId('file_block', `${sas.key}:identity`),
    investorFileId: fileId(sas.key),
    kind: 'identity',
    version: 1,
    data: {
      legalName: sas.legalName,
      legalForm: sas.legalForm,
      registrationNumber: sas.registrationNumber,
      // « immatriculée le 14/05/2014 »; NAF 64.20Z, « Activités des sociétés holding ».
      registeredOn: '2014-05-14',
      activityCode: '64.20Z',
      country: 'FR',
      city: 'Lyon',
      officers: [
        { personId: personId(hugues.key), role: 'president' },
        { personId: personId('montclar-aurelie'), role: 'chief_executive' },
      ],
      // « Capital 2 000 000,00 € » (D3 v187 `BO-42-registres-etats`).
      shareCapital: 200_000_000,
      // INV-62's three thresholds as its last accounts filed propose them (D1 v269
      // `IdentiteEntite`, « Proposé d'après les comptes annuels 2025 »): one reached. INV-65's
      // questions 2 and 3 (v269 `Fiscalite`): a holding, its income and assets investments.
      accounts: {
        year: 2025,
        balanceSheet: 'above',
        turnover: 'below',
        equity: 'below',
        investmentIncome: 'yes',
        investmentAssets: 'yes',
      },
    },
    source: 'registry',
    enteredBy: null,
    createdAt: day('2025-06-12'),
  })
  // What the SAS's file says of its officers (INV-64, `file_person`): no public function, as its
  // team answered; where the rest of their cards came from.
  for (const k of [hugues.key, 'montclar-aurelie']) {
    filePersons.push({
      id: seedId('file_person', `${sas.key}:${k}`),
      investorFileId: fileId(sas.key),
      personId: personId(k),
      publicFunction: { isPep: false, closeToPep: false },
      sources: { identity: 'register', residence: 'team', publicFunction: 'team' },
      createdAt: day('2025-06-12'),
      updatedAt: day('2025-06-12'),
    })
  }
  // The simulated register of beneficial owners names Hugues Montclar alone: the entity's
  // declaration names Aurélie Montclar too, BO-42's gap (D3 v187 `BO-42-clore-point`).
  registerBeneficialOwners.push({
    id: seedId('register_beneficial_owner', `${sas.key}:${hugues.key}`),
    organisationId: orgId(sas.key),
    personId: personId(hugues.key),
    percentageBp: 6800,
    registeredOn: '2014-05-14',
  })

  // LP 2: an insurer group, two entities, joint signature, simplified vigilance.
  organisations.push({
    id: orgId(LP_2.groupKey),
    kind: 'client_group',
    legalName: LP_2.groupName,
    ownerUserId: sales,
  })
  addPerson(LP_2.teamAdmin, { phone: fictitiousPhone(20) })
  addUser(LP_2.teamAdmin, 'investor', true, '2025-06-02')
  grants.push({
    id: seedId('access_grant', LP_2.teamAdmin.key),
    userId: userId(LP_2.teamAdmin.key),
    scope: 'client_group',
    clientGroupId: orgId(LP_2.groupKey),
    role: 'team_admin',
    startsAt: day('2025-06-02'),
  })
  LP_2.signatories.forEach((s, i) => {
    addPerson(s, { phone: fictitiousPhone(21 + i) })
    addUser(s, 'investor', true, '2025-06-02')
  })
  for (const entity of LP_2.entities) {
    organisations.push({
      id: orgId(entity.key),
      kind: 'legal_entity',
      legalName: entity.legalName,
      legalForm: entity.legalForm,
      jurisdiction: 'FR',
      regulatedStatus: 'insurer',
      parentGroupId: orgId(LP_2.groupKey),
    })
    holders.push({
      id: holderId(entity.key),
      type: 'legal_entity',
      organisationId: orgId(entity.key),
      mifidCategory: 'professional',
      channelOfOrigin: 'institutional',
      clientGroupId: orgId(LP_2.groupKey),
      signatureRule: 'two_of_n',
    })
    for (const s of LP_2.signatories) {
      grants.push({
        id: seedId('access_grant', `${s.key}:${entity.key}`),
        userId: userId(s.key),
        scope: 'holder',
        holderId: holderId(entity.key),
        role: 'signatory',
        grantedBy: userId(LP_2.teamAdmin.key),
        startsAt: day('2025-06-02'),
      })
      relationships.push({
        id: seedId('relationship', `${s.key}:${entity.key}`),
        fromPersonId: personId(s.key),
        toOrganisationId: orgId(entity.key),
        type: 'authorised_signatory',
        status: 'validated',
        validatedBy: compliance,
        validatedAt: day('2025-06-10'),
      })
    }
    // Simplified vigilance: review in five years (foundations 8.4).
    approvedFile(
      entity.key,
      holderId(entity.key),
      'simplified',
      '2025-06-10',
      '2030-06-10',
      [
        {
          kind: 'identity',
          data: { legalName: entity.legalName, legalForm: entity.legalForm, country: 'FR' },
        },
        {
          kind: 'tax_residence',
          data: { country: 'FR', fatca: 'non_us_entity', crs: 'financial_institution' },
        },
        { kind: 'bank_details', data: { accountHolder: entity.legalName, iban: FICTITIOUS_IBAN } },
      ],
      'backoffice_from_email',
      userId('staff-middle-office'),
    )
  }

  // An AIF in its own group, its status declared and its file in review (BO-42 block 5, #889).
  organisations.push(
    {
      id: orgId(BRISENAC.groupKey),
      kind: 'client_group',
      legalName: BRISENAC.groupName,
      ownerUserId: sales,
    },
    {
      id: orgId(BRISENAC.entity.key),
      kind: 'legal_entity',
      legalName: BRISENAC.entity.legalName,
      legalForm: BRISENAC.entity.legalForm,
      jurisdiction: 'FR',
      companyKind: 'investment_fund',
      declaredRegulatedStatus: 'aif',
      parentGroupId: orgId(BRISENAC.groupKey),
    },
  )
  holders.push({
    id: holderId(BRISENAC.entity.key),
    type: 'legal_entity',
    organisationId: orgId(BRISENAC.entity.key),
    mifidCategory: 'professional',
    channelOfOrigin: 'institutional',
    clientGroupId: orgId(BRISENAC.groupKey),
  })
  investorFiles.push({
    id: fileId(BRISENAC.entity.key),
    holderId: holderId(BRISENAC.entity.key),
    version: 1,
    isCurrent: 'yes',
    status: 'in_review',
    vigilanceLevel: 'standard',
    createdAt: day('2026-10-26'),
  })
  // In compliance's queue (BO-40), as every file in review.
  tasks.push({
    id: seedId('task', `${BRISENAC.entity.key}:review`),
    kind: 'review_file',
    role: 'compliance',
    investorFileId: fileId(BRISENAC.entity.key),
    createdAt: day('2026-10-26'),
  })
  fileBlocks.push({
    id: seedId('file_block', `${BRISENAC.entity.key}:identity`),
    investorFileId: fileId(BRISENAC.entity.key),
    kind: 'identity',
    version: 1,
    data: {
      legalName: BRISENAC.entity.legalName,
      legalForm: BRISENAC.entity.legalForm,
      country: 'FR',
      managementCompany: 'Brisenac Gestion',
    },
    source: 'holder',
  })

  // LP 3: a known LP with an approved KYB file, reused when it subscribes again.
  organisations.push({ id: orgId(LP_3.groupKey), kind: 'client_group', legalName: LP_3.groupName })
  organisations.push({
    id: orgId(LP_3.entity.key),
    kind: 'legal_entity',
    legalName: LP_3.entity.legalName,
    legalForm: LP_3.entity.legalForm,
    jurisdiction: 'FR',
    parentGroupId: orgId(LP_3.groupKey),
  })
  addPerson(LP_3.contact, { phone: fictitiousPhone(30), taxResidences: ['FR'] })
  addUser(LP_3.contact, 'investor', true, '2024-04-15')
  holders.push({
    id: holderId(LP_3.entity.key),
    type: 'legal_entity',
    organisationId: orgId(LP_3.entity.key),
    mifidCategory: 'professional',
    channelOfOrigin: 'institutional',
    clientGroupId: orgId(LP_3.groupKey),
  })
  grants.push(
    {
      id: seedId('access_grant', `${LP_3.contact.key}:group`),
      userId: userId(LP_3.contact.key),
      scope: 'client_group',
      clientGroupId: orgId(LP_3.groupKey),
      role: 'team_admin',
      startsAt: day('2024-04-15'),
    },
    {
      id: seedId('access_grant', `${LP_3.contact.key}:holder`),
      userId: userId(LP_3.contact.key),
      scope: 'holder',
      holderId: holderId(LP_3.entity.key),
      role: 'signatory',
      startsAt: day('2024-04-15'),
    },
  )
  for (const [type, percentageBp] of [
    ['legal_representative', null],
    ['owns_capital', 6000],
    ['beneficial_owner', 6000],
  ] as const) {
    relationships.push({
      id: seedId('relationship', `${LP_3.contact.key}:${type}`),
      fromPersonId: personId(LP_3.contact.key),
      toOrganisationId: orgId(LP_3.entity.key),
      type,
      percentageBp,
      status: 'validated',
      validatedBy: compliance,
      validatedAt: day('2024-05-02'),
    })
  }
  approvedFile(
    LP_3.entity.key,
    holderId(LP_3.entity.key),
    'standard',
    '2024-05-02',
    '2027-05-02',
    [
      {
        kind: 'identity',
        data: { legalName: LP_3.entity.legalName, legalForm: LP_3.entity.legalForm, country: 'FR' },
      },
      {
        kind: 'beneficial_owners',
        data: { owners: [{ personId: personId(LP_3.contact.key), percentageBp: 6000 }] },
      },
      { kind: 'tax_residence', data: { country: 'FR', fatca: 'non_us_entity', crs: 'active_nfe' } },
      {
        kind: 'bank_details',
        data: { accountHolder: LP_3.entity.legalName, iban: FICTITIOUS_IBAN },
      },
    ],
    'backoffice_from_email',
    userId('staff-middle-office'),
  )

  for (const c of COMMITMENTS) {
    commitments.push({
      id: seedId('commitment', `${c.key}:${c.fund}`),
      holderId: holderId(c.key),
      fundId: seedId('fund', c.fund),
      committedAmount: c.committed,
      calledAmount: c.called,
    })
  }

  // Review periods by vigilance level, in years (foundations 8.4; BO-94).
  parameters.push({
    key: 'compliance.review_period_years',
    value: { enhanced: 1, standard: 3, simplified: 5 },
  })
  // BO-94 « Conformité »: the risk grid, the countries at risk and the days before an approved
  // file is screened again, held as rows so that the family shows and edits what `core` reads.
  parameters.push({ key: RISK_GRID_PARAMETER, value: RISK_GRID_DEFAULT })
  parameters.push({ key: RISK_COUNTRIES_PARAMETER, value: [...RISK_COUNTRIES_DEFAULT] })
  parameters.push({ key: RESCREEN_PARAMETER, value: RESCREEN_DEFAULT })
  // The rules of the generated requirements, as data compliance edits (investor PRD 10.2).
  parameters.push({ key: RULES_PARAMETER, value: DEFAULT_RULES })
  // A web session ends after this many minutes without activity (investor PRD 9.1; BO-94).
  parameters.push({ key: SESSION_IDLE_PARAMETER, value: SESSION_IDLE_DEFAULT_MINUTES })
  // A session the app registered its device on: days, as the app's lock replaces the idle end.
  parameters.push({ key: APP_SESSION_IDLE_PARAMETER, value: APP_SESSION_IDLE_DEFAULT_DAYS })
  // The lowest version of the mobile shell accepted (investor PRD 11.2, rule 7; BO-94).
  parameters.push({ key: MINIMUM_APP_VERSION_PARAMETER, value: MINIMUM_APP_VERSION_SEED })
  // The app card (investor PRD 1.13 and section 7; #603): back after 30 days; no install link
  // until the owner names the demonstration's invitation page, so a phone shows the code.
  parameters.push({ key: APP_CARD_RESHOW_PARAMETER, value: APP_CARD_RESHOW_DEFAULT })
  parameters.push({ key: APP_CARD_INSTALL_PARAMETER, value: '' })
  // How long a phone's capture link lasts, in minutes (MOB-06, #443; BO-94).
  parameters.push({ key: CAPTURE_MINUTES_PARAMETER, value: CAPTURE_MINUTES })
  parameters.push({ key: QUIET_HOURS_PARAMETER, value: QUIET_HOURS_DEFAULT })
  parameters.push({ key: REMINDERS_PARAMETER, value: REMINDERS_DEFAULT })
  // Direct debit (foundations 9; BO-94): the total up to which a retail investor may pay by
  // debit, in minor units, and the business days before a collected debit counts as received.
  parameters.push({ key: DEBIT_THRESHOLD_PARAMETER, value: DEBIT_THRESHOLD_DEFAULT })
  parameters.push({ key: DEBIT_CLEARING_PARAMETER, value: DEBIT_CLEARING_DEFAULT })
  // BO-80, BO-94: the payer of a transfer is the holder when the name has the holder's words, in
  // any order, case or accents (the owner, 29 November 2026: « Les mêmes mots, dans tout ordre »).
  parameters.push({ key: PAYER_NAME_PARAMETER, value: 'same_words' })
  // BO-21's lines 10, 11 and 13: the concentration alert at 10 % of the financial investments
  // (INV-52, rule 7), the amount against 10 % of the bottom of their band, for the middle office,
  // and a change of the suitability block within 30 days of the order (foundations 8.4, 4).
  parameters.push({ key: CONCENTRATION_PARAMETER, value: CONCENTRATION_DEFAULT })
  parameters.push({ key: WEALTH_SHARE_PARAMETER, value: WEALTH_SHARE_DEFAULT })
  parameters.push({ key: SUITABILITY_RECENT_PARAMETER, value: SUITABILITY_RECENT_DEFAULT })
  // Dictation (investor PRD 9.6 and section 7): offered, since the product owner's key meets its
  // condition (29 November 2026); `core` still offers it only while it holds the key.
  parameters.push({ key: DICTATION_OFFERED_PARAMETER, value: true })
  parameters.push({ key: DICTATION_LONGEST_PARAMETER, value: DICTATION_LONGEST_DEFAULT })
  // A person's file (investor PRD, section 7): the bands and sectors of INV-43, the longest age
  // of a proof of address, the extension rule of French identity cards (`files/parameters.ts`).
  parameters.push({ key: BANDS_PARAMETER, value: FILE_DEFAULTS.bands })
  parameters.push({ key: SECTORS_PARAMETER, value: FILE_DEFAULTS.sectors })
  parameters.push({ key: PROOF_MONTHS_PARAMETER, value: FILE_DEFAULTS.proofMonths })
  parameters.push({ key: CARD_EXTENSION_PARAMETER, value: FILE_DEFAULTS.idCardExtension })
  // BO-94 « Conformité » (#574): the other rows of « Validité des pièces », the text of each
  // reason a piece is refused for, and the reasons a refused file may share.
  parameters.push({ key: VALIDITY_PARAMETER, value: FILE_DEFAULTS.validity })
  parameters.push({ key: REFUSAL_TEXTS_PARAMETER, value: REFUSAL_TEXTS_DEFAULT })
  parameters.push({ key: SHAREABLE_REASONS_PARAMETER, value: SHAREABLE_REASONS_DEFAULT })
  // The address lookup's provider by country (investor PRD 1.10; BO-94 « Address providers »).
  parameters.push({ key: ADDRESS_PROVIDERS_PARAMETER, value: ADDRESS_DEFAULTS })

  // Santerre Participations' review fell due on 02/10/2026 and went unanswered: three reminders
  // to Olivier Santerre, its president, then compliance restricted new operations (D2 v148
  // PAR-21-foyer, PAR-20: « Opérations restreintes », « Revue dépassée, 02/10/2026 »).
  {
    const key = 'company-santerre-participations'
    const file = investorFiles.find((f) => f.id === fileId(key))
    const holder = seedId('holder', key)
    if (file) {
      file.status = 'restricted'
      file.escalationState = 'operations_restricted'
      file.nextReviewAt = '2026-10-02'
      const event = (
        suffix: string,
        action: string,
        at: string,
        extra: Partial<Insert<typeof timelineEvent>>,
      ) =>
        timeline.push({
          id: seedId('timeline_event', `${key}:${suffix}`),
          subjectType: 'investor_file',
          subjectId: fileId(key),
          holderId: holder,
          source: 'system',
          action,
          visibleToClient: 'yes',
          occurredAt: new Date(at),
          ...extra,
        })
      const to = { to: personId('client-olivier-santerre'), toName: 'Olivier Santerre' }
      event('update-due', 'file.update_due', '2026-10-02T04:00:00Z', {
        before: { status: 'approved', escalation: 'none' },
        after: { status: 'update_due', escalation: 'none' },
      })
      // 09:30 in Paris: summer time on 21/10, winter time after.
      for (const [n, at] of [
        [1, '2026-10-21T07:30:00Z'],
        [2, '2026-11-04T08:30:00Z'],
        [3, '2026-11-18T08:30:00Z'],
      ] as const)
        event(`reminded-${n}`, 'file.reminded', at, {
          before: { status: 'update_due' },
          after: { status: 'update_due', ...to },
        })
      event('restricted', 'file.restricted', '2026-11-25T10:15:00Z', {
        source: 'in_app',
        actorUserId: compliance,
        before: { status: 'update_due', escalation: 'adviser_notified' },
        after: { status: 'restricted', escalation: 'operations_restricted' },
        reason: 'Revue du dossier sans réponse après trois relances.',
      })
    }
  }

  // Keeping files up to date (foundations 8.4; D3 v172 `BO-45-etats`, D2 v173 `PAR-26`): three
  // of Julien Abadie's clients, as the schedule and the people involved left them. Each is written
  // as the services write it, the night's lines at its hour (02:15 UTC).
  {
    const fileOf = (key: string) => {
      const file = investorFiles.find((f) => f.id === fileId(key))
      if (!file) throw new Error(`seed: ${key} has no file`)
      return file
    }
    const blockOf = (key: string, kind: Insert<typeof fileBlock>['kind']) => {
      const block = fileBlocks.find((b) => b.id === seedId('file_block', `${key}:${kind}`))
      if (!block) throw new Error(`seed: ${key} has no ${kind} block`)
      return block
    }
    const line = (
      key: string,
      suffix: string,
      action: string,
      at: string,
      extra: Partial<Insert<typeof timelineEvent>>,
    ) =>
      timeline.push({
        id: seedId('timeline_event', `${key}:${suffix}`),
        subjectType: 'investor_file',
        subjectId: fileId(key),
        holderId: holderId(key),
        source: 'system',
        action,
        visibleToClient: 'yes',
        occurredAt: new Date(at),
        ...extra,
      })
    // A file approved earlier than the firm's others: its review falls due three years after,
    // standard vigilance. Its blocks were validated that day.
    const approvedOn = (key: string, on: string) => {
      const file = fileOf(key)
      file.approvedAt = day(on)
      for (const b of fileBlocks) {
        if (b.investorFileId !== fileId(key)) continue
        // Confirmed the day it was approved, as `approvedFile` wrote it: the same day again.
        const withApproval = b.confirmedByHolderAt?.getTime() === b.validatedAt?.getTime()
        b.validatedAt = day(on)
        if (b.confirmedByHolderAt && withApproval) b.confirmedByHolderAt = day(on)
      }
      const run = screeningRuns.find((r) => r.id === seedId('screening_run', key))
      if (run) run.ranAt = day(on)
      line(key, 'approved', 'file.approved', `${on}T09:00:00Z`, {
        source: 'in_app',
        actorUserId: compliance,
        before: { status: 'in_review' },
        after: { status: 'approved' },
      })
    }
    // An account of their own, as Camille Vasseur's: they sign their file (INV-48).
    const account = (key: string) => {
      const client = FIRM_CLIENTS.find((c) => c.key === key)
      if (!client || client.kind !== 'person') throw new Error(`seed: ${key} is no firm client`)
      addUser(client, 'investor', true, '2026-03-12')
      grants.push({
        id: seedId('access_grant', key),
        userId: userId(key),
        scope: 'holder',
        holderId: holderId(key),
        role: 'signatory',
        startsAt: day('2026-03-12'),
      })
    }

    // Their approvals first, the register in the order of the days.
    approvedOn('client-delorme', '2023-11-20')
    approvedOn('client-vetelay', '2023-12-29')

    // 2a. Thibault Lescure's passport ended on 23/11/2026. The night flagged it 90 days before,
    // then opened his update the night after its end (`ageBlocks`); Julien Abadie reminded him
    // once (PAR-26 « Relancer »). Not restricted: the escalation counts from his review day.
    {
      const key = 'client-lescure'
      account(key)
      const identity = blockOf(key, 'identity')
      const data = identity.data as Record<string, unknown>
      const validUntil = '2026-11-23'
      identity.data = {
        ...data,
        idDocument: {
          ...(data.idDocument as Record<string, unknown>),
          type: 'passport',
          // One page: a passport has no back side (INV-41).
          backDocumentId: undefined,
          issuedOn: '2016-11-24',
          expiresOn: validUntil,
          effectiveExpiresOn: validUntil,
        },
      }
      identity.validUntil = validUntil
      identity.status = 'overdue'
      const file = fileOf(key)
      file.status = 'update_due'
      file.escalationState = 'investor_reminded'
      line(key, 'identity-due-soon', 'file.block_aged', '2026-08-25T02:15:00Z', {
        after: { kind: 'identity', status: 'due_soon' },
      })
      line(key, 'identity-overdue', 'file.block_aged', '2026-11-24T02:15:00Z', {
        after: { kind: 'identity', status: 'overdue' },
      })
      line(key, 'update-due', 'file.update_due', '2026-11-24T02:15:00Z', {
        before: { status: 'approved', escalation: 'none' },
        after: { status: 'update_due', escalation: 'none', block: 'identity', validUntil },
      })
      // 09:40 in Paris.
      line(key, 'reminded-1', 'file.reminded', '2026-11-26T08:40:00Z', {
        source: 'in_app',
        actorUserId: adviser,
        before: { status: 'update_due', escalation: 'none' },
        after: {
          status: 'update_due',
          escalation: 'investor_reminded',
          to: personId(key),
          toName: 'Thibault Lescure',
          users: [userId(key)],
        },
      })
    }

    // 2b. Margaux Delorme's review fell due on 20/11/2026, three years after her approval; she
    // sent her update with her code on 01/12/2026, her income now in the band above: the block
    // waits for compliance's validation (BO-41 « Ce qui a changé »), the file in review.
    {
      const key = 'client-delorme'
      account(key)
      const file = fileOf(key)
      Object.assign(file, {
        status: 'in_review',
        escalationState: 'none',
        nextReviewAt: '2026-11-20',
        approvedAt: null,
        approvedBy: null,
      })
      line(key, 'update-due', 'file.update_due', '2026-11-20T02:15:00Z', {
        before: { status: 'approved', escalation: 'none' },
        after: { status: 'update_due', escalation: 'none' },
      })
      // 19:20 in Paris.
      const sent = '2026-12-01T18:20:00Z'
      const wealth = blockOf(key, 'wealth_and_source_of_funds')
      wealth.supersededAt = new Date(sent)
      fileBlocks.push({
        id: seedId('file_block', `${key}:wealth_and_source_of_funds:2`),
        investorFileId: fileId(key),
        kind: 'wealth_and_source_of_funds',
        version: 2,
        data: { ...(wealth.data as Record<string, unknown>), incomeBand: '150k_to_300k' },
        status: 'pending_validation',
        source: 'holder',
        enteredBy: userId(key),
        confirmedByHolderAt: new Date(sent),
        createdAt: new Date(sent),
      })
      const hers = { source: 'in_app' as const, actorUserId: userId(key) }
      line(key, 'block-saved', 'file.block_saved', sent, {
        ...hers,
        after: { kind: 'wealth_and_source_of_funds', source: 'holder', version: 2 },
      })
      line(key, 'update-submitted', 'file.update_submitted', sent, {
        ...hers,
        before: { status: 'update_due' },
        after: { status: 'in_review' },
      })
      line(key, 'confirmed', 'file.confirmed_by_holder', sent, {
        ...hers,
        after: { method: 'email_code' },
      })
      screeningRuns.push({
        id: seedId('screening_run', `${key}:update`),
        investorFileId: fileId(key),
        personId: personId(key),
        provider: 'simulated',
        trigger: 'file_submitted',
        ranAt: new Date(sent),
        hitCount: 0,
      })
      tasks.push({
        id: seedId('task', `${key}:review`),
        kind: 'review_file',
        role: 'compliance',
        investorFileId: fileId(key),
        createdAt: new Date(sent),
      })
    }
    fileOf('client-vetelay').nextReviewAt = '2026-12-29'
  }

  return {
    persons,
    organisations,
    users,
    holders,
    holderParties,
    grants,
    memberships,
    staffRoles,
    relationships,
    investorFiles,
    fileBlocks,
    filePersons,
    suitabilities,
    screeningRuns,
    registerBeneficialOwners,
    subscriptions,
    operations,
    payments,
    redemptionRequests,
    positions,
    commitments,
    parameters,
    timeline,
    tasks,
    documents,
  }
}
