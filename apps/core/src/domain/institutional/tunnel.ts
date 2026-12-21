import { and, asc, desc, eq, gt, inArray, isNull, lte, ne, or } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { type EntityFundOrigin, isEntityFundOrigin } from '../files/fields'
import { rejectedSince, signingRefusal } from '../files/restricted'
import { invitationState } from '../invitations/state'
import { notFound, type Outcome, ok } from '../outcome'
import { readingsLeft } from '../signing/service'
import { aifStandingOf } from '../subscriptions/held'
import { INSTITUTIONAL_PATH, rank, type Status } from '../subscriptions/machine'
import { clientUsers, signingRule } from '../subscriptions/people'
import type { Tx } from '../write'
import { amountStateOf } from './amount'
import { type CommitmentItem, commitmentMissing, kidRequiredOf } from './commitment'
import { cardContact as contactOf, type OnevestContact } from './onevest-contact'

/**
 * The tunnel of one institutional subscription (investor PRD 10.1, « The shape of one
 * subscription », D1 v113 onwards): its five phases in their fixed order, each with its state and,
 * when locked, the reason the phase bar prints; the phase « Reprendre » opens; the line « À vous »
 * or who must act; and « Votre contact 1vest ». What the portal reads instead of deriving it,
 * the same for every screen of the tunnel and for INV-10's card.
 */

export const PHASES = ['vehicle', 'entity_file', 'commitment', 'signatures', 'acceptance'] as const
export type PhaseKey = (typeof PHASES)[number]

/**
 * `done`, `current` (the one the tunnel opens at), `open` (reachable in one click), `locked` (with
 * its reason), `waiting` (on 1vest, phase 5 once signed). The bar's « Terminée », « En cours »,
 * « Ouverte », « Pas encore ouverte » and the waiting state.
 */
export type PhaseState = 'done' | 'current' | 'open' | 'locked' | 'waiting'

/**
 * Why a phase is locked, one of the five sentences of 10.1 (« Reasons of a locked phase »):
 * phases 2 and 3 wait for the vehicle; phase 4 for the file's approval, or, the file approved, for
 * the commitment; phase 5 for the signatures.
 */
export type LockReason = 'vehicle' | 'file_approval' | 'commitment' | 'signatures'

export type Phase = { key: PhaseKey; state: PhaseState; lockedBy: LockReason | null }

/**
 * The line under the bar (10.1, « Who must act »). `you`: what the reader is expected to do, with
 * its counts; `colleague`: a person of the team, by name; `onevest`: compliance (`compliance`) or
 * the middle office (`middle_office`); each since when the status waits. `none` once confirmed,
 * cancelled or refused.
 */
export type Expected =
  | { party: 'you'; phase: PhaseKey; items: ExpectedItems }
  | { party: 'colleague'; phase: PhaseKey; names: string[]; since: Date }
  | {
      party: 'onevest'
      phase: PhaseKey
      team: 'sales' | 'compliance' | 'middle_office'
      since: Date
    }
  /**
   * Nobody to act; `suspended` when phase 4 waits on the entity file's update, its restriction
   * refusing the signature (#721 point 25.2; D1 v228 « Signature suspendue, en attente de votre
   * mise à jour »); `file_rejected` once 1vest refused the entity file, with the date of the
   * decision (D1 suite v23 `SignaturesEntiteRefuse`, #1009).
   */
  | { party: 'none'; suspended?: 'file_restricted' }
  | { party: 'none'; suspended: 'file_rejected'; rejectedAt: string | null }

/** The reader's counts, each left out when nil: « 1 pièce à remplacer, 1 pièce à fournir … ». */
export type ExpectedItems = {
  vehicle?: number
  toReplace?: number
  toProvide?: number
  linksToValidate?: number
  commitment?: CommitmentItem[]
  /** Phase 4: the documents of the order the reader has not read to their end (INV-68). */
  toRead?: number
  signature?: number
}

/**
 * What the reader may do with the commitment in phase 3 (#721 point 20.1), so that no control is
 * offered that core then refuses (#897). `fill`: `subscription.fill` in the investor audience;
 * `sign`: `subscription.sign` in the investor audience; `frozen`: a first signature is given,
 * after which the amount and the declarations no longer change (`commitment-amount`'s 409 gate
 * `signatures`). The back office reads all three false but `frozen`.
 */
