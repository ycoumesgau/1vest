import { and, desc, eq, gt, inArray, isNull, lt, lte, ne, or, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { GRANT_RIGHTS, type GrantRole, STAFF_RIGHTS } from '../access/policy'
import { digest, newCode, seal } from '../auth/secrets'
import { normaliseEmail, personaOf } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import {
  endOfDay,
  evidenceOf,
  type InvitationConfig,
  type InvitationView,
  inviteMember,
  isDay,
  type NewMember,
  ROLES_ON,
  teamAdminsOf,
} from '../invitations/service'
import { type InvitationState, invitationState, signatoryRefusal } from '../invitations/state'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  tooMany,
  wrongStatus,
} from '../outcome'
import { lockRegister } from '../register/lock'
import {
  CODE_VALID_MINUTES,
  CODES_PER_ORDER_PER_HOUR,
  type Confirmation,
  checkConfirmation,
  consumeConfirmation,
  maskAddress,
  spendCodes,
} from '../signing/service'
import { notify, record, type Tx, type Writer } from '../write'
import { UPDATE_SENT } from './entity-update'
import { houseAddress, type PastAccess, pastOf, type Signing, signingOf } from './team-house'

/**
 * An LP's team (investor PRD INV-72 « Équipe et droits », back-office PRD BO-34; D1 v269
 * `Equipe`): who holds a right on the group, one of its entities or one of their subscriptions,
 * since when, until when and granted by whom; the invitations still open; « Qui voit quoi » for
 * each (what the right reaches); the review of access due after an entity's file was reviewed.
 *
 * The team administrator changes and ends rights here, each change confirmed by a code sent to
 * their address (« Un changement de droits est confirmé par un code ») and written to the
 * timeline. 1vest does it from the back office when the LP cannot (BO-34 rule 3): with a reason,
 * and the LP's written request when it adds or widens a right; the team administrators are told.
 * The last team administrator of the group is never removed by the LP (rule 6).
 *
 * A right is never edited in place: a change ends the row and writes a new one, so that the list
 * keeps « depuis le … » true and the timeline keeps what was before.
 */

export type Scope = 'client_group' | 'holder' | 'subscription'

export type TeamMember = {
  grantId: string
  /** The address and the person's record: for whoever manages the team, and 1vest, only. */
  user: { id: string; name: string; email: string | null; personId: string | null }
  /** What the person does, as the invitation that brought them named it; null when unknown. */
  position: string | null
  role: GrantRole
  scope: {
    kind: Scope
    id: string
    /** The group's or the entity's name; for a subscription, its fund's. */
    name: string
    /** For a subscription, the entity that subscribes. */
    holder: { id: string; name: string } | null
  }
  since: Date
  /** `onevest` for a right given by the house (or the seed), else the team member who gave it. */
  grantedBy: { kind: 'onevest' } | { kind: 'member'; name: string }
  endsAt: Date | null
  /** An outside adviser: a right on one subscription, until a date (INV-72 `grant.external`). */
  outside: boolean
  /** « Qui voit quoi »: the entities and subscriptions the right reaches. */
  reaches: { holderIds: string[]; subscriptionIds: string[] }
  /** The reader may change or end this right. */
  manageable: boolean
  /**
   * The change that made this right, when one did (« Modifié le … par … », D1 suite v52 4 a):
   * for whoever manages the team only; 1vest's staff as the house.
   */
  changed: { at: Date; by: { kind: 'onevest' } | { kind: 'member'; name: string } } | null
  /**
   * The person's powers on the group's entities, as compliance accepted them (BO-34 rule 2, BO-32
   * « Pouvoirs »): a current signing link, validated, and the document it rests on.
   */
  powers: {
    holderId: string
    type: 'legal_representative' | 'authorised_signatory'
    validatedAt: Date | null
    documentId: string | null
  }[]
  /**
   * 1vest's staff only (BO-32 « Pouvoirs », D3 v226): the person's signing links to the
   * group's entities as compliance decided them, accepted, waiting or refused.
   */
  signing?: Signing[]
}

export type TeamInvitation = {
  id: string
  name: string | null
  /** What the person does, as the invitation names it (BO-34 « Fonction »). */
  position: string | null
  email: string
  role: GrantRole | null
  scope: { kind: Scope; id: string }
  outside: boolean
  endsOn: string | null
  state: Extract<InvitationState, 'open' | 'expired'>
  sentAt: Date
  expiresAt: Date
  /**
   * Who sent it (« Invitation envoyée par … », D1 suite v52 5 a): a member by name, 1vest's
   * staff as the house (as `grantedBy` gives a right's giver).
   */
  invitedBy: { kind: 'onevest' } | { kind: 'member'; name: string } | null
}

export type TeamEntity = {
  holderId: string
  name: string
  subscriptions: { id: string; fund: string; status: string }[]
  /**
   * The people of the entity's file, whom « Inviter une personne » proposes by name (D1 suite v52
   * `EquipeEtats`), with whether compliance accepted their powers (« Signataire », INV-64).
   */
  people: { personId: string; name: string; email: string | null; powersAccepted: boolean }[]
}

export type TeamView = {
  group: { id: string; name: string }
  reader: {
    /** The reader manages the whole team (the group's administrator, or 1vest's staff). */
    managesGroup: boolean
    /** The entities whose team the reader manages (all of them with `managesGroup`). */
    managesHolders: string[]
  }
  members: TeamMember[]
  /**
   * « Accès terminés » (D1 suite v52 `EquipeEtats`): rights ended by their date in the last year,
   * never revoked, which « Accorder de nouveau » grants again; for whoever manages the team.
   */
  ended: TeamMember[]
  invitations: TeamInvitation[]
  entities: TeamEntity[]
  /**
   * The review of access due (BO-34 rule 4): an entity's file approved, or its update sent to
   * 1vest (INV-71, D1 suite v52 12 d: `updateSentAt`), since the team's list was last confirmed.
   * Null when none is due, or for a reader who does not manage the team. `changes`: the team's
   * changes since then (« … après 1 changement », 7 a).
   */
  review: {
    holderId: string
    holderName: string
    fileApprovedAt: Date | null
    updateSentAt: Date | null
    changes: number
  } | null
  /**
   * The last « Tout est exact » (D1 suite v52 `EquipeEtats` 7 a, 7 b): when, by whom, after which
   * entity's file; null before any, and for a reader who does not manage the group.
   */
  lastReview: { at: Date; by: string; holderName: string } | null
  /**
   * 1vest's staff only (BO-32, [P] of #1157): the accesses and invitations revoked in the last
   * year, greyed under the active ones, with who revoked them and why.
   */
  past?: PastAccess[]
}

const BREADTH: Record<Scope, number> = { subscription: 0, holder: 1, client_group: 2 }

const inForce = (now: Date) =>
  and(
    isNull(t.accessGrant.revokedAt),
    lte(t.accessGrant.startsAt, now),
    or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
  )

/** A right that ended at its end date, never revoked (« Accès terminés »). */
const endedBy = (now: Date) => and(isNull(t.accessGrant.revokedAt), lte(t.accessGrant.endsAt, now))

/** How long an ended right stays listed under « Accès terminés ». */
const ENDED_LISTED_DAYS = 365

type Shape = { entities: TeamEntity[]; holderIds: string[]; subscriptionIds: string[] }

