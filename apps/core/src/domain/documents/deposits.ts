import { randomUUID } from 'node:crypto'
import { and, asc, eq, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, dailyCap } from '../demo/caps'
import { atomically, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { ReadingUnavailable } from '../subscriptions/paper-reading'
import { tellStaff } from '../work/staff-notices'
import { record, type Tx, type Writer } from '../write'
import {
  type Attachment,
  attachmentOf,
  checkTarget,
  fileLibraryDocument,
  type HolderChoice,
  holderChoices,
  isLocked,
  LIBRARY_PREFIX,
  type LibraryEngine,
  type LibraryInput,
  type LibraryProposal,
  type LibraryTarget,
  libraryAudience,
  matchRead,
  mayDrop,
} from './library'
import { pageCountOf } from './pages'
import { type AcceptedType, checkUpload, type Storage } from './storage'

/**
 * BO-71 « Dépôt en masse » (back-office PRD; D3 v145 `BO-71-depot`, `-affectation`,
 * `-publication`; v202 `BO-71-etats`): one person's open deposit, its files sent, read,
 * assigned, then published all at once. The files and the readings count on the owner's own caps
 * (`bulk_files`, `bulk_readings`, 200 each a day; #437, 7 December 2026), never on the single
 * upload's. Rights are the library's: `fund.manage` on the house, and a holder's document needs
 * `document.upload` on the holder (`checkTarget`). A deposit is its owner's alone.
 */

/** « 200 fichiers à la fois » (`BO-71-depot`): the files a deposit holds, removed ones aside. */
export const DEPOSIT_MAX_FILES = 200
/** An open deposit left 30 days is cancelled on its own (D3 v202 [P]), at its next read. */
export const DEPOSIT_DAYS = 30
/** A reading still marked running after this long is taken as stopped (its function ended). */
const READING_STALE_MS = 5 * 60_000
const FILE_NAME_MAX = 200

export const DEPOSIT_FILE_PREPARED = 'document.deposit_file_prepared'
export const DEPOSIT_FILE_READ = 'document.deposit_file_read'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Deposit = typeof t.documentDeposit.$inferSelect
type DepositFile = typeof t.documentDepositFile.$inferSelect

/** How sure the reading is of a file, for the order of `BO-71-affectation` (uncertain first). */
export type Confidence = 'clear' | 'fair' | 'uncertain'

/** A file as the deposit's screens show it. */
export type DepositFileLine = {
  id: string
  fileName: string
  mimeType: string
  sizeBytes: number
  pageCount: number | null
  state: DepositFile['state']
  proposal: (LibraryProposal & { holder: HolderChoice | null }) | null
  confidence: Confidence | null
  /** What the person accepted (the publication's fields), or is correcting. */
  assignment: LibraryInput | null
  accepted: boolean
  /** Whether what was accepted is what the reading proposed. */
  asProposed: boolean | null
}

export type DepositView = {
  id: string
  status: Deposit['status']
  createdAt: string
  files: DepositFileLine[]
  /** The day's caps reached by the caller (D3 v202 `BO-71-etats` 3 and 6), on the read only. */
  capped?: { files: boolean; readings: boolean }
}

const keyOf = (fileId: string) => `${LIBRARY_PREFIX}${fileId}`

/**
 * « Lecture nette »: the class, the category and what the file is attached to were read clearly;
 * « Lecture correcte »: they were read, one of them, or the title or the period, less clearly;
 * « Lecture incertaine, à vérifier »: no attachment or category was read.
 */
export function confidenceOf(p: LibraryProposal): Confidence {
  const target =
    p.class?.value === 'personal' ? p.holderId : p.class?.value === 'generic' ? p.fundId : null
  if (!p.class || !p.category || !target) return 'uncertain'
  const fields = [
    p.class,
    p.category,
    target,
    p.shareClassId,
    p.subscriptionId,
    p.title,
    p.periodEnd,
  ]
  return fields.every((f) => f === null || f.confidence === 'clear') ? 'clear' : 'fair'
}
const RANK: Record<Confidence, number> = { uncertain: 0, fair: 1, clear: 2 }

/** The proposal's attachment, the fields a publication compares to say `ai_proposal_accepted`. */
const sameAttachment = (a: Attachment, target: LibraryTarget) =>
  a.class === target.class &&
  a.category === target.category &&
  a.fundId === target.fundId &&
  a.shareClassId === target.shareClassId &&
  a.holderId === target.holderId &&
  a.subscriptionId === target.subscriptionId

const lineOf = (f: DepositFile): DepositFileLine => {
  const proposal = (f.proposal as DepositFileLine['proposal']) ?? null
  const assignment = (f.assignment as LibraryTarget | null) ?? null
  return {
    id: f.id,
    fileName: f.fileName,
    mimeType: f.mimeType,
    sizeBytes: f.sizeBytes,
    pageCount: f.pageCount ?? null,
    state: f.state as DepositFile['state'],
    proposal,
    confidence: proposal ? confidenceOf(proposal) : null,
    assignment,
    accepted: f.acceptedAt !== null,
    asProposed: proposal && assignment ? sameAttachment(attachmentOf(proposal), assignment) : null,
  }
}

/** The files of a deposit in `BO-71-affectation`'s order: the uncertain readings first. */
function sorted(files: DepositFile[]): DepositFileLine[] {
  const lines = files.map(lineOf)
  const rank = (l: DepositFileLine) => (l.confidence === null ? -1 : RANK[l.confidence])
  return lines
    .map((l, i) => ({ l, i }))
    .sort((a, b) => rank(a.l) - rank(b.l) || a.i - b.i)
    .map(({ l }) => l)
}

async function filesOf(db: Database | Tx, depositId: string): Promise<DepositFile[]> {
  return db
    .select()
    .from(t.documentDepositFile)
    .where(eq(t.documentDepositFile.depositId, depositId))
    .orderBy(asc(t.documentDepositFile.createdAt), asc(t.documentDepositFile.fileName))
}

const viewOf = (d: Deposit, files: DepositFile[]): DepositView => ({
  id: d.id,
  status: d.status as Deposit['status'],
  createdAt: d.createdAt.toISOString(),
  files: sorted(files),
})

/** The caller's own deposit by its id, or null: another's is never found (404). */
async function ownDeposit(db: Database | Tx, rights: Rights, id: string): Promise<Deposit | null> {
  if (!UUID.test(id)) return null
  const [d] = await db
    .select()
    .from(t.documentDeposit)
    .where(and(eq(t.documentDeposit.id, id), eq(t.documentDeposit.ownerUserId, rights.userId)))
  return d ?? null
}

/** The same, its row locked until the transaction ends: every step that changes it waits. */
async function lockedDeposit(tx: Tx, rights: Rights, id: string): Promise<Deposit | null> {
  if (!UUID.test(id)) return null
  const [d] = await tx
    .select()
    .from(t.documentDeposit)
    .where(and(eq(t.documentDeposit.id, id), eq(t.documentDeposit.ownerUserId, rights.userId)))
    .for('update')
  return d ?? null
}

/** « Sans action pendant 30 jours » (D3 v202): measured from the last step that changed it. */
const expired = (d: Deposit, now: Date) =>
  now.getTime() - d.touchedAt.getTime() >= DEPOSIT_DAYS * 86_400_000

/** Removes the stored bytes of files no document holds: those of a cancelled or removed file. */
async function forget(storage: Storage, ids: string[]) {
  for (const id of ids) await storage.remove(keyOf(id)).catch(() => undefined)
}

/** A deposit cancelled, its files removed: by its owner, or after `DEPOSIT_DAYS` on its own. */
async function closeAsCancelled(tx: Tx, w: Writer, d: Deposit, reason: 'owner' | 'expired') {
  const left = await tx
    .select({ id: t.documentDepositFile.id })
    .from(t.documentDepositFile)
    .where(
      and(eq(t.documentDepositFile.depositId, d.id), ne(t.documentDepositFile.state, 'removed')),
    )
  await tx
    .update(t.documentDepositFile)
    .set({ state: 'removed' })
    .where(eq(t.documentDepositFile.depositId, d.id))
  await tx
    .update(t.documentDeposit)
    .set({ status: 'cancelled', closedAt: w.now })
    .where(eq(t.documentDeposit.id, d.id))
  await record(tx, w, {
    subjectType: 'document_deposit',
    subjectId: d.id,
    action: 'document.deposit_cancelled',
    after: { files: left.length, by: reason },
    staffOnly: true,
  })
  return left.map((f) => f.id)
}

/**
 * `GET /v1/backoffice/documents/deposits`: the caller's open deposit with its files, or null
 * (BO-70's « Reprendre le dépôt », D3 v202). One left `DEPOSIT_DAYS` is cancelled here first.
 */
export async function currentDeposit(
  db: Database,
  w: Writer,
  storage: Storage,
): Promise<Outcome<{ deposit: DepositView | null }>> {
  if (!(await mayDrop(db, w.rights))) return notFound()
  const [open] = await db
    .select()
    .from(t.documentDeposit)
    .where(
      and(eq(t.documentDeposit.ownerUserId, w.rights.userId), eq(t.documentDeposit.status, 'open')),
    )
  if (!open) return ok({ deposit: null })
  if (expired(open, w.now)) {
    // Locked and read again: a step that committed meanwhile wins, and the deposit stays open.
    const gone = await atomically(db, async (tx) => {
      const d = await lockedDeposit(tx, w.rights, open.id)
      if (!d || d.status !== 'open' || !expired(d, w.now)) return ok(null)
      return ok(await closeAsCancelled(tx, w, d, 'expired'))
    })
    if (!gone.ok) return gone
    if (gone.value) {
      await forget(storage, gone.value)
      return ok({ deposit: null })
    }
    return currentDeposit(db, w, storage)
  }
  const [files, readings] = await Promise.all([
    capReached(db, w.rights.userId, 'bulk_files', w.now),
    capReached(db, w.rights.userId, 'bulk_readings', w.now),
  ])
  return ok({
    deposit: { ...viewOf(open, await filesOf(db, open.id)), capped: { files, readings } },
  })
}

/** `POST …/deposits`: the caller's open deposit, opened if they have none (201). */
export async function openDeposit(
  db: Database,
  w: Writer,
  storage: Storage,
): Promise<Outcome<{ deposit: DepositView }>> {
  const current = await currentDeposit(db, w, storage)
  if (!current.ok) return current
  if (current.value.deposit) return ok({ deposit: current.value.deposit })
  return atomically(db, async (tx) => {
    const id = randomUUID()
    const [d] = await tx
      .insert(t.documentDeposit)
      .values({ id, ownerUserId: w.rights.userId, createdAt: w.now, touchedAt: w.now })
      .onConflictDoNothing()
      .returning()
    if (!d) return wrongStatus('open')
    await record(tx, w, {
      subjectType: 'document_deposit',
      subjectId: id,
      action: 'document.deposit_opened',
      staffOnly: true,
    })
    return ok({ deposit: viewOf(d, []) })
  })
}

/**
 * The caller's open deposit, locked, for a step that changes it: 404 for another's, 409 once
 * closed or past `DEPOSIT_DAYS` (cancelled at its next read). Every write of a deposit's files
 * takes this lock first, so « Publier » never meets a file changing under it.
 */
async function openOf(tx: Tx, w: Writer, depositId: string) {
  const d = await lockedDeposit(tx, w.rights, depositId)
  if (!d) return notFound()
  if (d.status !== 'open') return wrongStatus(d.status)
  if (expired(d, w.now)) return wrongStatus('expired')
  await tx.update(t.documentDeposit).set({ touchedAt: w.now }).where(eq(t.documentDeposit.id, d.id))
  return ok(d)
}

async function fileOf(db: Database | Tx, depositId: string, fileId: string) {
  if (!UUID.test(fileId)) return null
  const [f] = await db
    .select()
    .from(t.documentDepositFile)
    .where(
      and(eq(t.documentDepositFile.id, fileId), eq(t.documentDepositFile.depositId, depositId)),
    )
  return f ?? null
}

/**
 * `POST …/deposits/{id}/files`: `{ fileName, mimeType, sizeBytes }`, one file's signed URL,
 * spending one of the day's `bulk_files`. A PDF, a JPG or a PNG of 20 MB at most (a compressed
 * folder is opened by the browser, `BO-71-depot`), 200 files a deposit.
 */
export async function prepareDepositFile(
  db: Database,
  w: Writer,
  storage: Storage,
  depositId: string,
  input: { fileName?: unknown; mimeType?: unknown; sizeBytes?: unknown },
): Promise<Outcome<{ file: DepositFileLine; key: string; url: string; token: string }>> {
  if (!(await mayDrop(db, w.rights))) return notFound()
  const fileName =
    typeof input.fileName === 'string' ? input.fileName.trim().slice(0, FILE_NAME_MAX) : ''
  if (!fileName) return invalid({ fileName: 'required' })
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType : ''
  if (!['application/pdf', 'image/jpeg', 'image/png'].includes(mimeType)) {
    return invalid({ mimeType: 'not_accepted' })
  }
  const size = input.sizeBytes
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0 || size > 20 * 1024 * 1024) {
    return invalid({ sizeBytes: 'too_large' })
  }
  const prepared = await atomically(db, async (tx) => {
    const d = await openOf(tx, w, depositId)
    if (!d.ok) return d
    const [held] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.documentDepositFile)
      .where(
        and(
          eq(t.documentDepositFile.depositId, depositId),
          ne(t.documentDepositFile.state, 'removed'),
        ),
      )
    if ((held?.n ?? 0) >= DEPOSIT_MAX_FILES) return invalid({ files: 'too_many' })
    if (await capReached(tx as unknown as Database, w.rights.userId, 'bulk_files', w.now)) {
      return dailyCap('bulk_files')
    }
    const id = randomUUID()
    const [f] = await tx
      .insert(t.documentDepositFile)
      .values({ id, depositId, fileName, mimeType, sizeBytes: size, createdAt: w.now })
      .returning()
    await record(tx, w, {
      subjectType: 'document',
      subjectId: id,
      action: DEPOSIT_FILE_PREPARED,
      after: { depositId, mimeType, sizeBytes: size, libraryKey: keyOf(id) },
      staffOnly: true,
    })
    return ok(f as DepositFile)
  })
  if (!prepared.ok) return prepared
  const key = keyOf(prepared.value.id)
  return ok({ file: lineOf(prepared.value), key, ...(await storage.signedUploadUrl(key)) })
}

