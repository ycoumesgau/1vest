import type { Locale } from '@1vest/i18n'
import type { GlossaryEntry } from '@1vest/portal/lexicon'
import { type CallOptions, callCore, caller } from '@1vest/portal/server'
import { cache } from 'react'
import type { Assemblies, Consultation } from './assemblies'

/**
 * The investor portal's reads and writes of `core` (issue #137), from its server, with the
 * caller's session (`packages/portal`, issue #135). Only the fields the screens show are typed;
 * `core` answers more. The domain API decides who reads what (`docs/adr/2026-11-26-domain-api.md`
 * and `2026-11-29-screen-reads.md`): a read `core` refuses is a 404 here, never a guess.
 */

export type Answer<T> = { status: number; body: T }

/**
 * A path of `core` built here: letters, digits, `-`, `_` and `/` only. An id comes from the
 * address, and `..`, `%2e`, `?` or `#` in it would send the call to another path of `core`.
 */
const SAFE = /^[A-Za-z0-9_\-/]+$/

/** One id of a path: no `/` either, so a `%2F` decoded by the router cannot add a segment. */
export const ID = /^[A-Za-z0-9_-]+$/

/**
 * A path of `core` from ids (`at\`subscriptions/${id}/kid\``): an id that is not one segment
 * makes the whole path unsafe, so the call answers 404 without reaching `core`.
 */
export function at(parts: TemplateStringsArray, ...ids: string[]): string {
  return parts.reduce((path, part, i) => {
    const id = ids[i - 1]
    return path + (i > 0 ? (ID.test(id ?? '') ? id : '!') : '') + part
  }, '')
}

async function call<T>(path: string, options: Omit<CallOptions, 'token' | 'ip'> = {}) {
  if (!SAFE.test(path)) return { status: 404, body: {} as T } satisfies Answer<T>
  const response = await callCore(`investor/${path}`, { ...(await caller()), ...options })
  const text = await response.text()
  let body: unknown = {}
  try {
    body = text ? JSON.parse(text) : {}
  } catch {
    body = {}
  }
  return { status: response.status, body: body as T } satisfies Answer<T>
}

/**
 * A read: its body, or null when `core` refuses it (a 4xx: not there, or not the session's). A
 * failure of `core` (5xx) is thrown, so the page says it could not load instead of showing an
 * empty state that would be false (`error.tsx`).
 */
async function read<T>(path: string, query?: Record<string, string>): Promise<T | null> {
  const answer = await call<T>(path, { query })
  if (answer.status >= 500) throw new Error(`core answered ${answer.status} to a read`)
  return answer.status === 200 ? answer.body : null
}

/** A read whose failure the screen states itself (a file in storage): null on any refusal. */
async function soft<T>(path: string): Promise<T | null> {
  const answer = await call<T>(path)
  return answer.status === 200 ? answer.body : null
}

export type Money = number

export type Payment = {
  id: string
  status: 'expected' | 'received' | 'matched' | 'to_check' | 'returned' | 'refunded' | 'cancelled'
  method: 'transfer' | 'direct_debit'
  direction?: 'incoming' | 'outgoing'
  reference: string
  expectedAmount: Money
  receivedAmount: Money | null
  currency: string
  dedicatedIban: string | null
  /** The fictitious BIC of the account credited (next `core` PR): absent until then. */
  bic?: string | null
  payerName?: string | null
  /** A copy of the mandate a debit is made under, kept once it is no longer in force. */
  mandate: { reference: string; signedAt: string; creditorId: string } | null
  plannedOn: string | null
  clearsOn: string | null
  receivedAt: string | null
  matchedAt: string | null
  createdAt?: string
  returnReason?: string | null
}

export type { GlossaryEntry } from '@1vest/portal/lexicon'

/** A situation of the holder's file in which `core` does not offer the order online (#210). */
export type HolderCase = 'us_person' | 'outside_eea'

export type Subscription = {
  id: string
  reference: string
  /**
   * What holds the order with 1vest's team (PRD 10, section 5): `core` refuses its amount, its
   * declarations and its signature (409 `holder_case`); empty, or left out, when nothing does.
   */
  blockedBy?: HolderCase[]
  holderId: string | null
  fundId: string
  shareClassId: string | null
  channel: 'direct' | 'advised' | 'institutional'
  amount: Money | null
  currency: string
  entryFeeBp: number | null
  holdingForm: string
  kidOpenedVersion: string | null
  kidOpenedAt: string | null
  status: string
  ownerRole: string
  initiatorUserId: string
  adviserUserId: string | null
  declarationsAccepted: { key: string; acceptedAt: string; version?: string }[] | null
  answers: Record<string, unknown>
  signedAt: string | null
  withdrawalEndsAt: string | null
  rejectionReasonShared: string | null
  statusChangedAt: string
  createdAt: string
  updatedAt: string
  statusKey: string | null
  actions: string[]
  payment: Payment | null
  /**
   * The order's next dealing (next `core` PR): the deadline for its funds, the dealing date, and
   * the fund's rule (« chaque jeudi à 12 h, heure de Paris »). Absent until then.
   */
  dealing?: {
    cutOff: string
    dealingDate: string
    rule: { weekday: number; time: string; timeZone: string } | null
  } | null
  /**
   * INV-52, rule 7: the concentration alert of a retail order (`core`, #206): the threshold in
   * percent, the band declared and its top in cents (`base`), when it was declared, whether the
   * amount passes it, and the holder's acceptance for this amount. The band, its top and its date
   * reach only whoever reads the holder's file. None for an LP team's order.
   */
  concentration?: {
    threshold: number
    band: string | null
    base: number | null
    declaredAt: string | null
    over: boolean
    accepted: { at: string; amount: number } | null
  } | null
  /** Named on the lists once `core`'s reads PR merges (#139); the catalogue names them before. */
  fund?: { id: string; name: string } | null
  shareClass?: { id: string; code: string } | null
  adviser?: { id: string; name: string } | null
  firm?: { id: string; name: string } | null
  /**
   * An advised order's (#148, D1 suite v36): the yearly share of the management fee its firm
   * receives on the class, in basis points of the units' value, as the firm's agreement sets it
   * on the signing day; `bp` null when it sets none. Absent for any other channel.
   */
  firmShare?: { bp: number | null } | null
  /**
   * An institutional order's origin (#910, `core` #959): started by a member of the client's team,
   * named, or proposed by 1vest; null for any other channel.
   */
  startedBy?: { by: 'client'; userId: string; name: string; at: string } | { by: 'onevest' } | null
  paymentMethod: {
    method: 'transfer' | 'direct_debit'
    directDebitOffered: boolean
    threshold: Money
    mandate: {
      reference: string
      signedAt: string
      creditorId: string
      accountHolder: string
      ibanLast4: string
    } | null
    mandateToSign: boolean
    /** Why the debit waits on the account, as `payByDebit` refuses it (#897): in review since its
     * task opened, reviewed with the file's update, or none; null otherwise. */
    debitWaits:
      | { reason: 'account_in_review'; since: string }
      | { reason: 'account_with_update' }
      | { reason: 'no_bank_account' }
      | null
  }
  funds: {
    asked: Money
    matched: Money
    toCheck: Money
    clearing: Money
    refunded: Money
    remainder: Money
    surplus: Money
  } | null
}

