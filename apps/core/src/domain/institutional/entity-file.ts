import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../files/fields'
import { partyNames } from '../files/ownership'
import {
  assignRequirement,
  ENTITY_ITEM_SENT,
  ENTITY_KINDS,
  type EntityKind,
  entityItemsOf,
} from '../files/requirements'
import { askedOutside, DEMO_PROVIDER, type ScreeningProvider } from '../files/screening'
import {
  requestDueDays,
  SUBMITTABLE,
  submitLocked,
  WAIVER_REQUESTED,
  WAIVER_TASK,
} from '../files/service'
import { CHANGE_RULE, SELF_CERTIFICATION } from '../files/update'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  Refused,
  wrongStatus,
} from '../outcome'
import { clientUsers, holderPlace, staffUsers } from '../subscriptions/people'
import { actLocked } from '../subscriptions/service'
import { notify, openTask, record, type Tx, type Writer } from '../write'
import { ownershipPending } from './entity-ownership-view'
import {
  entityPersons,
  linksOwed,
  PERSON_PIECE_KIND,
  peoplePending,
  personPieces,
} from './entity-persons'
import { TEAM_OPEN } from './entity-update'
import { COMPANY_REVIEW_GATE, firmCompanySent } from './firm-company'
import { FUNDS_EVIDENCE, FUNDS_RETURNED, FUNDS_RETURNING, fundsPending } from './funds-pending'
import { identityPending, SECTION_SENT } from './identity-pending'
import { TEXT_MAX } from './limits'
import { adviserActsOn, advisersOf, ORDER_CLOSED, preparedOrders } from './outside'
import { type PersonField, type PersonInfo, registryReportsOf } from './registry-reports'
import { taxPending } from './tax-pending'
import { chainOf } from './tunnel'
import { rejectedAt, sentAt } from './vehicle'

/**
 * INV-61 « Dossier de l'entité », the hub of phase 2 of an institutional subscription (investor
 * PRD 10.1 and 10.2, D1 v269 `DossierEntite`; #721 point 28): the entity's file as five sections
 * the team fills in any order and sends to compliance one by one, each item with its addressee,
 * its due date, its thread and what the reader may do with it, so that the page offers no
 * control core then refuses (#897).
 */

/** The five sections, in the order the page lists them. */
export const SECTIONS = ['ownership', 'people', 'identity', 'tax', 'funds_and_account'] as const
export type Section = (typeof SECTIONS)[number]

/**
 * The section of each kind the rules ask (`requirements.ts`, `DEFAULT_RULES`). A kind compliance
 * asks by hand (`manual`) and unknown here is an identity item: the section of the entity itself.
 */
const SECTION_OF: Record<string, Section> = {
  ownership_chart: 'ownership',
  beneficial_owners_declaration: 'ownership',
  share_register: 'ownership',
  dismemberment_deed: 'ownership',
  voting_rights_clause: 'ownership',
  people_identity_documents: 'people',
  signatory_powers: 'people',
  manager_signatory_list: 'people',
  registration_extract: 'identity',
  articles_of_association: 'identity',
  annual_accounts: 'identity',
  proof_of_listing: 'identity',
  proof_of_authorisation: 'identity',
  fund_rules: 'identity',
  offering_document: 'identity',
  fund_and_manager_authorisation: 'identity',
  manager_aml_letter: 'identity',
  translations: 'identity',
  tax_self_certification: 'tax',
  source_of_funds_statement: 'funds_and_account',
  bank_statement_header: 'funds_and_account',
  beneficial_owners_wealth_origin_evidence: 'funds_and_account',
  funds_origin_evidence: 'funds_and_account',
}
export const sectionOf = (kind: string): Section => SECTION_OF[kind] ?? 'identity'

/**
 * An item's status as the page prints it: `expired` is asked again (`requested`), `rejected`
 * is `refused`.
 */
export type ItemStatus =
  | 'requested'
  | 'received'
  | 'in_review'
  | 'accepted'
  | 'refused'
  | 'waived'
  | 'waiver_requested'

const STATUS_OF: Record<(typeof t.requirementStatus.enumValues)[number], ItemStatus> = {
  requested: 'requested',
  expired: 'requested',
  received: 'received',
  in_review: 'in_review',
  accepted: 'accepted',
  rejected: 'refused',
  waived: 'waived',
  waiver_requested: 'waiver_requested',
}

/**
 * A person of the team as the page names them: their role on the order (`outside_adviser` for an
 * adviser whose only right is this subscription, until `until`), and the office the entity's
 * identity gives them (`president`), when it names their person.
 */
export type TeamRole = 'team_admin' | 'signatory' | 'preparer' | 'outside_adviser'
export type TeamMember = {
  userId: string
  name: string
  role: TeamRole
  officer: string | null
  /** « M. », « Mme »: the office's agreement (« directrice générale »). */
  civility: string | null
  until: Date | null
  /**
   * Holds the entity's own preparer or signatory grant: « Attribuer » offers them (D1 (suite) v20
   * point 1), as `assignItem` accepts them; a team administrator alone does not.
   */
  fills: boolean
  /** Holds the entity's signatory grant, whatever role names them (« Président, signataire »). */
  signs: boolean
  you: boolean
}

export type ItemRights = {
  /** Drop a piece on it (`requested`, asked again). */
  provide: boolean
  /** Drop a new piece in place of the refused one, or of one received and not yet reviewed. */
  replace: boolean
  /** Give it to a member of the team who may fill (`assignee`). */
  assign: boolean
  /** Ask 1vest to waive it, with a reason (« Non applicable »). */
  waive: boolean
  /** Write in its thread: a request of 1vest's on it is open. */
  write: boolean
}

export type EntityFileItem = {
  id: string
  kind: string
  /** The file's own item, or one of the order's (a rule naming the fund, PRD 10.2). */
  on: 'file' | 'order'
  section: Section
  status: ItemStatus
  addressee: TeamMember | null
  /** The day it is due, while owed: compliance's, else its creation plus the queue's default. */
  dueOn: string | null
  /** Due once compliance validated the ownership graph (« Une fois le graphe validé »). */
  dueWhen: 'graph_validated' | null
  providedAt: Date | null
  /** When compliance accepted or waived it. */
  acceptedAt: Date | null
  /** Where its piece came from: the public register (« Repris du registre public »), an upload. */
  source: 'register' | 'upload' | null
  /** A refused piece: the reason's code and the message to the team, never the internal note. */
  rejection: { code: string | null; message: string | null } | null
  /**
   * The messages of its thread (« 2 messages »): 1vest's requests on it, and each waiver the
   * team asked, its reason the first message (D1 (suite) v20, #723 point 22.2).
   */
  messages: number
  /**
   * « Dispense demandée »: the team's reason, the day it asked and who asked (null when no
   * account is known), while compliance decides.
   */
  waiverAsked: { reason: string; at: Date; by: { name: string; you: boolean } | null } | null
  /** « Dispense refusée. »: 1vest's message, while the item is asked again with no piece. */
  waiverRefused: { message: string; at: Date } | null
  /** The ownership chart's links proposed and not yet decided (« un lien proposé reste à valider »). */
  linksProposed: number
  /**
   * The pieces of the per-person item (« Pièces d'identité des personnes », INV-64) given and
   * expected, with who has given none, by name; null for any other item.
   */
  partial: { received: number; expected: number; missing: string[] } | null
  /**
   * An item 1vest asked after a report on a person's card ((suite) v33 2 b): the person, what
   * the team reported and when, and when 1vest asked; its piece is given on the card.
   */
  askedFor: {
    personId: string
    name: string | null
    info: PersonInfo
    field: PersonField | null
    reportedAt: Date
    askedAt: Date
  } | null
  /**
   * An item 1vest asked after a report on a link of the graph (D1 (suite) v62 21 d'): the link
   * and whose it is; its piece is dropped on the link, in « Détention et contrôle ».
   */
  askedForLink: {
    linkId: string
    name: string | null
    reportedAt: Date
    askedAt: Date
  } | null
  can: ItemRights
}

