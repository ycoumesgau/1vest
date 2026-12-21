import type { StoredLink } from '@1vest/portal/file-route'
import { type CallOptions, callCore, caller } from '@1vest/portal/server'
import { cache } from 'react'
import type { AgreementDraft } from './agreement-version'
import type { AttributionHistory, AttributionsView } from './attributions'
import type { HistoryLine } from './delays'
import type { EntityRecord } from './entity-record'
import type { HistoryPage } from './firm-history'
import type { FirmRemuneration } from './firm-remuneration'
import type { FirmAdviser, FirmClients, FirmIssued, FirmLine, StaffFirm } from './firms'
import type { LatestRequest } from './holders'
import type { LpInvitations } from './lp-invitations'
import type { MailLine } from './mails'
import type { ExpectedPerson } from './offpath'
import type { Ownership } from './ownership'
import type { PaperSignature } from './paper'
import type { Powers, SignatureSummary } from './powers'
import type { AdviserRequest } from './relations'
import type { RequestThreadRead } from './requests'
import type { RetroList, StaffStatement } from './retro'
import type { RunChoices, RunPreview } from './retro-run'
import type { FileReviews } from './reviews'
import type { Risk } from './risk'
import type { StaffAccount } from './staff'
import type { Steering } from './steering'

/**
 * The back office's reads and writes of `core` (issue #138), from the portal's server with the
 * caller's session: one function per route of the domain API (`/v1/backoffice/...`). The pages
 * never call `core` from a browser. A read `core` does not serve yet (a route still owed by the
 * core track) answers `null`, and the page shows what it has.
 */
export type Answer<T> = { status: number; body: T }

async function ask<T>(path: string, options: CallOptions = {}): Promise<Answer<T>> {
  const who = await caller()
  const response = await callCore(`backoffice/${path}`, { ...who, ...options })
  const text = await response.text()
  let body: unknown = {}
  try {
    body = text ? JSON.parse(text) : {}
  } catch {
    body = {}
  }
  return { status: response.status, body: body as T }
}

/** A document's download address (signed for a few minutes, the read logged by `core`). */
export const document = (id: string) => ask<StoredLink>(`documents/${encodeURIComponent(id)}`)

/** A read: its body, or null when `core` refuses it or does not serve it. */
async function read<T>(path: string, query?: Record<string, string>): Promise<T | null> {
  const answer = await ask<T>(path, { query })
  return answer.status === 200 ? answer.body : null
}

/** A write: the answer as `core` gave it, for the action to say what happened. */
export function write<T = Record<string, unknown>>(
  path: string,
  body: Record<string, unknown> = {},
  method: CallOptions['method'] = 'POST',
) {
  return ask<
    T & { error?: string; fields?: Record<string, string>; gate?: string; status?: string }
  >(path, {
    body,
    method,
  })
}

// ---------- Shapes of the domain API, as the back office reads them ----------

/** BO-93: a link of `core` with another system, and an exchange (`core`'s `integrations`). */
export type IntegrationLink = {
  key: 'salesforce' | 'screening' | 'register' | 'payments' | 'push'
  state: 'connected' | 'failed' | 'simulated' | 'limited'
  lastAt: string | null
  lastSuccessAt: string | null
  detail: Record<string, string | number | null>
  resync: boolean
  requested: { at: string; by: string | null } | null
  capped: boolean
}
/** BO-93 « Documentation de l'API »: the domain API, from its route files (`core`'s `api-description`). */
export type ApiDescription = {
  version: 'v1'
  total: number
  generatedAt: string
  families: {
    key: string
    routes: {
      method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
      path: string
      what: string | null
    }[]
  }[]
}

export type Integrations = {
  at: string
  links: IntegrationLink[]
  exchanges: {
    at: string
    link: IntegrationLink['key']
    what: string
    ok: boolean
    by: string | null
    n: number | null
  }[]
}

export type Money = number
export type Task = {
  id: string
  kind: string
  subscriptionId: string | null
  investorFileId: string | null
  paymentId: string | null
  /** A second look: who took the first decision, never the one to take it (BO-41, #897). */
  notFor?: string | null
  /** The request « Être mis en relation » a sales task is about (#253). */
  adviserIntroductionId?: string | null
  /** The request whose piece was sent by e-mail (« Joindre une pièce reçue par e-mail », #968). */
  requestId?: string | null
  role: string | null
  assigneeUserId: string | null
  dueAt: string | null
  /** When its age turns amber: the due date less the alert of BO-94 (`work.task_delays`). */
  alertAt?: string | null
  status: string
  createdAt: string
  /** Who holds the task, and what it is about (`core`'s lines, issue #182). */
  assignee?: { id: string; name: string | null } | null
  subject?: {
    kind: 'payment' | 'subscription' | 'investor_file' | 'adviser_introduction' | 'spot_check'
    id: string
    label: string | null
    /** « Clore un contrôle par sondage » (D3 v200): the firm, the year, the date, the counts. */
    spotCheck?: {
      firmId: string
      firmName: string
      year: number
      dueOn: string
      total: number
      answered: number
      waiting: number
    } | null
  }
  spotCheckId?: string | null
}