export type TimelineLine = {
  id: string
  action: string
  actorUserId: string | null
  actorName: string | null
  /** Which side the author acts from (#235): the investor, an adviser's firm, the staff. */
  actorSide?: 'investor' | 'partner' | 'staff' | null
  onBehalfOfHolderId: string | null
  source: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  reason: string | null
  occurredAt: string
}

export type Holder = {
  id: string
  type: 'person' | 'legal_entity'
  adviserFirmId: string | null
  referentAdviserId: string | null
  person: {
    civility: string
    firstNames: string
    lastName: string
    /** The account's e-mail and mobile, to the holder only (`core`, lot 2: absent until then). */
    email?: string | null
    phone?: string | null
  } | null
  file: { id: string; status: string } | null
  /** An entity's name, when the holder is one (INV-21 `PositionLecteur`, #897). */
  organisation?: { legalName: string } | null
  /**
   * Her contact request still open (« Demander à être contactée »), to the holder only (`core`,
   * lot 2: absent until it merges).
   */
  contactRequest?: { requestedAt: string; channel: 'email' | 'phone' } | null
  /** The referent adviser and the firm (`core`'s reads PR, #139): absent until it merges. */
  /** `phone`: the number the adviser shows their clients (PAR-80), else null. */
  referent?: { id: string; name: string; email?: string; phone?: string | null } | null
  /** `city` is the firm's (« Conseiller en gestion de patrimoine, Lyon »). */
  adviserFirm?: {
    id: string
    name: string
    city?: string | null
    /** PAR-61: the firm's colour on the band of « Votre conseiller », already readable. */
    color?: string | null
  } | null
  /** Her switch « Montrer à mon cabinet mes souscriptions faites seule » (#253). */
  directOrdersShown?: boolean
  /** The day she accepted her firm's invitation (`core`, lot 3: absent until it merges). */
  adviserSince?: string | null
  /**
   * An entity followed by a firm writes to its adviser (#1307, D1 suite v69): its messages are
   * filed with it. Read for an entity only.
   */
  writesToAdviser?: boolean
  /**
   * The companies she represents that her own adviser follows (D1 suite v69 3 a): « Au nom de » in
   * her own form. Read for her own holder only.
   */
  writesFor?: { holderId: string; name: string; legalForm: string | null }[]
}

/** A message she sent her adviser (#1258), as `core` lists it; never whether it was read. */
export type AdviserMessage = {
  id: string
  reference: string
  createdAt: string
  subject: string
  message: string
  attachment: { name: string; mimeType: string; sizeBytes: number } | null
  firm: { id: string; name: string }
  /** Its recipients' names (the referent, else the firm's managers); absent before `core` sends them. */
  to?: string[]
  subscription: { id: string; fund: string | null; shareClass: string | null } | null
  mine: boolean
  /** The entity it was written for (D1 suite v69): its messages are filed with it. */
  for?: { holderId: string; name: string } | null
  /** Who wrote it, named for a team's message (state 2). */
  author?: string | null
}

/** An invitation a firm sent on her request, open or ended (#253; D1 `InvitationCabinetEtats`). */
export type FirmInvitation = {
  id: string
  status: 'pending' | 'accepted' | 'declined' | 'expired' | 'revoked'
  firm: { name: string | null; city: string | null }
  adviser: {
    name: string | null
    gender: 'female' | 'male' | null
    email: string | null
    phone: string | null
  }
  message: string | null
  sentAt: string
  expiresAt: string
  /** When she accepted or declined it, or when the adviser withdrew it. */
  answeredAt: string | null
}

