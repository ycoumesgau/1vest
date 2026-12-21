import { createHash, randomUUID } from 'node:crypto'
import { and, asc, eq, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, DOCUMENT_READ, dailyCap, UPLOAD_PREPARED } from '../demo/caps'
import { ACCEPTED_TYPES, checkUpload, MAX_UPLOAD_BYTES, type Storage } from '../documents/storage'
import { atomically, invalid, notFound, type Outcome, ok } from '../outcome'
import { ReadingUnavailable, type Scan } from '../subscriptions/paper-reading'
import { record, type Writer } from '../write'
import { getTeam, type Scope } from './team'
import { houseAddress } from './team-house'

/**
 * BO-34 « Demande écrite de l'investisseur » (D3 v174 `BO-34-modification`, v226
 * `BO-34-acces-etats` 4): the LP's written request, dropped by 1vest's staff, read by the
 * automatic reading to fill the form, then filed in the group's file as the evidence a widening
 * needs (BO-34 rule 3, `evidenceDocumentId`). Nothing changes a right here: the change itself goes
 * through `changeRight`, `endRight` or `inviteMember`.
 */

export const REQUEST_CATEGORY = 'team_access_request'
const KEY_PREFIX = 'team-requests/'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY = /^\d{4}-\d{2}-\d{2}$/
const TITLE_MAX = 200
const REASON_MAX = 500
const ROLES = ['viewer', 'preparer', 'signatory', 'team_admin'] as const
type Role = (typeof ROLES)[number]

/** Whoever manages the group's team for the house: middle office and administrators. */
async function mayManage(db: Database, rights: Rights, groupId: string): Promise<boolean> {
  if (rights.audience !== 'backoffice' || !UUID.test(groupId)) return false
  const [g] = await db
    .select({ id: t.organisation.id })
    .from(t.organisation)
    .where(and(eq(t.organisation.id, groupId), eq(t.organisation.kind, 'client_group')))
  if (!g) return false
  return (await authorize(db, rights, 'team.manage', { kind: 'client_group', id: groupId })).allowed
}

/**
 * `POST /v1/backoffice/client-groups/{id}/team/request-uploads` `{ mimeType, sizeBytes }`: a
 * signed URL for the written request; each counts in the day's uploads (#160).
 */
export async function prepareRequestUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  groupId: string,
  input: { mimeType: string; sizeBytes: number },
): Promise<Outcome<{ key: string; url: string; token: string }>> {
  if (!(await mayManage(db, w.rights, groupId))) return notFound()
  if (!(input.mimeType in ACCEPTED_TYPES)) return invalid({ mimeType: 'not_accepted' })
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes <= 0 ||
    input.sizeBytes > MAX_UPLOAD_BYTES
  ) {
    return invalid({ sizeBytes: 'too_large' })
  }
  const prepared = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'uploads', w.now)) {
      return dailyCap('uploads')
    }
    const id = randomUUID()
    await record(tx, w, {
      subjectType: 'document',
      subjectId: id,
      action: UPLOAD_PREPARED,
      after: {
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        purpose: 'team_request',
        clientGroupId: groupId,
      },
      staffOnly: true,
    })
    return ok(`${KEY_PREFIX}${id}`)
  })
  if (!prepared.ok) return prepared
  return ok({ key: prepared.value, ...(await storage.signedUploadUrl(prepared.value)) })
}

/** What the engine reads on an LP's written request about its team's access. */
export type TeamRequestRead = {
  /** Who signs the request, and as what (« administrateur de l'équipe »), as written. */
  signer: string | null
  signerTitle: string | null
  /** What it asks: a new person, a right changed, or a right ended. */
  action: 'invite' | 'change' | 'revoke' | null
  /** The person it is about, as written. */
  person: string | null
  email: string | null
  /** What the person does (« Trésorière »), as written. */
  jobTitle: string | null
  /** An outside adviser (a lawyer, an accountant) rather than one of the LP's own people. */
  external: boolean | null
  role: Role | null
  /** What the right reaches, as written: the group, an entity's name, a subscription's reference. */
  scope: string | null
  endsOn: string | null
  signedOn: string | null
  /** One short sentence in French saying why, drawn from the request. */
  reason: string | null
  page: number | null
}
export type TeamRequestEngine = { teamRequest(scan: Scan): Promise<TeamRequestRead> }

