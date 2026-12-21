import { createHash, randomUUID } from 'node:crypto'
import { and, eq, inArray, isNull } from 'drizzle-orm'
import { authorize, type Target } from '../access/authorize'
import type { Action } from '../access/policy'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, dailyCap, UPLOAD_PREPARED } from '../demo/caps'
import { closeRefusalRequests } from '../files/refusal'
import { CHANGE_RULE, SELF_CERTIFICATION } from '../files/update'
import {
  isEntityPerson,
  PERSON_PIECE_CATEGORY,
  PERSON_PIECE_KIND,
  personsWithoutPiece,
} from '../institutional/entity-persons'
import { TEAM_OPEN } from '../institutional/entity-update'
import { adviserActsOn } from '../institutional/outside'
import { piecesAskedOn } from '../institutional/person-reports'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  wrongStatus,
} from '../outcome'
import { debitLimit, methodOf } from '../payments/debit'
import { lockRegister } from '../register/lock'
import { TRANSITIONS } from '../subscriptions/machine'
import {
  endPaperRequests,
  PAPER_CATEGORIES,
  PAPER_MANDATE,
  paperWaiting,
  RECORD_PAPER_TASK,
} from '../subscriptions/paper'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { tellStaff } from '../work/staff-notices'
import { REASON_MAX } from '../work/tasks'
import { closeTasks, notify, openTask, record, type Tx, type Writer } from '../write'
import { CORRESPONDENCE, HELD_SOURCES, heldUntilEntry, publishHeld, recordReceived } from './held'
import { withdrawnFromLibrary } from './library-access'
import { pageCountOf } from './pages'
import { receivedOn } from './received'
import {
  ACCEPTED_TYPES,
  checkUpload,
  MAX_UPLOAD_BYTES,
  SIGNED_URL_SECONDS,
  type Storage,
} from './storage'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Document = typeof t.document.$inferSelect

/**
 * Personal documents attach to a holder, optionally a subscription; KYC documents to the holder's
 * investor file (foundations 10). The right to add one: `document.upload` on the holder or the
 * subscription, `file.fill` on the file for a KYC document.
 */
export type Attachment = {
  holderId: string
  subscriptionId?: string | null
  investorFileId?: string | null
  /** A requirement the document answers: it moves to `received`. */
  requirementId?: string | null
}

const keyOf = (holderId: string, documentId: string) => `holders/${holderId}/${documentId}`

async function mayAttach(db: Database, w: Writer, a: Attachment) {
  const [action, on]: [Action, Target] = a.investorFileId
    ? ['file.fill', { kind: 'investor_file', id: a.investorFileId }]
    : a.subscriptionId
      ? ['document.upload', { kind: 'subscription', id: a.subscriptionId }]
      : ['document.upload', { kind: 'holder', id: a.holderId }]
  const decision = await authorize(db, w.rights, action, on)
  // The outside adviser of an LP entity's order provides its file's items (#721 point 28.8):
  // a piece that answers one of them, and nothing else of the file.
  const adviser = !decision.allowed && (await adviserProvides(db, w, a))
  if (!decision.allowed && !adviser) return decision.status === 404 ? notFound() : forbidden()
  // The subscription and the file must be the holder's.
  if (a.subscriptionId) {
    const [sub] = await db
      .select({ holderId: t.subscription.holderId })
      .from(t.subscription)
      .where(eq(t.subscription.id, a.subscriptionId))
    if (sub?.holderId !== a.holderId) return invalid({ subscriptionId: 'not_the_holders' })
  }
  if (a.investorFileId) {
    const [file] = await db
      .select({ holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, a.investorFileId))
    if (file?.holderId !== a.holderId) return invalid({ investorFileId: 'not_the_holders' })
  }
  return null
}

/** Whether the piece answers an item of the entity's current file that its outside adviser fills. */
async function adviserProvides(db: Database, w: Writer, a: Attachment) {
  if (!a.investorFileId || !a.requirementId || !UUID.test(a.requirementId)) return false
  const [req] = await db
    .select()
    .from(t.requirement)
    .where(eq(t.requirement.id, a.requirementId.toLowerCase()))
  if (!req || req.investorFileId !== a.investorFileId) return false
  const [file] = await db
    .select({ holderId: t.investorFile.holderId, isCurrent: t.investorFile.isCurrent })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, a.investorFileId))
  if (!file || file.isCurrent !== 'yes' || file.holderId !== a.holderId) return false
  return adviserActsOn(db, w.rights, req, file.holderId, a.investorFileId)
}