/** The group's entities and their subscriptions (drafts and cancelled ones are no right's place). */
async function shapeOf(db: Database | Tx, groupId: string): Promise<Shape> {
  const holders = await db
    .select({ id: t.holder.id, name: t.organisation.legalName })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.clientGroupId, groupId))
    .orderBy(t.organisation.legalName)
  const holderIds = holders.map((h) => h.id)
  const subs = holderIds.length
    ? await db
        .select({
          id: t.subscription.id,
          holderId: t.subscription.holderId,
          status: t.subscription.status,
          fund: t.fund.name,
        })
        .from(t.subscription)
        .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
        .where(
          and(
            inArray(t.subscription.holderId, holderIds),
            ne(t.subscription.status, 'draft'),
            ne(t.subscription.status, 'cancelled'),
          ),
        )
        .orderBy(t.subscription.createdAt)
    : []
  return {
    holderIds,
    subscriptionIds: subs.map((s) => s.id),
    entities: holders.map((h) => ({
      holderId: h.id,
      name: h.name,
      subscriptions: subs
        .filter((s) => s.holderId === h.id)
        .map((s) => ({ id: s.id, fund: s.fund, status: s.status })),
      people: [],
    })),
  }
}

/** What a right on a scope reaches (BO-34 rule 1): the group all its entities, an entity its own. */
function reachOf(shape: Shape, scope: Scope, id: string): TeamMember['reaches'] {
  if (scope === 'client_group') {
    return { holderIds: shape.holderIds, subscriptionIds: shape.subscriptionIds }
  }
  if (scope === 'holder') {
    const e = shape.entities.find((x) => x.holderId === id)
    return { holderIds: e ? [id] : [], subscriptionIds: e?.subscriptions.map((s) => s.id) ?? [] }
  }
  return { holderIds: [], subscriptionIds: [id] }
}

const staffManages = (rights: Rights) =>
  rights.audience === 'backoffice' &&
  rights.staffRoles.some((r) => STAFF_RIGHTS[r].includes('team.manage'))

/**
 * Who reads the team: 1vest's staff (BO-32, BO-34), and a member with a right on the group or
 * one of its entities, who reads the rights that reach what they reach. A right on one
 * subscription does not show the team (D1 `Equipe`: « Ne voit pas : … l'équipe et les droits »).
 */
async function readerOf(
  db: Database | Tx,
  rights: Rights,
  groupId: string,
  shape: Shape,
): Promise<{ sees: Set<string> | 'all'; managesGroup: boolean; managesHolders: string[] } | null> {
  if (rights.audience === 'backoffice') {
    if (!rights.staffRoles.some((r) => STAFF_RIGHTS[r].includes('holder.read'))) return null
    const manages = staffManages(rights)
    return { sees: 'all', managesGroup: manages, managesHolders: manages ? shape.holderIds : [] }
  }
  if (rights.audience !== 'investor') return null
  const onGroup = rights.grants.filter((g) => g.scope === 'client_group' && g.targetId === groupId)
  const onHolders = rights.grants.filter(
    (g) => g.scope === 'holder' && shape.holderIds.includes(g.targetId),
  )
  if (onGroup.length === 0 && onHolders.length === 0) return null
  const managesGroup = onGroup.some((g) => GRANT_RIGHTS[g.role].includes('team.manage'))
  const managesHolders = managesGroup
    ? shape.holderIds
    : onHolders.filter((g) => GRANT_RIGHTS[g.role].includes('team.manage')).map((g) => g.targetId)
  return {
    sees: onGroup.length > 0 ? 'all' : new Set(onHolders.map((g) => g.targetId)),
    managesGroup,
    managesHolders,
  }
}

/** The holder a right's scope sits in; null for the group. */
const holderOfScope = (shape: Shape, scope: Scope, id: string): string | null =>
  scope === 'holder'
    ? id
    : scope === 'subscription'
      ? (shape.entities.find((e) => e.subscriptions.some((s) => s.id === id))?.holderId ?? null)
      : null

/**
 * GET …/client-groups/{id}/team (INV-72, BO-34). 1vest's staff read the whole team, its
 * invitations and its ended accesses whatever their role (BO-32), and every address as the back
 * office shows one (`mailbox`, issue #160).
 */
