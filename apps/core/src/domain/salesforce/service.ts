import { type MessageKey, t as say } from '@1vest/i18n'
import { and, asc, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from 'drizzle-orm'
import { authorize, loadRights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, dailyCap } from '../demo/caps'
import { ENTITY_KINDS } from '../files/requirements'
import type { InvitationConfig } from '../invitations/service'
import type { ServiceAccount } from '../machine/accounts'
import { insideDemoMailbox, shownAddress } from '../outbox/mailbox'
import { SIGN_UP_ORIGIN } from '../outbox/outside'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
} from '../outcome'
import { act, openInstitutional, type Subscription } from '../subscriptions/service'
import { record, type Tx, type Writer, writer } from '../write'

/**
 * The Salesforce connector's calls (#390, `2026-12-01-salesforce-machine.md`). Salesforce is the
 * source of commercial accounts (foundations 13): it starts an institutional subscription from
 * an opportunity, keeps the group's account owner, reads what changed on its subscriptions and
 * writes back the ids of the records it made. `core` never calls Salesforce and keeps its ids
 * only. Every call writes a staff-only timeline row whose actor is the service account.
 */

/** A Salesforce id: its object's prefix, then 12 or 15 more characters. */
const sfId = (prefix: string) => new RegExp(`^${prefix}[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$`)
const OPPORTUNITY = sfId('006')
const ACCOUNT = sfId('001')
const CONTACT = sfId('003')
const USER = sfId('005')
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const taken = (fields: Record<string, string>): Refusal => ({
  ok: false,
  status: 409,
  error: 'taken',
  fields,
})

const text = (value: unknown, max = 200) =>
  typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max
    ? value.trim()
    : null
const obj = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

/** A row of the machine itself: no user acts, the service account does. */
async function machineRow(
  tx: Tx,
  service: ServiceAccount,
  now: Date,
  e: { subjectType: string; subjectId: string; action: string; after?: Record<string, unknown> },
) {
  await tx.insert(t.timelineEvent).values({
    subjectType: e.subjectType,
    subjectId: e.subjectId,
    actorServiceKind: service.kind,
    source: 'system',
    action: e.action,
    after: e.after ?? null,
    visibleToClient: 'no',
    occurredAt: now,
  })
}

/**
 * The sales user Salesforce names as the account's owner: an active back-office user of role
 * `sales` at that address. Never another role, so the org's administrator is never matched.
 */
async function salesOwner(db: Database | Tx, owner: Record<string, unknown>) {
  const email = text(owner.email, 254)
  if (!email || !EMAIL.test(email)) return null
  const [user] = await db
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .innerJoin(t.staffRole, eq(t.staffRole.userId, t.appUser.id))
    .where(
      and(
        sql`lower(${t.appUser.email}) = ${email.toLowerCase()}`,
        eq(t.appUser.audience, 'backoffice'),
        isNull(t.appUser.disabledAt),
        eq(t.staffRole.role, 'sales'),
        isNull(t.staffRole.revokedAt),
      ),
    )
  return user ?? null
}

/** The owner's writer: their rights, with the machine named beside them on every row. */
async function ownerWriter(db: Database, userId: string, now: Date): Promise<Writer> {
  const rights = await loadRights(db, { sessionId: 'salesforce', userId, audience: 'backoffice' })
  return writer(rights, { source: 'system', serviceKind: 'salesforce', now })
}

export type Started = {
  subscriptionId: string
  reference: string
  status: string
  clientGroupId: string | null
}

const started = (sub: Subscription): Started => ({
  subscriptionId: sub.id,
  reference: sub.reference,
  status: sub.status,
  clientGroupId: sub.clientGroupId,
})

/**
 * `POST /v1/machine/salesforce/subscriptions`: an institutional subscription from an
 * opportunity, idempotent on its id. The group is found by `coreId`, else by its Salesforce id,
 * else created; its owner is the sales user Salesforce names; the subscription opens as BO-23's
 * (`openInstitutional`) with the opportunity's class, then the start link goes to the contact
 * (E3). A second call answers the same subscription (`created: false`), and sends the link if
 * the first call could not.
 */