/** Her requests « Être mis en relation » (#245, #253), newest first. */
export type AdviserRequest = {
  id: string
  status: 'requested' | 'proposed' | 'invited' | 'accepted' | 'declined' | 'closed'
  fund: { id: string; name: string; shortName: string | null } | null
  requestedAt: string | null
  to: string
  /** The latest invitation a firm sent on it (`core`, #577): absent before it merges. */
  lastInvitation?: FirmInvitation | null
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
  createdAt: string
  /** A bank account in checking: the IBAN it replaces (`core`'s PR H). */
  replacesIban?: string | null
  /** An account the back office entered on her approved file: confirmed by her code only. */
  awaitsCode?: boolean
}

export type Requirement = {
  id: string
  investorFileId: string | null
  subscriptionId: string | null
  /** « proof_of_address », « identity_document »… (investor PRD 10.2). */
  kind: string
  addresseeRole: string | null
  status: 'requested' | 'received' | 'in_review' | 'accepted' | 'rejected' | 'waived' | string
  rejectionReason: string | null
  expiresOn: string | null
  documentId: string | null
  createdAt: string
  updatedAt: string
}

export type Request = {
  id: string
  subscriptionId: string | null
  requirementId: string | null
  investorFileId: string | null
  templateKey: string | null
  subject: string
  addresseeUserId: string | null
  addresseeRole: string
  dueOn: string | null
  status: 'open' | 'answered' | 'closed' | 'cancelled'
  answeredAt: string | null
  /** She said she sent the piece by e-mail (#968); reset by « Pièce introuvable » (#972). */
  sentByEmailAt?: string | null
  /** The middle office found no such e-mail (#972): the holder reads the fixed sentence. */
  emailNotFoundAt?: string | null
  createdAt: string
  messages?: {
    id: string
    authorUserId: string | null
    authorName: string | null
    body: string
    documentIds: string[]
    createdAt: string
  }[]
}

/** A request and its thread of messages (`GET requests/{id}`). */
export type RequestDetail = Request & {
  messages: {
    id: string
    authorUserId: string | null
    authorName: string | null
    onBehalfOfHolderId: string | null
    body: string
    documentIds: string[] | null
    createdAt: string
  }[]
}

/** INV-106: the update a file is in, as `core` reads it from its lines. */
export type FileUpdate = {
  since: string
  change: {
    /** Another country (its self-certification asked), or another address in the same one. */
    kind: 'country' | 'address'
    residenceCountry: string
    previousCountry: string | null
    declaredOn: string
  } | null
  answerBy: string | null
  /** When the holder sent the update with a code; it is then in review (MiseAJourEnvoyee). */
  sentAt: string | null
  /** The block she opened it to change from INV-101 (`open_update`, #920 lot 5), else null. */
  edit?: string | null
  /**
   * Her own read only (#974): whether « Annuler la modification » would be taken (`cancel_update`:
   * opened to edit, nothing declared, the review date not come, the account unchanged).
   */
  cancellable?: boolean
  /**
   * Her own read only (#1003): why it no longer cancels, said in place of « Rien à changer
   * finalement ? »: a residence declared, another account saved (its mandates ended, or none).
   */
  kept?: 'residence' | 'account' | 'account_mandates' | null
  /**
   * Her own read only (#974): each part saved since the update opened, oldest first; the fields
   * that differ from the version it replaced, and that version's date and author.
   */
  changes?: FileChange[]
}

/** A part of her file saved during an open update (#974, `core`'s `changesOf`). */
export type FileChange = {
  kind: string
  savedAt: string
  /** Who saved it (`entry_source`): `holder` for hers. */
  source: string
  fields: string[]
  was: { createdAt: string; source: string } | null
}

export type InvestorFile = {
  id: string
  status: string
  approvedAt: string | null
  nextReviewAt: string | null
  /** Since when 1vest reviews it, while sent or in review (`core`, #897), else null. */
  submittedAt?: string | null
  /** The day 1vest refused it, on a file not approved (`core`, #938), else null. */
  rejectedAt?: string | null
  blocks: Block[]
  requirements: Requirement[]
  requests: Request[]
  /**
   * INV-101 « Prochaine mise à jour » (`core`'s PR H; absent until it merges): the nearest of the
   * next review and the end of a current block's validity, and why (`identity`: the piece).
   */
  nextUpdate?: { dueOn: string; reason: string } | null
  /**
   * INV-106 (S-E; ADR file-update): the update the file is in (`update_due`, `restricted`), else
   * null: when it opened, the change declared in it, and the day the answer is expected.
   */
  update?: FileUpdate | null
  /** INV-101: a debit planned on the current account, which a change of account suspends. */
  plannedDebit?: { amount: number; date: string; fundName: string; subscriptionId: string } | null
  /**
   * INV-101 « Adéquation de vos investissements »: the latest one still valid, a blocking result
   * aside (`core`'s PR H).
   */
  suitability?: {
    type: 'adviser_attestation' | 'appropriateness'
    doneAt: string
    validUntil: string | null
    by: { name: string | null; firm: string | null } | null
    subscription: { id: string; fundName: string } | null
    /** Her own test (D1 v225 `DossierDirect`): the latest attempt that holds, by kind of fund. */
    profiles?:
      | {
          liquidityProfile: 'evergreen' | 'closed_ended'
          result: 'appropriate' | 'warning'
          doneAt: string
          validUntil: string
        }[]
      | null
    /** The kinds of fund with no test that holds yet. */
    untested?: ('evergreen' | 'closed_ended')[] | null
  } | null
  /**
   * #1110 (D1 (suite) v37 `DurabiliteSuite`, B1): her ELTIF assessment that holds and her
   * sustainability preferences, as answered or as she changed them since; none without one.
   */
  eltif?: EltifAssessment | null
}

/** What she wants, criterion by criterion (#35): null for « Aucune préférence ». */
export type SustainabilityPreferences = { taxonomy?: number; sfdr?: number; pai?: string[] }