export type Totals = {
  total: number
  provided: number
  toProvide: number
  toProvideMine: number
  refused: number
  inReview: number
  waiverRequested: number
}

export type SectionState =
  | { state: 'open' }
  | { state: 'in_review'; sentAt: Date | null }
  | { state: 'complete'; acceptedAt: Date | null }

/** Why a section cannot be sent, the 409 of `…/sections/{section}/review`; null: it can. */
export type SendRefusal =
  | 'items_missing'
  /** INV-62: an answer of the identity section is still owed (« Encore 1 réponse : … »). */
  | 'answers_missing'
  | 'waiver_pending'
  | 'already_in_review'
  | 'nothing_to_send'
  | 'not_allowed'

export type EntityFileSection = {
  key: Section
  totals: Totals
  items: EntityFileItem[]
  canSend: boolean
  /** Why « Envoyer en revue » is not offered, said before the click (#897). */
  sendRefusal: SendRefusal | null
  /**
   * « Encore 1 lien à déclarer : Sacha Delorme » ((suite) v34 2 b): the beneficial owners the team
   * added in « Personnes » with no link yet, while the file is the team's. Empty but for
   * `ownership`, which they hold (« Personnes » does not count them).
   */
  linksOwed: string[]
} & SectionState

export type EntityFile = {
  /** The order the file is read for; null for an entity's file outside any order (#1176). */
  subscriptionId: string | null
  holderId: string
  fileId: string | null
  /** The investor file's status (`draft` until the first section is sent). */
  status: (typeof t.investorFileStatus.enumValues)[number] | null
  /** INV-60's kind of entity, as its preparer confirmed it. */
  kind: EntityKind | null
  /** When the team last changed the file (« Enregistré à 15:02 »). */
  savedAt: Date | null
  /**
   * When the file went whole to 1vest, while it is there (`submitted`, `in_review`): « Dossier
   * envoyé à 1vest le 26/11/2026 » atop each section ((suite) v29 point 3); null otherwise.
   */
  submittedAt: Date | null
  /** When 1vest refused the file, while it stands refused: « Le 12/12/2026. » (D1 (suite) v61 1 d). */
  rejectedAt: Date | null
  totals: Totals
  sections: EntityFileSection[]
  /** The people on the file: who prepares, signs or administers, and an outside adviser. */
  team: TeamMember[]
  /** Whether the reader may fill the file (`file.fill`); a reader who may not reads it only. */
  canFill: boolean
  /**
   * A file approved before this order: the fund of the entity's earlier order it went with (« Il a
   * servi à la souscription de … à … », D1 (suite) v20 state 7); null otherwise.
   */
  servedFor: { fund: string } | null
}

type Sub = typeof t.subscription.$inferSelect
type Requirement = typeof t.requirement.$inferSelect

/** The statuses of an item still owed by the team. */
const OWED = ['requested', 'expired', 'rejected'] as const
/**
 * The items « Non applicable » may be asked of: still to provide. A refused piece is replaced
 * (« Remplacer »): waiving it would leave the refused piece on the item, which an `accept` would
 * then take.
 */
const WAIVABLE = ['requested', 'expired'] as const
/** An institutional order not yet at the entity's review: its file served no order yet. */
const BEFORE_REVIEW = ['initiated', 'invited', 'vehicle_selected'] as const
/** The order's states in which a section may still go (phase 2). */
const SENDING = ['vehicle_selected', 'kyb_in_progress'] as const
/** What counts as provided: given, under review, decided for it. */
const PROVIDED = ['received', 'in_review', 'accepted', 'waived'] as const
/** The item states a member may still give to someone (as `assignRequirement`). */
const REPLACEABLE = ['rejected', 'received', 'in_review'] as const
const ASSIGNABLE = ['requested', 'received', 'in_review', 'rejected', 'waiver_requested'] as const

export { SECTION_SENT }
export const ITEM_MESSAGE = 'requirement.message_posted'
/** Compliance's task for a message the team wrote on an item. */
export const MESSAGE_TASK = 'answer_item_message'
export { TEXT_MAX }

/**
 * Whose file a route serves: an institutional order's, by its id (`subscriptions/{id}/entity-file`),
 * or an LP entity's outside any order (`holders/{id}/entity-file`, #1176). The same services serve
 * both; outside an order there is no commitment, so nothing of an order's is read or written.
 */
export type FileOf = string | { holder: string }

/** The order a route names, or null outside any order. */
export const orderOf = (of: FileOf): string | null => (typeof of === 'string' ? of : null)

/**
 * The file's entity and the reach of the reader, or a refusal (404 as a missing one). Outside an
 * order, a member of the entity's group reads it (`holder.read`): an outside adviser's grant is on
 * an order, and reads the file only by that order. A firm's company (#1245) is read by the firm
 * that follows it, and by its legal representative once the adviser sent him the file.
 */
export async function reach(
  db: Database | Tx,
  rights: Rights,
  of: FileOf,
): Promise<Outcome<{ sub: Sub | null; holderId: string; member: boolean }>> {
  if (typeof of !== 'string') {
    if (rights.audience === 'backoffice') return notFound()
    const [holder] = await db
      .select({
        type: t.holder.type,
        group: t.holder.clientGroupId,
        firm: t.holder.adviserFirmId,
      })
      .from(t.holder)
      .where(eq(t.holder.id, of.holder))
    if (holder?.type !== 'legal_entity') return notFound()
    if (rights.audience === 'partner') {
      // A firm's company (#1245, point 1): the firm that follows it reads and fills its file,
      // group or not; another firm, or a company no firm follows, is not found.
      if (!holder.firm || !rights.firms.some((f) => f.adviserFirmId === holder.firm)) {
        return notFound()
      }
    } else if (
      !holder.group &&
      !(holder.firm && rights.grants.some((g) => g.scope === 'holder' && g.targetId === of.holder))
    ) {
      // INV-61's entities: an LP entity's, in a client group (as `itemReach`), or a firm's
      // company to its legal representative, by the grant the adviser's send wrote (#1245, 3).
      return notFound()
    }
    // Before his powers are accepted, the representative reads the company as its file only
    // (`early`, no `holder.read`): his grant itself is the reach (the core on #1245).
    const early =
      rights.audience === 'investor' &&
      rights.grants.some((g) => g.scope === 'holder' && g.targetId === of.holder && g.early)
    if (!early) {
      const member = await authorize(db, rights, 'holder.read', { kind: 'holder', id: of.holder })
      if (!member.allowed) return notFound()
    }
    return ok({ sub: null, holderId: of.holder, member: true })
  }
  if (rights.audience !== 'investor') return notFound()
  const subscriptionId = of
  const read = await authorize(db, rights, 'subscription.read', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!read.allowed) return notFound()
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, subscriptionId))
  if (sub?.channel !== 'institutional' || !sub.holderId) return notFound()
  // A member of the group reads it by its entity (`holder.read`, the `Reach` rule); an outside
  // adviser by the grant on this subscription alone. Anyone else reads nothing.
  const member = (await authorize(db, rights, 'holder.read', { kind: 'holder', id: sub.holderId }))
    .allowed
  const outside = rights.grants.some((g) => g.scope === 'subscription' && g.targetId === sub.id)
  if (!member && !outside) return notFound()
  return ok({ sub, holderId: sub.holderId, member })
}

export async function currentFile(db: Database | Tx, holderId: string) {
  const [file] = await db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  return file ?? null
}

/** Whether a newer row of the item's kind, on the same file or order, replaces an expired one. */
async function replaced(tx: Tx, r: Requirement) {
  const [newer] = await tx
    .select({ id: t.requirement.id })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.kind, r.kind),
        ne(t.requirement.status, 'expired'),
        r.investorFileId
          ? eq(t.requirement.investorFileId, r.investorFileId)
          : eq(t.requirement.subscriptionId, r.subscriptionId as string),
      ),
    )
    .limit(1)
  return Boolean(newer)
}

