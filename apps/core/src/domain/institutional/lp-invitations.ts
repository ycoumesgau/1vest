import { and, asc, desc, eq, inArray, isNull, notInArray, or, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { normaliseEmail } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible, visibleHolder } from '../demo/visitors'
import { ANSWER_LIMITS, addressRefusal, type InvitationConfig } from '../invitations/service'
import { insideDemoMailbox, shownAddress } from '../outbox/mailbox'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, Refused } from '../outcome'
import { actLocked, move, openInstitutional } from '../subscriptions/service'
import { record, type Tx, type Writer } from '../write'

/**
 * BO-23 « Inviter un investisseur institutionnel » (D3 v152 `BO-23-nouvelle`, v226
 * `BO-23-invitation-etats`): the sales side invites an LP contact to start a subscription of a
 * group in an institutional fund, for a group of the house or a new one, and follows what it sent.
 * The form's read, the sending in one transaction, and what a revoked start link does to its
 * subscription.
 */

type Subscription = typeof t.subscription.$inferSelect

/** The funds an institutional investor is invited to: open, for professional or well-informed investors. */
const INSTITUTIONAL_ACCESS = ['professional_fps', 'well_informed_raif']

export type Contact = {
  name: string
  /** As the back office may show it (issue #160, point 8). */
  email: string
  position: string | null
  /** « A un accès depuis le … »; null: « Pas encore d'accès à l'espace investisseur ». */
  accessSince: Date | null
}

export type InvitationRow = {
  subscriptionId: string
  reference: string
  group: { id: string; name: string }
  fund: { id: string; name: string }
  amount: number | null
  /**
   * `to_invite`: an institutional subscription with no start link yet (a Salesforce opportunity,
   * « À inviter »); `revoked`: its link revoked, the subscription cancelled with it.
   */
  state: 'to_invite' | 'sent' | 'accepted' | 'expired' | 'revoked'
  status: Subscription['status']
  /** A Salesforce opportunity's subscription: « Opportunité Salesforce du … ». */
  fromSalesforce: boolean
  createdAt: Date
  /** The current link: who it went to, when first sent, last sent again, taken, expired, revoked. */
  invitation: {
    id: string
    contact: string | null
    /** The contact already has an account: the link opens the subscription. */
    hasAccess: boolean
    sentAt: Date
    resentAt: Date | null
    acceptedAt: Date | null
    expiresAt: Date
    revokedAt: Date | null
    revokedBy: string | null
  } | null
}

export type InvitationsView = {
  asOf: Date
  groups: { id: string; name: string; contacts: Contact[] }[]
  funds: { id: string; name: string }[]
  rows: InvitationRow[]
}

/** BO-23 is the sales side's: the role that creates client groups (D3 v226, frame 1). */
async function sends(db: Database | Tx, rights: Rights): Promise<boolean> {
  if (rights.audience !== 'backoffice') return false
  return (await authorize(db, rights, 'client_group.create', { kind: 'house' })).allowed
}

/** « Comparaison sans casse ni accents » [P] (D3 v226, frame 2), spaces collapsed. */
export function groupKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The invitation's message: as long as E4's (`ANSWER_LIMITS`), the other link a person sends. */
export const MESSAGE_MAX = ANSWER_LIMITS.message

/** A new group's name: room for any legal name, never a page of text. */
const GROUP_NAME_MAX = 200

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** The form's lists and « Invitations envoyées », for the sales side. */
export async function readInvitations(
  db: Database,
  rights: Rights,
  config: Pick<InvitationConfig, 'mailbox'>,
  now = new Date(),
): Promise<Outcome<InvitationsView>> {
  if (!(await sends(db, rights))) return forbidden()
  const groups = await db
    .select({ id: t.organisation.id, name: t.organisation.legalName })
    .from(t.organisation)
    .where(and(eq(t.organisation.kind, 'client_group'), visible([t.organisation.visitorId])))
    .orderBy(asc(t.organisation.legalName))
  const funds = await db
    .select({ id: t.fund.id, name: t.fund.name })
    .from(t.fund)
    .where(
      and(
        eq(t.fund.openForSubscription, true),
        eq(t.fund.adviserOnly, false),
        inArray(t.fund.investorAccess, INSTITUTIONAL_ACCESS),
      ),
    )
    .orderBy(asc(t.fund.name))
  const contacts = await contactsOf(
    db,
    groups.map((g) => g.id),
    config.mailbox,
    now,
  )
  return ok({
    asOf: now,
    groups: groups.map((g) => ({ ...g, contacts: contacts.get(g.id) ?? [] })),
    funds,
    rows: await rowsOf(db, now),
  })
}