/**
 * `POST …/files/{fileId}/sent`: the bytes sent, checked as they are (type by their first bytes,
 * size, a PDF with no password). A file refused is removed with its reason (D3 v202 state 1).
 */
export async function confirmDepositFile(
  db: Database,
  w: Writer,
  storage: Storage,
  depositId: string,
  fileId: string,
): Promise<Outcome<{ file: DepositFileLine }>> {
  if (!(await mayDrop(db, w.rights))) return notFound()
  const d = await ownDeposit(db, w.rights, depositId)
  if (!d) return notFound()
  const f = await fileOf(db, depositId, fileId)
  if (!f) return notFound()
  if (f.state !== 'expected') return wrongStatus(f.state)
  const bytes = await storage.read(keyOf(f.id))
  if (!bytes) return invalid({ file: 'nothing_uploaded' })
  const checked = checkUpload(bytes, f.mimeType)
  const refusal =
    checked !== 'ok'
      ? checked
      : f.mimeType === 'application/pdf' && isLocked(bytes)
        ? 'locked'
        : null
  const done = await atomically(db, async (tx) => {
    const open = await openOf(tx, w, depositId)
    if (!open.ok) return open
    const [row] = await tx
      .update(t.documentDepositFile)
      .set(
        refusal
          ? { state: 'removed' }
          : {
              state: 'sent',
              sizeBytes: bytes.length,
              pageCount: pageCountOf(bytes, f.mimeType),
            },
      )
      .where(and(eq(t.documentDepositFile.id, f.id), eq(t.documentDepositFile.state, 'expected')))
      .returning()
    if (!row) return wrongStatus('sent')
    await record(tx, w, {
      subjectType: 'document_deposit',
      subjectId: depositId,
      action: refusal ? 'document.deposit_file_refused' : 'document.deposit_file_sent',
      after: refusal ? { file: f.id, reason: refusal } : { file: f.id, sizeBytes: bytes.length },
      staffOnly: true,
    })
    return ok(row)
  })
  if (!done.ok) return done
  if (refusal) {
    await forget(storage, [f.id])
    return invalid({ file: refusal })
  }
  return ok({ file: lineOf(done.value) })
}