/**
 * The people on the file: the group's and the entity's grants in force but viewers, and those on
 * this subscription alone (an outside adviser), each once with their highest role.
 */
async function teamOf(
  db: Database | Tx,
  sub: Sub | null,
  holderId: string,
  readerId: string,
  now: Date,
): Promise<TeamMember[]> {
  const [holder] = await db
    .select({ groupId: t.holder.clientGroupId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  const scopes = [eq(t.accessGrant.holderId, holderId)]
  if (sub) scopes.push(eq(t.accessGrant.subscriptionId, sub.id))
  if (holder?.groupId) scopes.push(eq(t.accessGrant.clientGroupId, holder.groupId))
  const rows = await db
    .select({
      userId: t.accessGrant.userId,
      scope: t.accessGrant.scope,
      role: t.accessGrant.role,
      endsAt: t.accessGrant.endsAt,
      name: t.appUser.displayName,
      personId: t.appUser.personId,
      civility: t.person.civility,
    })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(
      and(
        or(...scopes),
        isNull(t.accessGrant.revokedAt),
        lte(t.accessGrant.startsAt, now),
        or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
        isNull(t.appUser.disabledAt),
      ),
    )
    .orderBy(asc(t.accessGrant.createdAt), asc(t.accessGrant.id))
  const officers = await officersOf(db, holderId)
  const rank: TeamRole[] = ['team_admin', 'signatory', 'preparer', 'outside_adviser']
  const team = new Map<string, TeamMember>()
  for (const userId of [...new Set(rows.map((r) => r.userId))]) {
    const own = rows.filter((r) => r.userId === userId)
    const wide = own.filter((r) => r.scope !== 'subscription')
    const roles: TeamRole[] =
      wide.length > 0
        ? // A viewer has no rank below: it is on no team line (D1 v269).
          wide.map((r) => r.role as TeamRole)
        : own.some((r) => r.role === 'preparer')
          ? ['outside_adviser']
          : []
    const role = rank.find((r) => roles.includes(r))
    if (!role) continue
    const first = own[0] as (typeof own)[number]
    team.set(userId, {
      userId,
      name: first.name,
      role,
      officer: first.personId ? (officers.get(first.personId) ?? null) : null,
      civility: first.civility ?? null,
      until:
        role === 'outside_adviser'
          ? (own.find((r) => r.scope === 'subscription')?.endsAt ?? null)
          : null,
      fills: wide.some((r) => r.role === 'preparer' || r.role === 'signatory'),
      signs: wide.some((r) => r.role === 'signatory'),
      you: userId === readerId,
    })
  }
  return [...team.values()]
}

/** The offices the entity's identity block gives its people (`officers`, INV-62). */
async function officersOf(db: Database | Tx, holderId: string): Promise<Map<string, string>> {
  const [block] = await db
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const raw = (block?.data as Record<string, unknown> | undefined)?.officers
  const out = new Map<string, string>()
  if (!Array.isArray(raw)) return out
  for (const o of raw) {
    if (o && typeof o === 'object' && typeof o.personId === 'string' && typeof o.role === 'string')
      if (!out.has(o.personId)) out.set(o.personId, o.role)
  }
  return out
}

/** INV-60's kind, as `requirements.ts` reads it from the identity block. */
async function kindOf(db: Database | Tx, fileId: string): Promise<EntityKind | null> {
  const [identity] = await db
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  const declared = (identity?.data as Record<string, unknown> | undefined)?.entityKind
  return (ENTITY_KINDS as readonly unknown[]).includes(declared) ? (declared as EntityKind) : null
}

/**
 * The identity section's refusal once INV-62's answers count: pieces missing or a waiver pending
 * say so first; then an answer owed holds it; answers changed since the last send open it again.
 */
export function withAnswers(
  refusal: SendRefusal | null,
  pending: { owed: boolean; unsent: boolean },
): SendRefusal | null {
  if (refusal === 'not_allowed' || refusal === 'items_missing' || refusal === 'waiver_pending')
    return refusal
  if (pending.owed) return 'answers_missing'
  if (pending.unsent && (refusal === 'nothing_to_send' || refusal === 'already_in_review'))
    return null
  return refusal
}

/**
 * The tax section's refusal once INV-65 counts (D1 v269 `Fiscalite`): its one item is the form
 * the legal representative signs, so an answer owed or the form unsigned is « Encore … réponses »,
 * not a piece to provide; a waiver asked still says so first.
 */
export function withTaxAnswers(
  refusal: SendRefusal | null,
  pending: { owed: boolean; unsent: boolean },
): SendRefusal | null {
  if (refusal === 'not_allowed' || refusal === 'waiver_pending') return refusal
  if (pending.owed) return 'answers_missing'
  return withAnswers(refusal, pending)
}

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const countOf = (items: EntityFileItem[], readerId: string): Totals => {
  const owed = items.filter((i) => i.status === 'requested')
  return {
    total: items.length,
    provided: items.filter((i) => (PROVIDED as readonly string[]).includes(i.status)).length,
    toProvide: owed.length,
    // As the line « À vous » counts them (`tunnel.ts`): addressed to the reader, or to nobody
    // in particular when the reader may provide it.
    toProvideMine: owed.filter(
      (i) => i.addressee?.userId === readerId || (i.can.provide && i.addressee === null),
    ).length,
    refused: items.filter((i) => i.status === 'refused').length,
    inReview: items.filter((i) => i.status === 'in_review').length,
    waiverRequested: items.filter((i) => i.status === 'waiver_requested').length,
  }
}

/**
 * A section's state: `open` while an item is owed or provided and not yet sent; `complete` once
 * every item is accepted or waived; else `in_review`, since it was last sent.
 */
function stateOf(items: EntityFileItem[], sentAt: Date | null): SectionState {
  const waiting = items.some((i) =>
    ['requested', 'refused', 'received', 'waiver_requested'].includes(i.status),
  )
  if (items.length === 0 || waiting) return { state: 'open' }
  if (items.every((i) => i.status === 'accepted' || i.status === 'waived')) {
    const at = items.map((i) => i.acceptedAt?.getTime() ?? 0)
    const last = Math.max(...at)
    return { state: 'complete', acceptedAt: last > 0 ? new Date(last) : null }
  }
  return { state: 'in_review', sentAt }
}

/**
 * Why the section cannot be sent, or null: every item provided or waived (#721 point
 * 28.4), and something new to send; by a reader who may fill.
 */
export function sendRefusalOf(
  items: Pick<EntityFileItem, 'status'>[],
  mayFill: boolean,
): SendRefusal | null {
  if (!mayFill) return 'not_allowed'
  if (items.length === 0) return 'nothing_to_send'
  const left = items.filter((i) => !(PROVIDED as readonly string[]).includes(i.status))
  // A waiver asked is neither provided nor waived (#721 point 28.4): the section waits for
  // compliance's answer, which the button says before the click.
  if (left.length > 0)
    return left.every((i) => i.status === 'waiver_requested') ? 'waiver_pending' : 'items_missing'
  if (items.every((i) => i.status === 'accepted' || i.status === 'waived')) return 'nothing_to_send'
  if (!items.some((i) => i.status === 'received')) return 'already_in_review'
  return null
}

/** The entity's people who have given their identity piece, of those expected (INV-64). */
async function partialOf(db: Database | Tx, holderId: string, fileId: string, now: Date) {
  const { persons } = await entityPersons(db, holderId, now)
  const ids = persons.map((p) => p.personId)
  const pieces = await personPieces(db, fileId, ids)
  const without = ids.filter((id) => !pieces.has(id))
  const names = without.length
    ? await db
        .select({ id: t.person.id, first: t.person.firstNames, last: t.person.lastName })
        .from(t.person)
        .where(inArray(t.person.id, without))
    : []
  return {
    received: ids.length - without.length,
    expected: ids.length,
    missing: without.map((id) => {
      const n = names.find((x) => x.id === id)
      return n ? `${n.first} ${n.last}`.trim() : ''
    }),
  }
}

const WAIVER_REFUSED = 'requirement.waiver_refused'

/** The waivers asked and refused on these items, oldest first (the timeline holds their words). */
async function waiverLines(db: Database | Tx, ids: string[]) {
  if (ids.length === 0) return []
  return db
    .select({
      id: t.timelineEvent.id,
      subjectId: t.timelineEvent.subjectId,
      action: t.timelineEvent.action,
      reason: t.timelineEvent.reason,
      actorUserId: t.timelineEvent.actorUserId,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'requirement'),
        inArray(t.timelineEvent.subjectId, ids),
        inArray(t.timelineEvent.action, [WAIVER_REQUESTED, WAIVER_REFUSED]),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq))
}

/**
 * An item's waiver as the page says it: asked (its reason, from the item, and the day of the
 * latest ask), or refused (1vest's message) while the item is asked again with no piece.
 */
export function waiverStateOf(
  r: Pick<Requirement, 'status' | 'waiverRequestReason'>,
  lines: { action: string; reason: string | null; at: Date; actorUserId?: string | null }[],
  who: (userId: string) => { name: string; you: boolean } | null = () => null,
): Pick<EntityFileItem, 'waiverAsked' | 'waiverRefused'> {
  const last = lines.at(-1)
  const ask = [...lines].reverse().find((l) => l.action === WAIVER_REQUESTED)
  const asked =
    r.status === 'waiver_requested' && r.waiverRequestReason
      ? {
          reason: r.waiverRequestReason,
          at: ask?.at ?? new Date(0),
          by: ask?.actorUserId ? who(ask.actorUserId) : null,
        }
      : null
  const refused =
    (r.status === 'requested' || r.status === 'expired') &&
    last?.action === WAIVER_REFUSED &&
    last.reason
      ? { message: last.reason, at: last.at }
      : null
  return { waiverAsked: asked, waiverRefused: refused }
}

/**
 * `GET /v1/investor/subscriptions/{id}/entity-file` (#721 point 28.1): to a member of the group
 * who reads the entity, and to an outside adviser by their grant on this subscription; 404 to
 * anyone else, for a retail order and before the entity is chosen. A reader who may not fill the
 * file reads it with every `can` false. `GET /v1/investor/holders/{id}/entity-file` (#1176): the
 * same file outside any order, to a member of the entity's group; its INV-66 is the account alone
 * (the origin of funds and its statement belong to an order).
 */
export async function getEntityFile(
  db: Database,
  rights: Rights,
  of: FileOf,
  now = new Date(),
): Promise<Outcome<EntityFile>> {
  const reached = await reach(db, rights, of)
  if (!reached.ok) return reached
  const { sub, holderId, member } = reached.value
  const file = await currentFile(db, holderId)
  const mayFill = file
    ? (await authorize(db, rights, 'file.fill', { kind: 'investor_file', id: file.id })).allowed
    : false
  // The outside adviser acts on the file's items and his order's (#721 point 28.8), not more.
  const prepared = member || !file ? [] : await preparedOrders(db, rights, holderId)
  // A declared change's self-certification is given by certifying the tax block (INV-106), never
  // by a file: no « Fournir » or « Remplacer » that `documents` would refuse (#897).
  const byFile = (r: Requirement) => !(r.kind === SELF_CERTIFICATION && r.ruleCode === CHANGE_RULE)
  // A piece sent for review is replaced while the file is still the team's; a file gone whole
  // replaces only what 1vest reopens ((suite) v29 state 3: « Les réponses ne se modifient plus »).
  // « Attribuer » and « Non applicable » are the team's, never the following firm's (#1245).
  const teamAsks = rights.audience !== 'partner'
  const teamHolds = !!file && TEAM_OPEN.includes(file.status)
  const replaceable = (r: Requirement) =>
    (REPLACEABLE as readonly string[]).includes(r.status) && (r.status !== 'in_review' || teamHolds)
  const acts = (r: Requirement) =>
    mayFill ||
    (prepared.length > 0 &&
      (r.investorFileId ? true : prepared.includes(r.subscriptionId as string)))
  const rows = theFiles(await entityItemsOf(db, sub, file?.id ?? null), sub)
  const team = await teamOf(db, sub, holderId, rights.userId, now)
  const byId = new Map(team.map((m) => [m.userId, m]))
  // Names of addressees no longer on the team (their right ended), as a plain member.
  const strangers = rows
    .map((r) => r.addresseeUserId)
    .filter((id): id is string => Boolean(id) && !byId.has(id as string))
  const names = strangers.length
    ? await db
        .select({ id: t.appUser.id, name: t.appUser.displayName })
        .from(t.appUser)
        .where(inArray(t.appUser.id, [...new Set(strangers)]))
    : []
  const docIds = rows.map((r) => r.documentId).filter((id): id is string => Boolean(id))
  const docs = docIds.length
    ? await db
        .select({ id: t.document.id, source: t.document.source, at: t.document.createdAt })
        .from(t.document)
        .where(inArray(t.document.id, docIds))
    : []
  const ids = rows.map((r) => r.id)
  const requests = ids.length
    ? await db
        .select({
          id: t.request.id,
          requirementId: t.request.requirementId,
          status: t.request.status,
        })
        .from(t.request)
        .where(inArray(t.request.requirementId, ids))
    : []
  const counted = requests.length
    ? await db
        .select({ requestId: t.requestMessage.requestId, n: sql<number>`count(*)::int` })
        .from(t.requestMessage)
        .where(
          inArray(
            t.requestMessage.requestId,
            requests.map((q) => q.id),
          ),
        )
        .groupBy(t.requestMessage.requestId)
    : []
  const waivers = await waiverLines(db, ids)
  // Who asked a waiver, when their right has ended since (as an addressee no longer on the team).
  const gone = waivers
    .map((l) => l.actorUserId)
    .filter((id): id is string => Boolean(id) && !byId.has(id as string))
  const askers = gone.length
    ? await db
        .select({ id: t.appUser.id, name: t.appUser.displayName })
        .from(t.appUser)
        .where(inArray(t.appUser.id, [...new Set(gone)]))
    : []
  const threads = requests.map((q) => ({
    ...q,
    messages: counted.find((c) => c.requestId === q.id)?.n ?? 0,
  }))
  // The pieces asked from a report on a person's card, by request (v33 2 b).
  const asks = file ? (await registryReportsOf(db, file.id)).filter((p) => p.request) : []
  const personAsks = asks.filter((p) => p.person)
  // The pieces asked from a report on a link (v62 21 d'), by request, with whose link it is.
  const linkAsks = asks.filter((p) => p.link)
  const askedLinks = linkAsks.length
    ? await db
        .select({
          id: t.relationship.id,
          person: t.relationship.fromPersonId,
          organisation: t.relationship.fromOrganisationId,
        })
        .from(t.relationship)
        .where(
          inArray(
            t.relationship.id,
            linkAsks.map((p) => (p.link as { id: string }).id),
          ),
        )
    : []
  const linkNames = await partyNames(
    db,
    askedLinks.map((l) => l.person ?? l.organisation),
  )
  const [holder] = await db
    .select({ organisationId: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  const chain = holder?.organisationId ? await chainOf(db, holder.organisationId) : []
  const linksProposed = chain.length
    ? (
        await db
          .select({ id: t.relationship.id })
          .from(t.relationship)
          .where(
            and(
              inArray(t.relationship.toOrganisationId, chain),
              eq(t.relationship.status, 'proposed'),
              // One the team discarded (INV-63) waits on nothing.
              isNull(t.relationship.removedAt),
            ),
          )
      ).length
    : 0
  const dueDays = await requestDueDays(db as unknown as Tx)
  // Who of the entity's people has given their piece (INV-64), for its item's « 1 sur 3 ».
  const people =
    file && rows.some((r) => r.kind === PERSON_PIECE_KIND)
      ? await partialOf(db, holderId, file.id, now)
      : null
  const items: EntityFileItem[] = rows.map((r) => {
    const status = STATUS_OF[r.status]
    const owed = (OWED as readonly string[]).includes(r.status)
    const doc = docs.find((d) => d.id === r.documentId)
    const own = threads.filter((q) => q.requirementId === r.id)
    const addressee = r.addresseeUserId
      ? (byId.get(r.addresseeUserId) ?? {
          userId: r.addresseeUserId,
          name: names.find((n) => n.id === r.addresseeUserId)?.name ?? '',
          role: 'preparer' as const,
          officer: null,
          civility: null,
          until: null,
          fills: false,
          signs: false,
          you: r.addresseeUserId === rights.userId,
        })
      : null
    const graphPending = r.kind === 'beneficial_owners_declaration' && linksProposed > 0
    const asking = personAsks.find((p) => own.some((q) => q.id === p.request?.id))
    const askingLink = linkAsks.find((p) => own.some((q) => q.id === p.request?.id))
    const asked = askedLinks.find((l) => l.id === askingLink?.link?.id)
    return {
      id: r.id,
      kind: r.kind,
      on: r.investorFileId ? 'file' : 'order',
      section: sectionOf(r.kind),
      status,
      addressee,
      dueOn: owed && !graphPending ? (r.dueOn ?? addDays(parisDay(r.createdAt), dueDays)) : null,
      dueWhen: owed && graphPending ? 'graph_validated' : null,
      providedAt: r.documentId ? (doc?.at ?? r.updatedAt) : null,
      acceptedAt: r.status === 'accepted' || r.status === 'waived' ? r.decidedAt : null,
      source: doc ? (doc.source === 'registry' ? 'register' : 'upload') : null,
      rejection:
        r.status === 'rejected' ? { code: r.rejectionCode, message: r.rejectionReason } : null,
      messages:
        own.reduce((n, q) => n + Number(q.messages), 0) +
        waivers.filter((l) => l.subjectId === r.id && l.action === WAIVER_REQUESTED).length,
      ...waiverStateOf(
        r,
        waivers.filter((l) => l.subjectId === r.id),
        (userId) => {
          const name = byId.get(userId)?.name ?? askers.find((a) => a.id === userId)?.name
          return name ? { name, you: userId === rights.userId } : null
        },
      ),
      linksProposed: r.kind === 'ownership_chart' ? linksProposed : 0,
      // One person's piece, not the people's count.
      partial: r.kind === PERSON_PIECE_KIND && !asking ? people : null,
      askedFor:
        asking?.person && asking.request
          ? {
              personId: asking.person.id,
              name: asking.person.name,
              info: asking.person.info,
              field: asking.person.field,
              reportedAt: asking.at,
              askedAt: asking.request.at,
            }
          : null,
      askedForLink:
        askingLink?.link && askingLink.request
          ? {
              linkId: askingLink.link.id,
              name: linkNames.get(asked?.person ?? asked?.organisation ?? '') ?? null,
              reportedAt: askingLink.at,
              askedAt: askingLink.request.at,
            }
          : null,
      can: {
        provide: acts(r) && byFile(r) && (r.status === 'requested' || r.status === 'expired'),
        // « Remplacer » until 1vest accepts it ((suite) v29 point 1): refused, received, or sent
        // for review while the file is the team's; the section is then to send again.
        replace: acts(r) && byFile(r) && replaceable(r),
        assign: teamAsks && acts(r) && (ASSIGNABLE as readonly string[]).includes(r.status),
        waive: teamAsks && acts(r) && (WAIVABLE as readonly string[]).includes(r.status),
        write: mayFill && own.some((q) => q.status === 'open'),
      },
    }
  })
  const sent = await sentAtOf(db, of)
  // Answers owed or changed hold the section while the team may still change them
  // (`OPEN_TO_HOLDER`, read by `identityPending`).
  const pending = file ? await identityPending(db, file) : { owed: false, unsent: false }
  // A card of INV-64 with a part owed holds the people section as an answer owed does.
  const cards = file ? await peoplePending(db, file, now) : false
  // INV-65's answers owed, or its form not signed as they stand, hold the tax section.
  const tax = file ? await taxPending(db, file, now) : { owed: false, unsent: false }
  // INV-66's answers and account owed, or its declared payer no longer standing (« à revoir »).
  const funds = file
    ? await fundsPending(db, file, orderOf(of), now)
    : { owed: false, unsent: false, toReview: false }
  const unlinked = file && TEAM_OPEN.includes(file.status) ? await linksOwed(db, holderId, now) : []
  // INV-63's proposals, links to correct, incomplete branches, or links changed since the send.
  const ownership = file ? await ownershipPending(db, file, now) : { owed: false, unsent: false }
  const sections: EntityFileSection[] = SECTIONS.map((key) => {
    const own = items.filter((i) => i.section === key)
    const base = sendRefusalOf(own, mayFill)
    const refusal =
      key === 'identity'
        ? withAnswers(base, pending)
        : key === 'people'
          ? withAnswers(base, { owed: cards, unsent: false })
          : key === 'ownership'
            ? withAnswers(base, ownership)
            : key === 'tax'
              ? withTaxAnswers(base, tax)
              : key === 'funds_and_account'
                ? withAnswers(base, funds)
                : base
    return {
      key,
      totals: countOf(own, rights.userId),
      items: own,
      canSend: refusal === null,
      sendRefusal: refusal,
      linksOwed: key === 'ownership' ? unlinked : [],
      // A sent section whose declared payer no longer stands is the team's again (v46 2, core's
      // point): « à revoir », its review waiting for the next send.
      ...(key === 'funds_and_account' && funds.toReview
        ? { state: 'open' as const }
        : stateOf(own, sent.get(key) ?? null)),
    }
  })
  const savedAt = [
    file?.updatedAt,
    ...rows.map((r) => r.updatedAt),
    ...(file
      ? (
          await db
            .select({ at: sql<Date>`max(${t.fileBlock.createdAt})` })
            .from(t.fileBlock)
            .where(eq(t.fileBlock.investorFileId, file.id))
        ).map((r) => (r.at ? new Date(r.at) : null))
      : []),
  ]
    .filter((d): d is Date => d instanceof Date)
    .sort((a, b) => b.getTime() - a.getTime())[0]
  return ok({
    subscriptionId: orderOf(of),
    holderId,
    fileId: file?.id ?? null,
    status: file?.status ?? null,
    kind: file ? await kindOf(db, file.id) : null,
    savedAt: savedAt ?? null,
    submittedAt: file ? await submittedAtOf(db, file) : null,
    rejectedAt: file?.status === 'rejected' ? await rejectedAt(db, file.id) : null,
    totals: countOf(items, rights.userId),
    sections,
    team,
    canFill: mayFill,
    // Another order's fund: to a member of the entity only, never to a reader of this order alone.
    servedFor:
      sub && member && file?.status === 'approved'
        ? await servedFor(db, sub, file.approvedAt)
        : null,
  })
}

/**
 * The file's latest sending to 1vest while it is there, as the vehicle's read dates it
 * (`sentAt`): a submission, or the answers that sent it back; none after a review 1vest
 * reopened itself.
 */
async function submittedAtOf(
  db: Database | Tx,
  file: Pick<typeof t.investorFile.$inferSelect, 'id' | 'status'>,
): Promise<Date | null> {
  if (file.status !== 'submitted' && file.status !== 'in_review') return null
  return sentAt(db, file.id)
}

/** The entity's latest earlier order past phase 2 when its file was approved: the one it served. */
async function servedFor(db: Database | Tx, sub: Sub, approvedAt: Date | null) {
  if (!approvedAt) return null
  const [earlier] = await db
    .select({ fund: t.fund.name })
    .from(t.subscription)
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .where(
      and(
        eq(t.subscription.holderId, sub.holderId as string),
        ne(t.subscription.id, sub.id),
        notInArray(t.subscription.status, [...BEFORE_REVIEW, 'rejected', 'cancelled']),
        lte(t.subscription.createdAt, approvedAt),
      ),
    )
    .orderBy(desc(t.subscription.createdAt))
    .limit(1)
  return earlier ?? null
}

/**
 * Whether a section is sent from a file of this status outside any order (#1176): open to the
 * team, or with 1vest. A function, not a list: `TEAM_OPEN` is read at the call.
 */
const orderlessSending = (status: string) =>
  // Overdue (`restricted`), a section goes with the update, never alone.
  (status !== 'restricted' && TEAM_OPEN.includes(status)) ||
  status === 'submitted' ||
  status === 'in_review'

/**
 * The items an entity's file shows and sends: outside an order (#1176), the statement of the
 * origin of funds is a commitment's, never the file's; inside one, all of them.
 */
export const theFiles = <R extends { kind: string }>(rows: R[], sub: object | null): R[] =>
  sub !== null ? rows : rows.filter((r) => r.kind !== FUNDS_EVIDENCE)

/** When each section was last sent: for this subscription, or for the entity's current file. */
export async function sentAtOf(db: Database | Tx, of: FileOf): Promise<Map<Section, Date>> {
  // Outside an order (#1176): the entity's sends of its current file, by any of its orders or
  // none; an order's file, the sends made for that order.
  const file = typeof of === 'string' ? null : await currentFile(db, of.holder)
  if (typeof of !== 'string' && !file) return new Map()
  const rows = await db
    .select({ after: t.timelineEvent.after, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        typeof of === 'string'
          ? and(eq(t.timelineEvent.subjectType, 'subscription'), eq(t.timelineEvent.subjectId, of))
          : and(
              eq(t.timelineEvent.holderId, of.holder),
              gte(t.timelineEvent.occurredAt, (file as { createdAt: Date }).createdAt),
            ),
        eq(t.timelineEvent.action, SECTION_SENT),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq))
  const out = new Map<Section, Date>()
  for (const r of rows) {
    const section = (r.after as Record<string, unknown> | null)?.section
    if ((SECTIONS as readonly unknown[]).includes(section)) out.set(section as Section, r.at)
  }
  return out
}

/**
 * `POST /v1/investor/subscriptions/{id}/entity-file/sections/{section}/review` (#721 point 28.4):
 * a member who may fill sends a section once every item is provided or its waiver asked; its
 * items received go `in_review`. The first send starts the KYB (`start_kyb`, which screens); the
 * send that leaves no item to provide or to send submits a draft file (`submitLocked`, #721 point
 * 28.11), so the blocks of the sections not yet sent stay open; any other gives compliance a task.
 * 409 `items_missing` or `already_in_review`, as the read says before the click. Outside any order
 * (`holders/{id}`, #1176), the section goes on the entity's own timeline (its file's), with no
 * order's status to check and no KYB to start.
 */
export async function sendSection(
  db: Database,
  w: Writer,
  of: FileOf,
  section: string,
  provider: ScreeningProvider = DEMO_PROVIDER,
): Promise<Outcome<EntityFile>> {
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  if (!(SECTIONS as readonly string[]).includes(section)) return notFound()
  const { holderId } = reached.value
  const known = await currentFile(db, holderId)
  if (!known) return notFound()
  // An adviser never sends a section to 1vest: the whole file goes to the legal representative,
  // who confirms it (#1245, point 2; `sendEntityFileToHolder`).
  if (w.rights.audience === 'partner') return forbidden()
  const fill = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: known.id })
  if (!fill.allowed) return forbidden()
  // Its representative confirms and signs it in its review, section by section (#1247); the
  // middle office's send is held where it would submit (`submitLocked`).
  if (w.rights.audience === 'investor' && (await firmCompanySent(db, holderId)))
    return gateClosed(COMPANY_REVIEW_GATE)
  const sent = await askedOutside(provider, (screening) =>
    atomically(db, async (tx) => {
      const order = orderOf(of)
      const [sub] = order
        ? await tx.select().from(t.subscription).where(eq(t.subscription.id, order)).for('update')
        : [null]
      if (order && (!sub || sub.holderId !== holderId)) return notFound()
      if (sub && !(SENDING as readonly string[]).includes(sub.status))
        return wrongStatus(sub.status)
      const [file] = await tx
        .select()
        .from(t.investorFile)
        .where(eq(t.investorFile.id, known.id))
        .for('update')
      if (!file || file.isCurrent !== 'yes') return notFound()
      // Outside an order no order's status gates the send: the file's own does. Open to the team,
      // or with 1vest (a reopened piece replaced); never refused, approved nor restricted.
      if (!sub && !orderlessSending(file.status)) return wrongStatus(file.status)
      const own = theFiles(await entityItemsOf(tx, sub, file.id), sub).filter(
        (r) => sectionOf(r.kind) === section,
      )
      const base = sendRefusalOf(
        own.map((r) => ({ status: STATUS_OF[r.status] })),
        true,
      )
      // INV-66's section sent before, changed since: its review was withdrawn (BO-41, #1192), so
      // this send puts its pieces received, in review or accepted ([P], D3 v227) back to check.
      const fundsBefore =
        section === 'funds_and_account' ? await fundsPending(tx, file, order, w.now) : null
      const returning = order !== null && !!fundsBefore?.sent && fundsBefore.unsent
      const refusal =
        section === 'identity'
          ? withAnswers(base, await identityPending(tx, file))
          : section === 'people'
            ? withAnswers(base, { owed: await peoplePending(tx, file, w.now), unsent: false })
            : section === 'ownership'
              ? withAnswers(base, await ownershipPending(tx, file, w.now))
              : section === 'tax'
                ? withTaxAnswers(base, await taxPending(tx, file, w.now))
                : section === 'funds_and_account' && fundsBefore
                  ? withAnswers(base, fundsBefore)
                  : base
      if (refusal) return gateClosed(refusal)
      const received = own.filter((r) => r.status === 'received').map((r) => r.id)
      await tx
        .update(t.requirement)
        .set({ status: 'in_review', updatedAt: w.now })
        .where(and(inArray(t.requirement.id, received), eq(t.requirement.status, 'received')))
      // Its earlier acceptance stays in the item's story; the item is to decide again.
      const reaccepted = returning
        ? own.filter((r) => r.status === 'accepted').map((r) => r.id)
        : []
      if (reaccepted.length > 0) {
        await tx
          .update(t.requirement)
          .set({ status: 'in_review', decidedBy: null, decidedAt: null, updatedAt: w.now })
          .where(and(inArray(t.requirement.id, reaccepted), eq(t.requirement.status, 'accepted')))
      }
      const first = sub?.status === 'vehicle_selected'
      await record(tx, w, {
        ...(sub
          ? { subjectType: 'subscription', subjectId: sub.id }
          : { subjectType: 'investor_file', subjectId: file.id }),
        holderId,
        action: SECTION_SENT,
        after: { section, items: received.length, first },
      })
      // BO-41 « Historique »: « Section … renvoyée par le client », n pieces back to review.
      if (returning) {
        await record(tx, w, {
          subjectType: 'investor_file',
          subjectId: file.id,
          holderId,
          action: FUNDS_RETURNED,
          after: {
            section,
            order,
            items: own.filter((r) => (FUNDS_RETURNING as readonly string[]).includes(r.status))
              .length,
            // The pieces whose acceptance this send reopens (their own lines keep it).
            reopened: reaccepted,
          },
          staffOnly: true,
        })
      }
      // The first section starts the order's KYB (screening, compliance's task on its items);
      // the file stays a draft, its blocks open to the team (#721 point 28.11, PRD 10.1).
      if (sub && first) await actLocked(tx, w, sub, 'start_kyb', { screening })
      const [now] = await tx.select().from(t.investorFile).where(eq(t.investorFile.id, file.id))
      // The file goes to compliance with the send that leaves nothing to provide nor to send.
      const answers = await identityPending(tx, file)
      const tax = await taxPending(tx, file, w.now)
      const funds = await fundsPending(tx, file, order, w.now)
      const owning = await ownershipPending(tx, file, w.now)
      const left =
        answers.owed ||
        answers.unsent ||
        tax.owed ||
        tax.unsent ||
        funds.owed ||
        funds.unsent ||
        (await peoplePending(tx, file, w.now)) ||
        owning.owed ||
        owning.unsent ||
        // Outside an order, its funds' evidence is not the file's to send, as the read hides it.
        theFiles(await entityItemsOf(tx, sub, file.id), sub).some(
          (r) => !ENTITY_ITEM_SENT.includes(r.status),
        )
      if (now && now.status === 'draft' && SUBMITTABLE.includes(now.status) && !left) {
        const submitted = await submitLocked(tx, w, now, screening)
        if (!submitted.ok) throw new Refused(submitted)
      } else {
        // A draft file with sections still owed, or one already with compliance: the new
        // pieces get compliance's task (`decideRequirement` asks no file status).
        await openTask(tx, w, {
          kind: 'requirement_received',
          role: 'compliance',
          investorFileId: file.id,
        })
      }
      await notify(tx, w, await staffUsers(tx, 'compliance'), {
        code: 'TASK',
        subjectType: 'investor_file',
        subjectId: file.id,
        target: `/conformite/entites/${file.id}`,
      })
      return ok(null)
    }),
  )
  if (!sent.ok) return sent
  return getEntityFile(db, w.rights, of, w.now)
}

/**
 * The item, its holder and the reader's reach: a member of the entity's team (`holder.read`), or
 * the outside adviser of one of its orders (#721 point 28.8, `outside.ts`).
 */
async function itemReach(
  db: Database | Tx,
  rights: Rights,
  requirementId: string,
  /** A read (its thread): also to whoever reads the order's file by a grant on the order. */
  reading = false,
): Promise<
  Outcome<{ item: Requirement; holderId: string; fileId: string | null; adviser: boolean }>
> {
  if (rights.audience !== 'investor' && rights.audience !== 'partner') return notFound()
  const [item] = await db.select().from(t.requirement).where(eq(t.requirement.id, requirementId))
  if (!item) return notFound()
  const [row] = item.investorFileId
    ? await db
        .select({
          holderId: t.investorFile.holderId,
          type: t.holder.type,
          group: t.holder.clientGroupId,
          firm: t.holder.adviserFirmId,
        })
        .from(t.investorFile)
        .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
        .where(eq(t.investorFile.id, item.investorFileId))
    : await db
        .select({
          holderId: t.subscription.holderId,
          type: t.holder.type,
          group: t.holder.clientGroupId,
          firm: t.holder.adviserFirmId,
        })
        .from(t.subscription)
        .innerJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
        .where(eq(t.subscription.id, item.subscriptionId as string))
  if (rights.audience === 'partner') {
    // A firm's company (#1245, the core's answer of 15 December 2026): the firm that follows it,
    // outside any group, provides its file's items and writes in their threads; an order's items
    // keep PAR-33's screens.
    if (
      !row?.holderId ||
      row.type !== 'legal_entity' ||
      row.group ||
      !row.firm ||
      !item.investorFileId ||
      !rights.firms.some((f) => f.adviserFirmId === row.firm)
    )
      return notFound()
    const current = await currentFile(db, row.holderId)
    const read = current
      ? await authorize(db, rights, 'file.read', { kind: 'investor_file', id: current.id })
      : { allowed: false }
    // An older file's item is no one's (as `adviserActsOn`): not found.
    if (!current || !read.allowed || item.investorFileId !== current.id) return notFound()
    return ok({ item, holderId: row.holderId, fileId: current.id, adviser: false })
  }
  // INV-61's items: an LP entity's only (in a client group); a person's file has its own
  // screens, which know none of these writes.
  if (!row?.holderId || row.type !== 'legal_entity' || !row.group) return notFound()
  const file = await currentFile(db, row.holderId)
  const fileId = file?.id ?? null
  const read = await authorize(db, rights, 'holder.read', { kind: 'holder', id: row.holderId })
  const adviser = !read.allowed && (await adviserActsOn(db, rights, item, row.holderId, fileId))
  if (
    !read.allowed &&
    !adviser &&
    !(reading && (await readsByOrder(db, rights, item, row.holderId, fileId)))
  )
    return notFound()
  return ok({ item, holderId: row.holderId, fileId, adviser })
}

/**
 * A reader of an order of the entity whom `reach` serves the file (an institutional order he may
 * read, by a grant on it): the threads of that order's items and of the current file's, never an
 * older file's, nor by a grant on a direct order (#897).
 */
async function readsByOrder(
  db: Database | Tx,
  rights: Rights,
  item: Requirement,
  holderId: string,
  fileId: string | null,
) {
  const granted = rights.grants
    .filter((g) => g.scope === 'subscription' && g.targetId)
    .map((g) => g.targetId as string)
  if (granted.length === 0) return false
  if (!item.subscriptionId && (!fileId || item.investorFileId !== fileId)) return false
  const orders = await db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(
      and(
        inArray(t.subscription.id, item.subscriptionId ? [item.subscriptionId] : granted),
        inArray(t.subscription.id, granted),
        eq(t.subscription.holderId, holderId),
        eq(t.subscription.channel, 'institutional'),
        notInArray(t.subscription.status, [...ORDER_CLOSED]),
      ),
    )
  for (const o of orders)
    if (
      (await authorize(db, rights, 'subscription.read', { kind: 'subscription', id: o.id })).allowed
    )
      return true
  return false
}

/**
 * Whether the reader may act on the item (#721 points 28.3 to 28.6, 28.8): a member who may fill
 * the entity's current file (`file.fill`), for the order's items too, so that the read's `can`
 * and the writes agree (#897); or its outside adviser. An item of an older file is no one's.
 */
async function mayFillItem(
  db: Database | Tx,
  rights: Rights,
  reached: { item: Requirement; fileId: string | null; adviser: boolean },
) {
  const { item, fileId, adviser } = reached
  if (!fileId || (item.investorFileId && item.investorFileId !== fileId)) return false
  if (adviser) return true
  return (await authorize(db, rights, 'file.fill', { kind: 'investor_file', id: fileId })).allowed
}

/** Whether a member may write in the item's thread: `file.fill` (not the outside adviser). */
async function mayWriteItem(
  db: Database | Tx,
  rights: Rights,
  reached: { fileId: string | null; adviser: boolean },
) {
  if (!reached.fileId || reached.adviser) return false
  return (await authorize(db, rights, 'file.fill', { kind: 'investor_file', id: reached.fileId }))
    .allowed
}

/**
 * `POST /v1/investor/requirements/{id}/waiver-request {reason}` (#721 point 28.3, « Non
 * applicable »): a member who may fill asks 1vest to waive an item still owed, with a reason.
 * The item waits `waiver_requested`; compliance gets a task and decides it (`waive`, or a refusal
 * that asks it again).
 */
export async function requestWaiver(
  db: Database,
  w: Writer,
  requirementId: string,
  reason: string | undefined,
): Promise<Outcome<Requirement>> {
  const reached = await itemReach(db, w.rights, requirementId)
  if (!reached.ok) return reached
  // A waiver is the team's to ask, never the adviser's (the core on #1245, 15 December 2026).
  if (w.rights.audience === 'partner') return forbidden()
  if (!(await mayFillItem(db, w.rights, reached.value))) return forbidden()
  const text = reason?.trim() ?? ''
  if (!text) return invalid({ reason: 'required' })
  if (text.length > TEXT_MAX) return invalid({ reason: 'too_long' })
  const { holderId } = reached.value
  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select()
      .from(t.requirement)
      .where(eq(t.requirement.id, requirementId))
      .for('update')
    if (!locked) return notFound()
    if (!(WAIVABLE as readonly string[]).includes(locked.status)) return wrongStatus(locked.status)
    // An expired row that a newer one of its kind replaces is not on the screen: never asked.
    if (locked.status === 'expired' && (await replaced(tx, locked))) return wrongStatus('replaced')
    const [after] = await tx
      .update(t.requirement)
      .set({ status: 'waiver_requested', waiverRequestReason: text, updatedAt: w.now })
      .where(eq(t.requirement.id, requirementId))
      .returning()
    await record(tx, w, {
      subjectType: 'requirement',
      subjectId: requirementId,
      holderId,
      action: WAIVER_REQUESTED,
      before: { status: locked.status },
      after: { status: 'waiver_requested' },
      reason: text,
    })
    await openTask(tx, w, {
      kind: WAIVER_TASK,
      role: 'compliance',
      investorFileId: locked.investorFileId,
      subscriptionId: locked.subscriptionId,
    })
    await notify(tx, w, await staffUsers(tx, 'compliance'), {
      code: 'TASK',
      subjectType: 'requirement',
      subjectId: requirementId,
      // D3 v210 state 1: the file's « Pièces », the waiver chosen.
      target: locked.investorFileId
        ? `/conformite/dossiers/${locked.investorFileId}?onglet=pieces&piece=${locked.id}`
        : '/',
    })
    return ok(after as Requirement)
  })
}