export async function getTeam(
  db: Database,
  rights: Rights,
  groupId: string,
  now = new Date(),
  mailbox?: string,
  /** In `core` only: the addresses as stored, for a match (BO-34's reading), never answered. */
  raw = false,
): Promise<Outcome<TeamView>> {
  if (!/^[0-9a-f-]{36}$/i.test(groupId)) return notFound()
  const shown = (email: string | null) => (raw ? email : houseAddress(email, mailbox))
  const [group] = await db
    .select({ id: t.organisation.id, name: t.organisation.legalName })
    .from(t.organisation)
    .where(and(eq(t.organisation.id, groupId), eq(t.organisation.kind, 'client_group')))
  if (!group) return notFound()
  const shape = await shapeOf(db, groupId)
  const reader = await readerOf(db, rights, groupId, shape)
  if (!reader) return notFound()
  const manages = (holderId: string | null) =>
    reader.managesGroup || (holderId !== null && reader.managesHolders.includes(holderId))

  const rows = await db
    .select({
      grant: t.accessGrant,
      name: t.appUser.displayName,
      email: t.appUser.email,
      personId: t.appUser.personId,
    })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .where(
      and(
        // In force, or ended by its date in the last year (« Accès terminés »).
        isNull(t.accessGrant.revokedAt),
        lte(t.accessGrant.startsAt, now),
        or(
          isNull(t.accessGrant.endsAt),
          gt(t.accessGrant.endsAt, new Date(now.getTime() - ENDED_LISTED_DAYS * 86_400_000)),
        ),
        isNull(t.appUser.disabledAt),
        or(
          eq(t.accessGrant.clientGroupId, groupId),
          shape.holderIds.length ? inArray(t.accessGrant.holderId, shape.holderIds) : sql`false`,
          shape.subscriptionIds.length
            ? inArray(t.accessGrant.subscriptionId, shape.subscriptionIds)
            : sql`false`,
        ),
      ),
    )
    .orderBy(t.accessGrant.startsAt)
  const giverIds = [...new Set(rows.map((r) => r.grant.grantedBy).filter(Boolean))] as string[]
  const givers = giverIds.length
    ? await db
        .select({ id: t.appUser.id, name: t.appUser.displayName, audience: t.appUser.audience })
        .from(t.appUser)
        .where(inArray(t.appUser.id, giverIds))
    : []
  const positions = await positionsOf(
    db,
    rows.map((r) => r.grant.userId),
    groupId,
    shape,
  )
  // 1vest's staff read the whole team (BO-32), whether or not they may change it.
  const managing =
    rights.audience === 'backoffice' || reader.managesGroup || reader.managesHolders.length > 0
  // A change writes a new right; its event names that right (`changeRight`).
  const changes = new Map<string, TeamMember['changed']>()
  if (managing && rows.length > 0) {
    const events = await db
      .select({
        grantId: t.timelineEvent.subjectId,
        at: t.timelineEvent.occurredAt,
        name: t.appUser.displayName,
        audience: t.appUser.audience,
      })
      .from(t.timelineEvent)
      .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
      .where(
        and(
          eq(t.timelineEvent.subjectType, 'access_grant'),
          inArray(
            t.timelineEvent.subjectId,
            rows.map((r) => r.grant.id),
          ),
          inArray(t.timelineEvent.action, ['team.right_changed', 'team.changed_by_house']),
        ),
      )
      .orderBy(desc(t.timelineEvent.occurredAt))
    for (const e of events) {
      if (changes.has(e.grantId)) continue
      changes.set(e.grantId, {
        at: e.at,
        by:
          e.audience === 'investor' && e.name
            ? { kind: 'member', name: e.name }
            : { kind: 'onevest' },
      })
    }
  }
  const powers = await powersOf(
    db,
    rows.map((r) => r.personId).filter((p): p is string => !!p),
    groupId,
    now,
  )
  const nameOfHolder = (id: string) => shape.entities.find((e) => e.holderId === id)?.name ?? ''

  const sees = (holderId: string) =>
    reader.sees === 'all' || (reader.sees as Set<string>).has(holderId)
  const subsOf = (holderId: string) =>
    shape.entities.find((e) => e.holderId === holderId)?.subscriptions.map((s) => s.id) ?? []
  const seen = (r: TeamMember['reaches']): TeamMember['reaches'] => {
    if (reader.sees === 'all') return r
    const holderIds = r.holderIds.filter(sees)
    const visible = new Set(holderIds.flatMap(subsOf))
    return { holderIds, subscriptionIds: r.subscriptionIds.filter((s) => visible.has(s)) }
  }

  const members: TeamMember[] = []
  const ended: TeamMember[] = []
  for (const r of rows) {
    const g = r.grant
    const scope = g.scope as Scope
    const id = (g.clientGroupId ?? g.holderId ?? g.subscriptionId) as string
    const reaches = reachOf(shape, scope, id)
    if (
      reader.sees !== 'all' &&
      !reaches.holderIds.some((h) => (reader.sees as Set<string>).has(h)) &&
      !(
        scope === 'subscription' &&
        (reader.sees as Set<string>).has(holderOfScope(shape, scope, id) ?? '')
      )
    ) {
      continue
    }
    const holderId = holderOfScope(shape, scope, id)
    const sub =
      scope === 'subscription'
        ? shape.entities.flatMap((e) => e.subscriptions).find((s) => s.id === id)
        : undefined
    const giver = givers.find((x) => x.id === g.grantedBy)
    const into = g.endsAt && g.endsAt <= now ? ended : members
    const own = rights.audience === 'investor' && g.userId === rights.userId
    into.push({
      grantId: g.id,
      user: {
        id: g.userId,
        name: r.name,
        email: managing ? r.email : null,
        personId: managing ? r.personId : null,
      },
      position: positions.get(g.userId) ?? null,
      role: g.role,
      scope: {
        kind: scope,
        id,
        name:
          scope === 'client_group'
            ? group.name
            : scope === 'holder'
              ? nameOfHolder(id)
              : (sub?.fund ?? ''),
        holder:
          scope === 'subscription' && holderId
            ? { id: holderId, name: nameOfHolder(holderId) }
            : null,
      },
      since: g.startsAt,
      grantedBy:
        giver && giver.audience === 'investor'
          ? { kind: 'member', name: giver.name }
          : { kind: 'onevest' },
      endsAt: g.endsAt,
      outside: scope === 'subscription',
      // A reader on some entities sees nothing of the others: not what a right reaches there, nor
      // the powers (and their evidence) accepted there.
      // « Qui voit quoi » is the manager's (BO-34 rule 5); a reader has « Ce que vous voyez ».
      reaches: managing || own ? seen(reaches) : { holderIds: [], subscriptionIds: [] },
      powers: managing
        ? (r.personId ? (powers.get(r.personId) ?? []) : []).filter((p) => sees(p.holderId))
        : [],
      changed: changes.get(g.id) ?? null,
      manageable:
        !own &&
        manages(scope === 'client_group' ? null : holderId) &&
        (scope !== 'client_group' || reader.managesGroup),
    })
  }

  const house = rights.audience === 'backoffice'
  const invitations: TeamInvitation[] = []
  if (house || reader.managesGroup || reader.managesHolders.length > 0) {
    const open = await db
      .select()
      .from(t.invitation)
      .where(
        and(
          eq(t.invitation.kind, 'colleague_by_team_admin'),
          isNull(t.invitation.acceptedAt),
          isNull(t.invitation.revokedAt),
          or(
            eq(t.invitation.clientGroupId, groupId),
            shape.holderIds.length ? inArray(t.invitation.holderId, shape.holderIds) : sql`false`,
            shape.subscriptionIds.length
              ? inArray(t.invitation.subscriptionId, shape.subscriptionIds)
              : sql`false`,
          ),
        ),
      )
      .orderBy(desc(t.invitation.createdAt))
    const senders = new Map(
      open.length
        ? (
            await db
              .select({
                id: t.appUser.id,
                name: t.appUser.displayName,
                audience: t.appUser.audience,
              })
              .from(t.appUser)
              .where(inArray(t.appUser.id, [...new Set(open.map((r) => r.invitedBy))]))
          ).map((u) => [
            u.id,
            // A member of the team is named; anyone else (1vest's staff) is « 1vest ».
            u.audience === 'investor' && u.name
              ? ({ kind: 'member', name: u.name } as const)
              : ({ kind: 'onevest' } as const),
          ])
        : [],
    )
    for (const row of open) {
      const scope: Scope = row.subscriptionId
        ? 'subscription'
        : row.holderId
          ? 'holder'
          : 'client_group'
      const id = (row.subscriptionId ?? row.holderId ?? row.clientGroupId) as string
      if (
        !house &&
        !manages(holderOfScope(shape, scope, id)) &&
        !(scope === 'client_group' && reader.managesGroup)
      )
        continue
      const state = await invitationState(db, row, now)
      if (state !== 'open' && state !== 'expired') continue
      const p = row.payload as Record<string, unknown>
      invitations.push({
        id: row.id,
        name: typeof p.name === 'string' ? p.name : null,
        position: typeof p.position === 'string' ? p.position : null,
        email: row.email,
        role: row.grantRole,
        scope: { kind: scope, id },
        outside: p.outside === true,
        endsOn: typeof p.endsOn === 'string' ? p.endsOn : null,
        state,
        sentAt: row.createdAt,
        expiresAt: row.expiresAt,
        invitedBy: senders.get(row.invitedBy) ?? null,
      })
    }
  }

  const visible =
    reader.sees === 'all'
      ? shape.entities
      : shape.entities.filter((e) => (reader.sees as Set<string>).has(e.holderId))
  if (house) {
    // BO-32: each person's powers as compliance decided them, and every address as the back
    // office shows one (#160).
    const signing = await signingOf(
      db,
      [...members, ...ended].flatMap((m) => (m.user.personId ? [m.user.personId] : [])),
      groupId,
      now,
    )
    for (const m of [...members, ...ended]) {
      m.signing = m.user.personId ? (signing.get(m.user.personId) ?? []) : []
      m.user.email = shown(m.user.email)
    }
    for (const i of invitations) i.email = shown(i.email) ?? ''
  }
  const people = await withPeople(
    db,
    visible,
    now,
    new Set(house || reader.managesGroup ? shape.holderIds : reader.managesHolders),
  )
  return ok({
    group,
    reader: { managesGroup: reader.managesGroup, managesHolders: reader.managesHolders },
    members,
    ended: house || reader.managesGroup || reader.managesHolders.length > 0 ? ended : [],
    invitations,
    entities: house
      ? people.map((e) => ({
          ...e,
          people: e.people.map((p) => ({ ...p, email: shown(p.email) })),
        }))
      : people,
    review: reader.managesGroup ? await reviewDue(db, groupId, shape) : null,
    lastReview: reader.managesGroup ? await lastReviewOf(db, groupId, shape) : null,
    ...(house
      ? {
          past: (await pastOf(db, groupId, shape.holderIds, shape.subscriptionIds, now)).map(
            (p) => ({ ...p, email: shown(p.email) }),
          ),
        }
      : {}),
  })
}