export type EltifAssessment = {
  doneAt: string
  validUntil: string | null
  result: 'appropriate' | 'warning'
  fundName: string | null
  preferences: SustainabilityPreferences | null
  answeredAt: string
  changedAt: string | null
}

/**
 * The test of a direct order (INV-46, INV-47), as asked of `core` (lot 2): the regime and the
 * liquidity profile, the questions to ask this time (the answers kept from a valid test are not
 * asked again), the attempts left, whether the holder is blocked for the profile, and the order's
 * latest attempt with the knowledge questions it missed (the key never reaches the portal).
 */
export type TestState = {
  regime: 'appropriateness' | 'eltif_suitability'
  profile: 'closed_ended' | 'evergreen'
  ask: string[]
  attemptsLeft: number
  blocked: boolean
  /** An ELTIF the house refused her, closed while her test is valid (`core`, lot 2). */
  houseRefusal?: boolean
  /** The answers given so far, kept as each is chosen (`core`, lot 2), with their time. */
  draft?: { answers: Record<string, string | string[]>; savedAt: string } | null
  latest: {
    attempt: number
    result: 'appropriate' | 'warning' | 'blocked'
    score: number
    reasons: string[]
    missed: string[]
    answers: Record<string, string | string[]>
    doneAt: string
    validUntil: string | null
    warningAcknowledgedAt: string | null
    reportDocumentId: string | null
    /**
     * #35: an ELTIF's sustainability, null for a test without the question: her preferences
     * (null for « Non »), the criteria the fund does not meet, what it publishes, and when she
     * adapted her preferences for this order.
     */
    sustainability?: {
      preferences: { taxonomy?: number; sfdr?: number; pai?: string[] } | null
      gaps: ('taxonomy' | 'sfdr' | 'pai')[]
      commitments: {
        taxonomy: number | null
        sfdr: number | null
        pai: boolean | null
        publishedOn: string | null
      }
      adaptedAt: string | null
    } | null
  } | null
}

/** The lists of a person's file as BO-94 holds them (`core`'s `file-choices`). */
export type FileChoices = {
  bands: { income: string[]; netWealth: string[]; financialAssets: string[]; debtService: string[] }
  sectors: string[]
  proofTypes: string[]
  proofMaxMonths: number
}

export type Nav = { value: string; date: string }

/** A text `core` keeps in both languages. */
export type LocalText = { fr: string; en: string }

export type ShareClass = {
  id: string
  code: string
  isin: string | null
  currency: string
  minimumAmount: Money | null
  /** A minimum published in units (#616); null when it is an amount. */
  minimumUnits?: number | null
  /** What the minimum applies to (#616): `cumulated` is all subscribed in the fund. */
  minimumBasis?: 'initial' | 'cumulated' | null
  /** The most subscribed on the minimum's basis (#654); null, none. */
  maximumAmount?: Money | null
  entryFeeCapBp: number | null
  entryFeeDirectBp: number | null
  ongoingCostsBp: number | null
  unitDecimals: number
  nav?: Nav | null
  navHistory?: Nav[]
  /** The class's fees as published (#238): kind, rate, its base, a hurdle, yearly or once. */
  fees?: {
    kind: string
    rateBp: number
    basis: string
    hurdleBp?: number | null
    perYear?: boolean
    example?: boolean
    documentId?: string | null
  }[]
  /** The document the fees are read from (#238): its edition dates the caption. */
  feeDocumentId?: string | null
}

export type FundDocument = {
  id: string
  category: string
  title: string
  mimeType: string
  sizeBytes: number | null
  publishedAt: string | null
  shareClassId?: string | null
  subscriptionId?: string | null
  /** A holder's document filed without a subscription: a redemption's notice (#841). */
  fundId?: string | null
  /** A redemption's notice: the centralisation it names (#841). */
  redemption?: { centralisation: string }
  /** A subscription's notice: the fund it names (#919). */
  subscriptionNotice?: { fund: string }
  source?: string | null
  /** The end of the period a report covers (« Exercice clos le 30/06/2026 »). */
  periodEnd?: string | null
  /** Which side filed a holder's piece (#257): never a name; null when no account filed it. */
  uploadedBySide?: 'investor' | 'partner' | 'staff' | null
  /** A holder's notice: the fund event it notifies (#660), for its call's tranche and amount. */
  fundEventId?: string | null
}