export async function startFromOpportunity(
  db: Database,
  service: ServiceAccount,
  input: Record<string, unknown>,
  config: InvitationConfig,
  now: Date = new Date(),
): Promise<Outcome<{ started: Started; created: boolean }>> {
  const fields: Record<string, string> = {}
  const opportunityId = typeof input.opportunityId === 'string' ? input.opportunityId : ''
  if (!OPPORTUNITY.test(opportunityId)) fields.opportunityId = 'invalid'
  const group = obj(input.clientGroup)
  const coreId = group.coreId ?? null
  if (coreId !== null && (typeof coreId !== 'string' || !UUID.test(coreId)))
    fields['clientGroup.coreId'] = 'invalid'
  const accountId = typeof group.salesforceId === 'string' ? group.salesforceId : ''
  if (!ACCOUNT.test(accountId)) fields['clientGroup.salesforceId'] = 'invalid'
  const legalName = text(group.legalName)
  if (!legalName) fields['clientGroup.legalName'] = 'required'
  const ownerInput = obj(input.accountOwner)
  if (ownerInput.salesforceId !== undefined && !USER.test(String(ownerInput.salesforceId)))
    fields['accountOwner.salesforceId'] = 'invalid'
  const shareClassId = typeof input.shareClassId === 'string' ? input.shareClassId : ''
  if (!UUID.test(shareClassId)) fields.shareClassId = 'invalid'
  const amount = input.amount
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0)
    fields.amount = 'invalid'
  const contact = obj(input.contact)
  const email = text(contact.email, 254)
  if (!email || !EMAIL.test(email)) fields['contact.email'] = 'invalid'
  // Checked before anything is written: the invitation goes inside the demo mailbox only.
  else if (!config.mailbox || !insideDemoMailbox(email, config.mailbox))
    fields['contact.email'] = 'outside_demo_mailbox'
  if (contact.salesforceId !== undefined && !CONTACT.test(String(contact.salesforceId)))
    fields['contact.salesforceId'] = 'invalid'
  const name =
    text(input.inviteName, 120) ??
    ([text(contact.firstName, 60), text(contact.lastName, 60)].filter(Boolean).join(' ') || null)
  if (!name) fields.inviteName = 'required'
  const position = text(contact.title, 120)
  if (!position) fields['contact.title'] = 'required'
  if (Object.keys(fields).length > 0) return invalid(fields)

  const existing = await bySalesforce(db, opportunityId)
  if (existing) return finish(db, existing, false)

  const owner = await salesOwner(db, ownerInput)
  if (!owner) return invalid({ accountOwner: 'unknown' })
  const [cls] = await db
    .select({ fundId: t.shareClass.fundId, currency: t.shareClass.currency })
    .from(t.shareClass)
    .where(eq(t.shareClass.id, shareClassId))
  if (!cls) return invalid({ shareClassId: 'unknown' })
  if (input.currency !== undefined && input.currency !== cls.currency)
    return invalid({ currency: 'not_the_class' })
  const w = await ownerWriter(db, owner.id, now)

  const opened = await atomically<{ sub: Subscription; created: boolean }>(db, async (tx) => {
    // Again under the chain's lock: two calls for one opportunity open one subscription.
    const again = await bySalesforce(tx, opportunityId)
    if (again) return ok({ sub: again, created: false })
    const groupId = await resolveGroup(tx, w, service, {
      coreId: coreId as string | null,
      salesforceId: accountId,
      legalName: legalName as string,
    })
    if (typeof groupId !== 'string') return groupId
    const decision = await authorize(tx, w.rights, 'subscription.create', {
      kind: 'client_group',
      id: groupId,
    })
    if (!decision.allowed) return forbidden()
    await setOwner(tx, w, groupId, owner.id)
    const sub = await openInstitutional(tx, w, {
      clientGroupId: groupId,
      fundId: cls.fundId,
      amount: amount as number,
      shareClassId,
      salesforceId: opportunityId,
    })
    if (!sub.ok) return sub
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: sub.value.id,
      action: 'subscription.salesforce.started',
      after: { opportunityId },
      staffOnly: true,
    })
    return ok({ sub: sub.value, created: true })
  })
  if (!opened.ok) return opened
  if (!opened.value.created) return finish(db, opened.value.sub, false)
  // BO-23's « Envoyer l'invitation », as the owner: the start link (E3) to the contact.
  return invite(w, opened.value.sub, true)

  /** A call answered with the subscription already made: its own row, as every call's. */
  async function again(sub: Subscription) {
    await atomically<null>(db, async (tx) => {
      await machineRow(tx, service, now, {
        subjectType: 'subscription',
        subjectId: sub.id,
        action: 'subscription.salesforce.started',
        after: { opportunityId, again: true },
      })
      return ok(null)
    })
  }

  /** A call for an opportunity already started: its link is sent if no call could yet. */
  async function finish(db: Database, sub: Subscription, created: boolean) {
    const owner =
      sub.status === 'initiated' && sub.clientGroupId
        ? await groupOwner(db, sub.clientGroupId)
        : null
    const answered = owner
      ? await invite(await ownerWriter(db, owner, now), sub, created)
      : ok({ started: started(sub), created })
    if (answered.ok) await again(sub)
    return answered
  }

  /** The start link sent; by a call at the same time already: the subscription as it is. */
  async function invite(by: Writer, sub: Subscription, created: boolean) {
    const invited = await act(db, by, sub.id, 'invite', {
      invitee: { email: email as string, name: name as string, position: position as string },
      invitation: config,
    })
    if (invited.ok) return ok({ started: started(invited.value), created })
    if (invited.status === 409 && invited.error === 'wrong_status') {
      const now = await bySalesforce(db, opportunityId)
      if (now && now.status !== 'initiated') return ok({ started: started(now), created })
    }
    return invited
  }
}

async function bySalesforce(db: Database | Tx, opportunityId: string) {
  const [sub] = await db
    .select()
    .from(t.subscription)
    .where(eq(t.subscription.salesforceId, opportunityId))
  return sub ?? null
}

async function groupOwner(db: Database, groupId: string) {
  const [group] = await db
    .select({ owner: t.organisation.ownerUserId })
    .from(t.organisation)
    .where(eq(t.organisation.id, groupId))
  return group?.owner ?? null
}