/** The group a grant or an invitation is on: its own, its entity's, its subscription's. */
const groupOf = (
  clientGroupId: typeof t.accessGrant.clientGroupId | typeof t.invitation.clientGroupId,
) =>
  sql<string>`coalesce(${clientGroupId}, ${t.holder.clientGroupId}, ${t.subscription.clientGroupId})`

/**
 * « Les personnes déjà rattachées à … » (D3 v152 `BO-23-nouvelle`): the people with a right in
 * force on the group, an entity or a subscription of it, since their first; then the people an
 * invitation of the group named who have no account yet. The address as the back office shows it.
 */
async function contactsOf(
  db: Database,
  groupIds: string[],
  mailbox: string | undefined,
  now: Date,
): Promise<Map<string, Contact[]>> {
  const out = new Map<string, Contact[]>()
  if (groupIds.length === 0) return out
  const granted = await db
    .select({
      groupId: groupOf(t.accessGrant.clientGroupId),
      userId: t.appUser.id,
      name: t.appUser.displayName,
      email: t.appUser.email,
      since: sql<Date>`min(${t.accessGrant.startsAt})`.mapWith(t.accessGrant.startsAt),
    })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .leftJoin(t.holder, eq(t.holder.id, t.accessGrant.holderId))
    .leftJoin(t.subscription, eq(t.subscription.id, t.accessGrant.subscriptionId))
    .where(
      and(
        isNull(t.accessGrant.revokedAt),
        sql`${t.accessGrant.startsAt} <= ${now}`,
        or(isNull(t.accessGrant.endsAt), sql`${t.accessGrant.endsAt} > ${now}`),
        isNull(t.appUser.disabledAt),
        visible([t.appUser.visitorId, t.holder.visitorId, t.subscription.visitorId]),
      ),
    )
    .groupBy(
      groupOf(t.accessGrant.clientGroupId),
      t.appUser.id,
      t.appUser.displayName,
      t.appUser.email,
    )
  const invited = await db
    .select({
      groupId: groupOf(t.invitation.clientGroupId),
      email: t.invitation.email,
      payload: t.invitation.payload,
      acceptedBy: t.invitation.acceptedBy,
      marked: sql<boolean>`(${t.invitation.subscriptionId} IS NOT NULL OR ${t.invitation.holderId} IS NOT NULL)`,
    })
    .from(t.invitation)
    .leftJoin(t.holder, eq(t.holder.id, t.invitation.holderId))
    .leftJoin(t.subscription, eq(t.subscription.id, t.invitation.subscriptionId))
    .where(
      and(
        inArray(t.invitation.kind, ['lp_by_sales', 'colleague_by_team_admin']),
        visible([t.holder.visitorId, t.subscription.visitorId]),
      ),
    )
    .orderBy(desc(t.invitation.createdAt))
  // What a person does, as the most recent invitation of the group they took named it.
  const positions = new Map<string, string>()
  for (const i of invited) {
    const position = text(i.payload.position)
    const key = `${i.groupId}:${i.acceptedBy}`
    if (i.acceptedBy && position && !positions.has(key)) positions.set(key, position)
  }
  const wanted = new Set(groupIds)
  const seen = new Set<string>()
  // A start link goes to the demo mailbox only (rule 9): a person at another address, whose
  // address the back office masks, cannot be chosen.
  const add = (groupId: string, c: Contact, email: string) => {
    if (!wanted.has(groupId) || seen.has(`${groupId}:${email}`)) return
    if (!mailbox || !insideDemoMailbox(email, mailbox)) return
    seen.add(`${groupId}:${email}`)
    out.set(groupId, [...(out.get(groupId) ?? []), c])
  }
  for (const g of granted.sort((a, b) => a.since.getTime() - b.since.getTime())) {
    add(
      g.groupId,
      {
        name: g.name,
        email: shownAddress(g.email, mailbox),
        position: positions.get(`${g.groupId}:${g.userId}`) ?? null,
        accessSince: g.since,
      },
      normaliseEmail(g.email),
    )
  }
  for (const i of invited) {
    const name = text(i.payload.name)
    if (i.acceptedBy || !name) continue
    // An invitation carries no visitor mark: a person still invited is shown through the order
    // or the entity they were invited to, whose mark the filter reads; one invited to the whole
    // group (E4) may be another visitor's, and is not offered.
    if (!i.marked) continue
    add(
      i.groupId,
      {
        name,
        email: shownAddress(i.email, mailbox),
        position: text(i.payload.position),
        accessSince: null,
      },
      normaliseEmail(i.email),
    )
  }
  return out
}