export type CommitmentRights = { fill: boolean; sign: boolean; frozen: boolean }

/** The source of the funds the entity's file declares (INV-66), with who entered it and when. */
export type SourceOfFunds = {
  /** Codes of `ENTITY_FUND_ORIGINS` (#721 point 25.1); any other value is left out. */
  origins: EntityFundOrigin[]
  enteredBy: { name: string; at: Date } | null
}

export type CommitmentView = {
  complete: boolean
  missing: CommitmentItem[]
  can: CommitmentRights
  /**
   * The category behind `kidRequiredOf` (#721 point 20.4): `professional` when the entity is a
   * MiFID professional client, else `retail` (the KID is asked).
   */
  category: 'retail' | 'professional'
  /**
   * Group 5 of INV-67 (#721 point 20.3): the codes of the entity file's `sourceOfFunds`
   * (INV-66), to whoever may fill or sign the commitment or reads the entity's file
   * (`file.read`, which traces a staff read); left out otherwise. Empty origins: the file declares none yet.
   */
  sourceOfFunds?: SourceOfFunds
  /**
   * D1 (suite) v11 `EngagementMontant` (#721 point 26): the amount 1vest entered (« au lieu de
   * 5 000 000,00 € indiqués par 1vest »), null for an order the team started; and who prepares
   * the commitment, who alone confirms that amount (« à confirmer par {name} »), null when no
   * one of the team holds the role.
   */
  amountByOnevest: number | null
  preparer: { name: string; you: boolean } | null
}

export type Tunnel = {
  subscriptionId: string
  reference: string
  status: Status
  fund: { id: string; name: string }
  /**
   * The share class, once chosen (#721 point 20.2). `name` is a published label when core holds
   * one; core holds none today, so it is null and the portal prints the code. `professionalOnly`:
   * the class is reserved to MiFID professional clients.
   */
  shareClass: {
    id: string
    code: string
    name: string | null
    professionalOnly: boolean
    /**
     * The class waives its minimum for an AIF and the entity is one (#790 point 5): `declared`
     * by the client until compliance confirms it, then `confirmed`; null otherwise (INV-67).
     */
    aifWaiver: 'declared' | 'confirmed' | null
  } | null
  /** The subscribing entity, once chosen (phase 1). */
  entity: { holderId: string; name: string } | null
  phases: Phase[]
  /** The phase « Reprendre » opens; null once nothing is left to do in the tunnel. */
  current: PhaseKey | null
  commitment: CommitmentView
  expected: Expected
  /** The investor audience only: the account owner of the group (INV-70, the tunnel's help). */
  contact?: OnevestContact | null
  /**
   * Who administers the group's team (D1 v271 `InvitationAdministrateur`, `VehiculeEtats`; #721
   * point 8): to a member of the order's group only, never to an outside adviser (one
   * subscription) nor to the back office, for whom the key is left out. Empty: the team has none.
   */
  administrators?: Administrator[]
}

/** One administrator of the team, by the name the other members see; `you` for the reader. */
export type Administrator = { name: string; civility: string | null; you: boolean }

type Sub = typeof t.subscription.$inferSelect

const past = (status: Status, than: Status) =>
  rank('institutional', status) >= rank('institutional', than) && rank('institutional', status) >= 0

/**
 * The phases and their states: pure, from the status and the commitment (10.1's table). Once
 * signed, the commitment is what was signed: done, whatever a later version of its texts asks.
 */