/** The client group: by `core`'s id, else by Salesforce's, else a new one; its Salesforce id set. */
async function resolveGroup(
  tx: Tx,
  w: Writer,
  service: ServiceAccount,
  input: { coreId: string | null; salesforceId: string; legalName: string },
): Promise<string | Refusal> {
  const [holding] = await tx
    .select({ id: t.organisation.id, kind: t.organisation.kind })
    .from(t.organisation)
    .where(eq(t.organisation.salesforceId, input.salesforceId))
  if (input.coreId) {
    const [group] = await tx
      .select({ id: t.organisation.id, kind: t.organisation.kind, sf: t.organisation.salesforceId })
      .from(t.organisation)
      .where(eq(t.organisation.id, input.coreId))
    if (group?.kind !== 'client_group') return invalid({ 'clientGroup.coreId': 'unknown' })
    if (group.sf === input.salesforceId) return group.id
    if (group.sf || holding) return taken({ 'clientGroup.salesforceId': 'held' })
    await tx
      .update(t.organisation)
      .set({ salesforceId: input.salesforceId, updatedAt: w.now })
      .where(eq(t.organisation.id, group.id))
    await machineRow(tx, service, w.now, {
      subjectType: 'organisation',
      subjectId: group.id,
      action: 'salesforce.links_written',
      after: { salesforceId: input.salesforceId },
    })
    return group.id
  }
  if (holding) {
    return holding.kind === 'client_group'
      ? holding.id
      : taken({ 'clientGroup.salesforceId': 'held' })
  }
  const [made] = await tx
    .insert(t.organisation)
    .values({ kind: 'client_group', legalName: input.legalName, salesforceId: input.salesforceId })
    .returning({ id: t.organisation.id })
  if (!made) throw new Error('not created')
  await record(tx, w, {
    subjectType: 'organisation',
    subjectId: made.id,
    action: 'client_group.created',
    after: { legalName: input.legalName, salesforceId: input.salesforceId },
    staffOnly: true,
  })
  return made.id
}

/** INV-70's « Votre contact 1vest », BO-32: the group's owner, the sales user named. */
async function setOwner(tx: Tx, w: Writer, groupId: string, ownerId: string) {
  const [group] = await tx
    .select({ owner: t.organisation.ownerUserId })
    .from(t.organisation)
    .where(eq(t.organisation.id, groupId))
  if (group?.owner === ownerId) return false
  await tx
    .update(t.organisation)
    .set({ ownerUserId: ownerId, updatedAt: w.now })
    .where(eq(t.organisation.id, groupId))
  await record(tx, w, {
    subjectType: 'organisation',
    subjectId: groupId,
    action: 'salesforce.account_owner_set',
    before: { ownerUserId: group?.owner ?? null },
    after: { ownerUserId: ownerId },
    staffOnly: true,
  })
  return true
}

/** `PUT /v1/machine/salesforce/client-groups/{coreId}/account-owner`: the owner changed there. */
export async function setAccountOwner(
  db: Database,
  service: ServiceAccount,
  groupId: string,
  input: Record<string, unknown>,
  now: Date = new Date(),
): Promise<Outcome<{ clientGroupId: string; ownerUserId: string }>> {
  if (!UUID.test(groupId)) return notFound()
  const owner = await salesOwner(db, input)
  if (!owner) return invalid({ accountOwner: 'unknown' })
  const w = await ownerWriter(db, owner.id, now)
  return atomically(db, async (tx) => {
    const [group] = await tx
      .select({ kind: t.organisation.kind })
      .from(t.organisation)
      .where(eq(t.organisation.id, groupId))
    if (group?.kind !== 'client_group') return notFound()
    // The same owner again: the call's row all the same, as every call's.
    if (!(await setOwner(tx, w, groupId, owner.id)))
      await machineRow(tx, service, now, {
        subjectType: 'organisation',
        subjectId: groupId,
        action: 'salesforce.account_owner_set',
        after: { ownerUserId: owner.id, unchanged: true },
      })
    return ok({ clientGroupId: groupId, ownerUserId: owner.id })
  })
}

/** What Salesforce reads of a subscription: its current state, never a diff (#390, point 3). */
export type ChangeItem = {
  subscriptionId: string
  /** Null for a subscription an LP started (#573): the connector makes its opportunity. */
  opportunityId: string | null
  /** Who opened it: an opportunity of Salesforce, or a member of the LP team (#573). */
  startedBy: 'salesforce' | 'lp'
  reference: string
  status: string
  statusChangedAt: string
  shareableReason: string | null
  /** The client group the opportunity hangs on, found in Salesforce by `coreId`. */
  clientGroup: { coreId: string; salesforceId: string | null; legalName: string } | null
  /** `Share_Class__c`'s value: `core`'s share class id. */
  shareClassId: string | null
  /** The commitment, in minor units: an LP's only, Salesforce holds its own. */
  amount: number | null
  currency: string
  /** The LP member who started it, the opportunity's contact; null when Salesforce started it. */
  initiator: {
    coreId: string
    salesforceId: string | null
    firstName: string
    lastName: string
    email: string | null
  } | null
  vehicle: {
    coreId: string
    salesforceId: string | null
    legalName: string
    entityKind: string | null
    registrationNumber: string | null
    jurisdiction: string | null
  } | null
  signatories: {
    coreId: string
    salesforceId: string | null
    firstName: string
    lastName: string
    email: string | null
    signedAt: string | null
  }[]
  beneficialOwners: {
    coreId: string
    salesforceId: string | null
    firstName: string
    lastName: string
    ownershipPct: number | null
  }[]
}