/**
 * `POST …/files/{fileId}/reading`: the file read and matched to the data, as BO-70's single
 * upload is, spending one of the day's `bulk_readings` before the engine is called. A file whose
 * reading failed (503) or was capped (429) is `unread`: assigned by hand, or read again
 * (« Réessayer »).
 */
export async function readDepositFile(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: LibraryEngine | null,
  depositId: string,
  fileId: string,
): Promise<Outcome<{ file: DepositFileLine }>> {
  if (!(await mayDrop(db, w.rights))) return notFound()
  const d = await ownDeposit(db, w.rights, depositId)
  if (!d) return notFound()
  if (d.status !== 'open') return wrongStatus(d.status)
  if (expired(d, w.now)) return wrongStatus('expired')
  const f = await fileOf(db, depositId, fileId)
  if (!f) return notFound()
  if (f.state !== 'sent' && f.state !== 'unread') return wrongStatus(f.state)
  const waiting = inArray(t.documentDepositFile.state, ['sent', 'unread'])
  // Only a file still waiting for its reading turns `unread`: never one removed or published since.
  const unread = (reason: string) =>
    atomically(db, async (tx) => {
      const open = await openOf(tx, w, depositId)
      if (!open.ok) return open
      const [row] = await tx
        .update(t.documentDepositFile)
        .set({ state: 'unread', readingSince: null })
        .where(and(eq(t.documentDepositFile.id, f.id), waiting))
        .returning({ id: t.documentDepositFile.id })
      if (row) {
        await record(tx, w, {
          subjectType: 'document_deposit',
          subjectId: depositId,
          action: 'document.deposit_file_unread',
          after: { file: f.id, reason },
          staffOnly: true,
        })
      }
      return ok(null)
    })
  const bytes = await storage.read(keyOf(f.id))
  if (!bytes) return invalid({ file: 'nothing_uploaded' })
  if (!engine) {
    await unread('unavailable')
    throw new ReadingUnavailable()
  }
  // Spent under the deposit's lock, once per reading: a second one of the same file while the
  // first runs (another tab) is refused before the engine is called, and the cap is counted
  // in turn. A reading left running `READING_STALE_MS` (its function stopped) may start again.
  const spent = await atomically(db, async (tx) => {
    const open = await openOf(tx, w, depositId)
    if (!open.ok) return open
    if (await capReached(tx as unknown as Database, w.rights.userId, 'bulk_readings', w.now)) {
      return dailyCap('bulk_readings')
    }
    const stale = new Date(w.now.getTime() - READING_STALE_MS)
    const [started] = await tx
      .update(t.documentDepositFile)
      .set({ readingSince: w.now })
      .where(
        and(
          eq(t.documentDepositFile.id, f.id),
          waiting,
          or(
            isNull(t.documentDepositFile.readingSince),
            lt(t.documentDepositFile.readingSince, stale),
          ),
        ),
      )
      .returning({ id: t.documentDepositFile.id })
    if (!started) return wrongStatus('reading')
    await record(tx, w, {
      subjectType: 'document',
      subjectId: f.id,
      action: DEPOSIT_FILE_READ,
      after: { depositId, libraryKey: keyOf(f.id) },
      staffOnly: true,
    })
    return ok(null)
  })
  if (!spent.ok) {
    if (spent.status === 429) await unread('capped')
    return spent
  }
  let read: Awaited<ReturnType<LibraryEngine['library']>>
  try {
    read = await engine.library({
      bytes,
      mimeType: f.mimeType as AcceptedType,
      fileName: f.fileName,
    })
  } catch {
    await unread('failed')
    throw new ReadingUnavailable()
  }
  const matched = {
    ...(await matchRead(db, read)),
    pageCount: pageCountOf(bytes, f.mimeType),
  }
  const [holder] = matched.holderId ? await holderChoices(db, [matched.holderId.value]) : []
  const proposal = { ...matched, holder: holder ?? null }
  const done = await atomically(db, async (tx) => {
    const open = await openOf(tx, w, depositId)
    if (!open.ok) return open
    const [row] = await tx
      .update(t.documentDepositFile)
      .set({ state: 'read', proposal, readingSince: null })
      .where(and(eq(t.documentDepositFile.id, f.id), waiting))
      .returning()
    if (!row) return wrongStatus('removed')
    await record(tx, w, {
      subjectType: 'document_deposit',
      subjectId: depositId,
      action: 'document.deposit_file_proposed',
      after: { file: f.id, confidence: confidenceOf(proposal) },
      staffOnly: true,
    })
    return ok(row)
  })
  if (!done.ok) return done
  return ok({ file: lineOf(done.value) })
}

