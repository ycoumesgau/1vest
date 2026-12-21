import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visibleHolder } from '../demo/visitors'
import { SIGNED_URL_SECONDS, type Storage } from '../documents/storage'
import {
  atomically,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
} from '../outcome'
import { notify, record, type Tx, type Writer } from '../write'
import { entityPages, representatives, representedBy } from './entity'
import type { ContactSubject } from './service'

/**
 * « Écrire à mon conseiller » (#1258; D1 (suite) v66 `EcrireConseiller`, D2 v214
 * `PAR-messages-client`): an investor writes to the adviser who follows her holder, from her
 * space. The twin of INV-105: the same `contact_request`, its `DEM-…` reference and its cap, with
 * the holder's firm as `recipient_firm_id`. One way: the adviser reads it on the client's page and
 * answers by phone or e-mail. The e-mail to the adviser says only that a client wrote (foundations
 * 12); the client gets none; Salesforce never reads it (it is the adviser's, not 1vest's).
 */

/** D1 v66 point 1: the three subjects, in the frame's order. */
export const ADVISER_SUBJECTS = [
  'investor_file',
  'subscription',
  'other',
] as const satisfies readonly ContactSubject[]

/** The notice's own e-mail (`email/client-message.ts`), at most one an hour while unread. */
export const CLIENT_MESSAGE_EMAIL_GAP_MS = 60 * 60 * 1000

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The holder a message is written for, and the firm that follows it at the send. */
export type AdviserPlace = {
  holderId: string
  clientGroupId: string | null
  firmId: string
  subscriptionId: string | null
  /** A company or an LP entity: its message is filed with it, never on a person's page (#1307). */
  entity: boolean
}

/**
 * Whether the reader reaches the holder to write for it or read its messages: `holder.read`, or,
 * for a company whose representative's powers compliance has not decided yet (#1245's early
 * grant), its current file (`file.read`): the person who confirms the file asks about it (D1 v69
 * 3 b). Anything else is the same refusal.
 */
export async function reachesHolder(
  db: Pick<Database, 'select'>,
  rights: Writer['rights'],
  holderId: string,
): Promise<boolean> {
  if (!UUID.test(holderId)) return false
  const read = await authorize(db as Database, rights, 'holder.read', {
    kind: 'holder',
    id: holderId,
  })
  if (read.allowed) return true
  const [file] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        sql`${t.holder.type} <> 'person'`,
      ),
    )
    .limit(1)
  if (!file) return false
  return (
    await authorize(db as Database, rights, 'file.read', { kind: 'investor_file', id: file.id })
  ).allowed
}

/**
 * The holder named by `holderId` (her own, or « Au nom de » an entity she reaches), read by
 * `holder.read`; anything else is the same refusal, so it is no oracle. The holder's firm of today
 * receives it; none (the link ended between the page and the send): 409 `gate` `no_adviser`
 * (D1 v66 state 4 a); another referent than the `adviserId` the form named: `adviser_changed`. « Une souscription » names one of that holder's subscriptions.
 */