/**
 * The subscriptions Salesforce follows: the institutional ones it started (an opportunity id),
 * and those a member of the LP team started from the investor portal (#573, the owner on
 * 7 December 2026: « il faut le répondant côté commercial et côté Salesforce »), whose
 * opportunity the connector makes. BO-23's, opened by sales in the back office, stay out.
 */
const startedByLp = sql`EXISTS (SELECT 1 FROM ${t.appUser} WHERE ${t.appUser.id} = ${t.subscription.initiatorUserId} AND ${t.appUser.audience} = 'investor')`
const followed = () =>
  and(
    eq(t.subscription.channel, 'institutional'),
    or(isNotNull(t.subscription.salesforceId), startedByLp),
  )

export const CHANGES_LIMIT = 50
/** The rows of the chain read at most per call, to find the changed subscriptions. */
const SCAN = 1000
const RESYNC_REQUESTED = 'salesforce.resync_requested'
const CHANGES_READ = 'salesforce.changes_read'

/**
 * The cursor, opaque to Salesforce: the chain's first row and the number of the last row read.
 * BO-94's reset opens a new chain, numbered from 1 again: a cursor of a former chain reads from
 * the start, with `resyncRequested`.
 */
const cursorOf = (chain: string, seq: number) =>
  Buffer.from(`c1:${chain}:${seq}`).toString('base64url')
function readCursor(cursor: string | null): { chain: string | null; seq: number } | null {
  if (cursor === null || cursor === '') return { chain: null, seq: 0 }
  const match = /^c1:([0-9a-f-]{36}):(\d{1,15})$/.exec(
    Buffer.from(cursor, 'base64url').toString('utf8'),
  )
  return match ? { chain: match[1] as string, seq: Number(match[2]) } : null
}

/** The first row of the current chain: what names it. */
async function chainHead(db: Database) {
  const [head] = await db
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(eq(t.timelineEvent.seq, 1))
  return head?.id ?? '00000000-0000-0000-0000-000000000000'
}

/**
 * `GET /v1/machine/salesforce/changes?cursor=&limit=`: the subscriptions Salesforce follows
 * (`followed`: an opportunity's, or an LP's without one yet) that changed after the cursor, in the chain's order, each as its whole
 * current state. A change is any row of the chain about the subscription, its vehicle (holder
 * or organisation), or written on behalf of that holder. `resyncRequested` is true once after a
 * « Resynchroniser » (BO-93): the connector then reads again from the start.
 */