/**
 * `POST …/deposits/{id}/accept`: `{ files: [{ id, fields }] }`, each file's attachment as the
 * line shows it (its proposal, or the person's correction), checked as BO-70's « Publier »
 * checks it. « Accepter » on a line and « Accepter la sélection » are the same call; a file the
 * check refuses keeps its state and is said with its fields (`refused`).
 */
export async function acceptDepositFiles(
  db: Database,
  w: Writer,
  depositId: string,
  input: { files?: unknown },
): Promise<Outcome<{ accepted: string[]; refused: Record<string, Record<string, string>> }>> {
  if (!(await mayDrop(db, w.rights))) return notFound()
  if (!Array.isArray(input.files) || input.files.length === 0) {
    return invalid({ files: 'required' })
  }
  if (input.files.length > DEPOSIT_MAX_FILES) return invalid({ files: 'too_many' })
  return atomically(db, async (tx) => {
    const d = await openOf(tx, w, depositId)
    if (!d.ok) return d
    const accepted: string[] = []
    const refused: Record<string, Record<string, string>> = {}
    for (const entry of input.files as unknown[]) {
      const { id, fields } = (entry ?? {}) as { id?: unknown; fields?: unknown }
      if (typeof id !== 'string' || !UUID.test(id)) return invalid({ files: 'invalid' })
      const f = await fileOf(tx, depositId, id)
      if (!f) return notFound()
      if (!['sent', 'read', 'unread'].includes(f.state)) {
        refused[id] = { file: f.state }
        continue
      }
      const target = await checkTarget(tx, w.rights, (fields ?? {}) as LibraryInput)
      if (!target.ok) {
        // A field out of place says its code; a holder the session may not file for, « forbidden ».
        refused[id] = target.status === 400 && target.fields ? target.fields : { file: 'forbidden' }
        continue
      }
      await tx
        .update(t.documentDepositFile)
        .set({ assignment: target.value, acceptedAt: w.now })
        .where(eq(t.documentDepositFile.id, id))
      accepted.push(id)
    }
    if (accepted.length > 0) {
      await record(tx, w, {
        subjectType: 'document_deposit',
        subjectId: depositId,
        action: 'document.deposit_files_accepted',
        after: { files: accepted },
        staffOnly: true,
      })
    }
    return ok({ accepted, refused })
  })
}