export type ItemMessage = {
  id: string
  /** Null for a waiver the team asked: its reason is a line of the timeline, not of a request. */
  requestId: string | null
  /** « Demande de dispense : … »: the reason of a waiver the team asked. */
  waiver: boolean
  author: { name: string; you: boolean; onevest: boolean }
  body: string
  documents: number
  at: Date
}

/**
 * `GET /v1/investor/requirements/{id}/messages` (#721 point 28.5): the thread of an item, the
 * messages of the requests tied to it, oldest first, to whoever reads the entity.
 */
export async function itemMessages(
  db: Database,
  rights: Rights,
  requirementId: string,
): Promise<Outcome<{ messages: ItemMessage[]; canWrite: boolean }>> {
  const reached = await itemReach(db, rights, requirementId, true)
  if (!reached.ok) return reached
  const rows = await db
    .select({
      id: t.requestMessage.id,
      requestId: t.requestMessage.requestId,
      authorUserId: t.requestMessage.authorUserId,
      name: t.appUser.displayName,
      audience: t.appUser.audience,
      body: t.requestMessage.body,
      documentIds: t.requestMessage.documentIds,
      at: t.requestMessage.createdAt,
    })
    .from(t.requestMessage)
    .innerJoin(t.request, eq(t.request.id, t.requestMessage.requestId))
    .innerJoin(t.appUser, eq(t.appUser.id, t.requestMessage.authorUserId))
    .where(eq(t.request.requirementId, requirementId))
    .orderBy(asc(t.requestMessage.createdAt), asc(t.requestMessage.id))
  const [open] = await db
    .select({ id: t.request.id })
    .from(t.request)
    .where(and(eq(t.request.requirementId, requirementId), eq(t.request.status, 'open')))
    .limit(1)
  const canWrite = Boolean(open) && (await mayWriteItem(db, rights, reached.value))
  const asks = (await waiverLines(db, [requirementId])).filter((l) => l.action === WAIVER_REQUESTED)
  const askers = asks.length
    ? await db
        .select({ id: t.appUser.id, name: t.appUser.displayName })
        .from(t.appUser)
        .where(
          inArray(
            t.appUser.id,
            asks.map((l) => l.actorUserId).filter((id): id is string => Boolean(id)),
          ),
        )
    : []
  const waived: ItemMessage[] = asks.map((l) => ({
    id: l.id,
    requestId: null,
    waiver: true,
    author: {
      name: askers.find((a) => a.id === l.actorUserId)?.name ?? '',
      you: l.actorUserId === rights.userId,
      onevest: false,
    },
    body: l.reason ?? '',
    documents: 0,
    at: l.at,
  }))
  const asked: ItemMessage[] = rows.map((m) => ({
    id: m.id,
    requestId: m.requestId,
    waiver: false,
    author: {
      name: m.name,
      you: m.authorUserId === rights.userId,
      onevest: m.audience === 'backoffice',
    },
    body: m.body,
    documents: m.documentIds.length,
    at: m.at,
  }))
  return ok({
    messages: [...waived, ...asked].sort((a, b) => a.at.getTime() - b.at.getTime()),
    canWrite,
  })
}