/** A contact request of the assisted path and its task (`GET tasks/{id}`, core's follow-up of #284). */
export type ContactTask = {
  id: string
  kind: string
  status: string
  holderId: string
  createdAt: string
  doneAt: string | null
  doneBy: { id: string; name: string | null } | null
  /** The middle office's note when it closed the task, staff's only, addresses masked. */
  note: string | null
  /** Her ask, from her line `holder.contact_requested`; null for a task older than that line. */
  request: {
    lineId: string
    case: string | null
    channel: 'email' | 'phone' | null
    /** Her words, addresses masked; none when she wrote nothing. */
    message: string | null
    requestedAt: string
    /** The number to call, for a call only: her file's, else her account's (masked but a persona). */
    phone: string | null
  } | null
  /** Who was told in the app when she asked: her referent, her firm's advisers, or no one. */
  told: {
    kind: 'referent' | 'firm' | 'none'
    referent?: { id: string; name: string | null; gender: 'female' | 'male' | null }
    firm?: { id: string; name: string } | null
  } | null
}

export type Declaration = { key: string; userId: string; version: string; acceptedAt: string }
export type Payment = {
  id: string
  status: string
  method: string
  direction?: string
  reference: string
  expectedAmount: Money | null
  receivedAmount: Money | null
  currency: string
  dedicatedIban: string | null
  payerName?: string | null
  /** Why a received payment waits for a person: `amount`, or `payer` (compliance's). */
  mismatchReason?: string | null
  /** Compliance's decision on another payer (BO-80, D3 v205), with its reason (staff only). */
  payerDecision?: {
    decision: 'accepted' | 'refused'
    at: string
    by: string | null
    reason: string | null
  } | null
  mandate?: { reference?: string | null } | null
  plannedOn: string | null
  clearsOn: string | null
  receivedAt: string | null
  matchedAt: string | null
  createdAt?: string
}
export type Funds = {
  asked: Money
  matched: Money
  toCheck: Money
  clearing: Money
  refunded: Money
  remainder: Money
  surplus: Money
}
export type Subscription = {
  id: string
  reference: string
  holderId: string | null
  clientGroupId: string | null
  fundId: string
  shareClassId: string | null
  channel: 'direct' | 'advised' | 'institutional'
  amount: Money | null
  currency: string
  entryFeeBp: number | null
  kidOpenedVersion: string | null
  kidOpenedAt: string | null
  status: string
  ownerRole: string
  ownerUserId: string | null
  initiatorUserId: string | null
  adviserFirmId: string | null
  adviserUserId: string | null
  declarationsAccepted: Declaration[]
  answers: Record<string, unknown>
  middleOfficeCheckedAt: string | null
  middleOfficeCheckedBy: string | null
  signedAt: string | null
  withdrawalEndsAt: string | null
  rejectionReasonInternal: string | null
  rejectionReasonShared: string | null
  statusChangedAt: string
  createdAt: string
  statusKey: string | null
  actions: string[]
  payment: Payment | null
  /** The mandate in force, when the order pays by a debit with one (`core`'s read). */
  paymentMethod: {
    method: string | null
    threshold: number
    mandate?: { reference: string } | null
  } | null
  funds: Funds | null
  // Owed by the core track (issue #138, point 3): the names of a list's line.
  holderName?: string | null
  fund?: { id: string; name: string } | null
  shareClass?: { id: string; name: string } | null
  adviserName?: string | null
  firmName?: string | null
  /** The investor file's gate, as `core` reads it for a session that holds `file.read`. */
  fileGate?: 'to_do' | 'in_progress' | 'passed' | 'refused'
  /** A form signed on paper, filed by the adviser and waiting for the middle office (#243). */
  paperSignature?: PaperSignature | null
  /**
   * Who started an institutional order (#910): a member of the client's team, with who and when,
   * or 1vest; null for another channel.
   */
  startedBy?: { by: 'client'; userId: string; name: string; at: string } | { by: 'onevest' } | null
  /** Back office only: who sent the invitation of an order 1vest started, and when. */
  invitedBy?: { name: string; at: string } | null
  /** An LP order's client group (BO-22, #721 point 29), to the back office only. */
  clientGroup?: { id: string; name: string | null } | null
  /** The Salesforce opportunity the order came from (BO-23), to the back office only. */
  salesforceId?: string | null
}

export type Holder = {
  id: string
  type: 'person' | 'legal_entity' | string
  channelOfOrigin: string
  adviserFirmId: string | null
  referentAdviserId: string | null
  person: { id: string; civility: string; firstNames: string; lastName: string } | null
  organisation: { id: string; legalName: string } | null
  file: { id: string; status: string } | null
  /** The firm that follows the client, and its referent adviser (BO-31 « Suivi par »). */
  adviserFirm?: { id: string; name: string; city: string | null } | null
  referent?: { id: string; name: string | null } | null
  /** The day she joined her firm (BO-31 « Conseiller », « {firm}, depuis le … »). */
  adviserSince?: string | null
  /** Her latest request « Être mis en relation », staff's only (core #357; BO-31 « Conseiller »). */
  adviserRequest?: (LatestRequest & { id: string }) | null
}

export type ShareClass = {
  id: string
  code: string
  isin: string | null
  currency: string
  minimumAmount: Money | null
  entryFeeCapBp: number | null
  /** « Souscripteurs » (#615). */
  subscriberKinds: string[]
  unitDecimals: number
  nav: { value: string; date: string } | null
}
export type Fund = {
  id: string
  name: string
  shortName: string | null
  status: string
  isEltif: boolean
  openForSubscription: boolean
  withdrawalPeriodDays: number | null
  shareClasses: ShareClass[]
  /** Its redemptions, as its rules give them (BO-83: a frequency, and the day they open). */
  liquidity?: { redemption: string | null; capBp: number | null; from: string | null } | null
}

export type TimelineLine = {
  id: string
  action: string
  actorUserId: string | null
  actorName: string | null
  /** Who wrote the line: core's side of its author (staff, partner or investor). */
  actorSide?: 'staff' | 'partner' | 'investor' | null
  onBehalfOfHolderId: string | null
  source: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  reason: string | null
  occurredAt: string
}

