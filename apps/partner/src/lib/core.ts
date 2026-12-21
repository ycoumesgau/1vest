import type { StoredLink } from '@1vest/portal/file-route'
import type { GlossaryEntry } from '@1vest/portal/lexicon'
import { callCore, caller } from '@1vest/portal/server'
import { cache } from 'react'
import type { AmountLimits } from './amount'
import { FILE_CHOICES, type FileChoices } from './file-blocks'
import type { PrefillReading } from './prefill'

/**
 * The partner portal's reads and writes of `core` (issue #136), from its server with the
 * caller's session. The shapes are the domain API's (`docs/adr/2026-11-26-domain-api.md`,
 * `2026-11-29-screen-reads.md`); a field the screens do not use is left out of the types.
 */

export type Answer<T> = { status: number; body: T }

async function call<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
    body?: unknown
    query?: Record<string, string>
  } = {},
): Promise<Answer<T>> {
  const response = await callCore(`partner/${path}`, { ...(await caller()), ...options })
  const text = await response.text()
  let body: unknown = {}
  try {
    body = text ? JSON.parse(text) : {}
  } catch {
    body = {}
  }
  return { status: response.status, body: body as T }
}

/** `core` failed (5xx): the page shows the space's error, never an empty list. */
export class CoreUnavailable extends Error {
  constructor(status: number) {
    super(`core answered ${status}`)
  }
}

/**
 * A read that must answer: null for a refusal (403, 404), which the page shows as not found; a
 * failure of `core` is thrown, so that it is never drawn as « nothing ».
 */
async function read<T>(path: string, query?: Record<string, string>): Promise<T | null> {
  const answer = await call<T>(path, { query })
  if (answer.status >= 500) throw new CoreUnavailable(answer.status)
  return answer.status === 200 ? answer.body : null
}

/**
 * A year in `core`'s path: a server action's argument comes from the browser, so anything but a
 * whole number names no year (`core` answers 404) rather than another path.
 */
const yearOf = (year: unknown) => (Number.isInteger(year) ? String(year) : '0')

/** PAR-62 (`GET /v1/partner/firm/attestations/{year}`): the year's households and their reviews. */
export type ReviewOutcome = 'done' | 'offered_declined' | 'offered_no_answer'
export type ReviewChannel = 'meeting' | 'video' | 'phone' | 'mail'
export type ReviewView = {
  outcome: ReviewOutcome
  reviewedOn: string
  channel: ReviewChannel
  report: boolean
}
export type HouseholdRow = {
  id: string
  name: string
  grouped: boolean
  holderId: string
  clients: { personId: string; firstNames: string; lastName: string; review: ReviewView | null }[]
  subscribers: { own: number; companies: string[]; kinds?: (string | null)[] }
  referent: { id: string; name: string } | null
  review: (ReviewView & { clients: string[] }) | null
  /** A client who left the firm during the year (D2 v149 state 14): the day; his line is closed. */
  left?: string | null
}
export type AttestationServices = { statement: boolean; range: boolean; other: string | null }
export type AttestationVersion = {
  id: string
  version: number
  status: 'sent' | 'read' | 'replaced'
  signedOn: string
  signedBy: string
  readOn: string | null
  correctionReason: string | null
  households: number
  subscribers: number
}
export type AttestationView = {
  firm: { id: string; name: string }
  year: number
  signatory: { name: string; email: string }
  draft: {
    id: string
    startedOn: string
    savedAt: string
    step: number
    services: AttestationServices
    version: number
    correctionReason: string | null
    replaces: { version: number; signedOn: string } | null
  } | null
  versions: AttestationVersion[]
  households: HouseholdRow[]
  counts: {
    households: number
    clients: number
    subscribers: number
    done: number
    declined: number
    noAnswer: number
    none: number
    left?: number
  }
  pending: string[]
  computedOn: string
  advisers: { id: string; name: string }[]
}
/** PAR-60 « Attestations annuelles » (`GET /v1/partner/firm/attestations`). */
export type AttestationList = {
  toSend: number | null
  years: {
    year: number
    draft: {
      startedOn: string
      households: number
      none: number
      version: number
      correctionReason: string | null
    } | null
    toStart: { households: number; reviewed: number } | null
    versions: AttestationVersion[]
  }[]
}

export type FirmRole = 'adviser' | 'firm_admin'

/** PAR-60 « Cabinet » (`GET /v1/partner/firm`). */
export type FirmView = {
  id: string
  legalName: string
  registrationNumber: string | null
  role: FirmRole
  /**
   * A first agreement signed and not begun reads its first day (`startsOn`, « À venir »); `next`,
   * the version signed to follow the one in force (D2 v188 `PAR-51-a-venir`, 7 b).
   */
  agreement: {
    signedOn: string
    validUntil: string | null
    inForce: boolean
    startsOn: string | null
    next: { version: number; signedOn: string; startsOn: string } | null
  } | null
  regulatory: { status: string | null; number: string | null; association: string | null }
  contact: { address: string | null; phone: string | null; website: string | null }
  /** PAR-61 « Personnalisation ». */
  brand: BrandView
  city: string | null
  team: {
    userId: string
    name: string
    email: string
    role: FirmRole
    households: number
    me: boolean
    demoProfile: boolean
  }[]
  invitations: { id: string; name: string | null; email: string; role: FirmRole; sentAt: string }[]
  unassigned: { holderId: string; name: string; since: string | null }[]
  /** « Facturation »: the head's only (lot 8, #148); null for an adviser. */
  billing: {
    country: string | null
    ibanEnd: string | null
    verifiedOn: string | null
    changedOn: string | null
    vatRegime: VatRegime | null
    /** « Compte refusé » (D2 v152): until the firm gives another account. */
    refused?: { at: string; reason: string | null } | null
    /** The last change of account: when, by the session's user or whom, the account replaced. */
    change?: {
      at: string
      byMe: boolean
      by: string | null
      previous: { country: string; ibanEnd: string } | null
    } | null
  } | null
}
export type VatRegime = 'standard' | 'franchise'

/** PAR-61: the firm's logo and colour (`GET /v1/partner/firm`, `PUT /v1/partner/firm/brand`). */
export type BrandView = {
  logo: { hash: string; name: string; type: string; fromSite: boolean } | null
  accent: {
    color: string
    original: string
    on: 'white' | 'navy'
    adjusted: boolean
    fromSite: boolean
  } | null
  prepared: boolean
}
/** PAR-61 « Relire le site » (`POST /v1/partner/firm/brand/site`): read, not saved. */
export type SiteReading = {
  logo: {
    key: string
    rasterKey?: string
    name: string
    type: string
    dataUrl: string
    /** The site's logo was white: this is its darker version (D2 v211 PAR-61-logo-clair a). */
    darkerThan?: string
  } | null
  /** The site's logo was white and no darker version was found (state b): nothing changes. */
  lightLogo?: string
  accent: { color: string; original: string; on: 'white' | 'navy'; adjusted: boolean } | null
}
export type BrandChange = {
  accent?: string | null
  /** A logo by the key its bytes were uploaded under, an SVG's PNG by its own. */
  logo?: { key: string; name: string; mimeType: string; rasterKey?: string } | null
}

/** Lot 8 (#148): a quarter, and a statement as PAR-52 lists it. */
export type Quarter = { year: number; q: number }
export type StatementStatus = 'issued' | 'invoice_received' | 'approved' | 'paid'
export type HoldReason =
  | 'attestation_missing'
  | 'bank_details_unverified'
  | 'agreement_not_in_force'
  | 'firm_not_registered'
export type RetroBase =
  | 'nav_share'
  | 'subscriptions_net'
  | 'min_subscriptions_nav'
  | 'nav_pro_rata_subscriptions'
export type StatementRow = {
  id: string
  number: string
  period: { start: string; end: string } & Quarter
  /** The agreement's first day, when it falls inside the period. */
  startsOn: string | null
  issuedOn: string
  amountBeforeTax: number
  status: StatementStatus
  /** Every reason its payment waits, in D2's order (v147). */
  holdReasons: HoldReason[]
  paidOn: string | null
  /** « Facture refusée » (D2 v153), on PAR-52's line. */
  refusedAt?: string | null
}

/** PAR-52 « Rémunération » (`GET /v1/partner/firm/remuneration`), the firm head's only. */
export type RemunerationView = {
  firm: { id: string; name: string }
  agreement: { startsOn: string; status: 'draft' | 'in_force' | 'suspended' | 'ended' } | null
  bankToConfirm: { changedOn: string | null } | null
  current: { start: string; end: string; amount: number }
  nextStatement: { period: Quarter; issuedOn: string }
  paidThisYear: { year: number; amount: number; quarters: Quarter[] }
  entryFees: { year: number; amount: number; count: number }
  waiting: {
    attestation: { year: number } | null
    invoices: { statementId: string; period: Quarter }[]
  }
  statements: StatementRow[]
  assets: {
    shareClassId: string
    fundName: string
    fundShortName: string
    classCode: string
    rule: {
      base: RetroBase
      feeBp: number
      maxBp: number
      isMaximum: boolean
      pureRegisteredBp: number | null
      validUntil: string | null
    }
    navDate: string | null
    baseAmount: number
    rateBp: number
    amount: number
  }[]
}

/** PAR-53 « Relevé de rétrocessions » (`GET /v1/partner/firm/statements/{id}`). */
export type StatementView = StatementRow & {
  firm: { id: string; name: string }
  periodDays: number
  groups: {
    shareClassId: string
    fundName: string
    fundShortName: string
    classCode: string
    base: RetroBase
    navValue: string | null
    navDate: string | null
    rateBp: number
    subtotal: number
    lines: {
      holderId: string
      name: string
      via: string | null
      since: string | null
      baseAmount: number
      rateBp: number
      days: number
      amount: number
    }[]
  }[]
  lineCount: number
  vatBp: number
  vat: number
  amountWithTax: number
  invoice: {
    number: string
    issuer: 'onevest' | 'firm'
    mode: 'self_billing' | 'firm_invoice' | null
    documentId: string | null
    receivedAt: string | null
    receivedBy: string | null
  }
  approvedAt: string | null
  /** « Facture refusée » (D2 v153): the firm's invoice 1vest refused, while another is awaited. */
  refusal?: {
    at: string
    reason: string
    number: string | null
    documentId: string | null
    depositedAt: string | null
    depositedBy: string | null
  } | null
  payment: {
    ibanEnd: string | null
    country: string | null
    verifiedOn: string | null
    vatRegime: 'standard' | 'franchise' | null
    /** 1vest refused the current account (D2 v152 PAR-60 · Facturation, état 6). */
    refusedAt?: string | null
  }
}