export async function readChanges(
  db: Database,
  service: ServiceAccount,
  query: { cursor: string | null; limit: string | null },
  now: Date = new Date(),
): Promise<Outcome<{ items: ChangeItem[]; nextCursor: string; resyncRequested: boolean }>> {
  const read = readCursor(query.cursor)
  if (read === null) return invalid({ cursor: 'invalid' })
  const chain = await chainHead(db)
  const formerChain = read.chain !== null && read.chain !== chain
  const from = formerChain ? 0 : read.seq
  const limit = query.limit === null ? CHANGES_LIMIT : Number(query.limit)
  if (!Number.isInteger(limit) || limit < 1 || limit > CHANGES_LIMIT)
    return invalid({ limit: 'invalid' })

  const tracked = db.select({ id: t.subscription.id }).from(t.subscription).where(followed())
  const vehicles = db
    .select({ id: t.subscription.holderId })
    .from(t.subscription)
    .where(and(followed(), isNotNull(t.subscription.holderId)))
  // An invitation accepted on a vehicle or a subscription brings a signatory (INV-03).
  const invitations = db
    .select({ id: t.invitation.id })
    .from(t.invitation)
    .where(
      or(inArray(t.invitation.holderId, vehicles), inArray(t.invitation.subscriptionId, tracked)),
    )
  const vehicleOrgs = db
    .select({ id: t.holder.organisationId })
    .from(t.holder)
    .where(inArray(t.holder.id, vehicles))
  const rows = await db
    .select({
      seq: t.timelineEvent.seq,
      subjectType: t.timelineEvent.subjectType,
      subjectId: t.timelineEvent.subjectId,
      holderId: t.timelineEvent.holderId,
      onBehalf: t.timelineEvent.onBehalfOfHolderId,
    })
    .from(t.timelineEvent)
    .where(
      and(
        gt(t.timelineEvent.seq, from),
        or(
          and(
            eq(t.timelineEvent.subjectType, 'subscription'),
            inArray(t.timelineEvent.subjectId, tracked),
          ),
          inArray(t.timelineEvent.holderId, vehicles),
          inArray(t.timelineEvent.onBehalfOfHolderId, vehicles),
          and(
            eq(t.timelineEvent.subjectType, 'holder'),
            inArray(t.timelineEvent.subjectId, vehicles),
          ),
          and(
            eq(t.timelineEvent.subjectType, 'organisation'),
            inArray(t.timelineEvent.subjectId, vehicleOrgs),
          ),
          and(
            eq(t.timelineEvent.subjectType, 'invitation'),
            inArray(t.timelineEvent.subjectId, invitations),
          ),
        ),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq))
    .limit(SCAN)

  // Each row named to its subscriptions: by itself, or by the vehicle it is about.
  const subs = await db
    .select({
      id: t.subscription.id,
      holderId: t.subscription.holderId,
      org: t.holder.organisationId,
    })
    .from(t.subscription)
    .leftJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
    .where(followed())
  const ids = new Set(subs.map((s) => s.id))
  const invited = new Map(
    (
      await db
        .select({
          id: t.invitation.id,
          holderId: t.invitation.holderId,
          subscriptionId: t.invitation.subscriptionId,
        })
        .from(t.invitation)
        .where(inArray(t.invitation.id, invitations))
    ).map((i) => [i.id, i]),
  )
  const byVehicle = (key: string | null) =>
    key ? subs.filter((s) => s.holderId === key || s.org === key).map((s) => s.id) : []
  const changed: string[] = []
  let last = from
  for (const row of rows) {
    const named = new Set<string>()
    if (row.subjectType === 'subscription' && ids.has(row.subjectId)) named.add(row.subjectId)
    const invitation = row.subjectType === 'invitation' ? invited.get(row.subjectId) : undefined
    if (invitation?.subscriptionId && ids.has(invitation.subscriptionId))
      named.add(invitation.subscriptionId)
    for (const key of [row.holderId, row.onBehalf, row.subjectId, invitation?.holderId ?? null]) {
      for (const id of byVehicle(key)) named.add(id)
    }
    const fresh = [...named].filter((id) => !changed.includes(id))
    // A row is taken whole: its subscriptions all, even past the limit when it is the first, so
    // that the cursor always moves; a row not taken is read again at the next call.
    if (changed.length > 0 && changed.length + fresh.length > limit) break
    changed.push(...fresh)
    last = row.seq
  }

  const items = await projection(db, changed)
  return atomically(db, async (tx) => {
    const resyncRequested = formerChain || (await resyncPending(tx))
    await machineRow(tx, service, now, {
      subjectType: 'service_account',
      subjectId: service.id,
      action: CHANGES_READ,
      after: {
        from,
        to: last,
        items: items.length,
        ...(resyncRequested ? { resyncServed: true } : {}),
      },
    })
    return ok({ items, nextCursor: cursorOf(chain, last), resyncRequested })
  })
}

/** A « Resynchroniser » asked since the last call that answered one (BO-93 reads it too). */
export async function resyncPending(tx: Tx | Database) {
  const [served] = await tx
    .select({ seq: sql<number>`coalesce(max(${t.timelineEvent.seq}), 0)::bigint` })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, CHANGES_READ),
        sql`${t.timelineEvent.after}->>'resyncServed' = 'true'`,
      ),
    )
  const [asked] = await tx
    .select({ seq: t.timelineEvent.seq })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, RESYNC_REQUESTED),
        gt(t.timelineEvent.seq, Number(served?.seq ?? 0)),
      ),
    )
    .limit(1)
  return Boolean(asked)
}

/**
 * The kind of each vehicle (INV-60's `vehicle.kind`), as the file's requirements read it: the
 * one its identity block declares, else `regulated` or `operating`.
 */
async function entityKinds(
  db: Database,
  subs: { sub: { holderId: string | null }; org: { regulatedStatus: unknown } | null }[],
) {
  const holderIds = subs.flatMap(({ sub }) => (sub.holderId ? [sub.holderId] : []))
  if (holderIds.length === 0) return new Map<string, string>()
  const blocks = await db
    .select({ holderId: t.investorFile.holderId, data: t.fileBlock.data })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        inArray(t.investorFile.holderId, holderIds),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  const declared = new Map(
    blocks.map((b) => [b.holderId, (b.data as { entityKind?: unknown } | null)?.entityKind]),
  )
  const kinds = new Map<string, string>()
  for (const { sub, org } of subs) {
    if (!sub.holderId || !org) continue
    const kind = declared.get(sub.holderId)
    kinds.set(
      sub.holderId,
      (ENTITY_KINDS as readonly unknown[]).includes(kind)
        ? (kind as string)
        : org.regulatedStatus
          ? 'regulated'
          : 'operating',
    )
  }
  return kinds
}

