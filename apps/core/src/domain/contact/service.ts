import { createHash, randomUUID } from 'node:crypto'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { GRANT_RIGHTS } from '../access/policy'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { CONTACT_MESSAGE_MAX } from '../db/schema'
import { capReached, dailyCap, UPLOAD_PREPARED } from '../demo/caps'
import { ACCEPTED_TYPES, checkUpload, MAX_UPLOAD_BYTES, type Storage } from '../documents/storage'
import { accountBornOfSignUp } from '../outbox/outside'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
} from '../outcome'
import { record, type Tx, type Writer } from '../write'
import { ADVISER_SUBJECTS, type AdviserPlace, adviserPlaceOf, deliverToAdviser } from './adviser'

/**
 * INV-105 « Écrire à 1vest » (D1 v239 `AideContact`, `AideContactEtats`, `AideContactInstit`,
 * #396; the contract granted on #721, point 11, and the shape decided on it): an investor writes
 * to 1vest's investor relations; the platform keeps the request and answers its reference at
 * once; the Salesforce connector makes a case of it later (`salesforce/service.ts`). No e-mail.
 */

export type ContactSubject = (typeof t.contactSubject.enumValues)[number]

/** v239 `AideContact`: a retail investor's subjects, in the frame's order. */
export const RETAIL_SUBJECTS = [
  'investor_file',
  'subscription',
  'portfolio_documents',
  'space_access',
  'other',
] as const satisfies readonly ContactSubject[]

/** v239 `AideContactInstit`: an LP's, for the group or an entity (« Au nom de »). */
export const LP_SUBJECTS = [
  'capital_call_or_distribution',
  'meeting_or_vote',
  'team_rights',
  'entity_file',
  'other',
] as const satisfies readonly ContactSubject[]

/**
 * D2 PAR-80-aide « Écrire à 1vest »: an adviser's, in the frame's order. « Une souscription »
 * may name the subscription (« Souscription concernée »), « Un client » the client (« Client
 * concerné »); the others name nothing.
 */
export const PARTNER_SUBJECTS = [
  'subscription',
  'client',
  'fund',
  'agreement_and_remuneration',
  'partner_space',
  'other',
] as const satisfies readonly ContactSubject[]

/** The action of the request's timeline row: what `CAPS.contact_requests` counts. */
export const CONTACT_REQUEST_CREATED = 'contact_request.created'

/** The longest file name kept, as a document's title. */
const NAME_MAX = 200
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Where the attachments of an account's requests go: a key `core` derives, never the portal. */
const prefixOf = (userId: string) => `contact-requests/${userId}/`

export type ContactRequestView = {
  id: string
  reference: string
  createdAt: string
  subject: ContactSubject
  message: string
  attachment: { name: string; mimeType: string; sizeBytes: number } | null
  /** The group or the entity it was made for, with its name; null for a retail request. */
  onBehalfOf: { kind: 'client_group' | 'holder'; id: string; name: string } | null
  /** Whether the reader wrote it, or reads it as a colleague of the team. */
  mine: boolean
  /** An adviser's: the subscription or the client it is about, null for none. */
  about?: { kind: 'subscription' | 'holder'; id: string } | null
  /** A message to her adviser (#1258): the firm it went to. */
  toFirmId?: string
}

const investorOnly = (w: Pick<Writer, 'rights'>) => w.rights.audience === 'investor'
/** The audiences that write to 1vest: an investor (INV-105) and an adviser (PAR-80-aide). */
const writes = (w: Pick<Writer, 'rights'>) =>
  w.rights.audience === 'investor' || w.rights.audience === 'partner'
/** An adviser's firm: one per adviser (PAR-60); none, no request. */
const firmOf = (w: Pick<Writer, 'rights'>) =>
  w.rights.audience === 'partner' ? (w.rights.firms[0]?.adviserFirmId ?? null) : null

/**
 * `POST /v1/{investor,partner}/contact-requests/uploads`: a signed upload URL for the attachment, under a
 * key of the account. The upload rules of a document: its types, 20 MB, and the day's uploads
 * (`CAPS.uploads`, its row written under the chain's lock).
 */