/** Step 1: a signed upload URL for a key derived from the holder and a new document id. */
export async function prepareUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  input: Attachment & { mimeType: string; sizeBytes: number },
): Promise<Outcome<{ key: string; url: string; token: string }>> {
  const refusal = await mayAttach(db, w, input)
  if (refusal) return refusal
  if (!(input.mimeType in ACCEPTED_TYPES)) return invalid({ mimeType: 'not_accepted' })
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes <= 0 ||
    input.sizeBytes > MAX_UPLOAD_BYTES
  ) {
    return invalid({ sizeBytes: 'too_large' })
  }
  // Issue #160, point 4: a signed URL lets bytes into storage, so each one prepared spends the
  // day's share, registered or not; counted and written under the chain's lock, so a burst
  // cannot pass the cap.
  const prepared = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'uploads', w.now)) {
      return dailyCap('uploads')
    }
    const key = keyOf(input.holderId, randomUUID())
    await record(tx, w, {
      subjectType: 'holder',
      subjectId: input.holderId,
      holderId: input.holderId,
      action: UPLOAD_PREPARED,
      after: { mimeType: input.mimeType, sizeBytes: input.sizeBytes },
      staffOnly: true,
    })
    return ok(key)
  })
  if (!prepared.ok) return prepared
  const signed = await storage.signedUploadUrl(prepared.value)
  return ok({ key: prepared.value, ...signed })
}

export type RegisterInput = Attachment & {
  key: string
  category: string
  title: string
  mimeType: string
  /** Outside the app (7.4, rule 1): the source and the day it arrived. */
  source?: 'in_app' | 'email' | 'post' | 'phone' | (typeof PARTNER_SOURCES)[number]
  receivedAt?: string | null
  /**
   * The back office's, optional (D3 v127 « Une pièce reçue, sans champ »): why it files the
   * piece for the holder, on the line `document.added`, staff's only. Any other session's is
   * ignored.
   */
  reason?: string | null
  /**
   * The adviser's, on the holder's file (D2 v184 `PAR-26-aide`): a piece dropped in « Aider le
   * client », kept from the holder until the drawer sends (the block that `sendToHolder` saves publishes it): nothing joins
   * their file before. Its category is one the drawer drops (`AID_CATEGORIES`).
   */
  unsent?: boolean
  /**
   * INV-64: the person of the entity whose identity piece this is, on the item « Pièces
   * d'identité des personnes » of its file (#721 28.7). The item is received once each of the
   * entity's people has given one (`entity-persons.ts`).
   */
  personId?: string
}

/**
 * The pieces « Aider le client » drops on the holder's file before it sends (D2 v184): a new
 * identity piece (18 a to 18 f), the proof of a new tax residence (19 a to 19 d), a company's new
 * register extract (20 a).
 */
export const AID_CATEGORIES = [
  'identity_document',
  'residence_proof',
  'registration_extract',
] as const
/** Of those, the pieces a person's identity block names and publishes as it is saved; a
 * company's Kbis (`registration_extract`) is published by its own `registryExtract` (`blocks.ts`). */
export const AID_BLOCK_CATEGORIES = ['identity_document'] as const

/**
 * How a piece reached the adviser outside the app (#183, D2 PAR-33): « Remise en rendez-vous »,
 * « Reçue par e-mail », « Reçue par courrier », « Déposée par le client ». On an order they
 * advise, with the day it arrived.
 */
export const PARTNER_SOURCES = ['meeting', 'email', 'post', 'dropped_off'] as const

/**
 * Step 2: the bytes are in the bucket; `core` reads them, checks type, size and magic bytes,
 * fingerprints them, and files the document in one transaction with its timeline row and N10.
 */