export type Request = {
  id: string
  subscriptionId: string | null
  investorFileId: string | null
  subject: string
  addresseeUserId: string | null
  addresseeRole: string | null
  status: string
  dueOn?: string | null
  /** The due date is BO-94's default, none typed (#972): the thread says « par défaut ». */
  dueByDefault?: boolean
  createdAt: string
  /** INV-56 (#968): when the holder said the piece left by e-mail; null once answered or not found. */
  sentByEmailAt?: string | null
  /** « Pièce introuvable » (#972): when, and by whom, the middle office said it never came. */
  emailNotFoundAt?: string | null
  emailNotFoundBy?: string | null
}

export type Block = {
  id: string
  kind: string
  version: number
  data: Record<string, unknown>
  validUntil: string | null
  status: string
  source: string
  enteredBy: string | null
  confirmedByHolderAt: string | null
  validatedAt: string | null
  validatedBy?: string | null
  createdAt: string
  /** Who entered this version, by name (staff read their colleagues'). */
  enteredByName?: string | null
  /**
   * What 1vest last validated before this version: for a block awaiting validation or changed
   * since the update opened (BO-41 on an update, D3 v172, « Avant »).
   */
  previous?: Record<string, unknown>
  /**
   * The fields that differ from « Avant », judged in clear: a masked phone or e-mail that
   * changed reads the same before and after.
   */
  changedKeys?: string[]
}
/** A step of a waiver on an item: who, when, and the words they gave. */
export type WaiverStep = { at: string; byId: string | null; by: string | null; text: string | null }
export type Requirement = {
  id: string
  /** INV-66's section « à revoir » (v46 2): not to decide until the client sends it again. */
  held?: 'section_to_review'
  /**
   * Why the section went back « à revoir » (D3 v227 « Motif : … », #1192): its declared payer
   * left the validated graph, or its link is no longer validated; null without a reason to name.
   */
  heldReason?: {
    kind: 'left' | 'unvalidated'
    payer: string
    entity: string
    at: string
  } | null
  /** INV-66's section sent again after that: since when its piece is back to check (D3 v227 4). */
  returnedAt?: string
  /** Who in the entity's team provides the item (INV-61), the preparer named in a waiver. */
  addresseeRole?: string | null
  /** The team's reason for « Non applicable », as typed, while the waiver waits. */
  waiverRequestReason?: string | null
  /** The latest waiver asked on the item and the refusal that answered it (D3 v210, #1000). */
  waiver?: { asked: WaiverStep; refused: WaiverStep | null } | null
  investorFileId: string | null
  subscriptionId: string | null
  kind: string
  status: string
  rejectionReason: string | null
  waivedReason: string | null
  expiresOn: string | null
  documentId: string | null
  decidedAt: string | null
  /** Who decided it (accepted or refused its piece). */
  decidedBy?: string | null
  createdAt: string
  /** BO-41 (D3 v123, v172): the latest automatic reading of its piece and what it proposes. */
  reading?: {
    state: 'proposed' | 'unread' | 'unavailable' | 'running'
    at: string
    decision?: 'accept' | 'reject' | null
    rule?: string
    facts?: { type: string | null; documentDate?: string | null; issuedOn?: string | null } | null
  } | null
  /** BO-41 « Déposée » (D3 v172): when its piece was added, and from which side. */
  piece?: { addedAt: string; addedBy: 'investor' | 'partner' | 'staff' | null } | null
}
export type ScreeningLine = {
  runId: string
  provider: string
  trigger: string
  ranAt: string
  personId: string | null
  organisationId: string | null
  hitId: string | null
  /** The entry at the provider (BO-43 « Voir l'entrée chez OpenSanctions »). */
  providerEntityId?: string | null
  /** Who the run screened, as the demo names them: the holder, or one of an entity's people. */
  subjectName?: string | null
  name: string | null
  scoreBp: number | null
  topics: string[] | null
  /** What the list's entry says of the person (#210): birth, nationality, position. */
  details?: {
    birthDate?: string | null
    birthPlace?: string | null
    nationality?: string | null
    position?: string | null
    /** The provider's codes of the lists that hold the entry (D3 v188 `BO-43-source-etats`). */
    lists?: string[] | null
    /** The entry's last change at the provider. */
    updatedOn?: string | null
    /** Scenario S-B's namesake beside a live provider's answers: invented, so marked. */
    example?: boolean | null
  } | null
  decision: 'pending' | 'cleared' | 'confirmed' | null
  /** When it was decided (#559). */
  decidedAt: string | null
  reason: string | null
}
export type InvestorFile = {
  id: string
  holderId: string
  version: number
  status: string
  vigilanceLevel: string | null
  riskScore: number | null
  riskReasons: unknown[]
  approvedAt: string | null
  approvedBy: string | null
  /** « Dossier refusé le … » (#938, D3 v210 BO-42 state 14): while the file is refused. */
  rejectedAt?: string | null
  nextReviewAt: string | null
  escalationState: string
  /** PAR-24 « Envoyer au client »: when the adviser sent the file to the client. */
  sentToHolderAt?: string | null
  /** PAR-24, rule 1: the day the adviser states they met the client. */
  metInPersonOn?: string | null
  /** PAR-24 « Note pour 1vest »: compliance alone reads it, `core` strips it for others. */
  noteToCompliance?: string | null
  createdAt: string
  updatedAt: string
  blocks: Block[]
  requirements: Requirement[]
  requests: Request[]
  screening: ScreeningLine[] | null
  /**
   * The screening owed since the last one failed (D3 v187 `BO-44-direct-etats`): when and why;
   * null when none is, or for a reader who does not see the screening.
   */
  screeningOwed?: {
    at: string
    /** The last screening failed (`timeout`, `unavailable`, `quota`), or a person was added since. */
    reason: 'timeout' | 'unavailable' | 'quota' | 'added'
    /** `added`: the last screening, and who joined the entity since, in which capacities. */
    since?: string
    people?: { personId: string; name: string; roles: string[] }[]
  } | null
  /**
   * BO-42 « 3. Registres » (D3 v174, v187): the latest consultation of the registers at the file's
   * sending, its six rows and its points, or before the sending the declaration alone; absent for
   * anyone but compliance, null for a person's file.
   */
  registers?: FileRegisters | null
  /** BO-42 « 3. Registres »: the reports of an error of the register (D3 v219), compliance's. */
  registryReports?: RegistryReport[] | null
  /**
   * BO-42's head and « 5. Catégorie d'investisseur » (#889): absent for anyone but compliance,
   * null for a person's file.
   */
  review?: FileReview | null
  /**
   * « Ce que vous saisissez » (BO-21): the blocks this session may enter on the holder's behalf
   * now; empty when none (ADR `2026-11-30-backoffice-other-actions.md`).
   */
  staffEnters?: string[]
  /**
   * The update the file is in, or the one its holder sent (`sentAt`), in review: when it opened,
   * the change she declared in it (S-E, INV-106).
   */
  update?: {
    since: string
    change: {
      kind: 'country' | 'address'
      residenceCountry: string
      previousCountry: string | null
      declaredOn: string
    } | null
    answerBy: string | null
    sentAt: string | null
    /** Staff's, on an update sent: when the file was last approved before it. */
    approvedAt?: string | null
  } | null
  /**
   * BO-41 (D3 v196 `BO-41-mise-a-jour-justificatif-etats`): the proof of her new tax residence
   * the adviser joined in this update, read beside her declaration; null when none.
   */
  residenceProof?: {
    documentId: string
    title: string
    pages: number | null
    /** `meeting`, `email`, `post`, `client_upload`. */
    source: string
    receivedOn: string
    joinedAt: string
    fields: Record<string, string>
    /** `read`, `corrected` or `typed` for each field, as `core` computed it. */
    marks: Record<string, string>
    read: Record<string, string | null>
    declared: string
    matches: boolean
    knowingly: boolean
    by: { name: string; firm: string | null }
  } | null
  /** BO-41: the latest reminder of the update, and from which side it went. */
  reminded?: { at: string; side: 'partner' | 'staff' | 'system' } | null
  /** BO-41 « Valider la mise à jour »: the review date an approval now would set. */
  nextReviewOnApproval?: string
  /** The years between two reviews by level, served with it (compliance only). */
  reviewPeriods?: { enhanced: number; standard: number; simplified: number }
}