/**
 * « Invitations envoyées » (D3 v226, frame 6): the institutional subscriptions of the house still
 * to invite, and those a start link went to, the most recent first. A subscription refused or
 * cancelled is no longer listed.
 */
async function rowsOf(db: Database, now: Date): Promise<InvitationRow[]> {
  const subs = await db
    .select({
      sub: t.subscription,
      group: t.organisation.legalName,
      fund: t.fund.name,
    })
    .from(t.subscription)
    .innerJoin(t.organisation, eq(t.organisation.id, t.subscription.clientGroupId))
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .where(
      and(
        eq(t.subscription.channel, 'institutional'),
        notInArray(t.subscription.status, ['rejected']),
        visible([t.subscription.visitorId]),
        visibleHolder(t.subscription.holderId),
      ),
    )
  if (subs.length === 0) return []
  const links = await db
    .select()
    .from(t.invitation)
    .where(
      and(
        eq(t.invitation.kind, 'lp_by_sales'),
        inArray(
          t.invitation.subscriptionId,
          subs.map((s) => s.sub.id),
        ),
      ),
    )
    .orderBy(asc(t.invitation.createdAt))
  const ids = links.map((l) => l.id)
  // A link revoked by « Renvoyer » is the same invitation sent again; by « Révoquer », its end.
  const ends = ids.length
    ? await db
        .select({
          id: t.timelineEvent.subjectId,
          action: t.timelineEvent.action,
          by: t.appUser.displayName,
        })
        .from(t.timelineEvent)
        .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
        .where(
          and(
            eq(t.timelineEvent.subjectType, 'invitation'),
            inArray(t.timelineEvent.subjectId, ids),
            inArray(t.timelineEvent.action, ['invitation.resent', 'invitation.revoked']),
          ),
        )
    : []
  const resent = new Set(ends.filter((e) => e.action === 'invitation.resent').map((e) => e.id))
  const revokedBy = new Map(
    ends.filter((e) => e.action === 'invitation.revoked').map((e) => [e.id, e.by]),
  )
  const emails = [...new Set(links.map((l) => normaliseEmail(l.email)))]
  const accounts = emails.length
    ? new Set(
        (
          await db
            .select({ email: t.appUser.email })
            .from(t.appUser)
            .where(
              and(inArray(sql`lower(${t.appUser.email})`, emails), isNull(t.appUser.disabledAt)),
            )
        ).map((u) => normaliseEmail(u.email)),
      )
    : new Set<string>()
  const rows: InvitationRow[] = []
  for (const { sub, group, fund } of subs) {
    const own = links.filter((l) => l.subscriptionId === sub.id)
    const last = own.at(-1)
    // « À inviter » is a Salesforce opportunity's (frame 6): BO-23 opens and sends at once.
    if (!last && (sub.status !== 'initiated' || sub.salesforceId === null)) continue
    const base = {
      subscriptionId: sub.id,
      reference: sub.reference,
      group: { id: sub.clientGroupId as string, name: group },
      fund: { id: sub.fundId, name: fund },
      amount: sub.amount,
      status: sub.status,
      fromSalesforce: sub.salesforceId !== null,
      createdAt: sub.createdAt,
    }
    if (!last) {
      rows.push({ ...base, state: 'to_invite', invitation: null })
      continue
    }
    // The first link of the chain the last one ends: each one before it sent again.
    let first = own.length - 1
    while (first > 0 && resent.has((own[first - 1] as (typeof own)[number]).id)) first -= 1
    const sentAt = (own[first] as (typeof own)[number]).createdAt
    const revoked = last.revokedAt !== null && !resent.has(last.id)
    // A subscription cancelled otherwise than by its link's revocation is no longer listed; one
    // that went on without its link being taken has no drawn row either.
    if (sub.status === 'cancelled' && !revoked) continue
    const state: InvitationRow['state'] | null = revoked
      ? 'revoked'
      : last.acceptedAt
        ? 'accepted'
        : sub.status !== 'invited'
          ? null
          : last.expiresAt <= now
            ? 'expired'
            : 'sent'
    if (!state) continue
    rows.push({
      ...base,
      state,
      invitation: {
        id: last.id,
        contact: text(last.payload.name),
        hasAccess: !last.acceptedAt && accounts.has(normaliseEmail(last.email)),
        sentAt,
        resentAt: first < own.length - 1 ? last.createdAt : null,
        acceptedAt: last.acceptedAt,
        expiresAt: last.expiresAt,
        revokedAt: revoked ? last.revokedAt : null,
        revokedBy: revoked ? (revokedBy.get(last.id) ?? null) : null,
      },
    })
  }
  const at = (r: InvitationRow) =>
    Math.max(
      r.createdAt.getTime(),
      r.invitation?.resentAt?.getTime() ?? 0,
      r.invitation?.sentAt.getTime() ?? 0,
      r.invitation?.acceptedAt?.getTime() ?? 0,
      r.invitation?.revokedAt?.getTime() ?? 0,
    )
  return rows.sort((a, b) => at(b) - at(a) || a.reference.localeCompare(b.reference))
}