/**
 * `POST /v1/investor/requirements/{id}/messages {body}` (#721 point 28.5): a member who may fill
 * writes in the item's open request, which stays open (answering it is `answerRequest`'s); the
 * person of 1vest who asked is told, and compliance gets a task. 409 `no_thread` while 1vest
 * asked nothing on the item.
 */
export async function postItemMessage(
  db: Database,
  w: Writer,
  requirementId: string,
  body: string | undefined,
): Promise<Outcome<ItemMessage>> {
  const reached = await itemReach(db, w.rights, requirementId)
  if (!reached.ok) return reached
  if (!(await mayWriteItem(db, w.rights, reached.value))) return forbidden()
  const text = body?.trim() ?? ''
  if (!text) return invalid({ body: 'required' })
  if (text.length > TEXT_MAX) return invalid({ body: 'too_long' })
  const { holderId, item } = reached.value
  return atomically(db, async (tx) => {
    const [open] = await tx
      .select()
      .from(t.request)
      .where(and(eq(t.request.requirementId, requirementId), eq(t.request.status, 'open')))
      .orderBy(desc(t.request.createdAt), desc(t.request.id))
      .limit(1)
      .for('update')
    if (!open) return gateClosed('no_thread')
    const [row] = await tx
      .insert(t.requestMessage)
      .values({ requestId: open.id, authorUserId: w.rights.userId, body: text, createdAt: w.now })
      .returning()
    await record(tx, w, {
      subjectType: 'request',
      subjectId: open.id,
      holderId,
      action: ITEM_MESSAGE,
      after: { requirementId },
    })
    await openTask(tx, w, {
      kind: MESSAGE_TASK,
      role: 'compliance',
      investorFileId: item.investorFileId,
      subscriptionId: item.subscriptionId,
      requestId: open.id,
    })
    await notify(tx, w, [open.createdBy], {
      code: 'TASK',
      subjectType: 'request',
      subjectId: open.id,
      target: item.investorFileId ? `/conformite/entites/${item.investorFileId}` : '/',
    })
    const [me] = await tx
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    return ok({
      id: row?.id as string,
      requestId: open.id,
      waiver: false,
      author: { name: me?.name ?? '', you: true, onevest: false },
      body: text,
      documents: 0,
      at: w.now,
    })
  })
}