export type DocumentRow = {
  id: string
  class: string
  category: string
  title: string
  subscriptionId: string | null
  investorFileId: string | null
  mimeType: string
  sizeBytes: number
  source: string
  /** The day it was filed (INV-81 « Ajouté à votre espace »). */
  addedAt?: string
  /** The side of who filed it (#240), on a holder's document: `staff` for the back office. */
  uploadedBySide?: 'investor' | 'partner' | 'staff' | null
  publishedAt: string | null
  /** A redemption's notice (#841): whether her firm reads it, having prepared the request. */
  redemption?: { centralisation: string; firmReads?: boolean }
  /** A subscription's « avis d'opéré » (#919): its fund, and whether her firm reads it. */
  subscriptionNotice?: { fund: string; firmReads?: boolean }
}

// ---------- Reads ----------

/**
 * The texts of a refusal as BO-94 « Conformité » holds them (#574), in the language of whoever
 * reads the refusal: a piece's message by reason, and the reasons a refused file may share.
 */
export type RefusalTexts = {
  locale: 'fr' | 'en'
  pieces: Record<string, string>
  shareable: { label: string; text: string }[]
}

/** An id inside a path: encoded, so that it never reaches another route (`../`). */
const seg = encodeURIComponent

/** The lists of a person's file as BO-94 holds them (`core`'s `file-choices`). */
export type FileChoices = {
  bands: { income: string[]; netWealth: string[]; financialAssets: string[]; debtService: string[] }
  sectors: string[]
  /** The kinds of proof of address, and how old one may be, in months: the bills', home insurance's. */
  proofTypes?: string[]
  proofMaxMonths?: number
  homeInsuranceMonths?: number
}