/** The current state of these subscriptions, in this order: a projection, nothing internal. */
async function projection(
  db: Database,
  ids: string[],
  mailbox: string | undefined = process.env.DEMO_MAILBOX,
): Promise<ChangeItem[]> {
  if (ids.length === 0) return []
  const subs = await db
    .select({ sub: t.subscription, org: t.organisation })
    .from(t.subscription)
    .leftJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(inArray(t.subscription.id, ids))
  const holderIds = subs.flatMap(({ sub }) => (sub.holderId ? [sub.holderId] : []))
  const orgIds = subs.flatMap(({ org }) => (org ? [org.id] : []))
  const kinds = await entityKinds(db, subs)
  const signatories =
    holderIds.length === 0
      ? []
      : await db
          .select({
            holderId: t.accessGrant.holderId,
            userId: t.appUser.id,
            email: t.appUser.email,
            person: t.person,
          })
          .from(t.accessGrant)
          .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
          .innerJoin(t.person, eq(t.person.id, t.appUser.personId))
          .where(
            and(
              inArray(t.accessGrant.holderId, holderIds),
              eq(t.accessGrant.role, 'signatory'),
              isNull(t.accessGrant.revokedAt),
              isNull(t.appUser.disabledAt),
              lte(t.accessGrant.startsAt, new Date()),
              or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, new Date())),
            ),
          )
          .orderBy(asc(t.person.lastName), asc(t.person.id))
  const signed = await db
    .select({
      subscriptionId: t.signature.subscriptionId,
      userId: t.signature.signatoryUserId,
      signedAt: t.signature.signedAt,
    })
    .from(t.signature)
    .where(inArray(t.signature.subscriptionId, ids))
  const owners =
    orgIds.length === 0
      ? []
      : await db
          .select({
            org: t.relationship.toOrganisationId,
            pct: t.relationship.percentageBp,
            person: t.person,
          })
          .from(t.relationship)
          .innerJoin(t.person, eq(t.person.id, t.relationship.fromPersonId))
          .where(
            and(
              inArray(t.relationship.toOrganisationId, orgIds),
              eq(t.relationship.type, 'beneficial_owner'),
              eq(t.relationship.status, 'validated'),
            ),
          )
          .orderBy(asc(t.person.lastName), asc(t.person.id))
  const groupIds = [
    ...new Set(subs.flatMap(({ sub }) => (sub.clientGroupId ? [sub.clientGroupId] : []))),
  ]
  const groups =
    groupIds.length === 0
      ? []
      : await db
          .select({
            id: t.organisation.id,
            salesforceId: t.organisation.salesforceId,
            legalName: t.organisation.legalName,
          })
          .from(t.organisation)
          .where(inArray(t.organisation.id, groupIds))
  const initiators = await db
    .select({
      userId: t.appUser.id,
      audience: t.appUser.audience,
      email: t.appUser.email,
      person: t.person,
    })
    .from(t.appUser)
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(inArray(t.appUser.id, [...new Set(subs.map(({ sub }) => sub.initiatorUserId))]))
  const order = new Map(ids.map((id, i) => [id, i]))
  return subs
    .sort((a, b) => (order.get(a.sub.id) ?? 0) - (order.get(b.sub.id) ?? 0))
    .map(({ sub, org }) => {
      const group = groups.find((g) => g.id === sub.clientGroupId)
      const by = initiators.find((i) => i.userId === sub.initiatorUserId)
      // An LP's, even once the connector has written its opportunity's id back.
      const lp = by?.audience === 'investor'
      return {
        subscriptionId: sub.id,
        opportunityId: sub.salesforceId,
        startedBy: lp ? ('lp' as const) : ('salesforce' as const),
        reference: sub.reference,
        status: sub.status,
        statusChangedAt: sub.statusChangedAt.toISOString(),
        // Only the reason shared with the client, and only once refused or cancelled.
        shareableReason:
          sub.status === 'rejected' || sub.status === 'cancelled'
            ? (sub.rejectionReasonShared ?? null)
            : null,
        clientGroup: group
          ? { coreId: group.id, salesforceId: group.salesforceId, legalName: group.legalName }
          : null,
        shareClassId: sub.shareClassId,
        // Salesforce holds its own opportunities' amount: only an LP's leaves (machine ADR).
        amount: lp ? sub.amount : null,
        currency: sub.currency,
        // The LP who started it, as the opportunity's contact; the same masking as a signatory's.
        initiator:
          lp && by?.person
            ? {
                coreId: by.person.id,
                salesforceId: by.person.salesforceId,
                firstName: by.person.firstNames,
                lastName: by.person.lastName,
                email: shownAddress(by.email, mailbox),
              }
            : null,
        vehicle: org
          ? {
              coreId: org.id,
              salesforceId: org.salesforceId,
              legalName: org.legalName,
              entityKind: kinds.get(sub.holderId as string) ?? null,
              registrationNumber: org.registrationNumber,
              jurisdiction: org.jurisdiction,
            }
          : null,
        signatories: signatories
          .filter((s) => s.holderId === sub.holderId)
          .map((s) => ({
            coreId: s.person.id,
            salesforceId: s.person.salesforceId,
            firstName: s.person.firstNames,
            lastName: s.person.lastName,
            // An address outside the demo mailbox leaves masked, as the back office shows it.
            email: s.email ? shownAddress(s.email, mailbox) : null,
            signedAt:
              signed
                .find((x) => x.subscriptionId === sub.id && x.userId === s.userId)
                ?.signedAt.toISOString() ?? null,
          })),
        beneficialOwners: owners
          .filter((o) => org && o.org === org.id)
          .map((o) => ({
            coreId: o.person.id,
            salesforceId: o.person.salesforceId,
            firstName: o.person.firstNames,
            lastName: o.person.lastName,
            ownershipPct: o.pct === null ? null : o.pct / 100,
          })),
      }
    })
}