export async function registerUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  input: RegisterInput,
): Promise<Outcome<Document>> {
  const refusal = await mayAttach(db, w, input)
  if (refusal) return refusal
  const prefix = `holders/${input.holderId}/`
  const documentId = input.key.slice(prefix.length)
  if (!input.key.startsWith(prefix) || !/^[0-9a-f-]{36}$/.test(documentId)) {
    return invalid({ key: 'not_this_holders' })
  }
  if (!input.category?.trim() || !input.title?.trim()) return invalid({ title: 'required' })
  if (input.requirementId && !input.investorFileId && !input.subscriptionId) {
    return invalid({ requirementId: 'needs_its_file_or_subscription' })
  }
  const bytes = await storage.read(input.key)
  if (!bytes) return invalid({ key: 'nothing_uploaded' })
  const check = checkUpload(bytes, input.mimeType)
  if (check !== 'ok') return invalid({ file: check })
  const source = input.source ?? 'in_app'
  const fromAdviser = w.rights.audience === 'partner' && source !== 'in_app'
  if (source !== 'in_app' && w.rights.audience !== 'backoffice' && !fromAdviser) return forbidden()
  if (fromAdviser) {
    // The adviser's own pieces of an order they advise (`mayAttach` holds the right on it),
    // never the holder's file (#183).
    if (!(PARTNER_SOURCES as readonly string[]).includes(source)) return forbidden()
    if (input.investorFileId) return invalid({ investorFileId: 'not_for_this_source' })
    if (!input.subscriptionId) return invalid({ subscriptionId: 'required' })
  }
  // The staff record what reached them by e-mail, post or phone; a meeting or a piece left at
  // the firm is the adviser's.
  if (!fromAdviser && (source === 'meeting' || source === 'dropped_off')) return forbidden()
  const reason = w.rights.audience === 'backoffice' ? input.reason?.trim() || null : null
  if (reason && reason.length > REASON_MAX) return invalid({ reason: 'too_long' })
  const category = input.category.trim()
  // A piece received the back office files with its reason is published at once, the day on
  // its line (#385): checked as the publication checks it.
  const entry = reason !== null && heldUntilEntry(w, { category, source, reason: null })
  // A piece received for an entry stays the staff's until the entry is saved (`held.ts`).
  const held = heldUntilEntry(w, { category, source, reason })
  // The adviser's day is a Paris day, required and checked (#183); the staff's and the app's
  // stay as they were, kept as given, but such an entry's and a held piece's, whose day its
  // publication copies to the line (#409).
  const checked = fromAdviser || entry || held
  const day = checked ? receivedOn(input.receivedAt, w.now) : null
  if (day === 'invalid' || day === 'future') return invalid({ receivedAt: day })
  if (fromAdviser && day === null) return invalid({ receivedAt: 'required' })
  const received = checked ? day : (input.receivedAt ?? null)
  const paper = PAPER_CATEGORIES.includes(category)
  // A paper form is the adviser's scan (D2 PAR-33, the day it arrived given when filed) or the
  // middle office's; never the client's, never on the file.
  if (paper && w.rights.audience === 'investor') return forbidden()
  if (paper && input.investorFileId) return invalid({ investorFileId: 'not_for_this_category' })
  if (paper && !input.subscriptionId) return invalid({ subscriptionId: 'required' })
  // Held, it has told no one yet: it answers no request and joins no file until its entry is
  // saved (a requirement answered would move her checklist; a file's piece is no notice).
  if (held && input.requirementId) return invalid({ requirementId: 'not_for_a_held_piece' })
  if (held && input.investorFileId) return invalid({ investorFileId: 'not_for_a_held_piece' })
  // « Aider le client » (D2 v184): the adviser's piece on the holder's file, kept from them (and
  // from the firm's lists) until the drawer sends; never an answer to a request meanwhile.
  const unsent = input.unsent === true
  if (unsent) {
    if (w.rights.audience !== 'partner') return forbidden()
    if (!input.investorFileId) return invalid({ investorFileId: 'required' })
    if (input.requirementId) return invalid({ requirementId: 'not_for_an_unsent_piece' })
    if (!(AID_CATEGORIES as readonly string[]).includes(category)) {
      return invalid({ category: 'not_for_an_unsent_piece' })
    }
  }
  const personId = typeof input.personId === 'string' ? input.personId.toLowerCase() : null
  if (input.personId !== undefined && input.personId !== null) {
    if (!personId || !UUID.test(personId)) return invalid({ personId: 'not_in_the_graph' })
    if (!input.requirementId || !input.investorFileId) {
      return invalid({ personId: 'needs_its_item' })
    }
    if (category !== PERSON_PIECE_CATEGORY) return invalid({ category: 'not_for_a_person' })
  }
  // Its pages (BO-21), once every refusal that needs no transaction is passed.
  const pageCount = pageCountOf(bytes, input.mimeType)
  return atomically(db, async (tx) => {
    if (paper) {
      const [order] = await tx
        .select()
        .from(t.subscription)
        .where(eq(t.subscription.id, input.subscriptionId as string))
        .for('update')
      // The adviser from « À signer » only (D2 PAR-33): before it the form is not final, after
      // it signed. The middle office where it may record the signature (BO-21).
      const from: readonly string[] =
        w.rights.audience === 'partner'
          ? ['awaiting_signature']
          : TRANSITIONS.record_offline_signature.from
      if (!order || !from.includes(order.status)) return wrongStatus(order?.status ?? 'unknown')
      // A form waiting is recorded from its own scans: another one would serve nothing.
      if (await paperWaiting(tx, order)) return gateClosed('paper_waiting')
      // In the back office, who may record it (BO-21's right).
      if (
        w.rights.audience === 'backoffice' &&
        !(
          await authorize(db, w.rights, TRANSITIONS.record_offline_signature.right, {
            kind: 'subscription',
            id: order.id,
          })
        ).allowed
      ) {
        return forbidden()
      }
      // The order's method as the signature would take it (7.4, rule 3).
      if (
        category === PAPER_MANDATE &&
        methodOf(order, await debitLimit(tx, order)) !== 'direct_debit'
      ) {
        return invalid({ category: 'not_direct_debit' })
      }
    }
    const [existing] = await tx
      .select({ id: t.document.id })
      .from(t.document)
      .where(eq(t.document.id, documentId))
    if (existing) return wrongStatus('registered')
    if (!personId && input.requirementId) {
      // The item of the entity's people is answered person by person (INV-64): a piece for no one
      // would receive it with every card still owing its own.
      const [asked] = await tx
        .select({ kind: t.requirement.kind })
        .from(t.requirement)
        .where(eq(t.requirement.id, input.requirementId))
      if (asked?.kind === PERSON_PIECE_KIND) return invalid({ personId: 'required' })
    }
    if (personId) {
      // A person's piece answers the item of the entity's people, for one of them only.
      const [asked] = await tx
        .select({ kind: t.requirement.kind })
        .from(t.requirement)
        .where(
          and(
            eq(t.requirement.id, input.requirementId as string),
            eq(t.requirement.investorFileId, input.investorFileId as string),
          ),
        )
      if (asked?.kind !== PERSON_PIECE_KIND) return invalid({ personId: 'not_for_this_item' })
      if (!(await isEntityPerson(tx, input.holderId, personId, w.now))) {
        return invalid({ personId: 'not_in_the_graph' })
      }
      // A file given back to the team takes a person's piece only where 1vest asked it (#1095).
      const [file] = await tx
        .select({ status: t.investorFile.status })
        .from(t.investorFile)
        .where(eq(t.investorFile.id, input.investorFileId as string))
      if (
        file?.status === 'info_requested' &&
        !(await piecesAskedOn(tx, input.investorFileId as string)).has(personId)
      )
        return wrongStatus(file.status)
    }
    const kyc = Boolean(input.investorFileId)
    const [doc] = await tx
      .insert(t.document)
      .values({
        id: documentId,
        class: kyc ? 'kyc' : 'personal',
        category,
        title: input.title.trim(),
        holderId: input.holderId,
        subscriptionId: input.subscriptionId ?? null,
        investorFileId: input.investorFileId ?? null,
        personId,
        visibility: held || unsent ? 'staff_only' : 'holder',
        storageKey: input.key,
        mimeType: input.mimeType,
        sizeBytes: bytes.length,
        pageCount,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        source,
        uploadedBy: w.rights.userId,
        publishedAt: held || unsent ? null : w.now,
        createdAt: w.now,
      })
      .returning()
    const write = { ...w, source: source === 'in_app' ? w.source : source }
    await record(tx, write, {
      subjectType: 'document',
      subjectId: documentId,
      holderId: input.holderId,
      action: 'document.added',
      after: {
        category,
        subscriptionId: input.subscriptionId ?? null,
        receivedAt: received,
      },
      ...(reason ? { reason } : {}),
      // Held, its filing is the staff's: the save that publishes it writes her line (`held.ts`).
      ...(held || unsent ? { staffOnly: true } : {}),
    })
    // « Une pièce reçue, sans champ » filed with its reason is published at once: its line on
    // the order's and the file's history, as a held piece's publication writes it (#385).
    if (doc && entry) {
      const { id, subscriptionId, title } = doc
      await recordReceived(
        tx,
        write,
        input.holderId,
        { id, subscriptionId, title, source, category },
        { receivedAt: received, reason },
      )
    }
    if (input.requirementId) {
      // A declared change's self-certification is given by the holder certifying the tax
      // block (INV-106), never by a file uploaded against it.
      const [asked] = await tx
        .select({
          kind: t.requirement.kind,
          rule: t.requirement.ruleCode,
          status: t.requirement.status,
        })
        .from(t.requirement)
        .where(eq(t.requirement.id, input.requirementId))
      if (asked?.kind === SELF_CERTIFICATION && asked.rule === CHANGE_RULE) {
        return invalid({ requirementId: 'certified_in_the_file' })
      }
      // A piece in review is replaced only while the entity's file is the team's: a file gone
      // whole replaces what 1vest reopens, nothing else ((suite) v29 state 3).
      if (asked?.status === 'in_review') {
        const [held] = await tx
          .select({ status: t.investorFile.status })
          .from(t.investorFile)
          .where(
            input.investorFileId
              ? eq(t.investorFile.id, input.investorFileId)
              : and(
                  eq(t.investorFile.holderId, input.holderId),
                  eq(t.investorFile.isCurrent, 'yes'),
                ),
          )
        if (!held || !TEAM_OPEN.includes(held.status))
          return invalid({ requirementId: 'unknown_or_decided' })
      }
      // A person's piece: the item stays as it is while another of the entity's people has
      // given none (« 1 pièce sur 3 »), its latest piece named; the last one makes it received.
      if (personId && (await personsWithoutPiece(tx, input.holderId, w.now)).length > 0) {
        const [kept] = await tx
          .update(t.requirement)
          .set({ documentId, updatedAt: w.now })
          .where(
            and(
              eq(t.requirement.id, input.requirementId),
              inArray(t.requirement.status, [
                'requested',
                'received',
                'rejected',
                'expired',
                'in_review',
              ]),
              eq(t.requirement.investorFileId, input.investorFileId as string),
            ),
          )
          .returning({ id: t.requirement.id })
        if (!kept) return invalid({ requirementId: 'unknown_or_decided' })
        return ok(doc as Document)
      }
      const [req] = await tx
        .update(t.requirement)
        .set({ status: 'received', documentId })
        .where(
          and(
            eq(t.requirement.id, input.requirementId),
            // An accepted or waived item is not replaced in place (6.3). One sent for review is,
            // until 1vest accepts it: it is received again, and its section goes again (D1
            // (suite) v29 point 1, the frozen prototype over 6.3; only an entity's items are
            // sent for review, `sendSection`).
            inArray(t.requirement.status, [
              'requested',
              'received',
              'rejected',
              'expired',
              'in_review',
            ]),
            input.investorFileId
              ? eq(t.requirement.investorFileId, input.investorFileId)
              : eq(t.requirement.subscriptionId, input.subscriptionId ?? ''),
          ),
        )
        .returning({ id: t.requirement.id })
      if (!req) return invalid({ requirementId: 'unknown_or_decided' })
      // The new piece answers the request its refusal opened (D3 v123).
      await closeRefusalRequests(
        tx,
        w,
        {
          id: req.id,
          investorFileId: input.investorFileId ?? null,
          subscriptionId: input.investorFileId ? null : (input.subscriptionId ?? null),
        },
        { documentId },
      )
      await openTask(tx, w, {
        kind: 'requirement_received',
        role: kyc ? 'compliance' : 'middle_office',
        investorFileId: input.investorFileId ?? null,
        subscriptionId: input.subscriptionId ?? null,
      })
      // D3 v238 « Réponses des clients et des cabinets »: a piece asked for, given by the client
      // or the firm, told to the role that checks it.
      if (w.rights.audience !== 'backoffice')
        await tellStaff(tx, w, [kyc ? 'compliance' : 'middle_office'], {
          code: 'STAFF_PIECE_RECEIVED',
          subjectType: 'requirement',
          subjectId: req.id,
          target: input.investorFileId
            ? `/files/${input.investorFileId}`
            : `/subscriptions/${input.subscriptionId}`,
        })
    }
    // N10: "a new document is available", never its name (10, 12); a held piece at its entry.
    if (!kyc && !held) {
      const place = await holderPlace(tx, input.holderId, input.subscriptionId)
      await notify(tx, w, await clientUsers(tx, place), {
        code: 'N10',
        subjectType: 'document',
        subjectId: documentId,
        target: '/documents',
      })
    }
    return ok(doc as Document)
  })
}