export const bo = {
  tasks: () => read<Task[]>('tasks'),
  /** « Être mis en relation » (#253): the request, its firms and advisers, its follow-up. */
  adviserRequest: (id: string) => read<AdviserRequest>(`adviser-requests/${seg(id)}`),
  /** The same read with `core`'s status: BO-25 tells « not found » from « not available ». */
  adviserRequestAnswer: (id: string) => ask<AdviserRequest>(`adviser-requests/${seg(id)}`),
  /**
   * BO-26 « Demande de contact » (investor PRD 5, D3 v108): a task `assisted_contact`, open or
   * closed, with the request it carries and who closed it; `core`'s status tells « not found ».
   */
  contactTask: (id: string) => ask<ContactTask>(`tasks/${seg(id)}`),
  /** BO-92 « Journal des e-mails »: a page of `core`'s e-mail log, newest first. */
  outbox: (query: Record<string, string>) =>
    read<{ items: MailLine[]; next: string | null }>('outbox', { limit: '100', ...query }),
  /** The menu's counts: what waits in each section (`core`'s `counts`). */
  counts: () => read<{ sections: Record<string, { kinds: Record<string, number> }> }>('counts'),
  /** BO-94: the house parameters the caller may change. */
  parameters: () =>
    read<{ key: string; value: unknown; updatedAt: string; updatedBy: string | null }[]>(
      'parameters',
    ),
  /** BO-94 « Derniers changements »: a parameter's changes, from its history (#253). */
  parameterHistory: (key: string) => read<HistoryLine[]>(`parameters/${seg(key)}/history`),
  /** BO-93 « Intégrations »: each link's state and last exchange, and the last exchanges. */
  integrations: () => read<Integrations>('integrations'),
  /** BO-23: the groups and their contacts, the open institutional funds, the invitations sent. */
  lpInvitations: () => read<LpInvitations>('lp-invitations'),
  /** BO-93 « Documentation de l'API »: the administrator's, read only. */
  apiDescription: () => read<ApiDescription>('api-description'),
  /** BO-90 « Utilisateurs et rôles »: the staff accounts, their roles and last sign-in. */
  staffAccounts: () => read<{ items: StaffAccount[] }>('staff-accounts'),
  /** The active members of one of the session's own teams, to give a task to (BO-10). */
  staff: (role: string) => read<{ id: string; name: string }[]>('staff', { role }),
  subscriptions: (query: Record<string, string> = {}) =>
    read<{ items: Subscription[]; next: string | null }>('subscriptions', {
      limit: '100',
      ...query,
    }),
  subscription: (id: string) => read<Subscription>(`subscriptions/${seg(id)}`),
  timeline: (id: string) => read<TimelineLine[]>(`subscriptions/${seg(id)}/timeline`),
  requests: (id: string) => read<Request[]>(`subscriptions/${seg(id)}/requests`),
  /** One request and its thread, with when and why it ended (BO-21 « Demandes »). */
  request: (id: string) => read<RequestThreadRead>(`requests/${seg(id)}`),
  /** BO-24 on a file (#972): what an empty « Échéance » gives today, and BO-94's delay. */
  requestDueDefault: () => read<{ days: number; dueOn: string }>('requests/due-default'),
  payments: (id: string) => read<Payment[]>(`subscriptions/${seg(id)}/payments`),
  /** The payments of several orders in one call (#1126); an order `core` refuses is left out. */
  paymentsOf: (ids: string[]) =>
    read<{ items: Record<string, Payment[]> }>('payments', { subscriptions: ids.join(',') }),
  holder: (id: string) => read<Holder>(`holders/${seg(id)}`),
  holderDocuments: (id: string) => read<DocumentRow[]>(`holders/${seg(id)}/documents`),
  /** BO-33 « Fiche entité »: an LP entity, every staff role's, read only. */
  entityRecord: (id: string) => read<EntityRecord>(`holders/${seg(id)}/entity-record`),
  /** The items asked of an order (the evidence of the origin of the funds, INV-53). */
  orderRequirements: (id: string) => read<Requirement[]>(`subscriptions/${seg(id)}/requirements`),
  /** Whom an order may wait on, for « Reprendre la main » (D3 BO-21-reprise-personne). */
  expectedPeople: (id: string) =>
    read<{ people: ExpectedPerson[] }>(`subscriptions/${seg(id)}/expected-people`),
  file: (id: string) => read<InvestorFile>(`files/${seg(id)}`),
  /** BO-42 blocks 1 and 2 (#889): an entity's graph and its beneficial owners, to compliance. */
  ownership: (fileId: string) => read<Ownership>(`files/${seg(fileId)}/ownership`),
  /** BO-42 block 4 (D3 v216, #1054): the entity's signature rule and each signatory's power. */
  powers: (fileId: string) => read<Powers>(`files/${seg(fileId)}/powers`),
  /** The lists of a person's file as BO-94 holds them (`core`'s `file-choices`): INV-43's bands
   * and sectors, for « Saisir pour le compte de ». */
  fileChoices: () => read<FileChoices>('file-choices'),
  fileTimeline: (id: string) => read<TimelineLine[]>(`files/${seg(id)}/timeline`),
  /** BO-45 « Revues et mises à jour » (#574): the approved files, by next review, their escalation. */
  fileReviews: () => read<FileReviews>('file-reviews'),
  /** BO-12 « Pilotage » (#576): the figures of a period, a fund and a channel. */
  steering: (query: Record<string, string>) => read<Steering>('steering', query),
  /** BO-12 « Exporter la liste »: the orders behind the figures, as CSV. */
  steeringSheet: async (query: Record<string, string>) =>
    callCore('backoffice/steering/sheet', { ...(await caller()), query }),
  fund: (id: string) => read<Fund>(`funds/${seg(id)}`),
  // BO-21's lines (core's PR #206), BO-22's for an institutional order once its class is chosen.
  checks: (id: string) => read<{ lines: CheckLine[] }>(`subscriptions/${seg(id)}/checks`),
  // BO-22's « Signatures du bulletin »: INV-68's read, served to the back office (#721 pt 21).
  signatories: (id: string) => read<Signatories>(`subscriptions/${seg(id)}/signatories`),
  hit: (id: string) => read<Hit>(`screening-hits/${seg(id)}`),
  risk: (fileId: string) => read<Risk>(`files/${seg(fileId)}/risk`),
  centralisationPreview: (shareClassId: string, cutOffDate: string) =>
    read<CentralisationPreview>('centralisations/preview', { shareClassId, cutOffDate }),
  centralisations: () =>
    read<{ items: CentralisationRun[]; next: string | null }>('centralisations', { limit: '20' }),
  lastRestore: () => read<{ lastRestore: LastRestore }>('demo'),
  /** BO-94 (D3 v233): what a reset erases and keeps, and the people active. */
  resetPreview: (gesture: string) => read<ResetPreview>('demo/resets', { gesture }),
  refusalTexts: (of: { requirement: string } | { file: string }) =>
    read<RefusalTexts>('refusal-texts', of),
}