export async function adviserPlaceOf(
  db: Database,
  w: Writer,
  subject: string,
  input: Record<string, unknown>,
): Promise<AdviserPlace | Refusal> {
  const id = input.holderId
  const unknown = invalid({ holderId: 'unknown' })
  if (typeof id !== 'string' || !UUID.test(id)) return unknown
  if (!(await reachesHolder(db, w.rights, id))) return unknown
  const [holder] = await db
    .select({
      firmId: t.holder.adviserFirmId,
      clientGroupId: t.holder.clientGroupId,
      referent: t.holder.referentAdviserId,
      type: t.holder.type,
    })
    .from(t.holder)
    .where(eq(t.holder.id, id))
  if (!holder) return unknown
  // An entity writes whether or not a client of the firm represents it (D1 v69 1 a): its message
  // is filed with it, checked against the firm's link to the entity alone.
  const sub = input.subscriptionId
  const given = sub !== undefined && sub !== null
  if (given && subject !== 'subscription') return invalid({ subscriptionId: 'not_this_subject' })
  if (!given && subject === 'subscription') return invalid({ subscriptionId: 'required' })
  let subscriptionId: string | null = null
  if (given) {
    const bad = invalid({ subscriptionId: 'unknown' })
    if (typeof sub !== 'string' || !UUID.test(sub)) return bad
    const [row] = await db
      .select({ holderId: t.subscription.holderId })
      .from(t.subscription)
      .where(eq(t.subscription.id, sub))
    if (row?.holderId !== id) return bad
    const read = await authorize(db, w.rights, 'subscription.read', {
      kind: 'subscription',
      id: sub,
    })
    if (!read.allowed) return bad
    subscriptionId = sub
  }
  if (!holder.firmId) return gateClosed('no_adviser')
  // The form names its adviser (« Envoyer à … »): another one since, and nothing leaves without
  // a new click on the new name (D1 v66 state 4 a).
  const named = input.adviserId
  const referent = holder.referent ? await activeMember(db, holder.referent, holder.firmId) : null
  if (named !== undefined && named !== null && named !== referent) {
    return gateClosed('adviser_changed')
  }
  return {
    holderId: id,
    clientGroupId: holder.clientGroupId,
    firmId: holder.firmId,
    subscriptionId,
    entity: holder.type !== 'person',
  }
}