/** Each entity's people, as its file's links name them (the graph's, not rejected). */
async function withPeople(
  db: Database | Tx,
  entities: TeamEntity[],
  now: Date,
  /** Only the entities whose team the reader manages: whom to invite is theirs to know. */
  managed: Set<string>,
) {
  if (!entities.some((e) => managed.has(e.holderId))) return entities
  const today = now.toISOString().slice(0, 10)
  const rows = await db
    .select({
      holderId: t.holder.id,
      personId: t.person.id,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      email: t.person.email,
      type: t.relationship.type,
      status: t.relationship.status,
      validatedBy: t.relationship.validatedBy,
      endsOn: t.relationship.endsOn,
    })
    .from(t.relationship)
    .innerJoin(t.holder, eq(t.holder.organisationId, t.relationship.toOrganisationId))
    .innerJoin(t.person, eq(t.person.id, t.relationship.fromPersonId))
    .where(
      and(
        inArray(
          t.holder.id,
          entities.map((e) => e.holderId),
        ),
        ne(t.relationship.status, 'rejected'),
        or(isNull(t.relationship.endsOn), sql`${t.relationship.endsOn} >= ${today}`),
      ),
    )
    .orderBy(t.person.lastName, t.person.firstNames)
  return entities.map((e) => {
    if (!managed.has(e.holderId)) return e
    const people = new Map<string, TeamEntity['people'][number]>()
    for (const r of rows.filter((x) => x.holderId === e.holderId)) {
      const signs =
        (r.type === 'legal_representative' || r.type === 'authorised_signatory') &&
        r.status === 'validated' &&
        r.validatedBy !== null
      const known = people.get(r.personId)
      people.set(r.personId, {
        personId: r.personId,
        name: `${r.firstNames} ${r.lastName}`,
        email: r.email,
        powersAccepted: (known?.powersAccepted ?? false) || signs,
      })
    }
    return { ...e, people: [...people.values()] }
  })
}

/** The validated signing links of these people to the group's entities (BO-34 rule 2). */
async function powersOf(
  db: Database | Tx,
  personIds: string[],
  groupId: string,
  now: Date,
): Promise<Map<string, TeamMember['powers']>> {
  const out = new Map<string, TeamMember['powers']>()
  if (personIds.length === 0) return out
  const today = now.toISOString().slice(0, 10)
  const rows = await db
    .select({
      personId: t.relationship.fromPersonId,
      holderId: t.holder.id,
      type: t.relationship.type,
      validatedAt: t.relationship.validatedAt,
      documentId: t.relationship.sourceDocumentId,
    })
    .from(t.relationship)
    .innerJoin(t.holder, eq(t.holder.organisationId, t.relationship.toOrganisationId))
    .where(
      and(
        inArray(t.relationship.fromPersonId, [...new Set(personIds)]),
        eq(t.holder.clientGroupId, groupId),
        inArray(t.relationship.type, ['legal_representative', 'authorised_signatory']),
        eq(t.relationship.status, 'validated'),
        sql`${t.relationship.validatedBy} IS NOT NULL`,
        or(isNull(t.relationship.endsOn), sql`${t.relationship.endsOn} >= ${today}`),
      ),
    )
  for (const r of rows) {
    if (!r.personId) continue
    const list = out.get(r.personId) ?? []
    list.push({
      holderId: r.holderId,
      type: r.type as 'legal_representative' | 'authorised_signatory',
      validatedAt: r.validatedAt,
      documentId: r.documentId,
    })
    out.set(r.personId, list)
  }
  return out
}

/**
 * What each member does, as the invitation that brought them named it (« Directeur financier »,
 * E3's `inst.contact.position`); the most recent one taken.
 */
async function positionsOf(
  db: Database | Tx,
  userIds: string[],
  groupId: string,
  shape: Shape,
): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (userIds.length === 0) return out
  // Only this group's invitations: what another LP wrote about a person is that LP's.
  const rows = await db
    .select({ userId: t.invitation.acceptedBy, payload: t.invitation.payload })
    .from(t.invitation)
    .where(
      and(
        inArray(t.invitation.acceptedBy, [...new Set(userIds)]),
        or(
          eq(t.invitation.clientGroupId, groupId),
          shape.holderIds.length ? inArray(t.invitation.holderId, shape.holderIds) : sql`false`,
          shape.subscriptionIds.length
            ? inArray(t.invitation.subscriptionId, shape.subscriptionIds)
            : sql`false`,
        ),
      ),
    )
    .orderBy(desc(t.invitation.acceptedAt))
  for (const r of rows) {
    const p = r.payload as Record<string, unknown>
    if (r.userId && !out.has(r.userId) && typeof p.position === 'string' && p.position.trim()) {
      out.set(r.userId, p.position.trim())
    }
  }
  return out
}

/**
 * The review of access due (BO-34 rule 4): the latest file of the group's entities approved, or
 * update sent by the team (INV-71, D1 suite v52 12 b-d), after the team's list was last confirmed
 * (« Tout est exact ») and after the group had its first administrator: a file reviewed before
 * anyone managed the team asks nobody to confirm it.
 */