export function phasesOf(status: Status, commitmentComplete: boolean): Phase[] {
  const live = INSTITUTIONAL_PATH.includes(status)
  const chosen = live && past(status, 'vehicle_selected')
  const approved = live && past(status, 'compliance_approved')
  const signed = live && past(status, 'signed')
  const confirmed = status === 'commitment_confirmed'
  const committed = commitmentComplete || signed
  const raw: { key: PhaseKey; done: boolean; open: boolean; lockedBy: LockReason | null }[] = [
    { key: 'vehicle', done: chosen, open: live, lockedBy: null },
    { key: 'entity_file', done: approved, open: chosen, lockedBy: chosen ? null : 'vehicle' },
    {
      key: 'commitment',
      done: chosen && committed,
      open: chosen,
      lockedBy: chosen ? null : 'vehicle',
    },
    {
      key: 'signatures',
      done: signed,
      open: approved && committed,
      lockedBy: !approved ? 'file_approval' : !committed ? 'commitment' : null,
    },
    { key: 'acceptance', done: confirmed, open: signed, lockedBy: signed ? null : 'signatures' },
  ]
  const current = live ? raw.find((p) => p.open && !p.done)?.key : undefined
  return raw.map((p) => {
    if (p.done) return { key: p.key, state: 'done', lockedBy: null }
    // Phase 5 waits on 1vest: never « current » for a reader, who has nothing to do there.
    if (p.key === 'acceptance' && p.open) return { key: p.key, state: 'waiting', lockedBy: null }
    if (p.key === current) return { key: p.key, state: 'current', lockedBy: null }
    if (p.open) return { key: p.key, state: 'open', lockedBy: null }
    // A subscription cancelled or refused before a phase opened: locked, with no reason to read.
    return { key: p.key, state: 'locked', lockedBy: live ? p.lockedBy : null }
  })
}

/** The phase the tunnel opens at: the current one, else phase 5 while it waits. */
const currentOf = (phases: Phase[]): PhaseKey | null =>
  phases.find((p) => p.state === 'current')?.key ??
  phases.find((p) => p.state === 'waiting')?.key ??
  null

/** The organisations above the entity, through the links not refused: its ownership chain. */
export async function chainOf(db: Database | Tx, organisationId: string): Promise<string[]> {
  const seen = new Set([organisationId])
  let frontier = [organisationId]
  while (frontier.length > 0) {
    const rows = await db
      .select({ from: t.relationship.fromOrganisationId })
      .from(t.relationship)
      .where(
        and(
          inArray(t.relationship.toOrganisationId, frontier),
          ne(t.relationship.status, 'rejected'),
          isNull(t.relationship.removedAt),
        ),
      )
    frontier = [...new Set(rows.flatMap((r) => (r.from && !seen.has(r.from) ? [r.from] : [])))]
    for (const id of frontier) seen.add(id)
  }
  return [...seen]
}

/** What the entity file still asks: its requirements open, by addressee, and its links proposed. */
type FileOpen = { open: { status: string; addressee: string | null }[]; linksProposed: number }

const OPEN_REQUIREMENT = ['requested', 'expired', 'rejected'] as const

async function fileOpen(db: Database, sub: Sub): Promise<FileOpen> {
  if (!sub.holderId) return { open: [], linksProposed: 0 }
  const [holder] = await db
    .select({ organisationId: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, sub.holderId))
  const [file] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, sub.holderId), eq(t.investorFile.isCurrent, 'yes')))
  const subjects = [eq(t.requirement.subscriptionId, sub.id)]
  if (file) subjects.push(eq(t.requirement.investorFileId, file.id))
  const open = await db
    .select({ status: t.requirement.status, addressee: t.requirement.addresseeUserId })
    .from(t.requirement)
    .where(and(or(...subjects), inArray(t.requirement.status, [...OPEN_REQUIREMENT])))
  let linksProposed = 0
  if (holder?.organisationId) {
    const chain = await chainOf(db, holder.organisationId)
    linksProposed = (
      await db
        .select({ id: t.relationship.id })
        .from(t.relationship)
        .where(
          and(
            inArray(t.relationship.toOrganisationId, chain),
            eq(t.relationship.status, 'proposed'),
            isNull(t.relationship.removedAt),
          ),
        )
    ).length
  }
  return { open, linksProposed }
}

/**
 * The reader's share of the entity file (phase 2): the items addressed to them, or to no one in
 * particular when they may prepare; the links of the graph proposed and not yet decided.
 */
function fileItems(file: FileOpen, userId: string, mayFill: boolean): ExpectedItems {
  const mine = file.open.filter((r) => r.addressee === userId || (mayFill && r.addressee === null))
  const toProvide = mine.filter((r) => r.status === 'requested' || r.status === 'expired').length
  const toReplace = mine.filter((r) => r.status === 'rejected').length
  const linksToValidate = mayFill ? file.linksProposed : 0
  return {
    ...(toReplace ? { toReplace } : {}),
    ...(toProvide ? { toProvide } : {}),
    ...(linksToValidate ? { linksToValidate } : {}),
  }
}