export type CheckLine = {
  n: number
  code: string
  result: 'ok' | 'look' | 'block' | 'info'
  params?: Record<string, string>
  seen?: { byName: string | null; at: string; comment: string | null; mine?: boolean } | null
}
export type Hit = {
  id: string
  name: string
  scoreBp: number
  topics: string[]
  decision: 'pending' | 'cleared' | 'confirmed'
  reason: string | null
  decidedAt: string | null
  entry?: {
    birthDate?: string | null
    birthPlace?: string | null
    nationality?: string | null
    list?: string | null
    source?: string | null
    updatedOn?: string | null
    example?: boolean | null
  }
  subject?: { name: string; birthDate?: string | null; birthPlace?: string | null }
}
/** BO-41's grid (`lib/risk.ts`). */
export type { Risk }
export type CentralisationPreview = {
  shareClass: {
    id: string
    code: string
    isin: string | null
    unitDecimals: number
    currency: string
  }
  fund: { id: string; name: string; shortName: string | null }
  cutOffDate: string
  nav: { id: string; date: string; value: string } | null
  /** What stops the run: `no_published_nav`. */
  blocking: string[]
  lines: {
    subscriptionId: string
    reference: string
    holderId: string | null
    holderName: string | null
    amount: number
    currency: string
    /** `ready`, taken by the run; `held` by a closed gate; `withdrawal_period` of an ELTIF. */
    state: 'ready' | 'held' | 'withdrawal_period'
    gate: 'signature' | 'investor_file' | 'matched_funds' | null
    withdrawalEndsAt: string | null
    unitsScaled: number | null
    remainder: number | null
  }[]
  totals: { count: number; amount: number; unitsScaled: number | null; remainder: number | null }
}
export type CentralisationRun = {
  id: string
  runAt: string
  runBy: { id: string; name: string | null }
  fund: { id: string; name: string; shortName: string | null }
  shareClass: { id: string; code: string; unitDecimals: number; currency: string }
  cutOffDate: string
  nav: { id: string; value: string }
  totals: { count: number; amount: number; currency: string; unitsScaled: number }
}
/** BO-94 (D3 v233): the counts of a reset's confirmation, from `core`. */
export type ResetPreview = {
  gesture: string
  accounts: number
  demoFiles: number
  active: { people: number; inJourney: number; onAccount: number }
}

export type LastRestore = {
  kind: 'reset' | 'checkpoint'
  /** The soft reset (« de la démo ») rather than the full one. */
  soft?: boolean
  checkpoint: string | null
  at: string
  by: { id: string; name: string | null } | null
} | null

/** Every subscription the session reads, page after page (at most 500 lines). */
export const allSubscriptions = cache(async () => {
  const items: Subscription[] = []
  let cursor: string | null = null
  for (let n = 0; n < 5; n++) {
    const page = await bo.subscriptions(cursor ? { cursor } : {})
    if (!page) return n === 0 ? null : items
    items.push(...page.items)
    cursor = page.next
    if (!cursor) break
  }
  return items
})

/** The funds, once per request: names and share classes for every line of a page. */
export const funds = cache(async () => {
  const answer = await read<{ items: Fund[] }>('funds', { open: 'false', limit: '100' })
  const byId = new Map<string, Fund>()
  for (const fund of answer?.items ?? []) byId.set(fund.id, fund)
  return byId
})

/** A holder, once per request. */
export const holderOf = cache((id: string) => bo.holder(id))
/** A subscription, once per request. */
export const subscriptionOf = cache((id: string) => bo.subscription(id))
/**
 * The payments of these orders, by order, in calls of at most 100 (`core`'s cap,
 * `PAYMENTS_OF_MAX`); an order whose call failed, or that `core` refused, has no entry.
 */
export async function paymentsByOrder(ids: string[]): Promise<Map<string, Payment[]>> {
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100))
  const read = await Promise.all(chunks.map((chunk) => bo.paymentsOf(chunk)))
  const byOrder = new Map<string, Payment[]>()
  for (const answer of read) {
    for (const [id, payments] of Object.entries(answer?.items ?? {})) byOrder.set(id, payments)
  }
  return byOrder
}

/** A file, once per request. */
export const fileOf = cache((id: string) => bo.file(id))

/** « Camille Vasseur », « Montclar Investissements SAS ». */
export function holderName(holder: Holder | null | undefined): string {
  if (!holder) return ''
  if (holder.person) return `${holder.person.firstNames} ${holder.person.lastName}`
  return holder.organisation?.legalName ?? ''
}

/**
 * BO-84 (D3 v143): a firm's retrocession statement, for the retrocession staff only (`core`
 * answers 404 to anyone else), and its files: « PDF », « Tableur », 1vest's invoice in the
 * firm's name.
 */
export const retro = {
  list: () => ask<RetroList>('retro-statements'),
  /** BO-84 « Lancer un trimestre »: the quarters and funds, then the preview of one choice. */
  runChoices: () => ask<RunChoices>('retro-runs/choices'),
  runPreview: (start: string, fundIds: string[]) =>
    ask<RunPreview>('retro-runs/preview', { query: { start, fundIds: fundIds.join(',') } }),
  statement: (id: string) => ask<StaffStatement>(`retro-statements/${seg(id)}`),
  file: async (id: string, file: 'pdf' | 'sheet', query: Record<string, string>) =>
    callCore(`backoffice/retro-statements/${seg(id)}/${file}`, { ...(await caller()), query }),
}