async function reviewDue(
  db: Database | Tx,
  groupId: string,
  shape: Shape,
): Promise<TeamView['review']> {
  if (shape.holderIds.length === 0) return null
  const [approved] = await db
    .select({ holderId: t.investorFile.holderId, at: t.investorFile.approvedAt })
    .from(t.investorFile)
    .where(
      and(
        inArray(t.investorFile.holderId, shape.holderIds),
        sql`${t.investorFile.approvedAt} IS NOT NULL`,
      ),
    )
    .orderBy(desc(t.investorFile.approvedAt))
    .limit(1)
  const [sent] = await db
    .select({ holderId: t.timelineEvent.holderId, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        inArray(t.timelineEvent.holderId, shape.holderIds),
        eq(t.timelineEvent.action, UPDATE_SENT),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  const byUpdate = !!sent && (!approved?.at || sent.at > approved.at)
  const file = byUpdate
    ? { holderId: sent?.holderId ?? null, at: sent?.at ?? null }
    : { holderId: approved?.holderId ?? null, at: approved?.at ?? null }
  if (!file.at || !file.holderId) return null
  const [last] = await db
    .select({ at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'client_group'),
        eq(t.timelineEvent.subjectId, groupId),
        eq(t.timelineEvent.action, 'team.access_reviewed'),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  const [firstAdmin] = await db
    .select({ at: sql<Date>`min(${t.accessGrant.startsAt})` })
    .from(t.accessGrant)
    .where(and(eq(t.accessGrant.clientGroupId, groupId), eq(t.accessGrant.role, 'team_admin')))
  const after = [last?.at, firstAdmin?.at ? new Date(firstAdmin.at) : undefined]
    .filter((d): d is Date => d instanceof Date)
    .reduce((a, b) => (a > b ? a : b), new Date(0))
  // An update the team sent asks the review once: its approval asks nothing more, unless a new
  // review of that file opened since (another update, or a file sent anew).
  // The approved entity's own last sent update: another entity's later one does not stand for it.
  const [own] =
    !byUpdate && file.holderId
      ? await db
          .select({ at: t.timelineEvent.occurredAt })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectType, 'investor_file'),
              eq(t.timelineEvent.holderId, file.holderId),
              eq(t.timelineEvent.action, UPDATE_SENT),
              lt(t.timelineEvent.occurredAt, file.at),
            ),
          )
          .orderBy(desc(t.timelineEvent.occurredAt))
          .limit(1)
      : []
  const approvalOfSent =
    !byUpdate && own
      ? !(
          await db
            .select({ seq: t.timelineEvent.seq })
            .from(t.timelineEvent)
            .where(
              and(
                eq(t.timelineEvent.subjectType, 'investor_file'),
                eq(t.timelineEvent.holderId, file.holderId),
                inArray(t.timelineEvent.action, ['file.update_due', 'file.submitted']),
                gt(t.timelineEvent.occurredAt, own.at),
                // Before that approval: an update opened after it is the next review's.
                lt(t.timelineEvent.occurredAt, file.at),
              ),
            )
            .limit(1)
        ).length
      : false
  const asked = approvalOfSent && own ? own.at : file.at
  if (asked <= after) return null
  const name = shape.entities.find((e) => e.holderId === file.holderId)?.name ?? ''
  // The changes made to the list since that file, which « Tout est exact » then follows (7a).
  const subscriptionIds = shape.entities.flatMap((e) => e.subscriptions.map((s) => s.id))
  const grants = await db
    .select({ id: t.accessGrant.id })
    .from(t.accessGrant)
    .where(
      or(
        eq(t.accessGrant.clientGroupId, groupId),
        inArray(t.accessGrant.holderId, shape.holderIds),
        subscriptionIds.length
          ? inArray(t.accessGrant.subscriptionId, subscriptionIds)
          : sql`false`,
      ),
    )
  const [counted] = grants.length
    ? await db
        .select({ n: sql<number>`count(*)::int` })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectType, 'access_grant'),
            inArray(
              t.timelineEvent.subjectId,
              grants.map((g) => g.id),
            ),
            inArray(t.timelineEvent.action, [
              'team.right_changed',
              'team.right_ended',
              'team.changed_by_house',
            ]),
            gt(t.timelineEvent.occurredAt, file.at),
          ),
        )
    : [{ n: 0 }]
  return {
    holderId: file.holderId,
    holderName: name,
    fileApprovedAt: byUpdate ? null : file.at,
    updateSentAt: byUpdate ? file.at : null,
    changes: counted?.n ?? 0,
  }
}