/** The display names of users, sorted as the line prints them. */
export async function namesOf(db: Database, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return []
  const rows = await db
    .select({ name: t.appUser.displayName })
    .from(t.appUser)
    .where(inArray(t.appUser.id, [...new Set(ids)]))
  return rows.map((r) => r.name).sort((a, b) => a.localeCompare(b, 'fr'))
}

/**
 * The team's people who may act on the subscription, the reader aside: those who prepare
 * (`preparer`, `signatory`), or those who sign.
 */
async function teamOf(
  db: Database,
  sub: Sub,
  who: 'fill' | 'sign',
  readerId: string,
): Promise<string[]> {
  const roles = who === 'fill' ? (['preparer', 'signatory'] as const) : (['signatory'] as const)
  const ids = await clientUsers(db as unknown as Tx, sub, roles)
  return ids.filter((id) => id !== readerId)
}

/**
 * The colleagues the entity file waits on, when the reader has nothing of it: the addressees of
 * the items still open, and the team's preparers for the items no one in particular holds.
 */
async function fileColleagues(
  db: Database,
  sub: Sub,
  file: FileOpen,
  readerId: string,
): Promise<string[]> {
  const named = file.open.flatMap((r) =>
    r.addressee && r.addressee !== readerId ? [r.addressee] : [],
  )
  const unaddressed = file.open.some((r) => r.addressee === null) || file.linksProposed > 0
  const preparers = unaddressed ? await teamOf(db, sub, 'fill', readerId) : []
  return namesOf(db, [...named, ...preparers])
}

/**
 * Who prepares the commitment (#721 point 26.3): the reader when they hold the role, else the
 * first of the team who does, by name (alphabetical). The role is the grant's `preparer`, on the entity, its
 * group or the order (an outside adviser who prepares it too).
 */
async function preparerOf(
  db: Database,
  sub: Sub,
  readerId: string,
): Promise<{ name: string; you: boolean } | null> {
  const ids = await clientUsers(db as unknown as Tx, sub, ['preparer'])
  if (ids.length === 0) return null
  const you = ids.includes(readerId)
  const [name] = await namesOf(db, you ? [readerId] : ids)
  return name ? { name, you } : null
}

/** The team's signatories still to sign (« Signature conjointe : 1 signature sur 2 »). */
async function signatoriesLeft(db: Database, sub: Sub): Promise<string[]> {
  // The signatories the entity's rule counts (`signingRule`), as the gate does.
  const { counting: signatories } = await signingRule(db, sub)
  const signed = new Set(
    (
      await db
        .select({ user: t.signature.signatoryUserId })
        .from(t.signature)
        .where(eq(t.signature.subscriptionId, sub.id))
    ).flatMap((s) => (s.user ? [s.user] : [])),
  )
  return signatories.filter((id) => !signed.has(id))
}

const nonEmpty = (items: ExpectedItems) =>
  Object.values(items).some((v) => (Array.isArray(v) ? v.length > 0 : Boolean(v)))

/**
 * The person a team member handed the start link to, while it waits (#721 point 17): the typed
 * name of the most recent open hand-over (`lp_by_sales` with `handedOverBy`) for this
 * subscription. The name only, never the address. Taken, withdrawn, expired or closed: nobody,
 * and once taken the name comes from `teamOf`, never twice.
 */
async function handedOverTo(db: Database, sub: Sub, now: Date): Promise<string[]> {
  const rows = await db
    .select()
    .from(t.invitation)
    .where(
      and(
        eq(t.invitation.subscriptionId, sub.id),
        eq(t.invitation.kind, 'lp_by_sales'),
        isNull(t.invitation.acceptedAt),
        isNull(t.invitation.revokedAt),
        gt(t.invitation.expiresAt, now),
      ),
    )
    .orderBy(desc(t.invitation.createdAt), desc(t.invitation.id))
  for (const row of rows) {
    if (typeof row.payload.handedOverBy !== 'string') continue
    const name = typeof row.payload.name === 'string' ? row.payload.name.trim() : ''
    if (!name || (await invitationState(db, row, now)) !== 'open') continue
    return [name]
  }
  return []
}