export async function prepareAttachment(
  db: Database,
  w: Writer,
  storage: Storage,
  input: { mimeType: unknown; sizeBytes: unknown },
): Promise<Outcome<{ key: string; url: string; token: string }>> {
  if (!writes(w)) return forbidden()
  if (w.rights.audience === 'partner' && !firmOf(w)) return forbidden()
  if (typeof input.mimeType !== 'string' || !Object.hasOwn(ACCEPTED_TYPES, input.mimeType))
    return invalid({ mimeType: 'not_accepted' })
  const size = input.sizeBytes
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0 || size > MAX_UPLOAD_BYTES)
    return invalid({ sizeBytes: 'too_large' })
  const prepared = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'uploads', w.now))
      return dailyCap('uploads')
    const key = `${prefixOf(w.rights.userId)}${randomUUID()}`
    await record(tx, w, {
      subjectType: 'user',
      subjectId: w.rights.userId,
      action: UPLOAD_PREPARED,
      after: { mimeType: input.mimeType, sizeBytes: size, for: 'contact_request' },
      staffOnly: true,
    })
    return ok(key)
  })
  if (!prepared.ok) return prepared
  const signed = await storage.signedUploadUrl(prepared.value)
  return ok({ key: prepared.value, ...signed })
}

/**
 * Whether a grant on the whole group gives the reader `holder.read` there: `holder.read` targets a
 * holder only (`ACTION_TARGETS`), so a group's reach is its group-scope grants. A reader of one
 * entity of the group does not reach the group.
 */
const reachesGroup = (rights: Rights, groupId: string) =>
  rights.audience === 'investor' &&
  rights.grants.some(
    (g) =>
      g.scope === 'client_group' &&
      g.targetId === groupId &&
      GRANT_RIGHTS[g.role].includes('holder.read'),
  )

type Place = {
  holderId: string | null
  clientGroupId: string | null
  name: string | null
  adviserFirmId?: string | null
  subscriptionId?: string | null
}

/**
 * An adviser's « Souscription concernée » or « Client concerné »: one the reader reaches by
 * `subscription.read` or `holder.read`; anything else is the same refusal, so it is no oracle. A
 * subscription carries its holder, so the case finds its client.
 */
async function aboutOf(
  db: Database,
  w: Writer,
  firmId: string,
  subject: string,
  input: Record<string, unknown>,
): Promise<Place | Refusal> {
  const none: Place = { holderId: null, clientGroupId: null, name: null, adviserFirmId: firmId }
  const sub = input.subscriptionId
  const client = input.clientId
  const given = (v: unknown) => v !== undefined && v !== null
  if (given(sub) && subject !== 'subscription')
    return invalid({ subscriptionId: 'not_this_subject' })
  if (given(client) && subject !== 'client') return invalid({ clientId: 'not_this_subject' })
  if (given(sub)) {
    const unknown = invalid({ subscriptionId: 'unknown' })
    if (typeof sub !== 'string' || !UUID.test(sub)) return unknown
    const reach = await authorize(db, w.rights, 'subscription.read', {
      kind: 'subscription',
      id: sub,
    })
    if (!reach.allowed) return unknown
    const [row] = await db
      .select({ holderId: t.subscription.holderId })
      .from(t.subscription)
      .where(eq(t.subscription.id, sub))
    return row ? { ...none, holderId: row.holderId, subscriptionId: sub } : unknown
  }
  if (given(client)) {
    const unknown = invalid({ clientId: 'unknown' })
    if (typeof client !== 'string' || !UUID.test(client)) return unknown
    const reach = await authorize(db, w.rights, 'holder.read', { kind: 'holder', id: client })
    return reach.allowed ? { ...none, holderId: client } : unknown
  }
  return none
}

/**
 * « Au nom de »: a client group, or a legal entity, the reader reaches by `holder.read`. Anything
 * else (unknown, another tenant's, a person) is the same refusal, so it is no oracle.
 */
async function placeOf(db: Database, w: Writer, id: unknown): Promise<Place | Refusal> {
  const unknown = invalid({ onBehalfOf: 'unknown' })
  if (typeof id !== 'string' || !UUID.test(id)) return unknown
  const [group] = await db
    .select({ id: t.organisation.id, name: t.organisation.legalName })
    .from(t.organisation)
    .where(and(eq(t.organisation.id, id), eq(t.organisation.kind, 'client_group')))
  if (group) {
    return reachesGroup(w.rights, group.id)
      ? { holderId: null, clientGroupId: group.id, name: group.name }
      : unknown
  }
  const [entity] = await db
    .select({
      id: t.holder.id,
      group: t.holder.clientGroupId,
      name: t.organisation.legalName,
    })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(and(eq(t.holder.id, id), eq(t.holder.type, 'legal_entity')))
  if (!entity) return unknown
  const reach = await authorize(db, w.rights, 'holder.read', { kind: 'holder', id })
  return reach.allowed
    ? { holderId: entity.id, clientGroupId: entity.group, name: entity.name }
    : unknown
}