/** A stored document's address of 300 seconds, with what a viewer says of the file. */
export type DownloadLink = {
  url: string
  expiresAt: Date
  title: string
  mimeType: string
  sizeBytes: number
  pageCount: number | null
  /** The name it was dropped under (BO-70), to the back office only; null elsewhere. */
  fileName: string | null
}

/**
 * A download URL of 300 seconds, after `authorize` (which traces a staff read). Every issue is
 * logged in `document_access`; an adviser's read of a personal document is on the timeline.
 */
export async function downloadUrl(
  db: Database,
  w: Writer,
  storage: Storage,
  documentId: string,
): Promise<Outcome<DownloadLink>> {
  // A firm's own file (class `firm`, D2 PAR-53 and PAR-60): its firm head's, but a yearly
  // review's report, which any adviser of the firm files from a household (PAR-62 · États 3), and
  // the staff's who run the retrocessions (BO-84); no other path finds it.
  const [own] = await db
    .select({ firmId: t.document.adviserFirmId, category: t.document.category })
    .from(t.document)
    .where(and(eq(t.document.id, documentId), eq(t.document.class, 'firm')))
  if (own && w.rights.audience === 'backoffice') {
    // 1vest's check of the firm's invoice and RIB (BO-84): the staff who run the retrocessions.
    const staff = await authorize(db, w.rights, 'retrocession.run', { kind: 'house' })
    if (!staff.allowed) return notFound()
  } else if (own) {
    const membership =
      w.rights.audience === 'partner' && w.rights.firms.find((f) => f.adviserFirmId === own.firmId)
    if (!membership) return notFound()
    // `FIRM_REVIEW_REPORT_CATEGORY` (remuneration/billing), named here to keep the import one-way.
    if (membership.role !== 'firm_admin' && own.category !== 'client_review_report') {
      return forbidden()
    }
  }
  // A document the library withdrew, which its readers still open (D3 v202 #865, state 6).
  const withdrawn = !own && (await withdrawnFromLibrary(db, w.rights, documentId))
  const decision =
    own || withdrawn
      ? { allowed: true as const }
      : await authorize(db, w.rights, 'document.read', {
          kind: 'document',
          id: documentId,
        })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const [doc] = await db
    .select()
    .from(t.document)
    .where(and(eq(t.document.id, documentId), withdrawn ? undefined : isNull(t.document.deletedAt)))
  if (!doc) return notFound()
  const url = await storage.signedUrl(doc.storageKey, SIGNED_URL_SECONDS)
  const expiresAt = new Date(w.now.getTime() + SIGNED_URL_SECONDS * 1000)
  await db.transaction(async (tx) => {
    await lockRegister(tx)
    await tx.insert(t.documentAccess).values({
      documentId,
      userId: w.rights.userId,
      purpose: 'download',
      expiresAt,
      createdAt: w.now,
    })
    if (w.rights.audience === 'partner' && doc.class !== 'generic' && doc.class !== 'firm') {
      await record(tx, w, {
        subjectType: 'document',
        subjectId: documentId,
        holderId: doc.holderId,
        action: 'document.read_by_adviser',
      })
    }
  })
  // What the viewer says of the file (D2 v213 PAR-visionneuse): its format, weight and pages; the
  // name it was dropped under, to the back office only (BO-70).
  return ok({
    url,
    expiresAt,
    title: doc.title,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    pageCount: doc.pageCount ?? null,
    fileName: w.rights.audience === 'backoffice' ? doc.fileName : null,
  })
}