/** What BO-34's form proposes from the reading; each field null when nothing was read or matched. */
export type TeamRequestProposal = {
  action: 'invite' | 'change' | 'revoke' | null
  /** The right in force it is about (« Modifier », « Révoquer »), when the person matched one. */
  grantId: string | null
  /** The open invitation it is about, when the person matched one. */
  invitationId: string | null
  name: string | null
  email: string | null
  jobTitle: string | null
  external: boolean | null
  role: Role | null
  scope: { kind: Scope; id: string } | null
  endsOn: string | null
  reason: string | null
  signer: string | null
  signerTitle: string | null
  signedOn: string | null
  page: number | null
  /** The four fields of the note (« 4 champs remplis »): the person, the role, the scope, why. */
  filled: number
  missing: ('person' | 'role' | 'scope' | 'reason')[]
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9@.]+/g, ' ')
    .trim()
const sameName = (a: string, b: string) => {
  const x = fold(a)
  const y = fold(b)
  return x === y || x.split(' ').reverse().join(' ') === y
}

/**
 * `POST /v1/backoffice/client-groups/{id}/team/request-reading` `{ key, mimeType }`: the request
 * dropped, read, and matched with the team (its members, its invitations, its entities and
 * subscriptions); counts a reading of the day (#160). Nothing is filed before it is saved.
 */
export async function readRequest(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: TeamRequestEngine | null,
  groupId: string,
  input: { key?: unknown; mimeType?: unknown },
  mailbox?: string,
): Promise<Outcome<TeamRequestProposal>> {
  if (!(await mayManage(db, w.rights, groupId))) return notFound()
  const dropped = await droppedBytes(db, w, storage, groupId, input)
  if (!dropped.ok) return dropped
  if (!engine) throw new ReadingUnavailable()
  const counted = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'readings', w.now)) {
      return dailyCap('readings')
    }
    await record(tx, w, {
      subjectType: 'document',
      subjectId: dropped.value.id,
      action: DOCUMENT_READ,
      after: { purpose: 'team_request', clientGroupId: groupId },
      staffOnly: true,
    })
    return ok(null)
  })
  if (!counted.ok) return counted
  const raw = await engine.teamRequest({
    bytes: dropped.value.bytes,
    mimeType: dropped.value.mimeType,
  })
  // Matched on the addresses as stored (an outside one is masked on screen, #160); none of them
  // is answered but as the back office shows it.
  const team = await getTeam(db, w.rights, groupId, w.now, mailbox, true)
  if (!team.ok) return team
  const { members, invitations, entities, group } = team.value
  const email = raw.email?.trim().toLowerCase() || null
  const who = (name: string | null, address: string | null) =>
    (raw.person !== null && name !== null && sameName(name, raw.person)) ||
    (email !== null && address !== null && address.toLowerCase() === email)
  // One person may hold several rights: the person is known when every right found is theirs,
  // the right itself only when one is.
  const memberHits = members.filter((m) => who(m.user.name, m.user.email))
  const person = new Set(memberHits.map((m) => m.user.id)).size === 1 ? memberHits[0] : null
  let member = memberHits.length === 1 ? memberHits[0] : null
  const invitationHits = person ? [] : invitations.filter((i) => who(i.name, i.email))
  const invitation = invitationHits.length === 1 ? invitationHits[0] : null
  // The scope: the group by its name, an entity by its name, a subscription by its reference.
  let scope: TeamRequestProposal['scope'] = null
  if (raw.scope) {
    const said = fold(raw.scope)
    const named = (n: string) => {
      const f = fold(n)
      return f.length > 0 && (said === f || said.includes(f))
    }
    const holders = entities.filter((e) => named(e.name))
    if (holders.length === 1 && holders[0]) {
      scope = { kind: 'holder', id: holders[0].holderId }
    } else if (holders.length === 0 && named(group.name)) {
      scope = { kind: 'client_group', id: group.id }
    } else if (holders.length === 0) {
      const subs = await db
        .select({ id: t.subscription.id, reference: t.subscription.reference })
        .from(t.subscription)
        .innerJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
        .where(eq(t.holder.clientGroupId, groupId))
      const hits = subs.filter((s) => s.reference && said.includes(fold(s.reference)))
      if (hits.length === 1 && hits[0]) scope = { kind: 'subscription', id: hits[0].id }
    }
  }
  // Several rights of one person: the one on the scope the request names.
  if (!member && person && scope) {
    const on = memberHits.filter((m) => m.scope.kind === scope?.kind && m.scope.id === scope?.id)
    member = on.length === 1 ? on[0] : null
  }
  const role = raw.role && (ROLES as readonly string[]).includes(raw.role) ? raw.role : null
  const action = raw.action ?? (member ? null : raw.person || email ? ('invite' as const) : null)
  const reason = raw.reason?.trim().slice(0, REASON_MAX) || null
  const name = person?.user.name ?? invitation?.name ?? raw.person?.trim() ?? null
  const fields = { person: name, role, scope, reason }
  const missing = (Object.keys(fields) as (keyof typeof fields)[]).filter((k) => !fields[k])
  return ok({
    action,
    grantId: member?.grantId ?? null,
    invitationId: invitation?.id ?? null,
    name,
    email: person ? null : (houseAddress(invitation?.email ?? email, mailbox) ?? null),
    jobTitle: raw.jobTitle?.trim() || null,
    external: raw.external,
    role,
    scope,
    endsOn: raw.endsOn && DAY.test(raw.endsOn) ? raw.endsOn : null,
    reason,
    signer: raw.signer?.trim() || null,
    signerTitle: raw.signerTitle?.trim() || null,
    signedOn: raw.signedOn && DAY.test(raw.signedOn) ? raw.signedOn : null,
    page: raw.page,
    filled: 4 - missing.length,
    missing,
  })
}