/** BO-50 « Cabinets » and BO-51, the firm's record (sales, middle office, administrator). */
export const firms = {
  /** 404 for a caller who does not read the firms; any other failure is `core` being down. */
  list: () => ask<FirmLine[]>('firms'),
  one: (id: string) => ask<StaffFirm>(`firms/${seg(id)}`),
  /** BO-51's tabs (D3 v176): the firm's members, holders and issued orders. */
  advisers: (id: string) => ask<FirmAdviser[]>(`firms/${seg(id)}/advisers`),
  clients: (id: string) => ask<FirmClients>(`firms/${seg(id)}/clients`),
  issued: (id: string) => ask<FirmIssued[]>(`firms/${seg(id)}/issued`),
  /** BO-51 « Rémunération » (D3 v145): statements, attestation, billing account. */
  remuneration: (id: string) => ask<FirmRemuneration>(`firms/${seg(id)}/remuneration`),
  /** BO-51 « Historique » (D3 v201): the firm's lines, one page, as the filters keep them. */
  history: (id: string, query: Record<string, string>) =>
    ask<HistoryPage>(`firms/${seg(id)}/history`, { query }),
  /** BO-51 « Exporter »: every line of the firm, whatever the tab shows, with the register's hashes (an entry of the register). */
  historyExport: async (id: string, query: Record<string, string>) =>
    callCore(`backoffice/firms/${seg(id)}/history/export`, { ...(await caller()), query }),
  /** « Ouvrir l'attestation 2025 »: a year's version in force, as the firm signed it. */
  attestationPdf: async (id: string, year: string, query: Record<string, string>) =>
    callCore(`backoffice/firms/${seg(id)}/attestations/${seg(year)}/pdf`, {
      ...(await caller()),
      query,
    }),
  /** « Nouvelle version de la convention » (D3 v176): the version it would save, and its classes. */
  nextVersion: (id: string) => ask<AgreementDraft>(`firms/${seg(id)}/agreements`),
  /** « PDF signé »: a version of the agreement, as the firm downloads it. */
  pdf: async (id: string, termsId: string, query: Record<string, string>) =>
    callCore(`backoffice/firms/${seg(id)}/agreements/${seg(termsId)}/pdf`, {
      ...(await caller()),
      query,
    }),
}

/** BO-85 « Attributions »: the page's lists, and one holding's history (middle office). */
export const attributions = {
  view: () => ask<AttributionsView>('attributions'),
  history: (holderId: string, shareClassId: string) =>
    ask<AttributionHistory>('attributions/history', { query: { holderId, shareClassId } }),
}

/** A value of a register's row: a name or a form, a seat, officers, a capital in cents, owners. */
export type RegisterValue =
  | string
  | number
  | { city: string; country: string }
  | { personId: string; name: string; role?: string; civility?: string | null }[]
  | null

export type RegisterElement =
  | 'legal_name'
  | 'legal_form'
  | 'seat'
  | 'officers'
  | 'share_capital'
  | 'beneficial_owners'

export type RegisterGap = {
  id: string
  element: RegisterElement | 'company'
  outcome: 'corrected' | 'explained' | 'reported_to_registry' | null
  reason: string | null
  closedAt: string | null
  closedBy: string | null
  closedByName: string | null
  requestId: string | null
  requestStatus: string | null
  requestCreatedAt: string | null
}

export type FileRegisters = {
  /** Null before the sending (D3 v187 state 2): the declaration alone, the registers not asked. */
  consultedAt: string | null
  /** Before the sending (state 2): who prepares the file, by name. */
  preparedBy?: string[]
  registrationNumber: string | null
  /** Null before the sending. */
  found: boolean | null
  rows: {
    element: RegisterElement
    declared: RegisterValue
    registered: RegisterValue
    /** Null before the sending: « Pas encore ». */
    result: 'same' | 'gap' | null
  }[]
  gaps: RegisterGap[]
  open: number
}

/** The register's lines an INV-62 report may name. */
export type ReportLine =
  | 'legal_name'
  | 'legal_form'
  | 'siren'
  | 'registered_on'
  | 'registered_office'
  | 'activity'
  | 'share_capital'
  | 'officers'
  | 'other'

/** A report of an error of the register from INV-62, and what compliance did with it (D3 v219). */
export type RegistryReport = {
  id: string
  lines: ReportLine[]
  /**
   * A report on a person's card (#1095, D3 v221 `BO-42-signalement-personne-etats`): the person,
   * the information the team chose, and the field it named.
   */
  person?: { id: string; name: string | null; info: PersonInfo; field: PersonField | null } | null
  /**
   * A report on a link of the graph (INV-63, D3 v232 2): the link, what is inexact, and the page of
   * the piece joined. Block 1's, never block 3's.
   */
  link?: { id: string; inexact: LinkInexact[]; page: number | null } | null
  /** Its closing (D3 v232 2 bis, 2 quater): corrected, before and after, or removed. */
  linkOutcome?: {
    linkId: string
    removed: boolean
    before: { from: string | null; type: string | null; percentBp: number | null }
    after: { from: string | null; type: string | null; percentBp: number | null } | null
    documentId: string | null
    /** A link the team declared, decided by the same gesture (D3 v238): accepted or refused. */
    declared?: boolean
    refused?: boolean
  } | null
  /** Beside an open report on a person's card: the card as it reads now (« Sur la fiche »). */
  card?: ReportCard
  /** Once corrected: the kind of the person's identity document it was corrected on, if it is
   * hers, and the day that piece was accepted (« sur sa carte d'identité acceptée le … »). */
  keptPiece?: { type: string | null; acceptedAt: string | null }
  /** « Accepter tel quel » (D3 v238): a declared link kept, its declaration accepted. */
  accepted?: boolean
  text: string
  document: { id: string; title: string } | null
  by: { id: string | null; name: string | null; role: string | null }
  at: string
  state: 'open' | 'corrected' | 'retained'
  request: {
    id: string
    status: string
    subject: string
    at: string
    by: { id: string; name: string | null }
    /** A person's request: whether a piece of hers was given since (« En attente » goes). */
    given?: boolean
  } | null
  /** The capital in cents, any other line in words. */
  corrections: {
    line: ReportLine
    value: string | number
    documentId: string
    documentTitle: string | null
  }[]
  /** « Corriger à la main » on a person's card: the field, the value retained, on which piece. */
  personCorrection?: {
    field: PersonField
    documentId: string
    documentTitle: string | null
    value: string | null
    before: string | null
  } | null
  answer: string | null
  /** « Laisser non renseigné » closed it: the card held nothing (D3 v225 4 and 5). */
  leftEmpty?: boolean
  closed: { by: string | null; name: string | null; at: string } | null
}