/** The longest title the back office gives a piece it publishes (BO-21, its dialogue's field). */
export const TITLE_MAX = 200

/**
 * « Une pièce reçue, sans champ » (D3 v127, v136 BO-21-saisir-piece) for a piece filed held: the
 * back office publishes it with its reason, the day it arrived when given (replacing the
 * filing's) and the title she reads in « Mes documents » when given (replacing the upload's).
 * Her line `document.added` (`published`, the reason staff's only, on her behalf) and one N10, as
 * `publishHeld`. Staff without the right to file for her: 403, as `POST documents`.
 */
export async function publishReceived(
  db: Database,
  w: Writer,
  documentId: string,
  input: { reason?: unknown; receivedAt?: unknown; title?: unknown },
): Promise<Outcome<{ id: string }>> {
  if (w.rights.audience !== 'backoffice') return notFound()
  const ours = and(
    eq(t.document.id, documentId),
    eq(t.document.category, CORRESPONDENCE),
    inArray(t.document.source, [...HELD_SOURCES]),
    isNull(t.document.deletedAt),
  )
  const [doc] = await db.select({ holderId: t.document.holderId }).from(t.document).where(ours)
  if (!doc?.holderId) return notFound()
  const decision = await authorize(db, w.rights, 'document.upload', {
    kind: 'holder',
    id: doc.holderId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (!reason) return invalid({ reason: 'required' })
  if (reason.length > REASON_MAX) return invalid({ reason: 'too_long' })
  // Any value but a day's string is `invalid` there.
  const day = receivedOn(input.receivedAt as string | null | undefined, w.now)
  if (day === 'invalid' || day === 'future') return invalid({ receivedAt: day })
  const title =
    input.title === undefined || input.title === null
      ? null
      : typeof input.title === 'string'
        ? input.title.trim()
        : ''
  if (title === '') return invalid({ title: 'required' })
  if (title !== null && title.length > TITLE_MAX) return invalid({ title: 'too_long' })
  const holderId = doc.holderId
  return atomically(db, async (tx) => {
    const [held] = await tx
      .select({ visibility: t.document.visibility, title: t.document.title })
      .from(t.document)
      .where(ours)
      .for('update')
    if (!held) return notFound()
    if (held.visibility !== 'staff_only') return wrongStatus('published')
    const retitled = title !== null && title !== held.title
    if (retitled) await tx.update(t.document).set({ title }).where(eq(t.document.id, documentId))
    // On her behalf, as the filing and an entry's save (foundations 7.4, rule 6).
    const write = { ...w, onBehalfOfHolderId: holderId }
    await publishHeld(tx, write, holderId, documentId, { reason, receivedAt: day })
    // The title she now reads, and the upload's name it replaces: staff's line only.
    if (retitled) {
      await record(tx, write, {
        subjectType: 'document',
        subjectId: documentId,
        holderId,
        action: 'document.retitled',
        after: { before: held.title, after: title },
        staffOnly: true,
      })
    }
    return ok({ id: documentId })
  })
}

/** A withdrawal's reason, as BO-70's field takes it (D3 v202 #865). */
export const WITHDRAWAL_REASON_MAX = 300

/**
 * The middle office removes a document filed by mistake, or withdraws one the library published
 * (BO-70, D3 v202 #865): kept, marked deleted, with a reason; a document already withdrawn is
 * not found.
 */
export async function deleteDocument(
  db: Database,
  w: Writer,
  documentId: string,
  reason: string,
): Promise<Outcome<{ id: string }>> {
  if (w.rights.audience === 'partner') {
    return (await withdrawUnsent(db, w, documentId)) ?? withdrawEvidence(db, w, documentId, reason)
  }
  const decision = await authorize(db, w.rights, 'document.delete', {
    kind: 'document',
    id: documentId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (!reason?.trim()) return invalid({ reason: 'required' })
  // « 300 caractères au plus » (D3 v202 `BO-70-retrait-etats` 2).
  if (reason.trim().length > WITHDRAWAL_REASON_MAX) return invalid({ reason: 'too_long' })
  const withdrawn = await db.transaction(async (tx) => {
    await lockRegister(tx)
    // Withdrawn once: a second withdrawal meanwhile finds nothing (the first one's line stands).
    const [doc] = await tx
      .update(t.document)
      .set({ deletedAt: w.now })
      .where(and(eq(t.document.id, documentId), isNull(t.document.deletedAt)))
      .returning({
        holderId: t.document.holderId,
        category: t.document.category,
        subscriptionId: t.document.subscriptionId,
      })
    if (!doc) return false
    await record(tx, w, {
      subjectType: 'document',
      subjectId: documentId,
      holderId: doc.holderId ?? null,
      action: 'document.deleted',
      reason: reason.trim(),
      staffOnly: true,
    })
    // The form filed or its mandate gone, its task waits on nothing (#243).
    if (PAPER_CATEGORIES.includes(doc.category) && doc.subscriptionId) {
      const [order] = await tx
        .select()
        .from(t.subscription)
        .where(eq(t.subscription.id, doc.subscriptionId))
      if (order && !(await paperWaiting(tx, order))) {
        await closeTasks(tx, w, { subscriptionId: doc.subscriptionId, kind: RECORD_PAPER_TASK })
        await endPaperRequests(tx, w, order, 'filing_voided')
      }
    }
    return true
  })
  return withdrawn ? ok({ id: documentId }) : notFound()
}

/**
 * « Retirer », « Ne pas enregistrer », or a piece that could not be read (D2 v184 `PAR-26-aide`
 * 18 c, 18 f): the adviser withdraws a piece they dropped in « Aider le client » that has not
 * joined the file, while they may fill it. Null when the document is no such piece of theirs.
 */
async function withdrawUnsent(
  db: Database,
  w: Writer,
  documentId: string,
): Promise<Outcome<{ id: string }> | null> {
  if (!UUID.test(documentId)) return null
  const mine = (tx: Database | Tx) =>
    tx
      .select({ holderId: t.document.holderId, investorFileId: t.document.investorFileId })
      .from(t.document)
      .where(
        and(
          eq(t.document.id, documentId),
          eq(t.document.uploadedBy, w.rights.userId),
          eq(t.document.visibility, 'staff_only'),
          isNull(t.document.publishedAt),
          isNull(t.document.deletedAt),
          inArray(t.document.category, [...AID_CATEGORIES]),
        ),
      )
  const [doc] = await mine(db)
  if (!doc?.investorFileId) return null
  const decision = await authorize(db, w.rights, 'file.fill', {
    kind: 'investor_file',
    id: doc.investorFileId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return atomically(db, async (tx) => {
    const [held] = await mine(tx).for('update')
    if (!held) return notFound()
    await tx.update(t.document).set({ deletedAt: w.now }).where(eq(t.document.id, documentId))
    await record(tx, w, {
      subjectType: 'document',
      subjectId: documentId,
      holderId: held.holderId,
      action: 'document.deleted',
      after: { withdrawnBy: 'adviser', investorFileId: held.investorFileId, unsent: true },
      staffOnly: true,
    })
    return ok({ id: documentId })
  })
}

/**
 * The adviser withdraws the evidence they dropped on an order (#239, D2 PAR-33-remplir
 * « Retirer le document »): their own, `source_of_funds`, still `in_app` (no origin given), while
 * they may fill for the client. Anything else of theirs or not: 404; an origin given, 409.
 */
async function withdrawEvidence(
  db: Database,
  w: Writer,
  documentId: string,
  reason: string,
): Promise<Outcome<{ id: string }>> {
  // Imported here: the subscriptions' services import this file.
  const { mayFillForClient } = await import('../subscriptions/service')
  const { EVIDENCE_CATEGORY } = await import('../subscriptions/evidence-reading')
  if (!UUID.test(documentId)) return notFound()
  const mine = (tx: Database | Tx) =>
    tx
      .select({
        source: t.document.source,
        holderId: t.document.holderId,
        subscriptionId: t.document.subscriptionId,
      })
      .from(t.document)
      .where(
        and(
          eq(t.document.id, documentId),
          eq(t.document.uploadedBy, w.rights.userId),
          eq(t.document.category, EVIDENCE_CATEGORY),
          isNull(t.document.deletedAt),
        ),
      )
  const [doc] = await mine(db)
  if (!doc?.subscriptionId) return notFound()
  const refusal = await mayFillForClient(db, w, doc.subscriptionId)
  if (refusal) return refusal
  return atomically(db, async (tx) => {
    const [held] = await mine(tx).for('update')
    if (!held) return notFound()
    if (held.source !== 'in_app') return wrongStatus('origin_given')
    await tx.update(t.document).set({ deletedAt: w.now }).where(eq(t.document.id, documentId))
    await record(tx, w, {
      subjectType: 'document',
      subjectId: documentId,
      holderId: held.holderId,
      action: 'document.deleted',
      reason: reason?.trim() || null,
      after: { withdrawnBy: 'adviser', subscriptionId: held.subscriptionId },
      staffOnly: true,
    })
    return ok({ id: documentId })
  })
}