async function expectedOf(
  db: Database,
  rights: Rights,
  sub: Sub,
  phases: Phase[],
  missing: CommitmentItem[],
  now: Date,
  member: boolean,
  restricted: boolean,
  /**
   * The entity file 1vest refused (#981): nobody is asked to sign; its decision date, or null
   * when unknown (#1009). Undefined when the file is not refused.
   */
  refused?: { at: string | null },
): Promise<Expected> {
  const current = currentOf(phases)
  if (!current) return { party: 'none' }
  const can = async (action: 'subscription.fill' | 'subscription.sign') =>
    rights.audience === 'investor' &&
    (await authorize(db, rights, action, { kind: 'subscription', id: sub.id })).allowed
  const since = sub.statusChangedAt
  const me = rights.userId
  if (sub.status === 'initiated') return { party: 'onevest', phase: current, team: 'sales', since }
  if (sub.status === 'signed') {
    return { party: 'onevest', phase: 'acceptance', team: 'middle_office', since }
  }
  const mayFill = await can('subscription.fill')
  if (sub.status === 'invited') {
    if (mayFill) return { party: 'you', phase: 'vehicle', items: { vehicle: 1 } }
    const names = await namesOf(db, await teamOf(db, sub, 'fill', me))
    // Nobody of the team yet: the person the start link was handed to, to a member of the group
    // only, never to an outside adviser (#721 point 17).
    if (names.length === 0 && member) {
      return {
        party: 'colleague',
        phase: 'vehicle',
        names: await handedOverTo(db, sub, now),
        since,
      }
    }
    return { party: 'colleague', phase: 'vehicle', names, since }
  }
  // Phase 4 open: the signatories, the reader first when they still have to sign, with what
  // they must do before (INV-68: the documents to read). The declarations were accepted for the
  // entity in phase 3; signing confirms them (D1 v248, #721 point 22).
  if (current === 'signatures') {
    // A restricted entity file suspends the signatures (foundations 8.4): nobody is asked to sign
    // until its update lifts the restriction (#721 point 25.2).
    if (restricted) return { party: 'none', suspended: 'file_restricted' }
    if (refused) return { party: 'none', suspended: 'file_rejected', rejectedAt: refused.at }
    const left = await signatoriesLeft(db, sub)
    if (left.includes(me) && (await can('subscription.sign'))) {
      const toRead = await readingsLeft(db, sub, me, now)
      return {
        party: 'you',
        phase: 'signatures',
        items: {
          ...(toRead ? { toRead } : {}),
          signature: 1,
        },
      }
    }
    const names = await namesOf(
      db,
      left.filter((id) => id !== me),
    )
    return { party: 'colleague', phase: 'signatures', names, since }
  }
  // Phases 2 and 3: the reader's items of the file, then of the commitment (#66: once the file is
  // approved, the line asks for the commitment before the signatures).
  const file = sub.status === 'compliance_approved' ? null : await fileOpen(db, sub)
  const items: ExpectedItems = file ? fileItems(file, me, mayFill) : {}
  // The class and the amount come from 1vest (Salesforce or BO-23): never asked of the team.
  const ours = missing.filter((i) => i !== 'share_class' && i !== 'amount')
  const commitmentMine =
    ours.length > 0 &&
    (mayFill || (await can('subscription.sign'))) &&
    (sub.status === 'compliance_approved' || !nonEmpty(items))
  if (commitmentMine) items.commitment = ours
  if (nonEmpty(items)) {
    const phase: PhaseKey =
      items.commitment && !items.toProvide && !items.toReplace && !items.linksToValidate
        ? 'commitment'
        : 'entity_file'
    return { party: 'you', phase, items }
  }
  // Nothing for the reader: the colleagues who hold an item of the file, else compliance while
  // it reviews the file, else those who prepare the commitment.
  if (file && (file.open.length > 0 || file.linksProposed > 0)) {
    const names = await fileColleagues(db, sub, file, me)
    if (names.length > 0) return { party: 'colleague', phase: 'entity_file', names, since }
  }
  if (sub.status === 'kyb_in_progress') {
    return { party: 'onevest', phase: 'entity_file', team: 'compliance', since }
  }
  if (ours.length === 0 && missing.length > 0) {
    return { party: 'onevest', phase: 'commitment', team: 'sales', since }
  }
  const names = await namesOf(db, await teamOf(db, sub, 'fill', me))
  return { party: 'colleague', phase: current, names, since }
}