/**
 * `POST /v1/investor/requirements/{id}/assignee {userId}` (#721 point 28.6): a member who may
 * fill gives an item still open to someone of the team who may fill it too, who is told (N14).
 * 409 `not_on_team` for anyone else.
 */
export async function assignItem(
  db: Database,
  w: Writer,
  requirementId: string,
  userId: string | undefined,
): Promise<Outcome<Requirement>> {
  const reached = await itemReach(db, w.rights, requirementId)
  if (!reached.ok) return reached
  // Giving an item to a member is the team's (INV-61 « Attribuer »), not the adviser's.
  if (w.rights.audience === 'partner') return forbidden()
  if (!(await mayFillItem(db, w.rights, reached.value))) return forbidden()
  if (!userId) return invalid({ userId: 'required' })
  // The grant's refusal, said before the write; the write is `assignRequirement`'s (one path,
  // the PATCH's), which checks the team again under its lock.
  const { item, holderId } = reached.value
  const team = [
    ...(await clientUsers(db, await holderPlace(db, holderId), ['preparer', 'signatory'])),
    ...(await advisersOf(db, item, holderId, w.now)),
  ]
  if (!team.includes(userId)) return gateClosed('not_on_team')
  return assignRequirement(db, w, requirementId, userId)
}

/** An item as the investor reads it after a write: the team's fields only. */
export const shownItem = (r: Requirement) => ({
  id: r.id,
  kind: r.kind,
  status: STATUS_OF[r.status],
  addresseeUserId: r.addresseeUserId,
  dueOn: r.dueOn,
})