/** PAR-51 « Documents du cabinet » (`GET /v1/partner/firm/documents`), the firm head's only. */
export type FirmDocumentsView = {
  firm: { id: string; name: string }
  agreements: {
    id: string
    version: number
    signedOn: string
    startsOn: string
    endsOn: string | null
    /** Read by date: `upcoming` until a signed version's first day (« À venir »). */
    status: 'upcoming' | 'in_force' | 'suspended' | 'ended'
    signedBy: string | null
    replacedBy: { version: number; startsOn: string } | null
  }[]
  statements: {
    id: string
    number: string
    period: { start: string; end: string } & Quarter
    issuedOn: string
    amountBeforeTax: number
    status: StatementStatus
    paidOn: string | null
    invoice: { issuer: 'onevest' | 'firm'; documentId: string | null } | null
  }[]
  nextIssuedOn: string
}

/** A member's clients to reassign (PAR-60 state 1), or the firm's with no referent (state 4). */
export type FirmHouseholds = {
  member: { userId: string; name: string; role: FirmRole; demoProfile: boolean } | null
  households: {
    holderId: string
    name: string
    type: 'person' | 'legal_entity'
    action:
      | { kind: 'subscription'; fund: string; status: string }
      | { kind: 'file'; status: string }
      | null
    since?: string | null
  }[]
  candidates: { userId: string; name: string; role: FirmRole }[]
}

export type Money = number
export type FundRef = { id: string; name: string; shortName: string | null }

/** A sampling check's request, as the firm reads it (`core`'s `FirmSpotRequest`). */
export type SpotRequest = {
  id: string
  checkId: string
  year: number
  householdId: string
  householdName: string | null
  holderId: string | null
  state: 'to_provide' | 'late' | 'sent' | 'answered' | 'closed'
  requestedAt: string
  dueOn: string
  answeredOn: string | null
  answeredBy: string | null
  thread: {
    id: string
    at: string
    by: string | null
    from: 'onevest' | 'firm'
    body: string
    documents: { id: string; name: string }[]
  }[]
  recorded: { documentId: string; title: string; reviewedOn: string } | null
  /** The civility of the firm’s head, when one (« La dirigeante du cabinet »). */
  head: 'Mme' | 'M.' | 'many' | null
  adviser: 'Mme' | 'M.' | null
  client: 'Mme' | 'M.' | null
  headFollows: boolean
  closedOn: string | null
}
export type SpotAnswerKind = 'recorded' | 'document' | 'message'

export type DashboardLine = {
  kind:
    | 'spot_check_request'
    | 'subscription_to_act'
    | 'client_to_remind'
    | 'request_from_onevest'
    | 'introduction_proposed'
  /** « Être mis en relation » (#253): the request 1vest proposed, and the person's name. */
  introductionId?: string
  clientName?: string
  /** A sampling check's request (D2 v194 10): its household, its year, whether it is late. */
  householdId?: string
  name?: string | null
  year?: number
  late?: boolean
  subscriptionId: string | null
  requestId?: string
  subject?: string
  dueOn?: string | null
  status?: string
  holderId: string | null
  holderName: string | null
  fund: FundRef | null
  amount: Money | null
  currency: string | null
  since: string
}
export type Activity = {
  kind: 'line' | 'fund_document'
  id: string
  action: string
  subjectType: string
  subjectId: string
  holderId: string | null
  holderName: string | null
  fundId: string | null
  title: string | null
  occurredAt: string
}
/** PAR-26 « Mises à jour à obtenir »: one client whose file falls due within 90 days or is due. */
/** The five sections of a firm's company's file, as its representative confirms them (#1247). */
export type CompanyReviewSection = 'identity' | 'ownership' | 'people' | 'tax' | 'funds_and_account'

type ReviewName = { userId: string | null; name: string }

/**
 * A section as the adviser who prepared the file reads it (D2 v212 `PAR-societe-signalement`):
 * its state on the representative's side, his report, and what the adviser has done since.
 */
export type CompanyReviewSectionView = {
  key: CompanyReviewSection
  state: 'to_confirm' | 'confirmed' | 'reported' | 'checking' | 'unchanged'
  confirmedAt: string | null
  report: { field: string; text: string; at: string; documentId: string | null } | null
  corrected: { at: string; by: ReviewName } | null
  answer: { text: string; at: string; by: ReviewName } | null
  transmittedAt: string | null
  onevest: { outcome: 'retained' | 'corrected'; text: string | null; at: string } | null
  changedAt: string | null
  changedBy: ReviewName | null
  /** Since the report, not sent back yet: corrected by the adviser, or answered. */
  pending: 'corrected' | 'answered' | null
  pendingAt: string | null
  /** Who did: « par vous » to that adviser only. */
  pendingBy: ReviewName | null
  /** The answer kept until « Renvoyer » (D2 v219 1): quoted, reopened by « Modifier la réponse ». */
  pendingText: string | null
  /** A correction against the section as it stood at the report (3, `iv-compare`). */
  before: {
    at: string
    by: ReviewName | null
    approved: boolean
    changes: { kind: string; field: string; before: unknown; after: unknown }[]
  } | null
}

/** `GET holders/{id}/company-file/reports`: the company's file, as its adviser answers reports. */
export type CompanyReviewView = {
  holderId: string
  fileId: string
  company: string
  /** `clientId`: his client record, under which the company's steps open (« Corriger »). */
  signer: { name: string; office: string | null; clientId: string | null } | null
  /** The household that holds the company: its steps open from there without a client record. */
  householdId: string | null
  /** With its representative while a draft he was sent (`sentAt`). */
  status: string
  sentAt: string | null
  resentAt: string | null
  /** What the last « Renvoyer » sent (D2 v220 4). */
  resentWhat: { corrected: number; answered: number } | null
  /** The open reports are the reader's to answer (who prepared the file, or the lead adviser). */
  mine: boolean
  sections: CompanyReviewSectionView[]
  canResend: boolean
  reported: number
  /** The extract the identity's values were read on (« Lu sur l'extrait du registre du … »). */
  extract: { on: string } | null
}

/** `GET company-reports`: a company whose file holds a report the reader answers (D2 v212 1). */
export type CompanyReportLine = {
  holderId: string
  fileId: string
  company: string
  by: string
  sections: CompanyReviewSection[]
  at: string
  page: string | null
  /** Who answers it (D2 v219 5): who prepared the file, else the referent. */
  assignee: { userId: string | null; name: string; mine: boolean }
}

export type UpdateDue = {
  holderId: string
  holderName: string | null
  holderType: 'person' | 'legal_entity' | null
  client: { personId: string; name: string | null } | null
  household: { id: string; name: string } | null
  fileId: string
  status: string
  escalationState: string
  civility: string | null
  update: { since: string; answerBy: string | null; sentAt: string | null } | null
  sentToHolder: { at: string; byMe: boolean } | null
  /** « Brouillon enregistré par vous le … » (D2 v184 `PAR-26-aide` 18 f): the drawer kept. */
  draft?: { at: string; byMe: boolean; name?: string | null } | null
  invitation: { sentAt: string } | null
  /**
   * Entered by the adviser, never invited (D2 v175, v177 states 10 to 13): the e-mail in the file,
   * the firm the invitation names, and who entered the client.
   */
  notInvited: {
    email: string | null
    lastName: string | null
    firm: string | null
    enteredBy: { me: boolean; name: string | null } | null
    /** A company's: the person invited signs for it (D2 v177 state 14). */
    for?: { company: string | null; role: 'legal_representative' | 'authorised_signatory' } | null
  } | null
  /** The adviser who follows the client (« Suivi par … », D2 v177 state 12). */
  followedBy?: { me: boolean; name: string | null } | null
  refused: { at: string; reason: string | null } | null
  what: string
  dueOn: string | null
  bucket: 'overdue' | 'within30Days' | 'within90Days'
  change: { kind: 'country' | 'address'; residenceCountry: string; declaredOn: string } | null
  /**
   * On a declared country, what an adviser of the firm last did for it (D2 v184 `PAR-26-aide`
   * 19 c, 19 d): the proof joined with its reminder or alone, or a reminder sent.
   */
  helped?: {
    kind: 'proof_reminder' | 'proof' | 'reminder'
    at: string
    byMe: boolean
    name: string | null
  }
  reminders?: { count: number; lastAt: string | null; dates: string[] }
  adviserToldAt?: string | null
  restriction?: { at: string } | null
  restrictionLifted?: { at: string } | null
  remind: {
    to: { personId: string; name: string }
    reachable: boolean
    nextAt: string | null
    undeliveredAt: string | null
    call: { phone: string | null; email: string | null } | null
  } | null
}
export type UpdatesDue = {
  scope: 'mine' | 'firm' | null
  asOf: string
  /** The adviser's civility: « Vous avez été prévenue ». */
  me: { civility: string | null }
  overdue: number
  within30Days: number
  within90Days: number
  clients: UpdateDue[]
}

export type Dashboard = {
  scope: 'mine' | 'firm'
  since: string
  waiting: DashboardLine[]
  pipeline: { status: string; count: number; amount: Money; currency: string }[]
  updatesDue: {
    overdue: number
    within30Days: number
    within90Days: number
    clients: { holderId: string; dueOn: string | null; bucket: string; what: string }[]
  }
  assets: {
    currency: string
    total: Money
    clients: number
    funds: number
    navFrom: string | null
    navTo: string | null
    byFund: (FundRef & { value: Money; currency: string; direct?: Money })[]
    /** What her direct orders weigh while shown, and how many clients show some (D2 v133). */
    direct?: Money
    directClients?: number
  }
  activity: Activity[]
}