/**
 * `PATCH …/files/{fileId}`: `{ remove: true }` (« Retirer »: the file leaves the deposit, its
 * bytes deleted) or `{ accepted: false }` (« Corriger » after « Accepter »).
 */
export async function changeDepositFile(
  db: Database,
  w: Writer,
  storage: Storage,
  depositId: string,
  fileId: string,
  input: { remove?: unknown; accepted?: unknown },
): Promise<Outcome<{ file: DepositFileLine }>> {
  if (!(await mayDrop(db, w.rights))) return notFound()
  if (input.remove !== true && input.accepted !== false) return invalid({ change: 'required' })
  const done = await atomically(db, async (tx) => {
    const d = await openOf(tx, w, depositId)
    if (!d.ok) return d
    const f = await fileOf(tx, depositId, fileId)
    if (!f) return notFound()
    if (f.state === 'removed' || f.state === 'published') return wrongStatus(f.state)
    const [row] = await tx
      .update(t.documentDepositFile)
      .set(input.remove === true ? { state: 'removed', acceptedAt: null } : { acceptedAt: null })
      .where(eq(t.documentDepositFile.id, fileId))
      .returning()
    await record(tx, w, {
      subjectType: 'document_deposit',
      subjectId: depositId,
      action:
        input.remove === true ? 'document.deposit_file_removed' : 'document.deposit_file_reopened',
      after: { file: fileId },
      staffOnly: true,
    })
    return ok(row as DepositFile)
  })
  if (!done.ok) return done
  if (input.remove === true) await forget(storage, [fileId])
  return ok({ file: lineOf(done.value) })
}