export type Fund = {
  id: string
  code: string
  name: string
  shortName: string
  legalForm: string
  status: string
  fundType: string
  strategy: string | null
  isEltif: boolean
  /** The day the regulator approved it as an ELTIF, as its rules print it; null when unread. */
  eltifSince: string | null
  riskIndicator: number | null
  lockUp: string | null
  horizonYears: number | null
  withdrawalPeriodDays: number | null
  dealingCalendar:
    | (Record<string, unknown> & {
        /** The fixed day orders are taken into account, where the fund's documents set one. */
        rule?: { weekday: number; time: string; timeZone: string }
        /** The last day of a subscription period (« Souscription jusqu'au 30/04/2027 »). */
        subscriptionEnd?: string | null
      })
    | null
  openForSubscription: boolean
  simulated: boolean
  /**
   * From the fund data's own work (#238, INV-30, INV-31), absent until it merges: the asset
   * class, the fund's texts by language, the lock-up apart from the recommended period
   * (`horizonYears`), a fund subscribed only through an adviser, how often it is valued, and the
   * fields whose value is an example.
   */
  assetClass?: 'private_equity' | 'venture' | 'growth' | 'private_debt' | 'secondaries' | null
  /** The catalogue's order (D1 `Catalogue`); `core` sorts by it, then by name. */
  catalogueRank?: number | null
  texts?: { card?: LocalText; lead?: LocalText; strategy?: LocalText } | null
  lockUpYears?: number | null
  adviserOnly?: boolean
  valuationFrequency?: 'weekly' | 'monthly' | 'quarterly' | 'half_yearly' | null
  examples?: string[]
  /** The fund's published presentation video, on Vimeo (#248); null when its page plays none. */
  video?: { provider: 'vimeo'; id: string; url: string; embedUrl: string } | null
  /** « Rachat chaque mois », the cap of a window in basis points, from when (#238). */
  liquidity?: { redemption: string | null; capBp?: number | null; from?: string | null } | null
  /** The fund's next dealing for the class open to the session (#238). */
  dealing?: Subscription['dealing']
  /** Example companies of the latest report, with its date and document (#238, INV-31 R6). */
  holdings?: {
    asOf: string
    documentId: string | null
    items: {
      name: string
      sector: string | LocalText
      country: string | LocalText
      activity: string | LocalText
    }[]
  } | null
  /** The split by sector as published, with the report's date (#238). */
  sectors?: {
    asOf: string
    documentId: string | null
    page?: number | null
    basis?: string | null
    items: { label: LocalText; weightBp: number }[]
  } | null
  /** The fund's SFDR article (6, 8 or 9), as its documents publish it. */
  sfdrArticle?: number | null
  shareClasses: ShareClass[]
  reservedClasses: number
  /** The codes of the classes reserved to others (« Les parts C, D, E et L… »), when `core` gives them. */
  reservedClassCodes?: string[]
  managementCompany?: { id: string; legalName: string } | null
  documents?: FundDocument[]
  /** What her own holder subscribed in the fund, issued or signed (#1272); null without one. */
  subscribedInFund?: Money | null
}

export type Operation = {
  id: string
  type: string
  unitsScaled: number
  amount: Money
  currency: string
  navValue: string | null
  valueDate: string
  subscriptionId: string | null
  /** An executed redemption whose payment has not left yet: not in « Distribué » (4.4). */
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
  fund: { id: string; name: string; shortName: string; status: string; fundType: string }
  shareClass: { id: string; code: string; isin: string | null; unitDecimals: number }
  unitsScaled: number
  currency: string
  nav: Nav | null
  /** The date of the NAV that values the units. */
  figuresAt: string | null
  /** Distributions paid after that date, taken off the units' value (foundations 4.4). */
  distributedSinceNav: number
  /** The day the value is at: the NAV's, or a later flow's. */
  valueOn: string | null
  firstInvestedOn: string | null
  navHistory: Nav[]
  operations: Operation[]
}

/**
 * A line of INV-23 « Opérations » (`GET holders/{id}/operations`, ADR
 * `2026-11-30-operations-and-bank-account.md`): a movement of the register, or an order still open. `status` is the
 * order's while it is open (its units, unit value null until issued), null once done; a
 * distribution the reports give as a cumulated amount per unit carries `cumulative`.
 */
export type OperationLine = {
  id: string
  date: string
  type: 'subscription' | 'distribution' | 'redemption'
  fund: { id: string; name: string }
  positionId: string | null
  entity: { id: string; name: string } | null
  subscriptionId: string | null
  requestId: string | null
  status: string | null
  unitsScaled: number | null
  /** A distribution: the units held on its date (the « Parts » column); null otherwise. */
  heldScaled: number | null
  unitDecimals: number
  navValue: string | null
  amount: Money | null
  currency: string
  /** Euros per unit as a decimal string (`"75.000000"`), as `core` gives it (#466). */
  cumulative: { asOf: string; perUnit: string | null } | null
  /** A distribution a fund event paid: of its own day, not the reports' cumulated total. */
  dated?: boolean
  /** A date the seed set as an example (« Exemple de démonstration »), asked of `core`. */
  example: boolean
  /** The unit value of the day: a published net asset value, or the class's nominal. */
  navKind: 'nav' | 'nominal' | null
}

export type OperationsPage = {
  items: OperationLine[]
  filters: {
    funds: { id: string; name: string }[]
    types: OperationLine['type'][]
    years: number[]
    entities: { id: string; name: string }[]
  }
  next: string | null
}

/** The most pages of 100 lines INV-23 reads at once. */
export const OPERATIONS_PAGES = 20

/** INV-23's filters as `core` reads them; an empty one is not sent. */
export type OperationsQuery = { fund?: string; type?: string; year?: string }

const queryOf = (q: OperationsQuery) =>
  Object.fromEntries(Object.entries(q).filter(([, v]) => typeof v === 'string' && v !== ''))

export type Positions = {
  holderId: string
  positions: Position[]
  totals: Figures & {
    currency: string
    positions: number
    funds: number
    /** The portfolio's value and paid-in amount at each quarter end and the latest (`core`). */
    history?: { date: string; value: Money; paidIn: Money }[]
  }
}

/**
 * A document to read before signing (#68), in the order of reading, as `core` serves it: the
 * key information document, the rules, the form. The form is not stored before the signature
 * (`documentId` null): it opens from `subscriptions/{id}/form`, its version the order's print.
 */
export type Reading = {
  category: 'kid' | 'regulation' | 'subscription_form' | string
  documentId: string | null
  title: string
  version: string
  pages: number
  /** The furthest page reached, null if never opened. */
  page: number | null
  /** Null until read to its end; a new version makes it null again. */
  readAt: string | null
}

export type Notification = {
  id: string
  code: string
  category: string
  target: string | null
  params: Record<string, string>
  subjectType?: string | null
  subjectId?: string | null
  readAt: string | null
  createdAt: string
}