export type InviteInput = {
  /** « Groupe existant »; or `newGroupName`, « Nouveau groupe ». */
  clientGroupId?: string | null
  newGroupName?: string | null
  fundId?: string | null
  /** In minor units; « Montant envisagé (facultatif) ». */
  amount?: number | null
  /** The subscription « Inviter » of an « À inviter » row names. */
  subscriptionId?: string | null
  contact?: { name?: string; email?: string; position?: string } | null
  message?: string | null
  locale?: 'fr' | 'en'
}

export type Invited = { subscription: Subscription; groupId: string; hasAccess: boolean }

/**
 * « Envoyer l'invitation »: the group created when new, the subscription opened (or the one still
 * to invite of the same group and fund taken up), and the start link sent (E3), in one
 * transaction: nothing is kept of a refused sending. Every missing field is said at once.
 */
export async function inviteInstitutional(
  db: Database,
  w: Writer,
  config: InvitationConfig,
  input: InviteInput,
): Promise<Outcome<Invited>> {
  if (!(await sends(db, w.rights))) return forbidden()
  const fields: Record<string, string> = {}
  const newName = input.newGroupName?.replace(/\s+/g, ' ').trim() ?? ''
  const isNew = input.newGroupName !== undefined && input.newGroupName !== null
  if (isNew ? !newName : !input.clientGroupId)
    fields[isNew ? 'newGroupName' : 'clientGroupId'] = 'required'
  else if (newName.length > GROUP_NAME_MAX) fields.newGroupName = 'too_long'
  if (!input.fundId) fields.fundId = 'required'
  for (const key of ['clientGroupId', 'fundId', 'subscriptionId'] as const) {
    const id = input[key]
    if (id && !UUID.test(id)) fields[key] = 'invalid'
  }
  if (input.amount != null && (!Number.isSafeInteger(input.amount) || input.amount <= 0)) {
    fields.amount = 'invalid'
  }
  const contact = {
    name: input.contact?.name?.trim() ?? '',
    email: normaliseEmail(input.contact?.email ?? ''),
    position: input.contact?.position?.trim() ?? '',
  }
  if (!input.contact) fields.contact = 'required'
  else {
    if (!contact.name) fields['contact.name'] = 'required'
    else if (contact.name.length > ANSWER_LIMITS.name) fields['contact.name'] = 'too_long'
    if (!contact.position) fields['contact.position'] = 'required'
    else if (contact.position.length > ANSWER_LIMITS.position)
      fields['contact.position'] = 'too_long'
    const refused = addressRefusal(config, contact.email)
    if (refused)
      fields['contact.email'] = ('fields' in refused && refused.fields.email) || 'invalid'
  }
  if ((input.message?.length ?? 0) > MESSAGE_MAX) fields.message = 'too_long'
  if (Object.keys(fields).length > 0) return invalid(fields)
  return atomically(db, async (tx) => {
    let groupId = input.clientGroupId as string
    if (isNew) {
      const key = groupKey(newName)
      const existing = await tx
        .select({ id: t.organisation.id, name: t.organisation.legalName })
        .from(t.organisation)
        .where(and(eq(t.organisation.kind, 'client_group'), visible([t.organisation.visitorId])))
      if (existing.some((g) => groupKey(g.name) === key)) {
        return invalid({ newGroupName: 'taken' })
      }
      const [made] = await tx
        .insert(t.organisation)
        .values({ kind: 'client_group', legalName: newName, ownerUserId: w.rights.userId })
        .returning({ id: t.organisation.id })
      if (!made) throw new Error('not created')
      groupId = made.id
      await record(tx, w, {
        subjectType: 'organisation',
        subjectId: made.id,
        action: 'client_group.created',
        after: { legalName: newName, by: 'bo23' },
        staffOnly: true,
      })
    }
    const sub = await subscriptionFor(tx, w, { ...input, clientGroupId: groupId })
    if (!sub.ok) return sub
    const sent = await actLocked(tx, w, sub.value, 'invite', {
      invitee: { ...contact, locale: input.locale ?? 'fr' },
      invitation: config,
      message: input.message?.trim() ? input.message.trim() : undefined,
    })
    const [account] = await tx
      .select({ id: t.appUser.id })
      .from(t.appUser)
      .where(and(sql`lower(${t.appUser.email}) = ${contact.email}`, isNull(t.appUser.disabledAt)))
    return ok({ subscription: sent, groupId, hasAccess: Boolean(account) })
  })
}