/**
 * `GET …/deposits/{id}/audience`: « Qui verra quoi » (`BO-71-publication`), each accepted file
 * counted by the read rule as BO-70's « Qui verra ce document » counts it.
 */
export async function depositAudience(db: Database, rights: Rights, depositId: string) {
  if (!(await mayDrop(db, rights))) return notFound()
  const d = await ownDeposit(db, rights, depositId)
  if (!d) return notFound()
  const lines: {
    id: string
    audience: Awaited<ReturnType<typeof libraryAudience>> extends Outcome<infer A> ? A : never
  }[] = []
  for (const f of await filesOf(db, depositId)) {
    if (f.acceptedAt === null || f.state === 'removed') continue
    const counted = await libraryAudience(db, rights, f.assignment as LibraryInput)
    if (!counted.ok) return counted
    lines.push({ id: f.id, audience: counted.value })
  }
  return ok({ files: lines })
}

/**
 * `POST …/deposits/{id}/publish`: « Publier n documents », all or nothing (D3 v202 [P]): every
 * file accepted or removed, at least one accepted; each filed as BO-70 files one, in one
 * transaction, with N10 to its readers but for a catalogue document, and the deposit closed.
 */
export async function publishDeposit(
  db: Database,
  w: Writer,
  storage: Storage,
  depositId: string,
): Promise<Outcome<{ documents: number; holders: number; notified: number }>> {
  if (!(await mayDrop(db, w.rights))) return notFound()
  const d = await ownDeposit(db, w.rights, depositId)
  if (!d) return notFound()
  if (d.status !== 'open') return wrongStatus(d.status)
  const ready = (files: DepositFile[]) => {
    const left = files.filter((f) => f.state !== 'removed')
    if (left.some((f) => f.acceptedAt === null)) return invalid({ files: 'not_accepted' })
    if (left.length === 0) return invalid({ files: 'required' })
    return ok(left)
  }
  const first = ready(await filesOf(db, depositId))
  if (!first.ok) return first
  // The bytes read before the lock (up to 200 files), each checked again as at « sent ».
  const bytes = new Map<string, Buffer>()
  for (const f of first.value) {
    const b = await storage.read(keyOf(f.id))
    if (!b) return invalid({ file: 'nothing_uploaded' })
    if (checkUpload(b, f.mimeType) !== 'ok' || (f.mimeType === 'application/pdf' && isLocked(b))) {
      return invalid({ [f.id]: 'not_accepted' })
    }
    bytes.set(f.id, b)
  }
  return atomically(db, async (tx) => {
    // The deposit locked: a second « Publier », or any step on its files, waits, then finds it
    // closed. The files are read again under the lock: what is published is what stands now.
    const open = await openOf(tx, w, depositId)
    if (!open.ok) return open
    const now = ready(await filesOf(tx, depositId))
    if (!now.ok) return now
    const files = now.value
    if (files.some((f) => !bytes.has(f.id))) return wrongStatus('changed')
    let holders = 0
    let notified = 0
    for (const f of files) {
      // Checked again: a class may have gone to draft, a right been taken since « Accepter ».
      const target = await checkTarget(tx, w.rights, f.assignment as LibraryInput)
      if (!target.ok) {
        return target.status === 400 && target.fields
          ? invalid({ [f.id]: Object.values(target.fields)[0] ?? 'invalid' })
          : target
      }
      const proposal = f.proposal as LibraryProposal | null
      const filed = await fileLibraryDocument(tx, w, {
        id: f.id,
        key: keyOf(f.id),
        target: target.value,
        bytes: bytes.get(f.id) as Buffer,
        mimeType: f.mimeType as AcceptedType,
        fileName: f.fileName,
        accepted: proposal !== null && sameAttachment(attachmentOf(proposal), target.value),
      })
      holders += filed.holders
      notified += filed.notified
      await tx
        .update(t.documentDepositFile)
        .set({ state: 'published', documentId: f.id })
        .where(and(eq(t.documentDepositFile.id, f.id), ne(t.documentDepositFile.state, 'removed')))
    }
    await tx
      .update(t.documentDeposit)
      .set({ status: 'published', closedAt: w.now })
      .where(eq(t.documentDeposit.id, depositId))
    await record(tx, w, {
      subjectType: 'document_deposit',
      subjectId: depositId,
      action: 'document.deposit_published',
      after: { documents: files.length },
      staffOnly: true,
    })
    // D3 v238 « Suivi des opérations »: the middle office is told what was published.
    await tellStaff(tx, w, ['middle_office'], {
      code: 'STAFF_DOCUMENT_PUBLISHED',
      subjectType: 'document_deposit',
      subjectId: depositId,
      target: '/documents',
      params: { count: String(files.length) },
    })
    return ok({ documents: files.length, holders, notified })
  })
}

/** `POST …/deposits/{id}/cancel`: « Annuler le dépôt », its files removed (D3 v202). */
export async function cancelDeposit(
  db: Database,
  w: Writer,
  storage: Storage,
  depositId: string,
): Promise<Outcome<{ removed: number }>> {
  if (!(await mayDrop(db, w.rights))) return notFound()
  const done = await atomically(db, async (tx) => {
    const d = await openOf(tx, w, depositId)
    if (!d.ok) return d
    return ok(await closeAsCancelled(tx, w, d.value, 'owner'))
  })
  if (!done.ok) return done
  await forget(storage, done.value)
  return ok({ removed: done.value.length })
}