/**
 * INV-04's scope for a person of an LP team (`GET me/welcome`, #721 point 19): a grant on
 * the group, on entities of a group only, or an outside adviser's on one order. Not served (404)
 * to anyone else: a retail client.
 */
export type WelcomeRole = 'signatory' | 'preparer' | 'viewer'
export type Welcome =
  | { scope: 'group' }
  | {
      scope: 'entities'
      entities: { holderId: string; name: string }[]
      role: WelcomeRole
      admins: string[]
      /** The caller's highest role on each entity, by its name (D1 (suite) v22, #723 point 20.8). */
      roles: { entity: string; role: WelcomeRole }[]
    }
  | {
      scope: 'subscription'
      subscriptionId: string
      role: WelcomeRole
      group: string
      setBy: string | null
      endsOn: string | null
      fund: string
      entity: string | null
    }

export type Me = {
  user: { id: string; displayName: string; locale: 'fr' | 'en' }
  grants: { scope: 'client_group' | 'holder' | 'subscription'; targetId: string; role: string }[]
}

/**
 * The session's own holder grant: none on an entity of one of its groups that holds several, so
 * that signing for SC Montclar Patrimoine never makes Hugues Montclar's portfolio, profile and
 * calendar that entity's. A group of one entity reads as that entity (D1 v261
 * `EngagementsUneEntite`), so its member keeps it (Delphine Arnaud-Sarrazin's Ormelune).
 * `entities`: the entities of the session's groups that hold several.
 */
export function ownHolderOf(grants: Me['grants'], entities: readonly string[] = []) {
  return grants.find((g) => g.scope === 'holder' && !entities.includes(g.targetId)) ?? null
}

/**
 * The session's own holder grant (`ownHolderOf`), its groups read only when it holds both a holder
 * grant and a group grant. A read `core` refuses (4xx) counts as a group of one entity, the order
 * of the grants as before; a failure (5xx) throws.
 */
const ownHolder = cache(async () => {
  const grants = (await read<Me>('me'))?.grants ?? []
  const groups = grants.filter((g) => g.scope === 'client_group')
  if (groups.length === 0 || !grants.some((g) => g.scope === 'holder')) return ownHolderOf(grants)
  const views = await Promise.all(
    groups.map((g) =>
      read<{ entities: { holderId: string }[] }>(`client-groups/${encodeURIComponent(g.targetId)}`),
    ),
  )
  return ownHolderOf(grants, groupedEntities(views))
})

/** The entities of the groups read that hold several (`ownHolderOf`); a refused read, none. */
export function groupedEntities(views: ({ entities: { holderId: string }[] } | null)[]) {
  return views.flatMap((v) => (v && v.entities.length > 1 ? v.entities.map((e) => e.holderId) : []))
}

/** The session's holder (`ownHolderOf`). */
export const holderId = cache(async () => (await ownHolder())?.targetId ?? null)

/**
 * The session's role on its holder (`holderId`'s grant): `signatory` alone signs, cancels and
 * asks a redemption (`core` policy, GRANT_RIGHTS); a screen offers those to it only (#897).
 */
export const holderRole = cache(async () => (await ownHolder())?.role ?? null)

/**
 * How the session may start a subscription (INV-31 « Souscrire »): for its group when it is an
 * LP team member with a preparer's or signatory's role on it (the owner, 7 December 2026: the
 * institutional journey, at INV-60), for its holder when it may sign for it (retail), else not
 * at all, which the page says instead of a button that would fail (a reader, an administrator
 * alone). `core` decides again on each write.
 */
export type Starter =
  | { kind: 'institutional'; groupId: string }
  | { kind: 'retail'; holderId: string }
  | { kind: 'none' }
const STARTS = ['preparer', 'signatory']
export const starter = cache(async (holderType?: Holder['type']) =>
  starterOf((await read<Me>('me'))?.grants ?? [], holderType),
)
/**
 * `holderType`: the type of the session's holder, when it has one. A member who reads or signs
 * for one entity of a group, with no grant on the group, starts nothing: an entity's order is
 * the group's institutional one, never a retail draft.
 */
export function starterOf(grants: Me['grants'], holderType?: Holder['type']): Starter {
  if (grants.some((g) => g.scope === 'client_group')) {
    const group = grants.find((g) => g.scope === 'client_group' && STARTS.includes(g.role))
    return group ? { kind: 'institutional', groupId: group.targetId } : { kind: 'none' }
  }
  const holder = grants.find((g) => g.scope === 'holder')
  return holder && STARTS.includes(holder.role) && holderType !== 'legal_entity'
    ? { kind: 'retail', holderId: holder.targetId }
    : { kind: 'none' }
}

/**
 * The account's settings (`core`, lot 3: INV-103 « Langue », « Apparence », « Portefeuille »).
 * `demoProfile`: a profile of the selector or a seed account, whose e-mail address and other
 * devices do not change (D1 v224 `ProfilDemo`).
 */
export type Preferences = {
  locale: Locale
  appearance: 'light' | 'dark' | 'auto'
  detailedPortfolio: boolean
  demoProfile: boolean
}

/** A device signed in to the account (INV-103 « Appareils connectés »); `city` stays null. */
export type DeviceSession = {
  id: string
  kind: 'web' | 'app'
  device: 'iPhone' | 'iPad' | 'Android' | 'Mac' | 'Windows' | 'Linux' | null
  city: string | null
  current: boolean
  /** Face ID on the app's device (#310); null on the web. */
  biometrics: boolean | null
  firstSeenAt: string
  lastSeenAt: string
}