/** PAR-21's « Contact » block: the person reached, for a company in which right, their space. */
export type ClientContact = {
  person: {
    name: string
    lastName: string | null
    civility: string | null
    email: string | null
    phone: string | null
    holderId: string | null
  } | null
  for: {
    company: string | null
    legalForm: string | null
    role: 'legal_representative' | 'authorised_signatory'
  } | null
  /** The client's firm, which signs « Inviter »'s proposed message. */
  firm: string | null
  pending: { name: string; civility: string | null; designatedOn: string } | null
  space: 'not_invited' | 'invited' | 'active'
  invitedAt: string | null
  resendAt: string | null
  lastSignInAt: string | null
  /** The person reached signs in: the lock line says the details are theirs to change. */
  account: boolean
  editable: boolean
  /** « Inviter … »'s proposed text, by the file (D2 v181 17); null with no file to fill. */
  invite: InviteCase | null
}

/** The adviser's reminder as the client reads it (`PAR-26-etats` state 1, « Aperçu »). */
export type ReminderEmail = {
  from: string
  subject: string
  body: string[]
  action: string
  footer: string[]
}

/** The file an invitation is about: to fill, to confirm, to update, or nothing due (D2 v181 17). */
export type InviteCase = 'fill' | 'confirm' | 'update' | 'open'

export type Holder = {
  id: string
  type: 'person' | 'legal_entity'
  adviserFirmId: string | null
  referentAdviserId: string | null
  person: { civility: string | null; firstNames: string; lastName: string } | null
  organisation: { legalName: string; legalForm: string | null } | null
  file: { id: string; status: string } | null
  /** The person a person holder is; the household the holder belongs to, in its firm. */
  personId?: string | null
  householdId?: string | null
  referent?: { id: string; name: string } | null
  adviserFirm?: { id: string; name: string; city: string | null } | null
  /**
   * When she last agreed to show the firm what she subscribed alone, while her switch is on;
   * null otherwise (#253, D2 v133). Absent from a core that does not serve it yet.
   */
  directOrdersShownAt?: string | null
}

export type ShareClass = {
  id: string
  code: string
  isin: string | null
  currency: string
  minimumAmount: Money | null
  /** A minimum published in units (#616); null when it is an amount. */
  minimumUnits?: number | null
  /** The class's last NAV, null before the first one (#617). */
  nav?: { value: string; date: string } | null
  entryFeeCapBp: number | null
  /** « Souscripteurs » (#615): the kinds of subscriber the class's rules open it to. */
  subscriberKinds: string[]
  /** An adviser's or a direct order may take it: open to a natural person, not reserved (#615). */
  retailJourneys: boolean
  unitDecimals: number
  /** The unit's original value, in minor units, as published; null when no document gives it. */
  nominal?: number | null
  /** For an adviser: the firm's distribution agreement covers it today (D2 v137). */
  openToFirm?: boolean
  /** For an adviser: the yearly retrocession that agreement sets, in basis points (D2 v138). */
  retrocessionBp?: number | null
  /** For an adviser: the class's retrocession rule, as its fund rules set it (D2 PAR-31). */
  retrocessionRule?: {
    feeBp: number
    unit: 'pct_of_fee' | 'pct_of_nav'
    maxBp: number
    isMaximum: boolean
    /** What the rate is computed on: the units' value, or the amounts subscribed (D2 v203). */
    base: 'nav_share' | 'subscriptions_net' | 'min_subscriptions_nav' | 'nav_pro_rata_subscriptions'
    /** The lower most of a pure registered holding, which the demo only runs; null if none. */
    pureRegisteredBp: number | null
    /** The clause's last day, when the rules give one. */
    validUntil: string | null
  } | null
}
export type Fund = FundRef & {
  status: string
  /** As its rules name it: « FCPR fiscal »… (a tax regime of favour, `taxRegimeOf`). */
  legalForm: string
  openForSubscription: boolean
  shareClasses: ShareClass[]
}

/** A published fee of a class (#238), in the order of the fund page's table. */
export type ClassFee = {
  kind: string
  rateBp: number
  basis: string
  hurdleBp: number | null
  perYear: boolean
  example: boolean
  documentId: string | null
}
export type Nav = { date: string; value: string }
/** A fund's document, as `core` lists it on the fund (PAR-41). */
export type FundDocument = {
  id: string
  title: string
  category: string
  mimeType: string
  sizeBytes?: number | null
  publishedAt: string | null
  periodEnd?: string | null
  shareClassId: string | null
  /** The caller's own last opening of it (`core`'s download log, #327); null when never. */
  openedAt?: string | null
}
/** The facts of a fund `core` publishes, the same in the catalogue and on its page (PAR-40, PAR-41). */
export type FundFacts = Omit<Fund, 'shareClasses'> & {
  code: string
  legalForm: string
  fundType: string | null
  isEltif: boolean
  /** The day the regulator approved it as an ELTIF, as its rules print it; null when unread. */
  eltifSince: string | null
  assetClass:
    | 'private_equity'
    | 'growth'
    | 'venture'
    | 'private_debt'
    | 'secondaries'
    | 'real_estate'
    | null
  texts: { card: LocalText | null } | null
  sfdrArticle: number | null
  riskIndicator: number | null
  horizonYears: number | null
  lockUpYears: number | null
  liquidity: { redemption: string | null; capBp: number | null; from: string | null }
  valuationFrequency: string | null
  dealingCalendar: {
    rule?: { weekday: number; time: string; timeZone: string }
    subscriptionEnd?: string | null
  } | null
  dealing: {
    cutOff: string
    dealingDate: string
    rule: { weekday: number; time: string; timeZone: string }
  } | null
}
/** A text kept in both languages. */
export type LocalText = { fr: string; en: string }
/**
 * A class as `core` shows it to an adviser: its latest NAV, its published fees, and whether the
 * firm's distribution agreement covers it (D2 v137).
 */
export type FundClass = ShareClass & { nav: Nav | null; fees: ClassFee[] }
/** PAR-40: a fund of the catalogue, and whether the firm's clients hold it. */
export type CatalogueFund = FundFacts & { shareClasses: FundClass[]; heldByClients?: boolean }
/**
 * PAR-41: one fund as `core` publishes it (`GET funds/{id}`): the classes the firm sees with
 * their NAV history and fees, its documents the adviser may read, its next dealing.
 */
export type FundDetail = FundFacts & {
  video: { provider: 'vimeo'; id: string; url: string; embedUrl: string } | null
  managementCompany: { id: string; legalName: string } | null
  shareClasses: (FundClass & { navHistory: Nav[] })[]
  documents: FundDocument[]
  /** For an adviser: their own clients' lines in the fund (D2 v138). */
  clients?: FundClients | null
  /** A fund in liquidation: where it stands, as its latest half-year report prints it (D2 v139). */
  liquidation?: FundLiquidation | null
}

/** Amounts in minor units, a change in basis points, dates in ISO (`core`'s fund read). */
export type FundLiquidation = {
  asOf: string
  since: string | null
  regulatorApprovedOn: string | null
  companiesLeft: number
  estimatedValue: Money
  paidPerUnit: Money
  paidGross: boolean
  payments: number
  netAssets: Money
  returnSinceOriginBp: number
}

/** One client's units of a class of the fund, as the firm reads them, and their value. */
export type FundClientLine = {
  holderId: string
  name: string | null
  shareClassId: string
  code: string
  unitsScaled: number
  unitDecimals: number
  currency: string
  nav: Nav | null
  value: Money | null
}
export type FundClients = { lines: FundClientLine[]; otherAdvisers: string[] }

export type Operation = {
  id: string
  type: string
  unitsScaled: number
  amount: Money
  currency: string
  valueDate: string
  subscriptionId: string | null
  /** An executed redemption whose payment has not left yet: not in « Distribué » (#739). */
  unpaid?: boolean
  /** « Exemple de démonstration » (rule 9): the seed's, a J5 typed NAV, a J8 event's. */
  example?: boolean
}
export type Figures = {
  invested: Money
  entryFees: Money
  paidIn: Money
  distributed: Money
  redeemed: Money
  value: Money
  gain: Money
  multiple: number | null
  dpi: number | null
  rvpi: number | null
  yearlyReturnBp: number | null
}
export type Position = Figures & {
  id: string
  fund: FundRef & { status: string }
  shareClass: { id: string; code: string; isin: string | null; unitDecimals: number }
  unitsScaled: number
  nav: { date: string; value: string } | null
  operations: Operation[]
  /**
   * The units still held from her direct orders, and their value at the position's NAV, while
   * she shows them (D2 v133); the firm's share is `unitsScaled - direct.unitsScaled`.
   */
  direct?: { unitsScaled: number; value: Money } | null
}
export type Positions = {
  holderId: string
  /** `directValue`: « dont … souscrits en direct » (D2 v133). */
  totals: Figures & { currency: string; positions: number; funds: number; directValue?: Money }
  positions: Position[]
}

export type Payment = {
  id: string
  status: string
  method: 'transfer' | 'direct_debit'
  reference: string
  expectedAmount: Money
  currency: string
  dedicatedIban: string | null
  mandate: unknown
  plannedOn: string | null
}
export type Subscription = {
  id: string
  reference: string
  holderId: string | null
  holderName?: string | null
  fund?: FundRef | null
  fundId: string
  shareClassId: string
  channel: string
  amount: Money | null
  currency: string
  entryFeeBp: number | null
  status: string
  statusKey: string | null
  ownerRole: string | null
  ownerUserId: string | null
  initiatorUserId: string
  adviserUserId: string | null
  kidOpenedAt: string | null
  kidOpenedVersion: string | null
  declarationsAccepted: { key: string }[]
  /**
   * Whether evidence of the origin of the funds is asked (INV-53 rule 2: the amount from the
   * threshold, or the holder's file under enhanced vigilance), and the threshold in cents; null
   * for an institutional order (#183, core #254).
   */
  sourceOfFundsEvidence?: { asked: boolean; threshold: number } | null
  answers: Record<string, unknown>
  signedAt: string | null
  /** An ELTIF's withdrawal period after the signature (6.1), when the fund gives one. */
  withdrawalEndsAt?: string | null
  statusChangedAt: string
  createdAt: string
  actions: string[]
  payment: Payment | null
  /**
   * A form signed on paper filed by the adviser and waiting for the middle office (#243, core
   * #280): the scans and the days; null otherwise. D2 PAR-33 · États state 4.
   */
  paperSignature?: {
    formDocumentId: string
    mandateDocumentId: string | null
    receivedAt: string
    filedAt: string
  } | null
  paymentMethod: {
    method: 'transfer' | 'direct_debit' | null
    directDebitOffered: boolean
    threshold: Money
    mandate: {
      reference: string
      signedAt: string
      accountHolder: string
      ibanLast4: string
    } | null
  }
}