/** A Salesforce case (INV-105): what a contact request becomes. */
const CASE = sfId('500')

export type ContactRequestItem = {
  id: string
  reference: string
  subject: string
  /** The subject's French text, for `Case.Subject` beside the reference. */
  subjectLabel: string
  message: string
  /** The attachment's file name; the file stays in the platform. */
  documentName: string | null
  createdAt: string
  personId: string | null
  clientGroupId: string | null
  holderOrganisationId: string | null
  /** An adviser's (D2 PAR-80-aide): its firm, and the subscription it names. */
  adviserFirmId: string | null
  subscriptionId: string | null
}

export const CONTACT_REQUESTS_LIMIT = 50

/**
 * Rule 9 (#721, point 11): the requests Salesforce may read, never one whose author is an account
 * born of the direct sign-up, by the account's origin, not its address. Such a request stays in
 * the platform, with no case.
 */
const ofInventedPeople = sql`NOT EXISTS (
  SELECT 1 FROM ${t.timelineEvent} e
  WHERE e.subject_type = 'user' AND e.subject_id = ${t.contactRequest.userId}
    AND e.action = 'auth.account_created' AND e.after->>'by' = ${SIGN_UP_ORIGIN}
)`

/**
 * `GET /v1/machine/salesforce/contact-requests` (INV-105, #721 point 11): the requests no case
 * holds yet, oldest first, at most 50, with no cursor: the link written back takes a request off
 * the list, and the connector upserts its case on the request's id, so a lost write-back replays
 * harmlessly.
 */
export async function readContactRequests(
  db: Database,
  service: ServiceAccount,
  now: Date = new Date(),
): Promise<Outcome<{ items: ContactRequestItem[] }>> {
  const rows = await db
    .select({
      id: t.contactRequest.id,
      reference: t.contactRequest.reference,
      subject: t.contactRequest.subject,
      message: t.contactRequest.message,
      documentName: t.contactRequest.attachmentName,
      createdAt: t.contactRequest.createdAt,
      personId: t.contactRequest.personId,
      clientGroupId: t.contactRequest.clientGroupId,
      holderOrganisationId: t.holder.organisationId,
      adviserFirmId: t.contactRequest.adviserFirmId,
      subscriptionId: t.contactRequest.subscriptionId,
    })
    .from(t.contactRequest)
    .leftJoin(t.holder, eq(t.holder.id, t.contactRequest.holderId))
    .where(
      and(
        isNull(t.contactRequest.salesforceCaseId),
        // A message to an adviser (#1258) is the adviser's, never a case of 1vest's.
        isNull(t.contactRequest.recipientFirmId),
        ofInventedPeople,
      ),
    )
    .orderBy(asc(t.contactRequest.createdAt), asc(t.contactRequest.id))
    .limit(CONTACT_REQUESTS_LIMIT)
  const items = rows.map((r) => ({
    ...r,
    // An adviser's subjects are the partner page's labels (D2 PAR-80-aide).
    subjectLabel: say(
      (r.adviserFirmId
        ? `partner.help.subject.${r.subject}`
        : `inv.help.subject.${r.subject}`) as MessageKey,
      'fr',
    ),
    createdAt: r.createdAt.toISOString(),
  }))
  return atomically(db, async (tx) => {
    await machineRow(tx, service, now, {
      subjectType: 'service_account',
      subjectId: service.id,
      action: 'salesforce.contact_requests_read',
      after: { items: items.length },
    })
    return ok({ items })
  })
}

const LINK_TABLES = {
  organisation: ACCOUNT,
  person: CONTACT,
  subscription: OPPORTUNITY,
  contact_request: CASE,
} as const
type LinkType = keyof typeof LINK_TABLES

/**
 * `PUT /v1/machine/salesforce/links`: the Salesforce ids of the vehicles and contacts the
 * connector made, and of an opportunity. Only rows Salesforce reads (a subscription it follows,
 * its vehicle, signatories and beneficial owners, and for an LP's subscription its client group
 * and the LP who started it); all or none.
 * Idempotent; an id another row holds, or a row that holds another id: 409 `taken`.
 */