/** A demo profile sees only the device it uses (D1 v224 `SecuritePreferencesDemo`). */
export type DeviceSessions = { demoProfile: boolean; sessions: DeviceSession[] }
/** INV-103 « Supprimer mon compte » before the click (#1105): `core`'s `GET me/erase`. */
export type Erasure = {
  state: 'open' | 'demo' | 'linked'
  orders: (
    | { fate: 'cancelled'; startedAt: string }
    | { fate: 'kept'; signedAt: string }
    | { fate: 'held'; startedAt: string }
  )[]
}

export const NOTIFICATION_CATEGORIES = [
  'team_requests',
  'subscriptions',
  'documents',
  'calendar',
  'redemptions',
  'reminders',
  'security',
] as const
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number]

/** What is sent beside the bell, per category and channel; `security` is locked on. */
export type NotificationSetting = {
  category: NotificationCategory
  email: boolean
  push: boolean
  locked: boolean
}

/** The most holders `core` reads in one combined book (`GET book`): his own and nine companies. */
export const BOOK_HOLDERS = 10

export const api = {
  me: cache(() => read<Me>('me')),
  /** INV-29: the scope's consultations and assemblies, unfiltered. */
  assemblies: cache(() => read<Assemblies>('assemblies')),
  /** INV-28: one consultation, as the session's entities read it. */
  consultation: cache((id: string) => read<Consultation>(at`consultations/${id}`)),
  sessions: cache(() => read<DeviceSessions>('me/sessions')),
  erasure: cache(() => read<Erasure>('me/erase')),
  /** INV-04's scope (#721 point 19); null for a retail client. */
  welcome: cache(() => read<Welcome>('me/welcome')),
  /** The app card's BO-94 parameters (investor PRD 1.13, section 7; #603). */
  appCard: cache(() => read<{ reshowDays: number; installUrl: string | null }>('app-card')),
  /** INV-105 (D1 v281, #803 point 9): false for an account born of the sign-up, whose request reaches no one. */
  contactChannel: cache(() => read<{ forwarded: boolean }>('contact-requests/channel')),
  notificationSettings: cache(async () => {
    const page = await read<{ categories: NotificationSetting[] }>('me/notification-preferences')
    return page?.categories ?? null
  }),
  /** Null until `core`'s account routes are served (lot 3). */
  preferences: cache(() => read<Preferences>('me/preferences')),
  /**
   * The menu's counts (issue #132): what waits on her, by section and kind. Null on any failure,
   * which only leaves a count out (Portefeuille's « Opérations » tab), never the page in error.
   */
  counts: cache(async () => {
    try {
      return await soft<{ sections?: Record<string, { kinds?: Record<string, number> }> }>('counts')
    } catch {
      return null
    }
  }),
  subscriptions: cache(async (owned = false) => {
    const page = await read<{ items: Subscription[] }>(
      'subscriptions',
      owned ? { owned: 'true', limit: '100' } : { limit: '100' },
    )
    return page?.items ?? []
  }),
  subscription: cache((id: string) => read<Subscription>(at`subscriptions/${id}`)),
  timeline: cache(
    async (id: string) => (await read<TimelineLine[]>(at`subscriptions/${id}/timeline`)) ?? [],
  ),
  requests: cache(
    async (id: string) => (await read<Request[]>(at`subscriptions/${id}/requests`)) ?? [],
  ),
  request: cache((id: string) => read<RequestDetail>(at`requests/${id}`)),
  /** The items asked of an order itself (not of the file): the origin of its funds. */
  orderRequirements: cache(
    async (id: string) => (await read<Requirement[]>(at`subscriptions/${id}/requirements`)) ?? [],
  ),
  /** The documents to read before signing (#68); null while `core` does not serve them. */
  readings: cache(async (id: string) => {
    const body = await read<{ frozen?: boolean; documents: Reading[] }>(
      at`subscriptions/${id}/readings`,
    )
    return body?.documents ?? null
  }),
  payments: cache(
    async (id: string) => (await read<Payment[]>(at`subscriptions/${id}/payments`)) ?? [],
  ),
  /** Her requests « Être mis en relation » and the invitation a firm sent on each (#253). */
  adviserRequests: cache(async () => (await read<AdviserRequest[]>('adviser-requests')) ?? []),
  holder: cache((id: string) => read<Holder>(at`holders/${id}`)),
  /** D1 suite v66 2 b « Vos messages à … » (#1258): her messages to her advisers, newest first. */
  adviserMessages: cache(async (holder: string) => {
    const page = await read<{ items: AdviserMessage[] }>(at`holders/${holder}/adviser-messages`)
    return page?.items ?? null
  }),
  file: cache((holder: string) => read<InvestorFile>(at`holders/${holder}/file`)),
  /** A file by its id (`files/{id}`): a firm's company's, for its representative (#1247). */
  fileById: cache((id: string) =>
    read<{ blocks: (Block & { enteredByName?: string | null })[]; requirements: Requirement[] }>(
      at`files/${id}`,
    ),
  ),
  /** INV-46: the order's test as the holder reads it (asked of `core`, lot 2; null until then). */
  appropriateness: cache((id: string) => read<TestState>(at`subscriptions/${id}/appropriateness`)),
  fileChoices: cache(() => read<FileChoices>('file-choices')),
  /**
   * INV-42 rule 1: the addresses in France that start with what the holder typed, five at most,
   * from the provider `core` holds (BO-94 « Address providers »; asked of #210, lot 2). A POST,
   * so that what she types never sits in an address or a request log; null on any refusal.
   */
  addresses: async (q: string) => {
    const answer = await call<{
      addresses?: { label?: unknown; line?: unknown; postcode?: unknown; city?: unknown }[]
    }>('addresses', { method: 'POST', body: { q } })
    return answer.status === 200 ? answer.body : null
  },
  documents: cache(
    async (holder: string) => (await read<FundDocument[]>(at`holders/${holder}/documents`)) ?? [],
  ),
  positions: cache((holder: string) => read<Positions>(at`holders/${holder}/positions`)),
  /**
   * « Titulaire : Tout » of Portefeuille (D1 (suite) v64 4 c): his book and his companies' as one
   * (`GET book?holders=`), each position with its holder; null on a refusal.
   */
  book: cache((holders: string) =>
    read<
      Omit<Positions, 'positions' | 'holderId'> & {
        holderIds: string[]
        positions: (Position & { holderId: string })[]
      }
    >('book', { holders }),
  ),
  /** INV-23: her operations, newest first, with the values each filter can take. */
  /**
   * INV-23: every line, page after page (`core` serves 100 at most, its cursor in `next`), up to
   * `OPERATIONS_PAGES` pages; `next` stays set when more remain. A later page `core` refuses
   * fails the whole read, as the first would: a list cut short is never shown as her history.
   */
  operations: cache(async (holder: string, q: OperationsQuery) => {
    let page = await read<OperationsPage>(at`holders/${holder}/operations`, {
      ...queryOf(q),
      limit: '100',
    })
    if (!page) return null
    const items = [...page.items]
    for (let n = 1; page.next && n < OPERATIONS_PAGES; n++) {
      const more: OperationsPage | null = await read<OperationsPage>(
        at`holders/${holder}/operations`,
        { ...queryOf(q), limit: '100', cursor: page.next },
      )
      if (!more) return null
      items.push(...more.items)
      page = { ...page, next: more.next }
    }
    return { ...page, items }
  }),
  /**
   * INV-23's exports, built by `core` from the same filters: the file as it came, or null on a
   * refusal, a failure or a type that is not the one asked for.
   */
  operationsExport: async (
    holder: string,
    q: OperationsQuery,
    format: 'xlsx' | 'pdf',
    locale: Locale,
  ) => {
    if (!ID.test(holder)) return null
    const response = await callCore(`investor/holders/${holder}/operations`, {
      ...(await caller()),
      query: { ...queryOf(q), format, locale },
    })
    const type = response.headers.get('content-type') ?? ''
    if (response.status !== 200 || !type.startsWith(EXPORT_TYPES[format])) return null
    return {
      bytes: new Uint8Array(await response.arrayBuffer()),
      type,
      /** The file's name as `core` gives it (« Releve-operations-2026-11-30.pdf »). */
      name: fileName(response.headers.get('content-disposition')),
    }
  },
  /**
   * The lexicon (`GET glossary`, ADR `2026-11-30-lexicon.md`): every entry open to investors, in
   * her language. Empty when `core` refuses or fails: the screens then mark no term.
   */
  glossary: cache(async (locale: Locale): Promise<GlossaryEntry[]> => {
    const answer = await call<{ entries?: GlossaryEntry[] }>('glossary', { query: { locale } })
    return answer.status === 200 && Array.isArray(answer.body.entries) ? answer.body.entries : []
  }),
  fund: cache((id: string) => read<Fund>(at`funds/${id}`)),
  /** Every fund, the closed ones too: what names a subscription's fund and class. */
  catalogue: cache(async () => {
    const page = await read<{ items: Fund[] }>('funds', { open: 'false', limit: '100' })
    return page?.items ?? []
  }),
  notifications: cache(async () => {
    const page = await read<{ items: Notification[] }>('notifications', { limit: '50' })
    return page?.items ?? []
  }),
  /**
   * The order's bank details as a PDF, built by `core` from the IBAN of the transfer it awaits
   * (#1264, D0 v107 `RibPdf`): its bytes and the file name `core` gives, or null.
   */
  rib: async (id: string) => {
    if (!ID.test(id)) return null
    const response = await callCore(`investor/subscriptions/${id}/rib`, await caller())
    if (response.status !== 200 || !response.headers.get('content-type')?.includes('pdf'))
      return null
    const named = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')
    return { bytes: new Uint8Array(await response.arrayBuffer()), filename: named?.[1] ?? null }
  },
  /** The order's form as a PDF, before it is signed and stored (#68): its bytes, or null. */
  form: async (id: string) => {
    if (!ID.test(id)) return null
    const response = await callCore(`investor/subscriptions/${id}/form`, await caller())
    if (response.status !== 200 || !response.headers.get('content-type')?.includes('pdf'))
      return null
    return new Uint8Array(await response.arrayBuffer())
  },
  /** A download address of 300 seconds (`core` logs it). */
  download: (id: string) => soft<{ url: string }>(at`documents/${id}`),
}

/**
 * The name `core` gives a file, when the whole of it is a plain one (letters, digits, « . », « - »,
 * « _ », not starting with « . »): anything else, and the route names the file itself.
 */
const fileName = (disposition: string | null) => {
  const name = disposition?.match(/filename=("?)([A-Za-z0-9._-]{1,120})\1\s*(?:;|$)/)?.[2]
  return name && !name.startsWith('.') ? name : null
}

/** What an export must be, by the start of its media type. */
const EXPORT_TYPES = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
} as const

/** A write: `core`'s answer as it came, for the action to read its status. */
export const write = <T = Record<string, unknown>>(
  path: string,
  body: unknown,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'POST',
) => call<T>(path, { method, ...(body === undefined ? {} : { body }) })