export type TimelineLine = {
  id: string
  action: string
  actorUserId: string | null
  actorName: string | null
  onBehalfOfHolderId: string | null
  source: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  reason: string | null
  occurredAt: string
}

/** A line of a holder's timeline (`GET holders/{id}/timeline`): what it is about, newest first. */
export type HolderLine = TimelineLine & {
  subject:
    | { type: 'investor_file'; id: string; version?: number }
    | {
        type: 'subscription'
        id: string
        reference?: string
        fund: FundRef | null
        /** The order's class (#204): « VCE 3, part A » on PAR-21. */
        shareClass: { id: string; code: string; isin: string | null } | null
      }
    /** Her consent to show her direct orders, or its withdrawal (D2 v133). */
    | { type: 'holder'; id: string }
    /** A redemption request the firm prepared (D2 v180, PAR-21 « Activité »). */
    | {
        type: 'redemption_request'
        id: string
        reference: string | null
        status: string
        fund: FundRef
        shareClass: { id: string; code: string; unitDecimals: number }
        kind: string
        unitsScaled: number | null
      }
  onBehalfOfName?: string | null
  /** Who wrote the line: the client, her firm or 1vest's staff; null for a job. */
  actorSide?: 'investor' | 'partner' | 'staff' | null
}

export type Request = {
  id: string
  subscriptionId: string | null
  investorFileId: string | null
  subject: string
  status: string
  addresseeRole: string
  addresseeUserId: string | null
  dueOn: string | null
  answeredAt?: string | null
  /** When it stopped waiting, why, and for an order moved, the status it moved to (`getRequest`). */
  closedAt?: string | null
  cause?: string | null
  movedTo?: string | null
  createdAt: string
  messages?: {
    id: string
    authorUserId: string | null
    authorName: string | null
    onBehalfOfHolderId: string | null
    body: string
    documentIds: string[]
    createdAt: string
  }[]
}

export type Document = {
  id: string
  title: string
  category: string
  mimeType: string
  holderId: string | null
  subscriptionId: string | null
  sizeBytes?: number | null
  source?: string
  /** The day a document received outside the app arrived (PAR-24, asked of `core`, #183). */
  receivedAt?: string | null
  /** Set for a fund's document; a personal one carries no date yet (asked of `core`, #139). */
  publishedAt?: string | null
  shareClassId?: string | null
}

export type FileView = {
  id: string
  status: string
  approvedAt?: string | null
  nextReviewAt?: string | null
  /** When the adviser sent the file to the client (PAR-24), null before. */
  sentToHolderAt?: string | null
  /** When the file in 1vest's hands was sent there (D2 v197 PAR-avant-clic 2 a, #897). */
  submittedAt?: string | null
  blocks?: {
    id: string
    kind: string
    status: string
    validUntil: string | null
    data?: Record<string, unknown>
    /** What the block still lacks, by `core`'s paths (#210). */
    missing?: string[]
    /** What `core` found wrong or worth a look in it (#210, `fields.ts`). */
    points?: { field: string; code: string; level: 'blocking' | 'warning' }[]
    /** This version was a reading's proposal accepted (D2 v208 `PAR-23-situation` state 3). */
    fromReading?: boolean
    /** Or only these of its values were, by name. */
    readFields?: string[]
    /** Who entered this version, and when: the holder, or someone on their behalf. */
    source?: string
    enteredBy?: string | null
    enteredByName?: string | null
    createdAt?: string
    confirmedByHolderAt?: string | null
    /**
     * Entered for the holder and not confirmed by them yet: what 1vest validated before it
     * (D2 v173 `PAR-26-suite` state 3, « Avant »).
     */
    previous?: Record<string, unknown>
  }[]
  /** The blocks the file asks and does not hold yet. */
  absentBlocks?: string[]
  /**
   * What 1vest asks of the file beyond its blocks (PAR-24 state 5). `reason` is compliance's
   * text for an item it asked itself, null for one a rule set (it would name the vigilance).
   */
  requirements?: {
    id: string
    kind: string
    status: string
    createdAt: string
    expiresOn: string | null
    documentId: string | null
    reason?: string | null
  }[]
}

const page = <T>(body: { items?: T[] } | null) => body?.items ?? []

/**
 * `GET /v1/partner/holders/{id}/start-options` (#897): whether the holder's file is restricted,
 * since when, and per published class open to subscription, the refusal an order would meet.
 */
export type StartOptions = {
  fileRestricted: boolean
  restrictedAt: string | null
  /** 1vest refused the file (#1009): `core` takes no new order (409 `file_rejected`). */
  fileRejected?: boolean
  /** The day of 1vest's decision, to a reader of the file's status (D2 v202, #1057). */
  fileRejectedOn?: string | null
  /**
   * The cases its order is not taken online in (`us_person`: a United States person, an American
   * entity, or one with an American signatory or beneficial owner, D2 v215 13 and 14).
   */
  holderCases?: ('us_person' | 'outside_eea')[]
  classes: { shareClassId: string; refused: string | null }[]
}

/** A line of PAR-20 (`GET …/holders`): a client, their file, whom they wait on, their value. */
export type ClientLine = {
  id: string
  type: 'person' | 'legal_entity'
  name: string
  /** The reader's own unread messages from this client (D2 v214 6 b). */
  unreadMessages?: number
  /** `me` only for those messages: « À vous de lire ». */
  awaitingRead?: true
  referent: { id: string; name: string } | null
  file: {
    id: string
    status: string
    nextReviewAt: string | null
    dueOn: string | null
    due: string | null
    overdue: boolean
    /** When compliance restricted it, while it stands (D2 v197 PAR-avant-clic 1 b). */
    restrictedAt?: string | null
    /** When it was sent to 1vest, while there (D2 v197 PAR-avant-clic 2 b). */
    submittedAt?: string | null
    /** The day 1vest refused it (D2 v202 PAR-dossier-refuse, #1057). */
    rejectedOn?: string | null
  } | null
  awaiting: 'me' | 'adviser' | 'client' | 'onevest' | null
  value: { amount: Money; currency: string; navTo: string } | null
  funds: FundRef[]
  /** The household of several clients the line belongs to (D2 v148 PAR-20), else null. */
  household?: {
    id: string
    name: string | null
    members: { firstNames: string | null; lastName: string | null }[]
  } | null
}
/** A household of the firm, for « Foyer à rejoindre » (`GET /v1/partner/households`). */
export type FirmHousehold = {
  id: string
  name: string | null
  clients: { personId: string; firstNames: string; lastName: string; civility: string | null }[]
  referent: { id: string; name: string } | null
}
/** PAR-21 « Fiche d'un foyer » (`GET /v1/partner/households/{id}`, D2 v148 `PAR-21-foyer`). */
export type HouseholdFile = {
  id: string
  name: string | null
  referent: { id: string; name: string } | null
  members: {
    personId: string
    name: string
    firstNames: string | null
    lastName: string | null
    civility: string | null
    mainContact: boolean
    /** Their tie to the main contact, « Épouse ». */
    tie?: 'spouse' | 'partner' | 'child' | 'parent' | null
    holderId: string | null
    signs: {
      holderId: string
      name: string
      type: 'legal_representative' | 'authorised_signatory'
    }[]
    owns: { holderId: string; name: string; percentBp: number | null }[]
  }[]
  subscribers: {
    holderId: string
    type: 'person' | 'legal_entity'
    name: string
    legalForm: string | null
    /** « Holding patrimoniale », « Holding ». */
    companyKind?:
      | 'operating_company'
      | 'family_holding'
      | 'listed'
      | 'regulated'
      | 'investment_fund'
      | 'association'
      | 'other'
      | null
    registrationNumber: string | null
    signatory: {
      personId: string
      name: string
      civility: string | null
      type: 'self' | 'legal_representative' | 'authorised_signatory'
    } | null
    owners: { name: string; percentBp: number | null }[]
    line: ClientLine | null
  }[]
  review: {
    year: number
    rows: {
      personId: string
      outcome: ReviewOutcome
      reviewedOn: string
      channel: ReviewChannel
      report: boolean
      reportId: string | null
      recordedBy: string | null
    }[]
  }
}
export type ClientsQuery = {
  scope?: 'mine' | 'firm'
  q?: string
  fileStatus?: string
  awaiting?: string
  referentId?: string
  fundId?: string
}
type ClientsPage = {
  inScope: number
  /** The persons in scope and their households (D2 v209 PAR-20's head). */
  people: number
  households: number
  total: number
  items: ClientLine[]
  next: string | null
}

/** Every item of a paged list, following `next` (a firm's book holds a few hundred at most). */
async function every<T>(path: string, query: Record<string, string> = {}) {
  const items: T[] = []
  let cursor: string | null = null
  for (let i = 0; i < 50; i++) {
    const params: Record<string, string> = { ...query, limit: '100' }
    if (cursor) params.cursor = cursor
    const body: { items?: T[]; next?: string | null } | null = await read(path, params)
    if (!body) break
    items.push(...(body.items ?? []))
    cursor = body.next ?? null
    if (!cursor) break
  }
  return items
}

/** Every line of the clients that match, page after page (a firm's book is a few dozen). */
async function holders(query: ClientsQuery) {
  const filters = Object.fromEntries(
    Object.entries(query).filter((e): e is [string, string] => Boolean(e[1])),
  )
  const items: ClientLine[] = []
  let cursor: string | null = null
  let inScope = 0
  let people = 0
  let households = 0
  for (let i = 0; i < 20; i++) {
    const params: Record<string, string> = { ...filters, limit: '100' }
    if (cursor) params.cursor = cursor
    const body: ClientsPage | null = await read<ClientsPage>('holders', params)
    if (!body) return null
    items.push(...body.items)
    inScope = body.inScope
    people = body.people ?? 0
    households = body.households ?? 0
    cursor = body.next
    if (!cursor) break
  }
  return { inScope, people, households, items }
}

/**
 * « Être mis en relation » (#253, PR #271): a person 1vest proposes to the firm. Before she
 * accepts, the firm reads her name and e-mail address only, and what 1vest wrote to her.
 */