/** The next reference of the Paris year, under the chain's lock that `atomically` holds. */
async function nextReference(tx: Tx, now: Date): Promise<string> {
  const year = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Paris', year: 'numeric' }).format(
    now,
  )
  const [last] = await tx
    .select({
      n: sql<number>`coalesce(max(substring(${t.contactRequest.reference} from 10)::int), 0)::int`,
    })
    .from(t.contactRequest)
    .where(sql`${t.contactRequest.reference} LIKE ${`DEM-${year}-%`}`)
  return `DEM-${year}-${String((last?.n ?? 0) + 1).padStart(5, '0')}`
}

/**
 * `POST /v1/investor/contact-requests`: `{ subject, message, attachment?, onBehalfOf? }`;
 * `POST /v1/partner/contact-requests`: `{ subject, message, attachment?, subscriptionId?,
 * clientId? }` (D2 PAR-80-aide), the adviser's firm kept on the row. Field errors are 400; the
 * day's requests are capped (`CAPS.contact_requests`, 429 `daily_cap`). The row and its timeline
 * line are written in one transaction.
 */
export async function createContactRequest(
  db: Database,
  w: Writer,
  storage: Storage | null,
  input: Record<string, unknown>,
): Promise<Outcome<ContactRequestView>> {
  if (!writes(w)) return forbidden()
  const firmId = firmOf(w)
  if (w.rights.audience === 'partner' && !firmId) return forbidden()
  const fields: Record<string, string> = {}
  // « Écrire à mon conseiller » (#1258): an investor's message to her holder's adviser.
  const toAdviser = input.to === 'adviser'
  if (input.to !== undefined && input.to !== null && (!toAdviser || firmId)) fields.to = 'invalid'
  const lp = input.onBehalfOf !== undefined && input.onBehalfOf !== null
  // An adviser writes for no one else: « Au nom de » is an LP's. To an adviser, the holder is
  // named by `holderId`, an entity's or her own.
  if ((firmId || toAdviser) && lp) fields.onBehalfOf = 'not_accepted'
  const subjects: readonly string[] = firmId
    ? PARTNER_SUBJECTS
    : toAdviser
      ? ADVISER_SUBJECTS
      : lp
        ? LP_SUBJECTS
        : RETAIL_SUBJECTS
  const subject = input.subject
  if (typeof subject !== 'string' || subject.length === 0) fields.subject = 'required'
  else if (!subjects.includes(subject)) fields.subject = 'invalid'
  const message = typeof input.message === 'string' ? input.message.trim() : ''
  if (message.length === 0) fields.message = 'required'
  else if (message.length > CONTACT_MESSAGE_MAX) fields.message = 'too_long'
  // Postgres refuses a NUL in text: a field error, not a 500.
  else if (message.includes('\u0000')) fields.message = 'invalid'
  const raw = input.attachment
  const given =
    raw !== undefined && raw !== null && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : raw === undefined || raw === null
        ? null
        : 'invalid'
  if (given === 'invalid') fields.attachment = 'invalid'
  let attachment: { key: string; name: string; mimeType: string } | null = null
  if (given && given !== 'invalid') {
    const key = typeof given.key === 'string' ? given.key : ''
    const name = typeof given.name === 'string' ? given.name.trim() : ''
    const mimeType = typeof given.mimeType === 'string' ? given.mimeType : ''
    const prefix = prefixOf(w.rights.userId)
    if (!key.startsWith(prefix) || !UUID.test(key.slice(prefix.length)))
      fields['attachment.key'] = 'not_this_accounts'
    else if (name.length === 0 || name.length > NAME_MAX || name.includes('\u0000'))
      fields['attachment.name'] = 'invalid'
    else if (!Object.hasOwn(ACCEPTED_TYPES, mimeType))
      fields['attachment.mimeType'] = 'not_accepted'
    else attachment = { key, name, mimeType }
  }
  if (Object.keys(fields).length > 0) return invalid(fields)

  let adviser: AdviserPlace | null = null
  const found = firmId
    ? await aboutOf(db, w, firmId, subject as string, input)
    : toAdviser
      ? await adviserPlaceOf(db, w, subject as string, input)
      : lp
        ? await placeOf(db, w, input.onBehalfOf)
        : { holderId: null, clientGroupId: null, name: null }
  if ('ok' in found) return found as Refusal
  if ('firmId' in found) adviser = found
  const place: Place = adviser
    ? {
        holderId: adviser.holderId,
        clientGroupId: adviser.clientGroupId,
        name: null,
        subscriptionId: adviser.subscriptionId,
      }
    : (found as Place)

  let file: { size: number; sha256: string } | null = null
  if (attachment) {
    // The route answers 503 before, when no bucket is configured.
    if (!storage) return invalid({ attachment: 'unavailable' })
    // A capped account is answered before its bytes are read; the check inside the write holds.
    if (await capReached(db, w.rights.userId, 'contact_requests', w.now))
      return dailyCap('contact_requests')
    const bytes = await storage.read(attachment.key)
    if (!bytes) return invalid({ 'attachment.key': 'nothing_uploaded' })
    const check = checkUpload(bytes, attachment.mimeType)
    if (check !== 'ok') return invalid({ attachment: check })
    file = { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
  }

  const [user] = await db
    .select({ personId: t.appUser.personId })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  return atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'contact_requests', w.now))
      return dailyCap('contact_requests')
    if (attachment) {
      // One request per uploaded object: a key given twice is refused.
      const [used] = await tx
        .select({ id: t.contactRequest.id })
        .from(t.contactRequest)
        .where(eq(t.contactRequest.attachmentKey, attachment.key))
      if (used) return invalid({ 'attachment.key': 'used' })
    }
    const reference = await nextReference(tx, w.now)
    const [row] = await tx
      .insert(t.contactRequest)
      .values({
        reference,
        userId: w.rights.userId,
        personId: user?.personId ?? null,
        holderId: place.holderId,
        clientGroupId: place.clientGroupId,
        adviserFirmId: place.adviserFirmId ?? null,
        recipientFirmId: adviser?.firmId ?? null,
        subscriptionId: place.subscriptionId ?? null,
        subject: subject as ContactSubject,
        message,
        attachmentKey: attachment?.key ?? null,
        attachmentName: attachment?.name ?? null,
        attachmentMime: attachment?.mimeType ?? null,
        attachmentSize: file?.size ?? null,
        attachmentSha256: file?.sha256 ?? null,
        createdAt: w.now,
      })
      .returning()
    if (!row) return invalid({ body: 'not_written' })
    await record(tx, w, {
      subjectType: 'contact_request',
      subjectId: row.id,
      holderId: place.holderId,
      action: CONTACT_REQUEST_CREATED,
      after: {
        reference,
        subject,
        clientGroupId: place.clientGroupId,
        ...(firmId ? { adviserFirmId: firmId, subscriptionId: place.subscriptionId ?? null } : {}),
        ...(adviser
          ? { recipientFirmId: adviser.firmId, subscriptionId: adviser.subscriptionId }
          : {}),
        attachment: attachment !== null,
      },
      staffOnly: true,
    })
    if (adviser) await deliverToAdviser(tx, w, row, adviser)
    return ok(viewOf(row, place, true))
  })
}