/**
 * Whether the reader is a member of the group: a grant in force on the group or on one of its
 * entities. An outside adviser's grant is on one subscription: not a member (#721 point 8).
 */
async function memberOf(db: Database, rights: Rights, groupId: string): Promise<boolean> {
  if (rights.grants.some((g) => g.scope === 'client_group' && g.targetId === groupId)) return true
  const holders = rights.grants.filter((g) => g.scope === 'holder').map((g) => g.targetId)
  if (holders.length === 0) return false
  const [row] = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(and(inArray(t.holder.id, holders), eq(t.holder.clientGroupId, groupId)))
    .limit(1)
  return Boolean(row)
}

/**
 * The team's administrators (#721 point 8, point 6's predicate as INV-03's landing reads it): the
 * group's `team_admin` grants in force, by grant date (`createdAt`) oldest first, one entry per
 * person, `you` for the reader. Names only, never an address or an account id.
 */
export async function administratorsOf(
  db: Database,
  groupId: string,
  readerId: string,
  now: Date,
): Promise<Administrator[]> {
  const rows = await db
    .select({ userId: t.appUser.id, name: t.appUser.displayName, civility: t.person.civility })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(
      and(
        eq(t.accessGrant.clientGroupId, groupId),
        eq(t.accessGrant.role, 'team_admin'),
        isNull(t.accessGrant.revokedAt),
        lte(t.accessGrant.startsAt, now),
        or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
      ),
    )
    .orderBy(asc(t.accessGrant.createdAt), asc(t.accessGrant.id))
  return rows
    .filter((a, i) => rows.findIndex((b) => b.userId === a.userId) === i)
    .map((a) => ({ name: a.name, civility: a.civility ?? null, you: a.userId === readerId }))
}

/** The entity file's declared source of funds (INV-66), its latest version, with its author. */
async function sourceOfFundsOf(db: Database, holderId: string | null): Promise<SourceOfFunds> {
  if (!holderId) return { origins: [], enteredBy: null }
  const [row] = await db
    .select({ data: t.fileBlock.data, at: t.fileBlock.createdAt, name: t.appUser.displayName })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .leftJoin(t.appUser, eq(t.appUser.id, t.fileBlock.enteredBy))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, 'wealth_and_source_of_funds'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const raw = (row?.data as Record<string, unknown> | undefined)?.sourceOfFunds
  const origins = Array.isArray(raw) ? raw.filter(isEntityFundOrigin) : []
  if (!row || origins.length === 0) return { origins: [], enteredBy: null }
  return { origins, enteredBy: row.name ? { name: row.name, at: row.at } : null }
}

/**
 * Whether the session reads the entity's file itself (`file.read`): the file's content is never a
 * viewer's (`2026-12-02-group-reads.md`), who reads only its status.
 */
export async function fileReadable(db: Database, rights: Rights, sub: Sub): Promise<boolean> {
  if (!sub.holderId) return false
  const [file] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, sub.holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) return false
  return (await authorize(db, rights, 'file.read', { kind: 'investor_file', id: file.id })).allowed
}

/** What the reader may do with the commitment (#721 point 20.1). */
async function commitmentRightsOf(
  db: Database,
  rights: Rights,
  sub: Sub,
): Promise<CommitmentRights> {
  const [signature] = await db
    .select({ id: t.signature.id })
    .from(t.signature)
    .where(eq(t.signature.subscriptionId, sub.id))
    .limit(1)
  const frozen = Boolean(signature) || past(sub.status, 'signed')
  if (rights.audience !== 'investor') return { fill: false, sign: false, frozen }
  const can = async (action: 'subscription.fill' | 'subscription.sign') =>
    (await authorize(db, rights, action, { kind: 'subscription', id: sub.id })).allowed
  return { fill: await can('subscription.fill'), sign: await can('subscription.sign'), frozen }
}

/**
 * `GET /v1/{audience}/subscriptions/{id}/tunnel`: an institutional subscription's tunnel, for a
 * session that reads the subscription (404 otherwise, and for a retail order). The investor and
 * back-office audiences; « Votre contact 1vest » to the investor only, and the team's
 * administrators to a member of the order's group only.
 */