/**
 * `POST /v1/backoffice/client-groups/{id}/team/requests` `{ key, mimeType, title, holderId? }`:
 * the written request filed in the group's file, staff only, under the entity it is about (else
 * the group's first entity), so that `evidenceOf` takes it. Filing the same drop again answers
 * the same document: a change refused on another field is saved again without a new upload.
 */
export async function fileRequest(
  db: Database,
  w: Writer,
  storage: Storage,
  groupId: string,
  input: { key?: unknown; mimeType?: unknown; title?: unknown; holderId?: unknown },
): Promise<Outcome<{ documentId: string }>> {
  if (!(await mayManage(db, w.rights, groupId))) return notFound()
  const dropped = await droppedBytes(db, w, storage, groupId, input)
  if (!dropped.ok) return dropped
  const holders = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.clientGroupId, groupId))
    .orderBy(asc(t.organisation.legalName))
  const asked = typeof input.holderId === 'string' ? input.holderId.toLowerCase() : null
  if (asked && !holders.some((h) => h.id === asked))
    return invalid({ holderId: 'not_of_this_client' })
  const holderId = asked ?? holders[0]?.id
  if (!holderId) return invalid({ holderId: 'required' })
  const title =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, TITLE_MAX)
      : null
  if (!title) return invalid({ title: 'required' })
  return atomically(db, async (tx) => {
    const [taken] = await tx
      .select({
        id: t.document.id,
        category: t.document.category,
        uploadedBy: t.document.uploadedBy,
        holderId: t.document.holderId,
      })
      .from(t.document)
      .where(eq(t.document.id, dropped.value.id))
    if (taken) {
      const same =
        taken.category === REQUEST_CATEGORY &&
        taken.uploadedBy === w.rights.userId &&
        holders.some((h) => h.id === taken.holderId)
      return same ? ok({ documentId: taken.id }) : invalid({ key: 'already_filed' })
    }
    await tx.insert(t.document).values({
      id: dropped.value.id,
      class: 'personal',
      category: REQUEST_CATEGORY,
      title,
      holderId,
      visibility: 'staff_only',
      storageKey: dropped.value.key,
      mimeType: dropped.value.mimeType,
      sizeBytes: dropped.value.bytes.length,
      sha256: createHash('sha256').update(dropped.value.bytes).digest('hex'),
      source: 'in_app',
      uploadedBy: w.rights.userId,
      publishedAt: null,
      createdAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'document',
      subjectId: dropped.value.id,
      holderId,
      action: 'document.added',
      after: { category: REQUEST_CATEGORY, clientGroupId: groupId },
      staffOnly: true,
    })
    return ok({ documentId: dropped.value.id })
  })
}

/**
 * The bytes of a drop this caller prepared for this group (`prepareRequestUpload`): one client's
 * letter is never filed, nor read, under another client's group.
 */
async function droppedBytes(
  db: Database,
  w: Writer,
  storage: Storage,
  groupId: string,
  input: { key?: unknown; mimeType?: unknown },
): Promise<Outcome<{ id: string; key: string; bytes: Buffer; mimeType: string }>> {
  const key = typeof input.key === 'string' ? input.key : ''
  const id = key.slice(KEY_PREFIX.length)
  if (!key.startsWith(KEY_PREFIX) || !UUID.test(id)) return invalid({ key: 'not_a_request' })
  const [prepared] = await db
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectId, id.toLowerCase()),
        eq(t.timelineEvent.action, UPLOAD_PREPARED),
        eq(t.timelineEvent.actorUserId, w.rights.userId),
        sql`lower(${t.timelineEvent.after}->>'clientGroupId') = ${groupId.toLowerCase()}`,
      ),
    )
    .limit(1)
  if (!prepared) return invalid({ key: 'not_a_request' })
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType : ''
  const bytes = await storage.read(key)
  if (!bytes) return invalid({ key: 'nothing_uploaded' })
  const check = checkUpload(bytes, mimeType)
  if (check !== 'ok') return invalid({ file: check })
  return ok({ id: id.toLowerCase(), key, bytes, mimeType })
}