function viewOf(
  row: typeof t.contactRequest.$inferSelect,
  place: Place,
  mine: boolean,
): ContactRequestView {
  // A message to her adviser (#1258): the firm it went to, and the subscription it names.
  if (row.recipientFirmId !== null) {
    return {
      ...base(row, mine),
      onBehalfOf: null,
      about: row.subscriptionId !== null ? { kind: 'subscription', id: row.subscriptionId } : null,
      toFirmId: row.recipientFirmId,
    }
  }
  if (row.adviserFirmId !== null) {
    return {
      ...base(row, mine),
      onBehalfOf: null,
      about:
        row.subscriptionId !== null
          ? { kind: 'subscription', id: row.subscriptionId }
          : row.holderId !== null
            ? { kind: 'holder', id: row.holderId }
            : null,
    }
  }
  const on =
    row.holderId !== null
      ? { kind: 'holder' as const, id: row.holderId }
      : row.clientGroupId !== null
        ? { kind: 'client_group' as const, id: row.clientGroupId }
        : null
  return { ...base(row, mine), onBehalfOf: on ? { ...on, name: place.name ?? '' } : null }
}

function base(row: typeof t.contactRequest.$inferSelect, mine: boolean) {
  return {
    id: row.id,
    reference: row.reference,
    createdAt: row.createdAt.toISOString(),
    subject: row.subject,
    message: row.message,
    attachment:
      row.attachmentName !== null && row.attachmentMime !== null && row.attachmentSize !== null
        ? { name: row.attachmentName, mimeType: row.attachmentMime, sizeBytes: row.attachmentSize }
        : null,
    mine,
  }
}