/** What a report on a link names (D1 (suite) v50 11 c « Qu'est-ce qui est inexact ? »). */
export type LinkInexact = 'who' | 'nature' | 'percent' | 'missing'

/** What a report on a person's card names (INV-64 « Quelle information ? »). */
export type PersonInfo = 'identity' | 'document' | 'function' | 'other'
/** The card's fields a correction may set (D3 v221 state 3). */
export type PersonField =
  | 'last_name'
  | 'first_names'
  | 'birth_date'
  | 'birth_place'
  | 'birth_country'
  | 'nationality'
  | 'id_number'
  | 'id_expires_on'
  | 'entity_function'
/** Where a value of the card comes from, which names the third gesture (D3 v221 state 5). */
export type CardSource = 'document' | 'register' | 'team'
export type ReportCard = {
  fields: { field: PersonField; value: string | null; source: CardSource | null }[]
  /** The identity document written on the card, and when it was accepted. */
  piece: { type: string; acceptedAt: string | null } | null
  /** Where the card's identity was read (« Fiche lue au registre des sociétés »). */
  identity?: CardSource | null
  /** « Sur quelle pièce »: the card's piece, then the file's accepted ones of no other person. */
  pieces: { id: string; title: string; acceptedAt: string | null }[]
}

export type MifidClass = 'per_se_professional' | 'elective_professional' | 'retail'

/** BO-42 « 5. Catégorie d'investisseur » (D3 v174, v186; #889). */
export type FileCategory = {
  requested: MifidClass
  proposed: MifidClass
  proposedBasis: { regulated: boolean; listed: boolean }
  /** The file is in review: block 5 is decided now, and counts its open items. */
  decidable: boolean
  documents: { id: string; kind: string; status: string; documentId: string | null }[]
  regulatedStatus: {
    value: string
    decision: 'to_confirm' | 'confirmed' | 'not_retained'
    /** An insurer's or a bank's status as the seed gives it: read only, counted as confirmed. */
    fixed: boolean
    reason: string | null
    decidedBy: string | null
    decidedAt: string | null
    /** The documents the decision rests on (v186 « Historique »). */
    documentIds: string[]
  } | null
  retained: {
    value: MifidClass
    by: string | null
    at: string | null
    /** What the class did to the team's request on option (#1133); null without one. */
    request?: 'refused' | 'accepted' | null
    /** The refusal's reason, optional. */
    reason?: string | null
  } | null
  /** What the team sent on INV-62 (D3 v219 `BO-42-categorie-etats`); absent from an older `core`. */
  team?: CategoryTeam | null
}

/** The size thresholds of MiFID II annex II, I.2, as INV-62 asks them. */
export type SizeKey = 'balanceSheet' | 'turnover' | 'equity'

/** `core`'s `CategoryTeam`: the team's answers to block 5, once sent. */
export type CategoryTeam = {
  sentBy: string | null
  sentAt: string
  regulated: 'yes' | 'no' | null
  regulator: string | null
  authorisation: string | null
  listed: 'yes' | 'no' | null
  market: string | null
  ticker: string | null
  sizes: Record<SizeKey, 'below' | 'above' | null>
  reached: number
  kind: string | null
  proposal: {
    category: 'per_se_professional' | 'retail' | 'to_check'
    basis: 'regulated' | 'size' | 'none'
  } | null
  request: { text: string; documents: { id: string; title: string }[] } | null
}

/** INV-68's read as BO-22 shows it (`core`'s `SignatoriesView`, the parts it draws). */
export type Signatories = {
  rule: { needed: number; done: number }
  signers: {
    name: string
    role: string | null
    civility: string | null
    state: 'signed' | 'to_sign' | 'not_open' | 'not_needed'
    signedAt: string | null
    onPaper: boolean
    /** What the signer read to its end before signing (to the back office, #721 point 29). */
    readings?: { category: string; publishedAt: string | null; readAt: string }[]
  }[]
  paper: { signedAt: string; signedOn: string; depositedAt: string } | null
  acceptance: { since: string; confirmedAt: string | null } | null
}

/** BO-42's head and its counts (#889): computed by `core`, never stored. */
export type FileReview = {
  clientGroup: { id: string; name: string } | null
  preparedBy: { name: string; since: string }[]
  category: FileCategory | null
  open: { registers: number; category: number; ownership: number; powers?: number }
  /** Block 4's rule and powers, for the sentence before the decision (D3 v216 state 8). */
  signature?: SignatureSummary | null
}