export type AdviserRequest = {
  id: string
  status: 'requested' | 'proposed' | 'invited' | 'accepted' | 'declined' | 'closed'
  /** Her holder, once she accepted (« Ouvrir sa fiche »); null before. */
  holderId: string | null
  person: { civility: string | null; firstNames: string; lastName: string; email: string } | null
  requestedAt: string
  proposedAt: string | null
  /** What 1vest wrote to her (« Ce que 1vest lui a écrit », PR #278); null when no e-mail. */
  proposalMessage?: string | null
  adviser: { id: string; name: string | null } | null
  invitation: {
    id: string
    status: 'pending' | 'accepted' | 'declined' | 'expired' | 'revoked'
    sentAt: string
    sentBy: string | null
    answeredAt: string | null
  } | null
}

/** `POST …/identity-reading`: a face of an identity piece read, as the block holds it. */
export type IdentityReading = {
  documentId?: string
  type?: string | null
  number?: string | null
  issuedOn?: string | null
  expiresOn?: string | null
  issuingCountry?: string | null
  civility?: string | null
  lastName?: string | null
  firstNames?: string | null
  /** `YYYY-MM-DD`. */
  birthDate?: string | null
  /** As written (a commune, a city). */
  birthPlace?: string | null
  /** ISO 3166-1 alpha-2. */
  birthCountry?: string | null
  nationality?: string | null
  sides?: 'front' | 'back' | 'both' | null
  read?: number
}

/** `POST …/address-reading`: a proof of address read (PAR-24 step 2). */
export type AddressReading = {
  documentId?: string
  type?: string | null
  /** `YYYY-MM-DD`. */
  date?: string | null
  line1?: string | null
  line2?: string | null
  postalCode?: string | null
  city?: string | null
  country?: string | null
  read?: number
}

/** `POST …/bank-reading`: a RIB read (PAR-24 step 5). */
export type BankReading = {
  documentId?: string
  iban?: string | null
  bic?: string | null
  accountHolder?: string | null
  read?: number
}

/** `POST …/residence-reading`: the proof of a new tax residence read (D2 v184 19 a). */
export type ResidenceReading = {
  documentId?: string
  /** `tax_notice`, `residence_certificate` or `lease`. */
  type?: string | null
  /** ISO 3166-1 alpha-2. */
  country?: string | null
  name?: string | null
  /** `YYYY-MM-DD`. */
  date?: string | null
  read?: number
}

/**
 * How a company's register extract compares with the national register and its file (D2 v216
 * `PAR-26-kbis`, #1312): one note whose lines `core` orders (SIREN, register, file). `blocked`:
 * another company's number, the only case that refuses the save.
 */
export type RegistryLine =
  | { kind: 'other_company'; read: string; company: string; file: string | null }
  | { kind: 'register_unknown'; read: string; file: string | null }
  | { kind: 'register_unavailable' }
  | {
      kind: 'register_differs'
      field: 'legalName' | 'president'
      read: string
      register: string
    }
  | {
      kind: 'file_differs'
      field: 'legalName' | 'president'
      read: string
      file: string
      since: string | null
    }
export type RegistryNote = {
  state: 'match' | 'differs' | 'blocked' | 'none'
  lines: RegistryLine[]
  register: { legalName: string | null; president: string | null } | null
  presidency: { name: string; pending: boolean } | null
}
/** A company's register extract read (D2 v184 `PAR-26-aide` 20 a): its fields, and its note. */
export type RegistryReading = {
  documentId?: string
  /** The day of the extract, `YYYY-MM-DD`. */
  date?: string | null
  legalName?: string | null
  /** The SIREN, spaced (`000 000 081`). */
  registrationNumber?: string | null
  president?: string | null
  read?: number
  note?: RegistryNote
}

/** A check of the automatic reading (#243): `missing` when nothing was read. */
export type PaperCheck = 'conform' | 'differs' | 'missing'

/** `POST …/paper-reading` (#243, core #280): what was read on the scans, and each check. */
export type PaperReading = {
  form: {
    subscriber: string | null
    fund: string | null
    shareClass: string | null
    amount: Money | null
    entryFeeBp: number | null
    signed: boolean | null
    signedOn: string | null
    receivedOn: string | null
  }
  formChecks: {
    subscriber: PaperCheck
    fundAndClass: PaperCheck
    amountAndFees: PaperCheck
    signature: PaperCheck
  }
  /** The page of the form where each value was read, from 1; null when not found (core #280). */
  formPages: {
    subscriber: number | null
    fundAndClass: number | null
    amountAndFees: number | null
    signature: number | null
    /** The « Réservé au conseiller » box, where the day of receipt is read. */
    receivedOn: number | null
  }
  /** The form's pages, as read; null when not known. */
  formPageCount: number | null
  /** The mandate's pages, as read; null when not known or no mandate. */
  mandatePageCount?: number | null
  mandate: {
    holder: string | null
    iban: string | null
    signed: boolean | null
    /** The day the mandate was signed, as read: shown, not checked. */
    signedOn: string | null
  } | null
  mandateChecks: { holder: PaperCheck; account: PaperCheck; signature: PaperCheck } | null
  conform: boolean
  fields: Record<string, string>
  /** The day read in the box « Réservé au conseiller », when it may be filed; else null. */
  receivedOn: string | null
}

/**
 * `POST …/evidence-reading` (#239): the kind of the evidence read (`partner.evidence.kind.*`),
 * never its file's name, the origins and the details it proposes, and how many answers it gives.
 */
export type EvidenceReading = {
  documentId: string
  kind: string | null
  sourceOfFunds: string[]
  sourceOfFundsDetail: string | null
  read: number
}

/** PAR-80's seven categories, in D2's order (v214: « Messages de clients »); `security` locked on. */
export const PARTNER_CATEGORIES = [
  'client_subscriptions',
  'client_messages',
  'onevest_requests',
  'payments_units',
  'client_files',
  'fund_documents',
  'security',
] as const
export type PartnerCategory = (typeof PARTNER_CATEGORIES)[number]
export type PartnerSetting = {
  category: PartnerCategory
  inApp: boolean
  email: boolean
  locked: boolean
}
export type PartnerSettings = { categories: PartnerSetting[]; dailySummaryHour: number | null }
export const SUMMARY_HOURS = [7, 8, 12, 18] as const

/** `me/preferences` for an adviser (PAR-80). */
export type AccountPreferences = {
  locale: 'fr' | 'en'
  contactPhone: string | null
  contactEmail: string | null
  demoProfile: boolean
  /** PAR-80 « Profil »: the sign-in address, the firm, who holds them (`self`: the adviser). */
  account?: {
    email: string
    firm: { name: string; city: string | null; role: 'adviser' | 'firm_admin' } | null
    head: string | null
  }
}

/** A device signed in to the account (PAR-80 « Appareils et sessions »). */
export type DeviceSession = {
  id: string
  kind: 'web' | 'app'
  device: 'iPhone' | 'iPad' | 'Android' | 'Mac' | 'Windows' | 'Linux' | null
  browser?: string | null
  city: string | null
  current: boolean
  firstSeenAt: string
  lastSeenAt: string
}

/** PAR-11: a line of the adviser's notifications, with what `core` names on it. */
/** A client's message to the firm, as `core` gives it on the client's page (D2 v214, #1258). */
export type ClientMessage = {
  id: string
  reference: string
  createdAt: string
  subject: 'investor_file' | 'subscription' | 'other'
  message: string
  attachment: { name: string; mimeType: string; sizeBytes: number } | null
  /**
   * Who wrote it, always named (#1307). On an entity's panel (D2 v217 state 1), `role`: its legal
   * representative or a member of its team.
   */
  author: {
    name: string | null
    email: string | null
    phone: string | null
    member: boolean
    role: 'legal_representative' | 'member' | null
  }
  subscription: {
    id: string
    fund: string | null
    fundShort: string | null
    shareClass: string | null
    createdAt: string
    open: boolean
  } | null
  /** The reader's own mark: only a recipient has one. */
  unread: boolean
  recipient: boolean
}

/**
 * The messages filed with a holder (#1307): a person's own, with the entities she also writes
 * for (D2 v217 state 5); an entity's panel, with `page`, the page that holds its line.
 */
export type ClientMessages = {
  items: ClientMessage[]
  unread: number
  entities?: { holderId: string; name: string; page: string; count: number }[]
  page?: string | null
}

export type PartnerNotification = {
  id: string
  code: string
  /** The notice's own words (`CLIENT_MESSAGE`: the subject the client chose). */
  params?: Record<string, string> | null
  /** What it is about (`redemption_request`, …): its text may depend on it (#561). */
  subjectType?: string | null
  target: string | null
  readAt: string | null
  createdAt: string
  group: PartnerCategory | null
  client: string | null
  fund: string | null
}

/** D2 PAR-21 · États, state 4: what the firm received on one client in the year (minor units). */
export type HolderRemuneration = {
  year: number
  entryFees: number
  retrocessions: number
  pending: number
  /** The quarters (1 to 4) of the year's statements that carry this client. */
  quarters: number[]
  feeToCome: boolean
  /** The first day the firm counts this client's units, when in the year (D2 v203 4 b, 4 c). */
  since: { on: string; by: 'subscription' | 'arrival' } | null
}

export type SummaryCounts = { subscriptions: number; requests: number; unread: number }

/** PAR-80-aide « Votre contact 1vest »: the firm's, named; null, the team (`core`'s channel). */
export type PartnerContact = {
  name: string
  role: 'partner_relations'
  email: string
  phone: string | null
}