/** D2 PAR-80-aide « Votre contact 1vest »: the firm's, named; null shows the team. */
export type PartnerContact = {
  name: string
  /** The frame's « Relations partenaires »: a code the portal labels. */
  role: 'partner_relations'
  email: string
  phone: string | null
}

/**
 * `GET /v1/{investor,partner}/contact-requests/channel` (D1 v281, #803 point 9): whether the
 * reader's requests are forwarded to 1vest's follow-up tool. An account born of the sign-up
 * never is (rule 9, the same origin `salesforce/service.ts` filters on), so its page says the
 * request is kept and reaches no one. An adviser's adds who receives it (D2 PAR-80-aide): the
 * firm's owner, a staff account still active (BO-51 « Contact 1vest »), with the address and
 * phone shown to clients; none, the page names the partner relations team.
 */
export async function contactChannel(
  db: Database,
  w: Pick<Writer, 'rights'>,
): Promise<Outcome<{ forwarded: boolean; contact?: PartnerContact | null }>> {
  if (!writes(w)) return notFound()
  const forwarded = !(await accountBornOfSignUp(db, w.rights.userId))
  if (w.rights.audience === 'investor') return ok({ forwarded })
  const firmId = firmOf(w)
  if (!firmId) return notFound()
  const [owner] = await db
    .select({
      name: t.appUser.displayName,
      email: sql<string>`coalesce(${t.appUser.contactEmail}, ${t.appUser.email})`,
      phone: t.appUser.contactPhone,
    })
    .from(t.organisation)
    .innerJoin(t.appUser, eq(t.appUser.id, t.organisation.ownerUserId))
    .where(
      and(
        eq(t.organisation.id, firmId),
        eq(t.appUser.audience, 'backoffice'),
        isNull(t.appUser.disabledAt),
      ),
    )
  return ok({ forwarded, contact: owner ? { ...owner, role: 'partner_relations' } : null })
}

/**
 * `GET /v1/investor/contact-requests/{id}`: its author; on a request made for an entity, every
 * member who reaches the entity by `holder.read`; for a group, every member who reaches the group
 * (« vos collègues de l'équipe la voient »), viewers included. Anyone else: 404.
 */
export async function readContactRequest(
  db: Database,
  w: Pick<Writer, 'rights'>,
  id: string,
): Promise<Outcome<ContactRequestView>> {
  if (!investorOnly(w)) return notFound()
  const [row] = await db.select().from(t.contactRequest).where(eq(t.contactRequest.id, id))
  // An adviser's request is never an investor's to read, even its client's.
  if (!row || row.adviserFirmId !== null) return notFound()
  const mine = row.userId === w.rights.userId
  if (!mine) {
    const reached =
      row.holderId !== null
        ? (await authorize(db, w.rights, 'holder.read', { kind: 'holder', id: row.holderId }))
            .allowed
        : row.clientGroupId !== null && reachesGroup(w.rights, row.clientGroupId)
    if (!reached) return notFound()
  }
  const name = await nameOf(db, row)
  return ok(viewOf(row, { holderId: row.holderId, clientGroupId: row.clientGroupId, name }, mine))
}

async function nameOf(db: Database, row: typeof t.contactRequest.$inferSelect) {
  if (row.holderId !== null) {
    const [entity] = await db
      .select({ name: t.organisation.legalName })
      .from(t.holder)
      .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
      .where(eq(t.holder.id, row.holderId))
    return entity?.name ?? null
  }
  if (row.clientGroupId !== null) {
    const [group] = await db
      .select({ name: t.organisation.legalName })
      .from(t.organisation)
      .where(eq(t.organisation.id, row.clientGroupId))
    return group?.name ?? null
  }
  return null
}