export async function writeLinks(
  db: Database,
  service: ServiceAccount,
  input: Record<string, unknown>,
  now: Date = new Date(),
): Promise<Outcome<{ written: number }>> {
  const links = input.links
  if (!Array.isArray(links) || links.length === 0 || links.length > 100)
    return invalid({ links: 'invalid' })
  const parsed: { type: LinkType; coreId: string; salesforceId: string }[] = []
  for (const [i, raw] of links.entries()) {
    const link = obj(raw)
    const type = link.type as LinkType
    if (!(type in LINK_TABLES)) return invalid({ [`links.${i}.type`]: 'invalid' })
    if (typeof link.coreId !== 'string' || !UUID.test(link.coreId))
      return invalid({ [`links.${i}.coreId`]: 'invalid' })
    if (typeof link.salesforceId !== 'string' || !LINK_TABLES[type].test(link.salesforceId))
      return invalid({ [`links.${i}.salesforceId`]: 'invalid' })
    parsed.push({ type, coreId: link.coreId, salesforceId: link.salesforceId })
  }
  const items = await projection(
    db,
    (await db.select({ id: t.subscription.id }).from(t.subscription).where(followed())).map(
      (s) => s.id,
    ),
  )
  // Only rows Salesforce reads: a link never adds one to what it reads.
  const reachable = {
    organisation: new Set(
      items.flatMap((i) => [
        ...(i.vehicle ? [i.vehicle.coreId] : []),
        // The group of an LP's subscription, whose account the connector found by its core id.
        ...(i.startedBy === 'lp' && i.clientGroup ? [i.clientGroup.coreId] : []),
      ]),
    ),
    person: new Set(
      items.flatMap((i) =>
        [...i.signatories, ...i.beneficialOwners, ...(i.initiator ? [i.initiator] : [])].map(
          (p) => p.coreId,
        ),
      ),
    ),
    subscription: new Set(items.map((i) => i.subscriptionId)),
  }
  return atomically(db, async (tx) => {
    let written = 0
    for (const [i, link] of parsed.entries()) {
      if (link.type === 'contact_request') {
        const done = await linkCase(tx, service, now, link, i)
        if (done === 'written') written++
        else if (done !== 'same') return done
        continue
      }
      const table =
        link.type === 'organisation'
          ? t.organisation
          : link.type === 'person'
            ? t.person
            : t.subscription
      if (!reachable[link.type].has(link.coreId)) {
        return invalid({ [`links.${i}.coreId`]: 'unknown' })
      }
      const [row] = await tx
        .select({ sf: table.salesforceId })
        .from(table)
        .where(eq(table.id, link.coreId))
      if (!row) return invalid({ [`links.${i}.coreId`]: 'unknown' })
      if (row.sf === link.salesforceId) continue
      if (row.sf) return taken({ [`links.${i}.coreId`]: 'holds_another' })
      const [other] = await tx
        .select({ id: table.id })
        .from(table)
        .where(eq(table.salesforceId, link.salesforceId))
      if (other) return taken({ [`links.${i}.salesforceId`]: 'held' })
      await tx
        .update(table)
        .set({ salesforceId: link.salesforceId })
        .where(eq(table.id, link.coreId))
      await machineRow(tx, service, now, {
        subjectType: link.type,
        subjectId: link.coreId,
        action: 'salesforce.links_written',
        after: { salesforceId: link.salesforceId },
      })
      written++
    }
    // Nothing new: the call's row all the same, as every call's.
    if (written === 0)
      await machineRow(tx, service, now, {
        subjectType: 'service_account',
        subjectId: service.id,
        action: 'salesforce.links_written',
        after: { written: 0, links: parsed.length },
      })
    return ok({ written })
  })
}

/**
 * A contact request's case (INV-105): only a request the list may carry, a case once. Idempotent;
 * another case on the request, or the case on another request: 409 `taken`.
 */
async function linkCase(
  tx: Tx,
  service: ServiceAccount,
  now: Date,
  link: { coreId: string; salesforceId: string },
  i: number,
): Promise<'written' | 'same' | Refusal> {
  const [row] = await tx
    .select({ sf: t.contactRequest.salesforceCaseId })
    .from(t.contactRequest)
    .where(and(eq(t.contactRequest.id, link.coreId), ofInventedPeople))
  if (!row) return invalid({ [`links.${i}.coreId`]: 'unknown' })
  if (row.sf === link.salesforceId) return 'same'
  if (row.sf) return taken({ [`links.${i}.coreId`]: 'holds_another' })
  const [other] = await tx
    .select({ id: t.contactRequest.id })
    .from(t.contactRequest)
    .where(eq(t.contactRequest.salesforceCaseId, link.salesforceId))
  if (other) return taken({ [`links.${i}.salesforceId`]: 'held' })
  await tx
    .update(t.contactRequest)
    .set({ salesforceCaseId: link.salesforceId })
    .where(eq(t.contactRequest.id, link.coreId))
  await machineRow(tx, service, now, {
    subjectType: 'contact_request',
    subjectId: link.coreId,
    action: 'salesforce.links_written',
    after: { salesforceId: link.salesforceId },
  })
  return 'written'
}

/**
 * `POST /v1/backoffice/integrations/salesforce/resync`, BO-93's « Resynchroniser »: an
 * administrator marks a request, which the next `changes` call answers once. Capped per account
 * and day (`CAPS.salesforce_resync`), counted on its row.
 */
export async function requestResync(
  db: Database,
  w: Writer,
): Promise<Outcome<{ requestedAt: string }>> {
  if (w.rights.audience !== 'backoffice' || !w.rights.staffRoles.includes('admin'))
    return forbidden()
  return atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'salesforce_resync', w.now))
      return dailyCap('salesforce_resync')
    const [account] = await tx
      .select({ id: t.serviceAccount.id })
      .from(t.serviceAccount)
      .where(eq(t.serviceAccount.kind, 'salesforce'))
    await record(tx, w, {
      subjectType: 'service_account',
      subjectId: account?.id ?? w.rights.userId,
      action: RESYNC_REQUESTED,
      staffOnly: true,
    })
    return ok({ requestedAt: w.now.toISOString() })
  })
}