export async function getTunnel(
  db: Database,
  rights: Rights,
  id: string,
  now = new Date(),
): Promise<Outcome<Tunnel>> {
  if (rights.audience !== 'investor' && rights.audience !== 'backoffice') return notFound()
  const read = await authorize(db, rights, 'subscription.read', { kind: 'subscription', id })
  if (!read.allowed) return notFound()
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (sub?.channel !== 'institutional') return notFound()
  const [fund] = await db
    .select({ id: t.fund.id, name: t.fund.name })
    .from(t.fund)
    .where(eq(t.fund.id, sub.fundId))
  const [entity] = sub.holderId
    ? await db
        .select({ holderId: t.holder.id, name: t.organisation.legalName })
        .from(t.holder)
        .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
        .where(eq(t.holder.id, sub.holderId))
    : []
  const [shareClass] = sub.shareClassId
    ? await db
        .select({
          id: t.shareClass.id,
          code: t.shareClass.code,
          professionalOnly: t.shareClass.professionalOnly,
          waived: t.shareClass.conditionsWaivedFor,
        })
        .from(t.shareClass)
        .where(eq(t.shareClass.id, sub.shareClassId))
    : []
  const aifWaiver =
    shareClass?.waived.includes('aif') && entity ? await aifStandingOf(db, sub.holderId) : null
  const kidRequired = await kidRequiredOf(db, sub.holderId)
  const amount = await amountStateOf(db, sub)
  const missing = commitmentMissing(sub, kidRequired, amount.unconfirmed)
  const phases = phasesOf(sub.status, missing.length === 0)
  const fileHeld = await signingRefusal(db, sub.holderId)
  const restricted =
    fileHeld !== null && 'current' in fileHeld && fileHeld.current === 'file_restricted'
  const held = await commitmentRightsOf(db, rights, sub)
  const seesFunds = held.fill || held.sign || (await fileReadable(db, rights, sub))
  // A restricted entity file refuses the signature (`file_restricted`): not offered (#721 25.2);
  // nor on a file 1vest refused (`file_rejected`, #981).
  const can = fileHeld ? { ...held, sign: false } : held
  let groupId = sub.clientGroupId
  if (!groupId && sub.holderId) {
    const [h] = await db
      .select({ group: t.holder.clientGroupId })
      .from(t.holder)
      .where(eq(t.holder.id, sub.holderId))
    groupId = h?.group ?? null
  }
  const member =
    rights.audience === 'investor' && groupId !== null && (await memberOf(db, rights, groupId))
  return ok({
    subscriptionId: sub.id,
    reference: sub.reference,
    status: sub.status,
    fund: fund ?? { id: sub.fundId, name: '' },
    shareClass: shareClass
      ? {
          id: shareClass.id,
          code: shareClass.code,
          name: null,
          professionalOnly: shareClass.professionalOnly,
          aifWaiver,
        }
      : null,
    entity: entity ?? null,
    phases,
    current: currentOf(phases),
    commitment: {
      complete: missing.length === 0,
      missing,
      can,
      category: kidRequired ? 'retail' : 'professional',
      amountByOnevest: amount.byOnevest,
      preparer: await preparerOf(db, sub, rights.userId),
      ...(seesFunds ? { sourceOfFunds: await sourceOfFundsOf(db, sub.holderId) } : {}),
    },
    expected: await expectedOf(
      db,
      rights,
      sub,
      phases,
      missing,
      now,
      member,
      restricted,
      fileHeld !== null && !restricted ? { at: await refusedOn(db, sub.holderId) } : undefined,
    ),
    ...(rights.audience === 'investor' ? { contact: await contactOf(db, groupId) } : {}),
    ...(member && groupId
      ? { administrators: await administratorsOf(db, groupId, rights.userId, now) }
      : {}),
  })
}

/** When 1vest refused the holder's current file (« Décision du … », #1009), or null. */
async function refusedOn(db: Database, holderId: string | null): Promise<string | null> {
  if (!holderId) return null
  const [file] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  return file ? ((await rejectedSince(db, [file.id])).get(file.id) ?? null) : null
}

/** « Votre contact 1vest » (#471): the group's contact, as corrected or from Salesforce. */
export { contactOf, type OnevestContact }