/** The last « Tout est exact » of the group, its author and the entity whose file it followed. */
async function lastReviewOf(
  db: Database | Tx,
  groupId: string,
  shape: Shape,
): Promise<TeamView['lastReview']> {
  const [last] = await db
    .select({
      at: t.timelineEvent.occurredAt,
      holderId: t.timelineEvent.holderId,
      by: t.appUser.displayName,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'client_group'),
        eq(t.timelineEvent.subjectId, groupId),
        eq(t.timelineEvent.action, 'team.access_reviewed'),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  if (!last) return null
  const holderName = shape.entities.find((e) => e.holderId === last.holderId)?.name ?? ''
  return { at: last.at, by: last.by ?? '', holderName }
}

/** POST …/client-groups/{id}/team/review « Tout est exact » (BO-34 rule 4): the list confirmed. */
export async function confirmReview(
  db: Database,
  w: Writer,
  groupId: string,
): Promise<Outcome<{ reviewedAt: Date }>> {
  if (!/^[0-9a-f-]{36}$/i.test(groupId)) return notFound()
  const decision = await authorize(db, w.rights, 'team.manage', {
    kind: 'client_group',
    id: groupId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor') return forbidden()
  return atomically(db, async (tx) => {
    const due = await reviewDue(tx, groupId, await shapeOf(tx, groupId))
    if (!due) return wrongStatus('not_due')
    await record(tx, w, {
      subjectType: 'client_group',
      subjectId: groupId,
      holderId: due.holderId,
      action: 'team.access_reviewed',
      after: {
        holderId: due.holderId,
        fileApprovedAt: due.fileApprovedAt?.toISOString() ?? null,
        updateSentAt: due.updateSentAt?.toISOString() ?? null,
      },
    })
    return ok({ reviewedAt: w.now })
  })
}

/** A change of the team, as the code confirms it and the write checks it again. */
export type TeamAct =
  | { kind: 'invite'; member: NewMember }
  | { kind: 'change'; grantId: string; to: RightTo }
  | { kind: 'end'; grantId: string }
  /** « Annuler l'invitation » (D1 suite v52): with a code; « Renvoyer » needs none. */
  | { kind: 'cancel_invitation'; invitationId: string }

/** What a right becomes: a role on one scope, until a day for an outside adviser. */
export type RightTo = {
  role: GrantRole
  clientGroupId?: string | null
  holderId?: string | null
  subscriptionId?: string | null
  endsOn?: string | null
}

/** The words a code is sealed for: a code asked for one change never confirms another. */
export function teamAct(act: TeamAct): string {
  if (act.kind === 'end') return `team:end:${act.grantId}`
  if (act.kind === 'cancel_invitation') return `team:cancel_invitation:${act.invitationId}`
  if (act.kind === 'change') {
    const { role, clientGroupId, holderId, subscriptionId, endsOn } = act.to
    return `team:change:${act.grantId}:${role}:${clientGroupId ?? ''}:${holderId ?? ''}:${subscriptionId ?? ''}:${endsOn ?? ''}`
  }
  const m = act.member
  return `team:invite:${normaliseEmail(m.email ?? '')}:${m.name?.trim() ?? ''}:${m.role}:${m.clientGroupId ?? ''}:${m.holderId ?? ''}:${m.subscriptionId ?? ''}:${m.outside ? 1 : 0}:${m.endsOn ?? ''}:${m.personId ?? ''}:${m.locale ?? ''}:${m.message ?? ''}`
}

type Located = {
  grant: typeof t.accessGrant.$inferSelect
  groupId: string
  /** The holder the right's scope sits in; null for the group. */
  holderId: string | null
}

/** A right in force, and where it sits. */
async function grantOf(
  db: Database | Tx,
  grantId: string,
  now: Date,
  /** A right its end date ended (not revoked): « Accorder de nouveau » (D1 suite v52). */
  ended = false,
): Promise<Located | null> {
  if (!/^[0-9a-f-]{36}$/i.test(grantId)) return null
  const [g] = await db
    .select()
    .from(t.accessGrant)
    .where(
      and(
        eq(t.accessGrant.id, grantId),
        ended
          ? and(
              endedBy(now),
              gt(t.accessGrant.endsAt, new Date(now.getTime() - ENDED_LISTED_DAYS * 86_400_000)),
            )
          : inForce(now),
      ),
    )
  if (!g) return null
  if (ended) {
    // Granted again only to an account still open, as « Accès terminés » lists it.
    const [u] = await db
      .select({ disabledAt: t.appUser.disabledAt })
      .from(t.appUser)
      .where(eq(t.appUser.id, g.userId))
    if (!u || u.disabledAt) return null
  }
  if (g.clientGroupId) return { grant: g, groupId: g.clientGroupId, holderId: null }
  const holderId =
    g.holderId ??
    (
      await db
        .select({ holderId: t.subscription.holderId })
        .from(t.subscription)
        .where(eq(t.subscription.id, g.subscriptionId as string))
    )[0]?.holderId ??
    null
  if (!holderId) return null
  const [h] = await db
    .select({ group: t.holder.clientGroupId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  return h?.group ? { grant: g, groupId: h.group, holderId } : null
}

const target = (holderId: string | null, groupId: string) =>
  holderId
    ? ({ kind: 'holder', id: holderId } as const)
    : ({ kind: 'client_group', id: groupId } as const)

/**
 * Whether ending a team administrator's right leaves the group without one (BO-34 rule 6): the
 * LP never removes its last administrator; 1vest may, when its only administrator has left.
 */
async function lastAdmin(db: Database | Tx, located: Located, now: Date): Promise<boolean> {
  if (located.grant.role !== 'team_admin' || located.grant.scope !== 'client_group') return false
  const others = await db
    .select({ id: t.accessGrant.id })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .where(
      and(
        isNull(t.appUser.disabledAt),
        eq(t.accessGrant.clientGroupId, located.groupId),
        eq(t.accessGrant.role, 'team_admin'),
        ne(t.accessGrant.id, located.grant.id),
        inForce(now),
      ),
    )
    .limit(1)
  return others.length === 0
}

/**
 * Checks a change or an end of a right before anything is written: the caller manages the team
 * where the right sits now and where it goes; the new scope belongs to the same group; the roles
 * a scope takes (rule 1); a signatory's powers (rule 2); the last administrator (rule 6). Answers
 * the right as it stands and, for a change, where it goes.
 */
async function checkRight(
  db: Database | Tx,
  w: Writer,
  act: Extract<TeamAct, { kind: 'change' | 'end' }>,
): Promise<
  Outcome<{ located: Located; to: (RightTo & { holderId: string | null; scope: Scope }) | null }>
> {
  // « Accorder de nouveau » (D1 suite v52): a right its end date ended is granted again by a change.
  const ended = act.kind === 'change' && !(await grantOf(db, act.grantId, w.now))
  const located = await grantOf(db, act.grantId, w.now, ended)
  if (!located) return notFound()
  const now = await authorize(
    db,
    w.rights,
    'team.manage',
    target(located.holderId, located.groupId),
  )
  if (!now.allowed) return now.status === 404 ? notFound() : forbidden()
  const byHouse = w.rights.audience === 'backoffice'
  if (act.kind === 'end') {
    // D3 v226 `BO-34-acces-etats` 3: 1vest too names another administrator first.
    if (await lastAdmin(db, located, w.now)) return invalid({ grant: 'last_team_admin' })
    // D1 suite v52 1 b, 1 c: one's own right is ended by another manager, or by 1vest.
    if (!byHouse && located.grant.userId === w.rights.userId) return invalid({ grant: 'own_right' })
    return ok({ located, to: null })
  }
  const to = act.to
  const targets = [to.clientGroupId, to.holderId, to.subscriptionId].filter(Boolean)
  if (targets.length !== 1) return invalid({ scope: 'one_of_group_entity_subscription' })
  const scope: Scope = to.subscriptionId ? 'subscription' : to.holderId ? 'holder' : 'client_group'
  if (!(t.grantRole.enumValues as readonly string[]).includes(to.role))
    return invalid({ role: 'unknown' })
  if (!ROLES_ON[scope].includes(to.role)) return invalid({ role: `not_on_${scope}` })
  // Rule 1 [D]: one subscription is an outside adviser's scope, until a date; on the group or an
  // entity the end is optional (D1 suite v52 « Modifier le droit »).
  if (scope === 'subscription' && !to.endsOn) return invalid({ endsOn: 'required' })
  // « Accorder de nouveau » opens « Modifier le droit » with a new end date, required (D1 suite v52).
  if (ended && !to.endsOn) return invalid({ endsOn: 'required' })
  if (to.endsOn) {
    if (!isDay(to.endsOn)) return invalid({ endsOn: 'invalid' })
    if (endOfDay(to.endsOn) <= w.now) return invalid({ endsOn: 'in_the_past' })
  }
  if ((located.grant.scope === 'subscription') !== (scope === 'subscription')) {
    return invalid({ scope: 'outside_stays_on_one_subscription' })
  }
  let holderId: string | null = null
  if (scope === 'client_group') {
    if (to.clientGroupId !== located.groupId) return invalid({ scope: 'not_this_group' })
  } else {
    holderId =
      scope === 'holder'
        ? (to.holderId as string)
        : ((
            await db
              .select({ holderId: t.subscription.holderId })
              .from(t.subscription)
              .where(eq(t.subscription.id, to.subscriptionId as string))
          )[0]?.holderId ?? null)
    if (!holderId) return invalid({ scope: 'not_this_group' })
    const [h] = await db
      .select({ group: t.holder.clientGroupId })
      .from(t.holder)
      .where(eq(t.holder.id, holderId))
    if (h?.group !== located.groupId) return invalid({ scope: 'not_this_group' })
  }
  const there = await authorize(db, w.rights, 'team.manage', target(holderId, located.groupId))
  if (!there.allowed) return forbidden()
  const same =
    to.role === located.grant.role &&
    scope === located.grant.scope &&
    (to.clientGroupId ?? to.holderId ?? to.subscriptionId) ===
      (located.grant.clientGroupId ?? located.grant.holderId ?? located.grant.subscriptionId) &&
    (to.endsOn ?? null) === (located.grant.endsAt ? dayBefore(located.grant.endsAt) : null)
  if (same && !ended) return invalid({ role: 'unchanged' })
  if (to.role === 'signatory') {
    const [u] = await db
      .select({ personId: t.appUser.personId, email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, located.grant.userId))
    const refusal = u?.personId
      ? await signatoryRefusal(db, u.personId, holderId as string, u.email, w.now)
      : 'powers_not_accepted'
    if (refusal) return invalid({ role: refusal })
  }
  if (!ended && to.role !== 'team_admin' && (await lastAdmin(db, located, w.now))) {
    return invalid({ grant: 'last_team_admin' })
  }
  if (
    !ended &&
    located.grant.role === 'team_admin' &&
    (scope !== 'client_group' || to.endsOn) &&
    (await lastAdmin(db, located, w.now))
  ) {
    return invalid({ grant: 'last_team_admin' })
  }
  if (!byHouse && located.grant.userId === w.rights.userId) return invalid({ grant: 'own_right' })
  return ok({ located, to: { ...to, holderId, scope } })
}

/** The last day a right holds: its end is midnight UTC after it (`endOfDay`). */
const dayBefore = (end: Date) => new Date(end.getTime() - 86_400_000).toISOString().slice(0, 10)

/**
 * A change by 1vest adds or widens a right (BO-34 rule 3: then the LP's written request is
 * attached): a right granted again after its end; a role that may do anything the old one could
 * not (`GRANT_RIGHTS`: the roles are not nested, a team administrator does not prepare); a reach
 * not inside the old one (the group also covers the entities to come); an end removed or later.
 */
function widens(
  from: typeof t.accessGrant.$inferSelect,
  to: RightTo & { scope: Scope },
  now: Date,
  shape: Shape,
): boolean {
  if (from.endsAt && from.endsAt <= now) return true
  const could = new Set<string>(GRANT_RIGHTS[from.role])
  if (GRANT_RIGHTS[to.role].some((action) => !could.has(action))) return true
  const fromScope = from.scope as Scope
  if (to.scope === 'client_group' && fromScope !== 'client_group') return true
  const was = reachOf(
    shape,
    fromScope,
    (from.clientGroupId ?? from.holderId ?? from.subscriptionId) as string,
  )
  const will = reachOf(
    shape,
    to.scope,
    (to.clientGroupId ?? to.holderId ?? to.subscriptionId) as string,
  )
  if (will.holderIds.some((h) => !was.holderIds.includes(h))) return true
  if (will.subscriptionIds.some((x) => !was.subscriptionIds.includes(x))) return true
  if (from.endsAt && (!to.endsOn || endOfDay(to.endsOn) > from.endsAt)) return true
  return false
}

/** How a change is confirmed: by the team administrator's code, or by 1vest's reason. */
export type TeamConfirmation = Confirmation & {
  /** BO-34 rule 3: why 1vest changes the LP's rights, and its written request. */
  reason?: string | null
  evidenceDocumentId?: string | null
}

/**
 * POST …/client-groups/{id}/team/code (INV-72): the code that confirms one change of the team,
 * by e-mail to the team administrator, ten minutes, three attempts, sealed for that change. No
 * code goes for a change that cannot be made: the refusal names what is wrong. Answers the
 * masked address and the end of validity; the code itself only to the domain's caller (`code`).
 */
export async function requestTeamCode(
  db: Database,
  w: Writer,
  config: InvitationConfig,
  groupId: string,
  act: TeamAct,
  secret: string,
): Promise<Outcome<{ to: string; expiresAt: Date; code: string }>> {
  if (w.rights.audience !== 'investor') return forbidden()
  const checked = await checkAct(db, w, config, groupId, act)
  if (!checked.ok) return checked
  return atomically(db, async (tx) => {
    const [asked] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.signatureCode)
      .where(
        and(
          eq(t.signatureCode.clientGroupId, groupId),
          eq(t.signatureCode.userId, w.rights.userId),
          sql`${t.signatureCode.createdAt} > ${new Date(w.now.getTime() - 3_600_000).toISOString()}::timestamptz`,
        ),
      )
    if ((asked?.n ?? 0) >= CODES_PER_ORDER_PER_HOUR) return tooMany()
    const [user] = await tx
      .select({ email: t.appUser.email, locale: t.appUser.locale })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    if (!user) return notFound()
    const id = crypto.randomUUID()
    const code = newCode()
    const expiresAt = new Date(w.now.getTime() + CODE_VALID_MINUTES * 60_000)
    await spendCodes(tx, w.now, { clientGroupId: groupId }, 'team', w.rights.userId)
    await tx.insert(t.signatureCode).values({
      id,
      clientGroupId: groupId,
      userId: w.rights.userId,
      purpose: 'team',
      codeHash: digest(secret, 'code', `${teamAct(act)}:${id}:${code}`),
      expiresAt,
      createdAt: w.now,
    })
    await tx.insert(t.outboxMessage).values({
      channel: 'email',
      recipientUserId: w.rights.userId,
      recipientAddress: user.email,
      template: 'signature-code',
      persona: personaOf(user.email),
      sendingApp: 'investor',
      params: {
        locale: user.locale,
        requestedAt: w.now.toISOString(),
        validMinutes: String(CODE_VALID_MINUTES),
        mode: 'team',
        sealed: seal(secret, { code }),
      },
      createdAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'client_group',
      subjectId: groupId,
      action: 'team.code_sent',
      after: { act: act.kind, expiresAt: expiresAt.toISOString() },
      staffOnly: true,
    })
    return ok({ to: maskAddress(user.email, 5), expiresAt, code })
  })
}

/** Checks a change of the group's team without writing it: the code's and the write's rules. */
async function checkAct(
  db: Database,
  w: Writer,
  config: InvitationConfig,
  groupId: string,
  act: TeamAct,
): Promise<Outcome<null>> {
  if (act.kind === 'invite') {
    // The invitation's rules are `inviteMember`'s: they run here on a transaction rolled back.
    const dry = await dryRun(db, (tx) =>
      inviteMember(tx as unknown as Database, w, config, act.member),
    )
    if (!dry.ok) return dry
    const group = await groupOfMember(db, act.member)
    return group === groupId ? ok(null) : notFound()
  }
  if (act.kind === 'cancel_invitation') {
    const found = await invitationToCancel(db, w, act.invitationId)
    if (!found.ok) return found
    return found.value.groupId === groupId ? ok(null) : notFound()
  }
  const checked = await checkRight(db, w, act)
  if (!checked.ok) return checked
  return checked.value.located.groupId === groupId ? ok(null) : notFound()
}

/** An E4 still open, of a team the caller manages, and its group. */
async function invitationToCancel(
  db: Database | Tx,
  w: Writer,
  invitationId: string,
): Promise<Outcome<{ groupId: string }>> {
  if (!/^[0-9a-f-]{36}$/i.test(invitationId)) return notFound()
  const [row] = await db.select().from(t.invitation).where(eq(t.invitation.id, invitationId))
  if (!row || row.kind !== 'colleague_by_team_admin') return notFound()
  const { placeOf } = await import('../invitations/state')
  const place = await placeOf(db, row)
  if (!place) return notFound()
  const may = await authorize(db, w.rights, 'team.manage', target(place.holderId, place.groupId))
  if (!may.allowed) return may.status === 404 ? notFound() : forbidden()
  const state = await invitationState(db, row, w.now)
  if (state !== 'open' && state !== 'expired') return wrongStatus(state)
  return ok({ groupId: place.groupId })
}

/**
 * POST …/invitations/{id}/actions/revoke from the investor portal (INV-72 « Annuler
 * l'invitation », D1 suite v52): the team administrator's code confirms it; the link ends.
 */
export async function cancelInvitation(
  db: Database,
  w: Writer,
  config: InvitationConfig,
  invitationId: string,
  how: TeamConfirmation,
  secret: string,
): Promise<Outcome<InvitationView>> {
  const { manage } = await import('../invitations/service')
  // An E3 of the group (1vest's invitation of the LP's contact) is revoked as before, no code.
  if (/^[0-9a-f-]{36}$/i.test(invitationId)) {
    const [row] = await db
      .select({ kind: t.invitation.kind })
      .from(t.invitation)
      .where(eq(t.invitation.id, invitationId))
    if (row && row.kind !== 'colleague_by_team_admin')
      return manage(db, w, config, invitationId, 'revoke')
  }
  const found = await invitationToCancel(db, w, invitationId)
  if (!found.ok) return found
  const act: TeamAct = { kind: 'cancel_invitation', invitationId }
  const proof = await confirmed(db, w, found.value.groupId, act, how, secret, false)
  if (!proof.ok) return proof
  return atomically(db, async (tx) => {
    if (proof.value) await consumeConfirmation(tx, proof.value, w.now)
    return manage(tx as unknown as Database, w, config, invitationId, 'revoke')
  })
}

class RolledBack<T> extends Error {
  constructor(readonly outcome: Outcome<T>) {
    super('rolled back')
  }
}

/** Runs a write in a transaction always rolled back, and answers its outcome. */
async function dryRun<T>(db: Database, fn: (tx: Tx) => Promise<Outcome<T>>): Promise<Outcome<T>> {
  try {
    await db.transaction(async (tx) => {
      await lockRegister(tx)
      throw new RolledBack(await fn(tx as Tx))
    })
  } catch (e) {
    if (e instanceof RolledBack) return e.outcome as Outcome<T>
    throw e
  }
  return notFound()
}

async function groupOfMember(db: Database, m: NewMember): Promise<string | null> {
  const { placeOf } = await import('../invitations/state')
  return (await placeOf(db, m))?.groupId ?? null
}

/**
 * A change of the team, confirmed: by the team administrator's code (investor), or by 1vest
 * with a reason and, when it adds or widens a right, the LP's written request (back office).
 */
async function confirmed(
  db: Database,
  w: Writer,
  groupId: string,
  act: TeamAct,
  how: TeamConfirmation,
  secret: string,
  widening: boolean,
): Promise<Outcome<{ codeId: string | null; challengeId?: string | null } | null>> {
  if (w.rights.audience === 'backoffice') {
    if (!how.reason?.trim()) return invalid({ reason: 'required' })
    if (widening) {
      if (!how.evidenceDocumentId) return invalid({ evidenceDocumentId: 'required' })
      if (!(await evidenceOf(db, how.evidenceDocumentId, groupId))) {
        return invalid({ evidenceDocumentId: 'not_of_this_client' })
      }
    }
    return ok(null)
  }
  if (how.method === 'face_id') return invalid({ method: 'invalid' })
  return checkConfirmation(db, w, { clientGroupId: groupId }, 'team', how, secret, teamAct(act))
}

/**
 * POST …/client-groups/{id}/team/invitations (INV-72 « Envoyer l'invitation »): E4 to a colleague
 * or an outside adviser, as `inviteMember` sends it, once the team administrator's code confirms
 * it. From the back office, `inviteMember`'s own rule (a reason and the LP's request) holds.
 */
export async function inviteToTeam(
  db: Database,
  w: Writer,
  config: InvitationConfig,
  member: NewMember,
  how: TeamConfirmation,
  secret: string,
): Promise<Outcome<InvitationView>> {
  if (w.rights.audience !== 'investor') return inviteMember(db, w, config, member)
  const groupId = await groupOfMember(db, member)
  if (!groupId) return notFound()
  const act: TeamAct = { kind: 'invite', member }
  const checked = await checkAct(db, w, config, groupId, act)
  if (!checked.ok) return checked
  const proof = await confirmed(db, w, groupId, act, how, secret, false)
  if (!proof.ok) return proof
  // The code is used in the invitation's own transaction: a refused invitation leaves it unused.
  return atomically(db, async (tx) => {
    if (proof.value) await consumeConfirmation(tx, proof.value, w.now)
    return inviteMember(tx as unknown as Database, w, config, member)
  })
}

export type RightView = {
  grantId: string
  role: GrantRole
  scope: Scope
  targetId: string
  since: Date
  endsAt: Date | null
}

const rightView = (g: typeof t.accessGrant.$inferSelect): RightView => ({
  grantId: g.id,
  role: g.role,
  scope: g.scope as Scope,
  targetId: (g.clientGroupId ?? g.holderId ?? g.subscriptionId) as string,
  since: g.startsAt,
  endsAt: g.endsAt,
})

/**
 * POST …/grants/{id}/actions/change (INV-72 « Modifier le droit », BO-34): the right ends now and
 * a new one starts, with the role, scope and end asked, granted by the caller.
 */
export async function changeRight(
  db: Database,
  w: Writer,
  grantId: string,
  to: RightTo,
  how: TeamConfirmation,
  secret: string,
): Promise<Outcome<RightView>> {
  const act: TeamAct = { kind: 'change', grantId, to }
  const checked = await checkRight(db, w, act)
  if (!checked.ok) return checked
  const { located } = checked.value
  const next = checked.value.to as RightTo & { holderId: string | null; scope: Scope }
  const proof = await confirmed(
    db,
    w,
    located.groupId,
    act,
    how,
    secret,
    widens(located.grant, next, w.now, await shapeOf(db, located.groupId)),
  )
  if (!proof.ok) return proof
  return atomically(db, async (tx) => {
    // Checked again inside the write: another change may have come between.
    const again = await checkRight(tx, w, act)
    if (!again.ok) return again
    if (proof.value) await consumeConfirmation(tx, proof.value, w.now)
    await tx.update(t.accessGrant).set({ revokedAt: w.now }).where(eq(t.accessGrant.id, grantId))
    const [row] = await tx
      .insert(t.accessGrant)
      .values({
        userId: located.grant.userId,
        scope: next.scope,
        clientGroupId: next.scope === 'client_group' ? (next.clientGroupId as string) : null,
        holderId: next.scope === 'holder' ? (next.holderId as string) : null,
        subscriptionId: next.scope === 'subscription' ? (next.subscriptionId as string) : null,
        role: next.role,
        startsAt: w.now,
        endsAt: next.endsOn ? endOfDay(next.endsOn) : null,
        grantedBy: w.rights.userId,
        createdAt: w.now,
      })
      .returning()
    const created = row as typeof t.accessGrant.$inferSelect
    await record(tx, w, {
      subjectType: 'access_grant',
      subjectId: created.id,
      holderId: located.holderId ?? next.holderId,
      action: w.rights.audience === 'backoffice' ? 'team.changed_by_house' : 'team.right_changed',
      before: rightView(located.grant),
      after: { ...rightView(created), evidenceDocumentId: how.evidenceDocumentId ?? null },
      reason: how.reason?.trim() || null,
    })
    await told(tx, w, located.groupId, created.id)
    return ok(rightView(created))
  })
}

/** POST …/grants/{id}/actions/end (INV-72 « Retirer l'accès », BO-34): the right ends now. */
export async function endRight(
  db: Database,
  w: Writer,
  grantId: string,
  how: TeamConfirmation,
  secret: string,
): Promise<Outcome<RightView>> {
  const act: TeamAct = { kind: 'end', grantId }
  const checked = await checkRight(db, w, act)
  if (!checked.ok) return checked
  const { located } = checked.value
  const proof = await confirmed(db, w, located.groupId, act, how, secret, false)
  if (!proof.ok) return proof
  return atomically(db, async (tx) => {
    const again = await checkRight(tx, w, act)
    if (!again.ok) return again
    if (proof.value) await consumeConfirmation(tx, proof.value, w.now)
    const [row] = await tx
      .update(t.accessGrant)
      .set({ revokedAt: w.now })
      .where(eq(t.accessGrant.id, grantId))
      .returning()
    await record(tx, w, {
      subjectType: 'access_grant',
      subjectId: grantId,
      holderId: located.holderId,
      action: w.rights.audience === 'backoffice' ? 'team.changed_by_house' : 'team.right_ended',
      before: rightView(located.grant),
      after: { revokedAt: w.now.toISOString() },
      reason: how.reason?.trim() || null,
    })
    await told(tx, w, located.groupId, grantId)
    return ok(rightView(row as typeof t.accessGrant.$inferSelect))
  })
}

/** BO-34 rule 3: a change by 1vest is told to the LP's team administrators (N15). */
async function told(tx: Tx, w: Writer, groupId: string, grantId: string) {
  if (w.rights.audience !== 'backoffice') return
  await notify(tx, w, await teamAdminsOf(tx, groupId), {
    code: 'N15',
    subjectType: 'access_grant',
    subjectId: grantId,
    target: '/team',
  })
}