/** The adviser while an active member of the firm (not revoked, not disabled), else null. */
async function activeMember(db: Pick<Database, 'select'>, userId: string, firmId: string) {
  const [row] = await db
    .select({ userId: t.firmMembership.userId })
    .from(t.firmMembership)
    .innerJoin(t.appUser, eq(t.appUser.id, t.firmMembership.userId))
    .where(
      and(
        eq(t.firmMembership.userId, userId),
        eq(t.firmMembership.adviserFirmId, firmId),
        isNull(t.firmMembership.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
  return row ? userId : null
}

/**
 * Who receives it (D2 v214 state 8): the holder's referent while still a member of the firm, else
 * the firm's heads (`firm_admin`), as PAR-62's reports.
 */
export async function recipientsOf(tx: Tx, holderId: string, firmId: string): Promise<string[]> {
  const [holder] = await tx
    .select({ referent: t.holder.referentAdviserId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  const members = await tx
    .select({ userId: t.firmMembership.userId, role: t.firmMembership.role })
    .from(t.firmMembership)
    .innerJoin(t.appUser, eq(t.appUser.id, t.firmMembership.userId))
    .where(
      and(
        eq(t.firmMembership.adviserFirmId, firmId),
        isNull(t.firmMembership.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
  if (holder?.referent && members.some((m) => m.userId === holder.referent)) {
    return [holder.referent]
  }
  return [...new Set(members.filter((m) => m.role === 'firm_admin').map((m) => m.userId))]
}

/**
 * The recipients' rows, then the notice: in the app on the bell (« {client} vous a écrit :
 * « {objet} » »), and by e-mail unless one already went to that person within the hour while a
 * client message of theirs is still unread (D2 v214 state 4).
 */
export async function deliverToAdviser(
  tx: Tx,
  w: Writer,
  row: { id: string; subject: ContactSubject },
  place: AdviserPlace,
) {
  const recipients = await recipientsOf(tx, place.holderId, place.firmId)
  if (recipients.length > 0) {
    await tx
      .insert(t.contactRequestRecipient)
      .values(recipients.map((userId) => ({ contactRequestId: row.id, userId })))
  }
  const since = new Date(w.now.getTime() - CLIENT_MESSAGE_EMAIL_GAP_MS)
  const on = await onBehalfOf(tx, w, place)
  // An entity's message opens the page that holds its line, its panel open on it (D2 v217 4).
  const page = place.entity ? (await entityPages(tx, [place.holderId])).get(place.holderId) : null
  const target = page
    ? `${page}?societe=${place.holderId}&message=${row.id}`
    : `/clients/${place.holderId}/messages?message=${row.id}`
  for (const userId of recipients) {
    const [recent] = await tx
      .select({ id: t.outboxMessage.id })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientUserId, userId),
          eq(t.outboxMessage.template, CLIENT_MESSAGE_TEMPLATE),
          gt(t.outboxMessage.createdAt, since),
        ),
      )
      .limit(1)
    const unread = recent ? await hasUnread(tx, userId, row.id) : false
    await notify(tx, w, [userId], {
      code: 'CLIENT_MESSAGE',
      subjectType: 'holder',
      subjectId: place.holderId,
      target,
      params: { subject: row.subject, ...on },
      template: { name: CLIENT_MESSAGE_TEMPLATE, params: {} },
      quiet: Boolean(recent) && unread,
    })
  }
}

/**
 * An entity's message names its writer and the entity, the legal representative included
 * (« Lou Ferrazane (Rouvière Participations SAS) vous a écrit », D2 v217 state 4). In the bell
 * only: the e-mail names no one (foundations 12).
 */
async function onBehalfOf(tx: Tx, w: Writer, place: AdviserPlace) {
  if (!place.entity) return {}
  const [entity] = await tx
    .select({ name: t.organisation.legalName })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, place.holderId))
  const [writer] = await tx
    .select({ name: t.appUser.displayName })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  return {
    ...(entity ? { company: entity.name } : {}),
    ...(writer?.name ? { writer: writer.name } : {}),
  }
}

/** The outbox template of the adviser's e-mail (`email/client-message.ts`). */
export const CLIENT_MESSAGE_TEMPLATE = 'client.message'

/** Whether the person has another client message still unread, besides this one. */
async function hasUnread(tx: Tx, userId: string, besides: string) {
  // Only a message the person can still open: to a firm they are still an active member of.
  const [row] = await tx
    .select({ id: t.contactRequestRecipient.contactRequestId })
    .from(t.contactRequestRecipient)
    .innerJoin(
      t.contactRequest,
      eq(t.contactRequest.id, t.contactRequestRecipient.contactRequestId),
    )
    .innerJoin(
      t.firmMembership,
      and(
        eq(t.firmMembership.userId, userId),
        eq(t.firmMembership.adviserFirmId, t.contactRequest.recipientFirmId),
        isNull(t.firmMembership.revokedAt),
      ),
    )
    .innerJoin(t.holder, eq(t.holder.id, t.contactRequest.holderId))
    .where(
      and(
        eq(t.contactRequestRecipient.userId, userId),
        isNull(t.contactRequestRecipient.readAt),
        sql`${t.contactRequestRecipient.contactRequestId} <> ${besides}`,
        // …and whose client is still the firm's.
        eq(t.holder.adviserFirmId, t.contactRequest.recipientFirmId),
      ),
    )
    .limit(1)
  return Boolean(row)
}

/** A message as the adviser reads it (D2 v214 state 1; an entity's, D2 v217 state 1). */
export type ClientMessageView = {
  id: string
  reference: string
  createdAt: string
  subject: ContactSubject
  message: string
  attachment: { name: string; mimeType: string; sizeBytes: number } | null
  /**
   * Who wrote it, always named (#1307). On a person's page, `member` when not the client herself
   * (someone else she lets write). On an entity's panel, `role`: its legal representative or a
   * member of its team; « Répondre à » gives the writer's own details, never another's.
   */
  author: {
    name: string | null
    email: string | null
    phone: string | null
    member: boolean
    role: 'legal_representative' | 'member' | null
  }
  /**
   * The order it names; `open` false when the reader may not open it (an order the client keeps
   * to herself, #253): the page then names it without « Ouvrir la souscription ».
   */
  subscription: {
    id: string
    fund: string | null
    /** The fund's short name, for the list's line (D2 v214 state 1, « VCE 3, part A »). */
    fundShort: string | null
    shareClass: string | null
    /** When the order was made: « souscription du 24/11/2026 ». */
    createdAt: string
    open: boolean
  } | null
  /** The reader's unread mark: only a recipient has one. */
  unread: boolean
  recipient: boolean
}

/**
 * A message of the holder to one of the reader's firms, or null (404, never an oracle): filed
 * with that holder, a person or an entity, and nowhere else (#1307).
 */
async function clientMessageOf(
  db: Database,
  w: Pick<Writer, 'rights'>,
  holderId: string,
  id: string,
) {
  const firms = await readerFirm(db, w, holderId)
  if (!firms || !UUID.test(id)) return null
  const [row] = await db
    .select()
    .from(t.contactRequest)
    .where(
      and(
        eq(t.contactRequest.id, id),
        eq(t.contactRequest.holderId, holderId),
        inArray(t.contactRequest.recipientFirmId, firms),
      ),
    )
  return row ?? null
}

/**
 * `GET /v1/partner/clients/{holderId}/messages/{id}/attachment` (D2 v214 state 1, the file of
 * the message): a download URL of 300 seconds, for whoever reads the message; logged on the
 * holder's timeline as an adviser's read.
 */
export async function clientMessageAttachment(
  db: Database,
  w: Writer,
  storage: Storage,
  holderId: string,
  id: string,
): Promise<Outcome<{ url: string; expiresAt: string; name: string; mimeType: string }>> {
  const row = await clientMessageOf(db, w, holderId, id)
  if (!row || !row.attachmentKey || !row.attachmentName || !row.attachmentMime) return notFound()
  const url = await storage.signedUrl(row.attachmentKey, SIGNED_URL_SECONDS)
  const expiresAt = new Date(w.now.getTime() + SIGNED_URL_SECONDS * 1000).toISOString()
  return atomically(db, async (tx) => {
    await record(tx, w, {
      subjectType: 'contact_request',
      subjectId: row.id,
      // The writer's own timeline: a company's file read, not its representative's (#1258).
      holderId: row.holderId,
      action: 'contact_request.attachment_read',
      staffOnly: true,
    })
    return ok({
      url,
      expiresAt,
      name: row.attachmentName as string,
      mimeType: row.attachmentMime as string,
    })
  })
}

/** The partner reader's firms, when it reaches the holder; anything else is 404. */
async function readerFirm(db: Database, w: Pick<Writer, 'rights'>, holderId: string) {
  if (w.rights.audience !== 'partner' || !UUID.test(holderId)) return null
  const reach = await authorize(db, w.rights, 'holder.read', { kind: 'holder', id: holderId })
  if (!reach.allowed) return null
  const firms = w.rights.firms.map((f) => f.adviserFirmId)
  return firms.length > 0 ? firms : null
}

/** An entity whose messages a person also writes (D2 v217 state 5): its panel, and how many. */
export type EntityMessages = { holderId: string; name: string; page: string; count: number }

/**
 * `GET /v1/partner/clients/{holderId}/messages`: the messages filed with this holder to the firm,
 * newest first, for whoever reaches it (the referent, the heads, the assistant of PAR-70);
 * outside the firm's reach, 404. Each carries the reader's own unread mark. A person's are what
 * she wrote in her own name (D2 v217 state 5), with `entities`, those she also writes for, filed
 * with each of them; an entity's are its panel's (state 1), with `page`, where its line is.
 */
export async function listClientMessages(
  db: Database,
  w: Pick<Writer, 'rights'>,
  holderId: string,
): Promise<
  Outcome<{
    items: ClientMessageView[]
    unread: number
    entities: EntityMessages[]
    page: string | null
  }>
> {
  const firms = await readerFirm(db, w, holderId)
  if (!firms) return notFound()
  const [holder] = await db
    .select({ personId: t.holder.personId, type: t.holder.type })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  const entity = holder?.type !== 'person'
  const rows = await db
    .select({
      row: t.contactRequest,
      authorName: t.appUser.displayName,
      authorEmail: sql<string | null>`coalesce(${t.person.email}, ${t.appUser.email})`,
      authorPhone: t.person.phone,
      readAt: t.contactRequestRecipient.readAt,
      recipient: t.contactRequestRecipient.userId,
      fund: t.fund.name,
      fundShort: t.fund.shortName,
      shareClass: t.shareClass.code,
      orderedAt: t.subscription.createdAt,
    })
    .from(t.contactRequest)
    .innerJoin(t.appUser, eq(t.appUser.id, t.contactRequest.userId))
    .leftJoin(t.person, eq(t.person.id, t.contactRequest.personId))
    .leftJoin(
      t.contactRequestRecipient,
      and(
        eq(t.contactRequestRecipient.contactRequestId, t.contactRequest.id),
        eq(t.contactRequestRecipient.userId, w.rights.userId),
      ),
    )
    .leftJoin(t.subscription, eq(t.subscription.id, t.contactRequest.subscriptionId))
    .leftJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .leftJoin(t.shareClass, eq(t.shareClass.id, t.subscription.shareClassId))
    .where(
      and(
        eq(t.contactRequest.holderId, holderId),
        inArray(t.contactRequest.recipientFirmId, firms),
      ),
    )
    .orderBy(desc(t.contactRequest.createdAt), desc(t.contactRequest.id))
  const opens = new Set<string>()
  for (const id of new Set(rows.map((r) => r.row.subscriptionId).filter((v): v is string => !!v))) {
    const may = await authorize(db, w.rights, 'subscription.read', { kind: 'subscription', id })
    if (may.allowed) opens.add(id)
  }
  // An entity's writer is its legal representative or a member of its team (D2 v217 state 1).
  const reps = entity ? ((await representatives(db, [holderId])).get(holderId) ?? new Set()) : null
  const items = rows.map((r) => ({
    id: r.row.id,
    reference: r.row.reference,
    createdAt: r.row.createdAt.toISOString(),
    subject: r.row.subject,
    message: r.row.message,
    attachment:
      r.row.attachmentName !== null &&
      r.row.attachmentMime !== null &&
      r.row.attachmentSize !== null
        ? {
            name: r.row.attachmentName,
            mimeType: r.row.attachmentMime,
            sizeBytes: r.row.attachmentSize,
          }
        : null,
    author: {
      name: r.authorName,
      email: r.authorEmail,
      phone: r.authorPhone,
      member: entity || r.row.personId !== holder?.personId,
      role: reps
        ? r.row.personId && reps.has(r.row.personId)
          ? ('legal_representative' as const)
          : ('member' as const)
        : null,
    },
    subscription: r.row.subscriptionId
      ? {
          id: r.row.subscriptionId,
          fund: r.fund,
          fundShort: r.fundShort,
          shareClass: r.shareClass,
          createdAt: (r.orderedAt ?? r.row.createdAt).toISOString(),
          open: opens.has(r.row.subscriptionId),
        }
      : null,
    unread: r.recipient !== null && r.readAt === null,
    recipient: r.recipient !== null,
  }))
  const page = entity ? ((await entityPages(db, [holderId])).get(holderId) ?? null) : null
  const entities =
    !entity && holder?.personId ? await writtenFor(db, w, holder.personId, holderId, firms) : []
  return ok({ items, unread: items.filter((i) => i.unread).length, entities, page })
}

/**
 * The entities a person wrote for to the reader's firms, those the reader reaches, with how many
 * messages each holds (D2 v217 state 5: « Messages de la société (n) »).
 */
async function writtenFor(
  db: Database,
  w: Pick<Writer, 'rights'>,
  personId: string,
  holderId: string,
  firms: string[],
): Promise<EntityMessages[]> {
  const rows = await db
    .select({
      holderId: t.contactRequest.holderId,
      name: t.organisation.legalName,
      n: sql<number>`count(*)::int`,
    })
    .from(t.contactRequest)
    .innerJoin(t.holder, eq(t.holder.id, t.contactRequest.holderId))
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(
      and(
        eq(t.contactRequest.personId, personId),
        sql`${t.contactRequest.holderId} <> ${holderId}`,
        sql`${t.holder.type} <> 'person'`,
        inArray(t.contactRequest.recipientFirmId, firms),
      ),
    )
    .groupBy(t.contactRequest.holderId, t.organisation.legalName)
    .orderBy(asc(t.organisation.legalName))
  const reached: typeof rows = []
  for (const r of rows) {
    if (!r.holderId) continue
    const may = await authorize(db, w.rights, 'holder.read', { kind: 'holder', id: r.holderId })
    if (may.allowed) reached.push(r)
  }
  // « (n) » counts every message the panel holds, whoever wrote it (D2 v217 states 1 and 5).
  const counts = reached.length
    ? await db
        .select({ holderId: t.contactRequest.holderId, n: sql<number>`count(*)::int` })
        .from(t.contactRequest)
        .where(
          and(
            inArray(
              t.contactRequest.holderId,
              reached.map((r) => r.holderId as string),
            ),
            inArray(t.contactRequest.recipientFirmId, firms),
          ),
        )
        .groupBy(t.contactRequest.holderId)
    : []
  for (const r of reached) r.n = counts.find((c) => c.holderId === r.holderId)?.n ?? r.n
  const pages = await entityPages(
    db,
    reached.map((r) => r.holderId as string),
  )
  return reached.map((r) => ({
    holderId: r.holderId as string,
    name: r.name,
    page: pages.get(r.holderId as string) ?? `/clients/${r.holderId}`,
    count: r.n,
  }))
}

/**
 * `POST /v1/partner/clients/{holderId}/messages/{id}/actions/{read,unread}`: the reader's own
 * mark, opened or set back (« Marquer comme non lu »). A reader who is not a recipient has none:
 * 409. Not the client's, not the firm's: 404. No timeline row: a mark is the reader's alone.
 */
export async function markClientMessage(
  db: Database,
  w: Writer,
  holderId: string,
  id: string,
  read: boolean,
): Promise<Outcome<{ unread: boolean }>> {
  const row = await clientMessageOf(db, w, holderId, id)
  if (!row) return notFound()
  return atomically(db, async (tx) => {
    const changed = await tx
      .update(t.contactRequestRecipient)
      .set({ readAt: read ? w.now : null })
      .where(
        and(
          eq(t.contactRequestRecipient.contactRequestId, id),
          eq(t.contactRequestRecipient.userId, w.rights.userId),
        ),
      )
      .returning({ readAt: t.contactRequestRecipient.readAt })
    if (changed.length === 0) return gateClosed('not_a_recipient')
    return ok({ unread: !read })
  })
}

/**
 * `GET /v1/partner/client-messages/unread`: the holders with a message still unread by the
 * reader (PAR-20's dot and « À vous d'agir », the Synthèse's line, the daily summary), and how
 * many. An entity's count is its own: the page that holds its line adds it (D2 v217 state 8).
 */
export async function unreadClientMessages(
  db: Database,
  w: Pick<Writer, 'rights'>,
): Promise<Outcome<{ holders: { holderId: string; unread: number }[] }>> {
  if (w.rights.audience !== 'partner') return notFound()
  const firms = w.rights.firms.map((f) => f.adviserFirmId)
  const rows = await db
    .select({ holderId: t.contactRequest.holderId, n: sql<number>`count(*)::int` })
    .from(t.contactRequestRecipient)
    .innerJoin(
      t.contactRequest,
      eq(t.contactRequest.id, t.contactRequestRecipient.contactRequestId),
    )
    .where(
      and(
        eq(t.contactRequestRecipient.userId, w.rights.userId),
        isNull(t.contactRequestRecipient.readAt),
        isNotNull(t.contactRequest.holderId),
        // A client who moved to another firm: her messages to this one are no longer its dots.
        firms.length > 0 ? inArray(t.contactRequest.recipientFirmId, firms) : sql`false`,
        // The bell's own display filter (its holder's mark), so a dot never outlives its line.
        visibleHolder(t.contactRequest.holderId),
      ),
    )
    .groupBy(t.contactRequest.holderId)
  // A client who left the firm is no longer read (`holder.read`): no dot for them.
  const holders: { holderId: string; unread: number }[] = []
  for (const r of rows) {
    if (!r.holderId) continue
    const reach = await authorize(db, w.rights, 'holder.read', { kind: 'holder', id: r.holderId })
    if (reach.allowed) holders.push({ holderId: r.holderId, unread: r.n })
  }
  return ok({ holders })
}

/**
 * `GET /v1/investor/holders/{id}/adviser-messages` (D1 v66 2 b, « Vos messages à … »; #1307): the
 * holder's messages to its advisers, newest first, as INV-105's views, for whoever reaches the
 * holder. An entity's are its team's, each with its writer (D1 v69 state 2, « de vous » for the
 * reader's own); a person's are hers, then those of the companies she represents and reaches,
 * marked with the company (3 c). Never a message in a person's own name on an entity's list.
 * Never a read mark.
 */
export async function listMessagesToAdviser(
  db: Database,
  w: Pick<Writer, 'rights'>,
  holderId: string,
) {
  if (w.rights.audience !== 'investor' || !UUID.test(holderId)) return notFound()
  if (!(await reachesHolder(db, w.rights, holderId))) return notFound()
  const [holder] = await db
    .select({ type: t.holder.type, personId: t.holder.personId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  // Her companies: those she represents today and still reaches (3 c), never an LP entity's.
  const companies: string[] = []
  if (holder?.type === 'person' && holder.personId) {
    for (const c of await representedBy(db, holder.personId)) {
      if (await reachesHolder(db, w.rights, c.holderId)) companies.push(c.holderId)
    }
  }
  const ids = [holderId, ...companies]
  // Reached by the early grant alone (#1245: the file, not the company): her own messages only,
  // never what others wrote for the company.
  const whole: string[] = []
  for (const id of ids) {
    const may = await authorize(db, w.rights, 'holder.read', { kind: 'holder', id })
    if (may.allowed) whole.push(id)
  }
  const own = ids.filter((id) => !whole.includes(id))
  const rows = await db
    .select({
      row: t.contactRequest,
      firm: t.organisation.legalName,
      fund: t.fund.name,
      shareClass: t.shareClass.code,
      author: t.appUser.displayName,
    })
    .from(t.contactRequest)
    .innerJoin(t.organisation, eq(t.organisation.id, t.contactRequest.recipientFirmId))
    .innerJoin(t.appUser, eq(t.appUser.id, t.contactRequest.userId))
    .leftJoin(t.subscription, eq(t.subscription.id, t.contactRequest.subscriptionId))
    .leftJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .leftJoin(t.shareClass, eq(t.shareClass.id, t.subscription.shareClassId))
    .where(
      and(
        isNotNull(t.contactRequest.recipientFirmId),
        or(
          whole.length ? inArray(t.contactRequest.holderId, whole) : sql`false`,
          own.length
            ? and(
                inArray(t.contactRequest.holderId, own),
                eq(t.contactRequest.userId, w.rights.userId),
              )
            : sql`false`,
        ),
      ),
    )
    .orderBy(desc(t.contactRequest.createdAt), desc(t.contactRequest.id))
  // « Pour {entité} »: every message filed with an entity names it.
  const named = await db
    .select({ id: t.holder.id, name: t.organisation.legalName })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(and(inArray(t.holder.id, ids), sql`${t.holder.type} <> 'person'`))
  // Whom each was sent to (D1 v66 2 a « À »): its recipients' names, as they were addressed.
  const to = rows.length
    ? await db
        .select({
          id: t.contactRequestRecipient.contactRequestId,
          name: t.appUser.displayName,
        })
        .from(t.contactRequestRecipient)
        .innerJoin(t.appUser, eq(t.appUser.id, t.contactRequestRecipient.userId))
        .where(
          inArray(
            t.contactRequestRecipient.contactRequestId,
            rows.map((r) => r.row.id),
          ),
        )
        .orderBy(asc(t.appUser.displayName))
    : []
  return ok({
    items: rows.map((r) => {
      const entity = named.find((n) => n.id === r.row.holderId)
      return {
        id: r.row.id,
        reference: r.row.reference,
        createdAt: r.row.createdAt.toISOString(),
        subject: r.row.subject,
        message: r.row.message,
        attachment:
          r.row.attachmentName !== null &&
          r.row.attachmentMime !== null &&
          r.row.attachmentSize !== null
            ? {
                name: r.row.attachmentName,
                mimeType: r.row.attachmentMime,
                sizeBytes: r.row.attachmentSize,
              }
            : null,
        firm: { id: r.row.recipientFirmId, name: r.firm },
        to: to.filter((x) => x.id === r.row.id).map((x) => x.name),
        subscription: r.row.subscriptionId
          ? { id: r.row.subscriptionId, fund: r.fund, shareClass: r.shareClass }
          : null,
        for: entity ? { holderId: entity.id, name: entity.name } : null,
        author: r.author,
        mine: r.row.userId === w.rights.userId,
      }
    }),
  })
}