/**
 * The subscription the start link is for: the one « Inviter » named, else the group's oldest still
 * to invite in that fund (a Salesforce opportunity's), else a new one.
 */
async function subscriptionFor(
  tx: Tx,
  w: Writer,
  input: InviteInput & { clientGroupId: string },
): Promise<Outcome<Subscription>> {
  const allowed = await authorize(tx, w.rights, 'subscription.create', {
    kind: 'client_group',
    id: input.clientGroupId,
  })
  if (!allowed.allowed) return allowed.status === 404 ? notFound() : forbidden()
  const [waiting] = await tx
    .select()
    .from(t.subscription)
    .where(
      and(
        input.subscriptionId
          ? eq(t.subscription.id, input.subscriptionId)
          : eq(t.subscription.fundId, input.fundId as string),
        eq(t.subscription.clientGroupId, input.clientGroupId),
        eq(t.subscription.channel, 'institutional'),
        eq(t.subscription.status, 'initiated'),
        isNull(t.subscription.holderId),
        visible([t.subscription.visitorId]),
        visibleHolder(t.subscription.holderId),
      ),
    )
    .orderBy(asc(t.subscription.createdAt), asc(t.subscription.id))
    .limit(1)
    .for('update')
  if (input.subscriptionId && (!waiting || waiting.fundId !== input.fundId)) {
    return invalid({ subscriptionId: 'not_to_invite' })
  }
  if (!waiting) {
    return openInstitutional(tx, w, {
      clientGroupId: input.clientGroupId,
      fundId: input.fundId as string,
      amount: input.amount ?? null,
    })
  }
  if (input.amount == null || input.amount === waiting.amount) return ok(waiting)
  const [changed] = await tx
    .update(t.subscription)
    .set({ amount: input.amount, updatedAt: w.now })
    .where(eq(t.subscription.id, waiting.id))
    .returning()
  if (!changed) throw new Refused(notFound())
  await record(tx, w, {
    subjectType: 'subscription',
    subjectId: waiting.id,
    action: 'subscription.amount_set',
    before: { amount: waiting.amount },
    after: { amount: input.amount },
    staffOnly: true,
  })
  return ok(changed)
}

/**
 * « Révoquer l'invitation » (D3 v226, frame 6): the start link no longer works and the
 * subscription ends with it, « Invitation révoquée »: cancelled, the lifecycle's own exit (PRD
 * 00, 6.2), never sent back. The group and the contact stay, and « Inviter » opens a new one.
 * Called by the revocation, in its transaction, for E3 alone.
 */
export async function startLinkRevoked(tx: Tx, w: Writer, subscriptionId: string): Promise<void> {
  // BO-23's gesture, by the sales side that sends the links: another staff role revoking a link
  // (the administrator) ends the link alone, and cancels nothing it may not cancel.
  if (!(await sends(tx, w.rights))) return
  const [sub] = await tx
    .select()
    .from(t.subscription)
    .where(eq(t.subscription.id, subscriptionId))
    .for('update')
  if (sub?.status !== 'invited' || sub.holderId !== null) return
  const [open] = await tx
    .select({ id: t.invitation.id })
    .from(t.invitation)
    .where(
      and(
        eq(t.invitation.subscriptionId, sub.id),
        eq(t.invitation.kind, 'lp_by_sales'),
        isNull(t.invitation.revokedAt),
        isNull(t.invitation.acceptedAt),
      ),
    )
    .limit(1)
  if (open) return
  await move(tx, w, sub, 'cancelled', { action: 'invitation_revoked', staffOnly: true })
}