export const partner = {
  /**
   * PAR-24 « Adresse » (investor PRD 1.10): the addresses in France that start with what the
   * adviser typed, five at most. A POST, so that what is typed never sits in a request log; null
   * on any refusal.
   */
  addresses: async (q: string) => {
    const answer = await call<{ addresses?: unknown }>('addresses', {
      method: 'POST',
      body: { q },
    })
    return answer.status === 200 ? answer.body : null
  },
  /**
   * The lexicon (`GET glossary`, ADR `2026-11-30-lexicon.md`): every entry open to advisers, in
   * their language. Empty when `core` refuses or fails: the panel is then not offered.
   */
  glossary: cache(async (locale: 'fr' | 'en'): Promise<GlossaryEntry[]> => {
    const answer = await call<{ entries?: GlossaryEntry[] }>('glossary', { query: { locale } })
    return answer.status === 200 && Array.isArray(answer.body.entries) ? answer.body.entries : []
  }),
  /**
   * PAR-80-aide: whether the adviser's messages reach 1vest's follow-up tool, and who receives
   * them; null when `core` does not answer.
   */
  contactChannel: async () => {
    const answer = await call<{ forwarded?: unknown; contact?: PartnerContact | null }>(
      'contact-requests/channel',
    )
    return answer.status === 200 && typeof answer.body.forwarded === 'boolean'
      ? { forwarded: answer.body.forwarded, contact: answer.body.contact ?? null }
      : null
  },
  /** PAR-80-aide: the attachment's signed upload, under a key `core` derives. */
  contactUpload: (body: { mimeType: string; sizeBytes: number }) =>
    call<{ key?: unknown; url?: unknown; error?: unknown }>('contact-requests/uploads', {
      method: 'POST',
      body,
    }),
  /** PAR-80-aide « Envoyer »: the request, with its subscription or client when one is named. */
  contactRequest: (body: Record<string, unknown>) =>
    call<{
      reference?: unknown
      createdAt?: unknown
      subject?: unknown
      message?: unknown
      attachment?: { name?: unknown } | null
      error?: unknown
      fields?: Record<string, string>
    }>('contact-requests', { method: 'POST', body }),
  dashboard: (scope?: 'mine' | 'firm') =>
    read<Dashboard>('dashboard', scope ? { scope } : undefined),
  /** PAR-26, or one subscriber's line for PAR-21 (`holder`). */
  updatesDue: (query: { scope?: 'mine' | 'firm'; holder?: string } = {}) =>
    read<UpdatesDue>(
      'updates-due',
      Object.fromEntries(Object.entries(query).filter(([, v]) => !!v)) as Record<string, string>,
    ),
  holders,
  holder: (id: string) => read<Holder>(`holders/${encodeURIComponent(id)}`),
  /** A company's file and its reports, as its adviser answers them (D2 v212); 404, 403: null. */
  companyReview: (id: string) =>
    read<CompanyReviewView>(`holders/${encodeURIComponent(id)}/company-file/reports`),
  /** The companies whose file holds a report the reader answers (D2 v212 1). */
  companyReports: async (scope?: 'mine' | 'firm') =>
    (await read<CompanyReportLine[]>('company-reports', scope ? { scope } : undefined)) ?? [],
  /** « Répondre sans corriger » (D2 v212 4): his answer, required, 1 000 characters at most. */
  answerCompanyReport: (id: string, section: CompanyReviewSection, text: string) =>
    call<CompanyReviewView>(
      `holders/${encodeURIComponent(id)}/company-file/reports/${encodeURIComponent(section)}/answer`,
      { method: 'POST', body: { text } },
    ),
  /** « Renvoyer à … » (D2 v212 3): what was corrected or answered goes back at once. */
  resendCompanyFile: (id: string) =>
    call<CompanyReviewView>(`holders/${encodeURIComponent(id)}/company-file/reports/resend`, {
      method: 'POST',
    }),
  /** « Transmettre à 1vest » (D2 v212 5): INV-62's report of the register, his words in it. */
  transmitCompanyReport: (
    id: string,
    section: CompanyReviewSection,
    body: { lines: string[]; text: string; documentId?: string | null },
  ) =>
    call<CompanyReviewView>(
      `holders/${encodeURIComponent(id)}/company-file/reports/${encodeURIComponent(section)}/transmit`,
      { method: 'POST', body },
    ),
  /** D2 v214 « Messages »: the client's messages to the firm, newest first (404: null). */
  clientMessages: (id: string) =>
    read<ClientMessages>(`clients/${encodeURIComponent(id)}/messages`),
  /** The reader's own mark on one of them: `read` when opened, `unread` to set it back. */
  markClientMessage: (id: string, message: string, mark: 'read' | 'unread') =>
    call<{ unread: boolean }>(
      `clients/${encodeURIComponent(id)}/messages/${encodeURIComponent(message)}/actions/${mark}`,
      { method: 'POST' },
    ),
  /** Its attachment: a link of five minutes, the read logged by `core`. */
  clientMessageAttachment: (id: string, message: string) =>
    call<{ url?: string; name?: string; mimeType?: string }>(
      `clients/${encodeURIComponent(id)}/messages/${encodeURIComponent(message)}/attachment`,
    ),
  /** PAR-31 step 2's least and most amounts and a class without fee, before the entry (#897). */
  amountLimits: (id: string) =>
    read<AmountLimits | null>(`subscriptions/${encodeURIComponent(id)}/amount-limits`),
  /** What PAR-31 step 1 greys for this holder, with `core`'s reason, before the click (#897). */
  startOptions: (id: string) =>
    read<StartOptions>(`holders/${encodeURIComponent(id)}/start-options`),
  positions: (id: string) => read<Positions>(`holders/${encodeURIComponent(id)}/positions`),
  /** PAR-21 « Rémunération perçue sur ce client », the firm head's only: null for an adviser. */
  holderRemuneration: (id: string) =>
    read<HolderRemuneration>(`holders/${encodeURIComponent(id)}/remuneration`),
  /** PAR-11: one page of the adviser's notifications, newest first, with the cursor of the next. */
  notifications: async (cursor?: string | null) =>
    (await read<{ items: PartnerNotification[]; next: string | null }>('notifications', {
      limit: '50',
      ...(cursor ? { cursor } : {}),
    })) ?? { items: [], next: null },
  markRead: (ids: string[]) => call<object>('notifications/read', { body: { ids } }),
  /** PAR-60 « Cabinet »: the firm, its mentions, its team, its open invitations. */
  firm: () => read<FirmView>('firm'),
  updateFirm: (body: Record<string, string>) => call<FirmView>('firm', { method: 'PATCH', body }),
  /** PAR-61 « Enregistrer »: the head's logo and colour. */
  /** PAR-61, step 1 of a logo or of an SVG's PNG: a signed URL under the firm's brand key. */
  brandUpload: (body: { mimeType: string; sizeBytes: number }) =>
    call<{ key?: string; url?: string; error?: string; fields?: Record<string, string> }>(
      'firm/brand/uploads',
      { body },
    ),
  updateBrand: (body: BrandChange) =>
    call<BrandView & { fields?: Record<string, string> }>('firm/brand', { method: 'PUT', body }),
  readSite: (url: string) =>
    call<SiteReading & { fields?: Record<string, string>; error?: string }>('firm/brand/site', {
      body: { url },
    }),
  /** PAR-61: the firm's logo, passed through. */
  firmLogo: async (firm?: string) =>
    callCore('partner/firm/logo', { ...(await caller()), ...(firm ? { query: { firm } } : {}) }),
  inviteAdviser: (body: { name: string; email: string; role: FirmRole; locale: 'fr' | 'en' }) =>
    call<{ id?: string; fields?: Record<string, string> }>('firm/invitations', { body }),
  manageInvitation: (id: string, action: 'resend' | 'revoke') =>
    call<object>(`invitations/${encodeURIComponent(id)}/actions/${action}`, { body: {} }),
  memberHouseholds: (userId: string) =>
    read<FirmHouseholds>(`firm/members/${encodeURIComponent(userId)}/households`),
  unassigned: () => read<FirmHouseholds>('firm/unassigned'),
  removeMember: (userId: string, referents: Record<string, string>) =>
    call<FirmView & { current?: string; fields?: Record<string, string> }>(
      `firm/members/${encodeURIComponent(userId)}/actions/remove`,
      { body: { referents } },
    ),
  assignReferents: (referents: Record<string, string>) =>
    call<FirmView>('firm/referents', { body: { referents } }),
  /**
   * PAR-52: the firm's remuneration, with the status, so that an adviser who opens the link
   * reads « Réservé au dirigeant du cabinet » (403) rather than a page not found.
   */
  remuneration: async () => {
    const answer = await call<RemunerationView>('firm/remuneration')
    if (answer.status >= 500) throw new CoreUnavailable(answer.status)
    return answer
  },
  /** The raw answer, so that a 403 (an adviser, not the head) is told from a 404. */
  statement: async (id: string) => {
    const answer = await call<StatementView>(`firm/statements/${encodeURIComponent(id)}`)
    if (answer.status >= 500) throw new CoreUnavailable(answer.status)
    return answer
  },
  /** PAR-53 « Tableur »: the statement's lines as `core` writes them (CSV), passed through. */
  statementSheet: async (id: string, locale: 'fr' | 'en') =>
    callCore(`partner/firm/statements/${encodeURIComponent(id)}/sheet`, {
      ...(await caller()),
      query: { locale },
    }),
  statementPdf: async (id: string, kind: 'statement' | 'invoice', locale: 'fr' | 'en') =>
    callCore(`partner/firm/statements/${encodeURIComponent(id)}/pdf`, {
      ...(await caller()),
      query: { kind, locale },
    }),
  /** PAR-51: a version of the firm's agreement as a PDF (D2 v174), passed through. */
  agreementPdf: async (id: string, locale: 'fr' | 'en') =>
    callCore(`partner/firm/agreements/${encodeURIComponent(id)}/pdf`, {
      ...(await caller()),
      query: { locale },
    }),
  /** 200 with the statement's row; 409 `wrong_status` (`current`) or `gate` (`gate`). */
  validateInvoice: (id: string) =>
    call<StatementRow & { error?: string; current?: string; gate?: string }>(
      `firm/statements/${encodeURIComponent(id)}/actions/validate-invoice`,
      { body: {} },
    ),
  /** PAR-62: the raw answer, so that a 403 (an adviser) is told from a 404. */
  attestation: async (year: number) => {
    const answer = await call<AttestationView>(`firm/attestations/${yearOf(year)}`)
    if (answer.status >= 500) throw new CoreUnavailable(answer.status)
    return answer
  },
  /** PAR-60 « Attestations annuelles »: null for an adviser, who does not see the block. */
  attestations: () => read<AttestationList>('firm/attestations'),
  saveAttestation: (
    year: number,
    body: { step?: number; services?: AttestationServices; reason?: string },
  ) =>
    call<{ step?: number; savedAt?: string; error?: string; fields?: Record<string, string> }>(
      `firm/attestations/${yearOf(year)}`,
      { method: 'PATCH', body },
    ),
  recordReviews: (body: {
    year: number
    households: { id: string; personIds?: string[] }[]
    reviewedOn: string
    outcome: ReviewOutcome
    channel: ReviewChannel
    report?: { key: string; mimeType: string; title: string }
  }) =>
    call<{ recorded?: number; error?: string; fields?: Record<string, string> }>('firm/reviews', {
      method: 'PUT',
      body,
    }),
  /** PAR-60 « Préparer la version 2 » (D2 v148 `PAR-62-suite`, state 4). */
  correctAttestation: (year: number, reason: string) =>
    call<{ version?: number; error?: string; fields?: Record<string, string> }>(
      `firm/attestations/${yearOf(year)}/actions/correct`,
      { body: { reason } },
    ),
  /** PAR-60 « Abandonner » the correction in preparation (state 6). */
  abandonCorrection: (year: number) =>
    call<{ version?: number; error?: string }>(
      `firm/attestations/${yearOf(year)}/actions/abandon`,
      {
        body: {},
      },
    ),
  attestationCode: (year: number) =>
    call<{ to?: string; expiresAt?: string; error?: string }>(
      `firm/attestations/${yearOf(year)}/code`,
      {
        body: {},
      },
    ),
  signAttestation: (year: number, code: string) =>
    call<AttestationVersion & { error?: string; fields?: Record<string, string> }>(
      `firm/attestations/${yearOf(year)}/actions/sign`,
      { body: { code } },
    ),
  attestationPdf: async (
    year: number,
    part: 'all' | 'list',
    locale: 'fr' | 'en',
    version?: number,
  ) =>
    callCore(`partner/firm/attestations/${yearOf(year)}/pdf`, {
      ...(await caller()),
      query: { part, locale, ...(version ? { version: String(version) } : {}) },
    }),
  /** PAR-21 « Fiche d'un foyer »: null where the household is not one of the firm's. */
  household: (id: string) => read<HouseholdFile>(`households/${encodeURIComponent(id)}`),
  /** « Enregistrer une revue annuelle » from the household (D2 v148 `PAR-62-etats` state 3). */
  householdReviews: (
    id: string,
    body: {
      personIds: string[]
      reviewedOn: string
      outcome: ReviewOutcome
      channel: ReviewChannel
      report?: { key: string; mimeType: string; title: string }
      /** The « Point annuel » it is recorded from (PAR-71 rule 6). */
      meetingPackId?: string
    },
  ) =>
    call<{ recorded?: number; error?: string; fields?: Record<string, string> }>(
      `households/${encodeURIComponent(id)}/reviews`,
      { method: 'PUT', body },
    ),
  /** PAR-21's « Contact » block (D2 v177 state 14). */
  holderContact: (id: string) => read<ClientContact>(`holders/${encodeURIComponent(id)}/contact`),
  /** « Renvoyer l'invitation » in PAR-21's « Contact » block (D2 v178 state 15 a). */
  resendInvitation: (holderId: string) =>
    call<{ sent?: boolean; nextAt?: string | null; error?: string }>(
      `holders/${encodeURIComponent(holderId)}/invitation/resend`,
      { method: 'POST' },
    ),
  /** « Ajouter son e-mail », « Ajouter ses coordonnées » (D2 v177 state 13). */
  updateContact: (holderId: string, body: { email?: string; phone?: string }) =>
    call<{
      email?: string | null
      phone?: string | null
      error?: string
      status?: string
      fields?: Record<string, string>
    }>(`holders/${encodeURIComponent(holderId)}/contact`, { method: 'PUT', body }),
  /** « Inviter … » (D2 v175 `PAR-26-suite` state 10): a client never invited, with a message. */
  inviteForUpdate: (
    holderId: string,
    body: { message: string; locale: 'fr' | 'en'; email?: string },
  ) =>
    call<{ invitationId?: string; error?: string; fields?: Record<string, string> }>(
      `holders/${encodeURIComponent(holderId)}/invitation`,
      { body },
    ),
  /** « Relancer Olivier Santerre » (D2 v148 PAR-21-foyer): the signatory reminded of the review. */
  remindFile: (holderId: string) =>
    call<{
      sent?: boolean
      nextAt?: string
      resent?: boolean
      email?: ReminderEmail
      error?: string
    }>(`holders/${encodeURIComponent(holderId)}/file/reminders`, { body: {} }),
  /** « Nommer contact principal » (D2 v150 state 7). */
  setMainContact: (id: string, personId: string) =>
    call<{ personId?: string; error?: string }>(
      `households/${encodeURIComponent(id)}/main-contact`,
      { body: { personId } },
    ),
  /** « Sortir du foyer » (D2 v150 states 8 and 9): the person's own household. */
  leaveHousehold: (id: string, body: { personId: string; mainContactPersonId?: string }) =>
    call<{ householdId?: string; error?: string; fields?: Record<string, string> }>(
      `households/${encodeURIComponent(id)}/departures`,
      { body },
    ),
  /** « Rattacher à un foyer » (D2 v150 states 3 to 6). */
  attachToHousehold: (
    id: string,
    body: { personId: string; name?: string; mainContactPersonId?: string },
  ) =>
    call<{ householdId?: string; error?: string; fields?: Record<string, string> }>(
      `households/${encodeURIComponent(id)}/members`,
      { body },
    ),
  /** « Foyer à rejoindre » (D2 v150 state 4): the firm's households. */
  firmHouseholds: async () => (await read<FirmHousehold[]>('households')) ?? [],
  /** A review's report from the household's file: a signed URL under the firm's key. */
  householdUpload: (id: string, body: { mimeType: string; sizeBytes: number }) =>
    call<{ key?: string; url?: string; error?: string; fields?: Record<string, string> }>(
      `households/${encodeURIComponent(id)}/uploads`,
      { body },
    ),
  /** A firm's own file (its invoice, its RIB): a signed URL under the firm's key, the head only. */
  firmUpload: (body: { mimeType: string; sizeBytes: number }) =>
    call<{ key?: string; url?: string; error?: string; fields?: Record<string, string> }>(
      'firm/uploads',
      { body },
    ),
  /** PAR-53 « Déposer ma facture »: the invoice filed and read; null where nothing was certain. */
  readFirmInvoice: (id: string, body: { key: string; mimeType: string; title: string }) =>
    call<{
      documentId?: string
      number?: string | null
      amount?: number | null
      error?: string
      fields?: Record<string, string>
    }>(`firm/statements/${encodeURIComponent(id)}/invoice-reading`, { body }),
  /** 200 with the statement's row; 400 `amount: mismatch`; 409 past « Émis ». */
  depositInvoice: (id: string, body: { documentId: string; number: string; amount: number }) =>
    call<StatementRow & { error?: string; fields?: Record<string, string> }>(
      `firm/statements/${encodeURIComponent(id)}/actions/deposit-invoice`,
      { body },
    ),
  /** PAR-60 « Changer de compte »: the RIB filed and read. */
  readFirmRib: (body: { key: string; mimeType: string; title: string }) =>
    call<{
      documentId?: string
      iban?: string | null
      accountHolder?: string | null
      error?: string
      fields?: Record<string, string>
    }>('firm/billing/rib-reading', { body }),
  /** The code that confirms it, by e-mail: the masked address. */
  billingCode: () =>
    call<{ to?: string; expiresAt?: string; error?: string }>('firm/billing/code', { body: {} }),
  changeBillingAccount: (body: { documentId: string; iban: string; code: string }) =>
    call<{ ibanEnd?: string; error?: string; fields?: Record<string, string> }>(
      'firm/billing/account',
      { method: 'PUT', body },
    ),
  preferences: () => read<AccountPreferences>('me/preferences'),
  setPreferences: (body: Record<string, unknown>) =>
    call<AccountPreferences>('me/preferences', { method: 'PATCH', body }),
  settings: () => read<PartnerSettings>('me/notification-preferences'),
  setSetting: (body: Record<string, unknown>) =>
    call<PartnerSettings>('me/notification-preferences', { method: 'PUT', body }),
  sessions: () => read<{ demoProfile: boolean; sessions: DeviceSession[] }>('me/sessions'),
  signOutSession: (id: string) =>
    call<object>(`me/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  signOutOthers: () => call<object>('me/sessions/actions/sign-out-others', { body: {} }),
  summary: () => read<SummaryCounts>('me/summary'),
  /** The bell's count (#132): every unread notification, beyond the pages read. */
  unread: async () => (await read<{ unread: number }>('counts'))?.unread ?? 0,
  holderDocuments: async (id: string) =>
    (await read<Document[]>(`holders/${encodeURIComponent(id)}/documents`)) ?? [],
  file: (id: string) => read<FileView>(`files/${encodeURIComponent(id)}`),
  /** BO-94's lists of a file; `core`'s own defaults when the read fails. */
  fileChoices: async () => (await read<FileChoices>('file-choices')) ?? FILE_CHOICES,
  funds: async () => page(await read<{ items: Fund[] }>('funds', { limit: '100' })),
  /** PAR-40: every fund of the catalogue, open or not, with its facts. */
  catalogue: async () =>
    page(await read<{ items: CatalogueFund[] }>('funds', { limit: '100', open: 'false' })),
  subscriptions: (query: { holderId?: string } = {}) =>
    every<Subscription>('subscriptions', query.holderId ? { holderId: query.holderId } : {}),
  holderTimeline: (id: string) => every<HolderLine>(`holders/${encodeURIComponent(id)}/timeline`),
  subscription: (id: string) => read<Subscription>(`subscriptions/${encodeURIComponent(id)}`),
  timeline: async (id: string) =>
    (await read<TimelineLine[]>(`subscriptions/${encodeURIComponent(id)}/timeline`)) ?? [],
  /** The order's timeline, or null when `core` did not answer: for a check that must not pass. */
  timelineRead: (id: string) =>
    read<TimelineLine[]>(`subscriptions/${encodeURIComponent(id)}/timeline`),
  requests: async (id: string) =>
    (await read<Request[]>(`subscriptions/${encodeURIComponent(id)}/requests`)) ?? [],
  download: (id: string) => call<StoredLink>(`documents/${encodeURIComponent(id)}`),
  request: (id: string) => read<Request>(`requests/${encodeURIComponent(id)}`),
  fund: (id: string) => read<FundDetail>(`funds/${encodeURIComponent(id)}`),

  createDraft: (body: {
    holderId: string
    shareClassId: string
    amount: Money | null
    entryFeeBp: number | null
  }) =>
    call<Subscription & { error?: string; fields?: Record<string, string> }>('subscriptions', {
      body,
    }),
  /** A draft of the adviser's, gone with what it alone held (« Modifier le client ou le fonds »). */
  deleteDraft: (id: string) =>
    call<{ id?: string; error?: string }>(`subscriptions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  fill: (id: string, body: Record<string, unknown>) =>
    call<Subscription & { error?: string; gate?: string; fields?: Record<string, string> }>(
      `subscriptions/${encodeURIComponent(id)}`,
      { method: 'PATCH', body },
    ),
  act: (id: string, action: string, body: Record<string, unknown> = {}) =>
    call<
      Subscription & {
        error?: string
        gate?: string
        fields?: Record<string, string>
        status?: string
      }
    >(`subscriptions/${encodeURIComponent(id)}/actions/${encodeURIComponent(action)}`, { body }),
  upload: (body: {
    holderId: string
    subscriptionId?: string
    investorFileId?: string
    mimeType: string
    sizeBytes: number
  }) =>
    call<{ key?: string; url?: string; error?: string; fields?: Record<string, string> }>(
      'documents/uploads',
      { body },
    ),
  addDocument: (body: Record<string, unknown>) =>
    call<Document & { error?: string }>('documents', { body }),
  /** PAR-24: a new version of one block of the client's file, written on their behalf. */
  saveBlock: (
    fileId: string,
    kind: string,
    data: Record<string, unknown>,
    /** PAR-23: the prefill reading the values come from (source `ai_proposal_accepted`). */
    readingOf?: string,
    /** With it, when only some values were accepted as read: their names (D2 v208 state 3). */
    readFields?: readonly string[],
  ) =>
    call<{ id?: string; error?: string; fields?: Record<string, string> }>(
      `files/${encodeURIComponent(fileId)}/blocks/${encodeURIComponent(kind)}`,
      {
        method: 'PUT',
        body: readingOf ? { data, readingOf, ...(readFields ? { readFields } : {}) } : { data },
      },
    ),
  /** PAR-24: an action on the client's file (`send_to_holder`, #210, PR #256). */
  fileAction: (fileId: string, action: string, body: Record<string, unknown> = {}) =>
    call<{ error?: string; fields?: Record<string, string> }>(
      `files/${encodeURIComponent(fileId)}/actions/${encodeURIComponent(action)}`,
      { body },
    ),
  /**
   * PAR-23: a document dropped before the client exists, a signed URL under the firm's and the
   * adviser's key; read once by `prefillReading`, then removed by `core` whatever happens.
   */
  prefillUpload: (body: { mimeType: string; sizeBytes: number; adviserFirmId?: string }) =>
    call<{ key?: string; url?: string; error?: string; fields?: Record<string, string> }>(
      'clients/prefill/uploads',
      { body },
    ),
  /** 200 with what was read; 400 `file: unreadable | content`, `key: expired`; 429; 503. */
  prefillReading: (body: { key: string }) =>
    call<
      Partial<PrefillReading> & {
        error?: string
        feature?: string
        fields?: Record<string, string>
      }
    >('clients/prefill/readings', { body }),
  /** PAR-22: a new client of the firm, typed, invited (E2), or read on a document (PAR-23). */
  createClient: (body: {
    entryMode: 'type' | 'invite' | 'upload'
    civility: string
    firstNames: string
    lastName: string
    email: string
    mobilePhone: string
    /** PAR-23: the date of birth accepted, and the reading the values come from. */
    birthDate?: string
    readingOf?: string
    referentAdviserId: string
    adviserFirmId?: string
    locale: 'fr' | 'en'
    householdId?: string
    message?: string
  }) =>
    call<{
      holderId?: string
      fileId?: string
      invitationId?: string | null
      error?: string
      fields?: Record<string, string>
    }>('clients', { body }),
  /** « Être mis en relation »: a request 1vest proposed to the firm (#253). */
  adviserRequest: (id: string) =>
    read<AdviserRequest>(`adviser-requests/${encodeURIComponent(id)}`),
  inviteFromRequest: (
    id: string,
    body: { referentAdviserId: string; message: string; locale: 'fr' | 'en' },
  ) =>
    call<{ invitationId?: string; error?: string; fields?: Record<string, string> }>(
      `adviser-requests/${encodeURIComponent(id)}/actions/invite`,
      { body },
    ),
  /** Resend or revoke an invitation (#253: through the invitation routes). */
  invitationAction: (id: string, action: 'resend' | 'revoke') =>
    call<{ error?: string }>(
      `invitations/${encodeURIComponent(id)}/actions/${encodeURIComponent(action)}`,
      { body: {} },
    ),
  paperReading: (id: string, body: { documentId: string; mandateDocumentId?: string }) =>
    call<
      PaperReading & {
        error?: string
        gate?: string
        feature?: string
        fields?: Record<string, string>
      }
    >(`subscriptions/${encodeURIComponent(id)}/paper-reading`, { body }),
  /**
   * « Aider le client » (D2 v184 `PAR-26-aide`): what the reading proposes for a face of a new
   * identity piece, and the face it shows (`sides`); 503 while no engine reads, 429 past the day's.
   */
  identityReading: (fileId: string, body: { documentId: string }) =>
    call<IdentityReading & { error?: string; fields?: Record<string, string> }>(
      `files/${encodeURIComponent(fileId)}/identity-reading`,
      { body },
    ),
  /** « Remplir le dossier » (PAR-24 step 2): the proof of address read; 503, 429 as above. */
  addressReading: (fileId: string, body: { documentId: string }) =>
    call<AddressReading & { error?: string; fields?: Record<string, string> }>(
      `files/${encodeURIComponent(fileId)}/address-reading`,
      { body },
    ),
  /** « Remplir le dossier » (PAR-24 step 5): the RIB read; 503, 429 as above. */
  bankReading: (fileId: string, body: { documentId: string }) =>
    call<BankReading & { error?: string; fields?: Record<string, string> }>(
      `files/${encodeURIComponent(fileId)}/bank-reading`,
      { body },
    ),
  /** The proof of a new tax residence read (D2 v184 19 a); 503 while no engine reads, 429. */
  residenceReading: (fileId: string, body: { documentId: string }) =>
    call<ResidenceReading & { error?: string; fields?: Record<string, string> }>(
      `files/${encodeURIComponent(fileId)}/residence-reading`,
      { body },
    ),
  /**
   * The extract's values as corrected on the step, compared again without reading the piece
   * (D2 v216 `PAR-26-kbis`); 429 once the day's register searches are spent.
   */
  registryCheck: (
    fileId: string,
    body: { legalName: string | null; registrationNumber: string | null; president: string | null },
  ) =>
    call<RegistryNote & { error?: string; fields?: Record<string, string> }>(
      `files/${encodeURIComponent(fileId)}/registry-check`,
      { body },
    ),
  /** A company's register extract read (D2 v184 20 a); 503 while no engine reads, 429. */
  registryReading: (fileId: string, body: { documentId: string }) =>
    call<RegistryReading & { error?: string; fields?: Record<string, string> }>(
      `files/${encodeURIComponent(fileId)}/registry-reading`,
      { body },
    ),
  /**
   * « Rappeler à … de signer », « Joindre le justificatif » (D2 v184 19 c, 19 d): the proof joins
   * the file, and the client is reminded when the 48 hours allow (`sent`).
   */
  /** With no `documentId`, the reminder alone (19 c without a proof). */
  joinResidenceProof: (
    holderId: string,
    body:
      | {
          documentId: string
          source: string
          receivedOn: string
          fields: Record<string, string>
          marks: Record<string, string>
          read: Record<string, string | null>
        }
      | Record<string, never>,
  ) =>
    call<{
      joined?: boolean
      sent?: boolean
      nextAt?: string
      error?: string
      status?: string
      fields?: Record<string, string>
    }>(`holders/${encodeURIComponent(holderId)}/file/residence-proof`, { body }),
  /** The adviser's draft of a drawer (18 f): read (404 when none), saved, dropped. */
  aidDraft: (fileId: string, kind: string) =>
    call<{
      data?: Record<string, unknown>
      savedAt?: string
      savedBy?: { me: boolean }
      error?: string
    }>(`files/${encodeURIComponent(fileId)}/aid-draft/${encodeURIComponent(kind)}`),
  saveAidDraft: (fileId: string, kind: string, data: Record<string, unknown>) =>
    call<{ savedAt?: string; error?: string; fields?: Record<string, string> }>(
      `files/${encodeURIComponent(fileId)}/aid-draft/${encodeURIComponent(kind)}`,
      { method: 'PUT', body: { data } },
    ),
  dropAidDraft: (fileId: string, kind: string) =>
    call<{ dropped?: boolean; error?: string }>(
      `files/${encodeURIComponent(fileId)}/aid-draft/${encodeURIComponent(kind)}`,
      { method: 'DELETE' },
    ),
  /** Withdraws the adviser's own evidence not yet given an origin (#239: « Retirer le document »). */
  withdrawDocument: (id: string) =>
    call<{ id?: string; error?: string }>(`documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      body: {},
    }),
  /** `POST …/evidence-reading` (#239, core #280): what was read on the evidence of the funds. */
  evidenceReading: (id: string, body: { documentId: string }) =>
    call<EvidenceReading & { error?: string; gate?: string; fields?: Record<string, string> }>(
      `subscriptions/${encodeURIComponent(id)}/evidence-reading`,
      { body },
    ),
  answer: (id: string, body: { body: string; documentIds?: string[] }) =>
    call<Request & { error?: string }>(`requests/${encodeURIComponent(id)}/answer`, { body }),
  /** A sampling check's requests to the firm (D2 v194 `PAR-62-sondage`), one household's or all. */
  spotRequests: async (input: { household?: string; open?: boolean } = {}) =>
    (await read<SpotRequest[]>('spot-check-requests', {
      ...(input.household ? { household: input.household } : {}),
      ...(input.open ? { open: '1' } : {}),
    })) ?? [],
  /** « Envoyer à 1vest » (D2 v194 9 c, v195 9 c bis). */
  answerSpot: (
    id: string,
    body: {
      kind: SpotAnswerKind
      body: string
      document?: { key: string; mimeType: string; title: string }
    },
  ) =>
    call<{ answeredAt?: string; error?: string; fields?: Record<string, string> }>(
      `spot-check-requests/${encodeURIComponent(id)}/answer`,
      { body },
    ),
  /** PAR-51: the firm's agreement and issued statements; null for an adviser (403). */
  firmDocuments: () => read<FirmDocumentsView>('firm/documents'),
}
