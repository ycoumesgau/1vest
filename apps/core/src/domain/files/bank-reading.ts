import { createHash } from 'node:crypto'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, DOCUMENT_READ, dailyCap } from '../demo/caps'
import type { Storage } from '../documents/storage'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { ReadingUnavailable, type Scan, scanOf } from '../subscriptions/paper-reading'
import { record, type Tx, type Writer } from '../write'
import { compactIban, ibanValid, zerosCounted } from './fields'
import { SUBMITTABLE } from './service'

/**
 * The automatic reading of a RIB (« Pièce d'abord »): the account of a file's « Coordonnées
 * bancaires » block, its RIB dropped first, read by the engine of the paper form (#243) and
 * proposed; the person checks it before saving (foundations 11.1, point 3). On a file open to
 * its blocks, and on an approved one where its holder changes the account (INV-101,
 * `bank-account.ts`). Each reading counts in the day's share of readings (`demo/caps.ts`).
 */
/** The category a RIB is filed under, as in the subscription journey (`person.bank`). */
export const RIB_CATEGORY = 'bank_statement_header'
/** The line of a reading's proposal, staff-only: what the change of account compares with. */
export const RIB_PROPOSED = 'file.bank_details_proposed'

export type RibRead = { iban: string | null; bic: string | null; accountHolder: string | null }
export type RibEngine = { rib(scan: Scan): Promise<RibRead> }

/** The statuses where the block is written: open to its blocks, or approved (INV-101). */
const READ_ON: readonly string[] = [...SUBMITTABLE, 'approved']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const BIC = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/

/** The RIB named: of the file's holder, of its category, not deleted. */
async function ribOf(db: Database | Tx, holderId: string, id: unknown) {
  if (typeof id !== 'string' || !UUID.test(id)) return null
  const [doc] = await db
    .select({ id: t.document.id })
    .from(t.document)
    .where(
      and(
        eq(t.document.id, id.toLowerCase()),
        eq(t.document.holderId, holderId),
        eq(t.document.category, RIB_CATEGORY),
        isNull(t.document.deletedAt),
      ),
    )
  return doc?.id ?? null
}

/**
 * What a reading proposes, as the block holds it: an IBAN only when it passes its check (a
 * misread digit is never proposed as an account; the demo's fictitious one, its zeros counted
 * again), a BIC of 8 or 11 characters, a name.
 */
export const proposedRib = (read: RibRead): RibRead => {
  const iban = read.iban ? zerosCounted(read.iban) : null
  const bic = read.bic ? read.bic.replace(/\s+/g, '').toUpperCase() : null
  return {
    iban: iban && ibanValid(iban) ? iban : null,
    bic: bic && BIC.test(bic) ? bic : null,
    accountHolder: read.accountHolder?.trim().slice(0, 200) || null,
  }
}

const digest = (text: string | null) =>
  text ? createHash('sha256').update(text).digest('hex') : null
/** The form the block keeps each field in, so a proposal and an answer compare. */
const kept = {
  iban: (v: string) => compactIban(v),
  bic: (v: string) => v.replace(/\s+/g, '').toUpperCase(),
  accountHolder: (v: string) => v.trim(),
}
type RibField = keyof typeof kept
const RIB_FIELDS = Object.keys(kept) as RibField[]

/**
 * `POST /v1/{audience}/files/{id}/bank-reading` `{ documentId }`: the account the engine read on
 * the RIB, proposed for the block, and how many fields it gives (« n informations lues »).
 */
export async function readRib(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: RibEngine | null,
  fileId: string,
  input: { documentId?: unknown },
): Promise<Outcome<RibRead & { documentId: string; read: number }>> {
  const decision = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: fileId })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const [file] = await db
    .select({
      id: t.investorFile.id,
      holderId: t.investorFile.holderId,
      status: t.investorFile.status,
      isCurrent: t.investorFile.isCurrent,
    })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
  if (!file) return notFound()
  if (!READ_ON.includes(file.status) || file.isCurrent !== 'yes') return wrongStatus(file.status)
  const documentId = await ribOf(db, file.holderId, input.documentId)
  if (!documentId) {
    // Named but not a RIB of the holder's own: as the change of account answers it.
    const named = typeof input.documentId === 'string' && input.documentId.trim() !== ''
    return invalid({ documentId: named ? 'unknown_document' : 'required' })
  }
  if (!engine) throw new ReadingUnavailable()
  // The day's share of readings, counted before the engine is called.
  const spent = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'readings', w.now)) {
      return dailyCap('readings')
    }
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: DOCUMENT_READ,
      after: { ribDocumentId: documentId },
      staffOnly: true,
    })
    return ok(null)
  })
  if (!spent.ok) return spent
  const read = proposedRib(await engine.rib(await scanOf(db, storage, documentId)))
  // The timeline keeps forever: the line holds unkeyed digests of what was read, not the account
  // in clear. A short field (a BIC, a name) can be guessed back from its digest; the line is the
  // staff's only, who read the account itself on the file. The piece keeps what its latest reading
  // that read something read, staff-only too, for BO-21's line 9 (« lu sur le RIB », D3).
  await atomically(db, async (tx) => {
    // A reading that read nothing leaves the last one that did: it saved nothing either.
    if (read.accountHolder || read.iban) {
      await tx
        .update(t.document)
        .set({ ribRead: { accountHolder: read.accountHolder, iban: read.iban } })
        .where(eq(t.document.id, documentId))
    }
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: RIB_PROPOSED,
      after: {
        documentId,
        digests: Object.fromEntries(RIB_FIELDS.map((f) => [f, digest(read[f])])),
      },
      staffOnly: true,
    })
    return ok(null)
  })
  return ok({ documentId, ...read, read: RIB_FIELDS.filter((f) => read[f]).length })
}

/**
 * What an account saved kept of the latest reading of the RIB it names: each field proposed
 * `read` (kept as proposed) or `corrected`, and whether all were kept. Null when no reading of
 * that RIB proposed anything.
 */
export async function keptOfRib(
  tx: Database | Tx,
  fileId: string,
  account: Partial<Record<RibField | 'documentId', unknown>>,
) {
  const documentId =
    typeof account.documentId === 'string' ? account.documentId.toLowerCase() : null
  if (!documentId) return null
  const [line] = await tx
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        eq(t.timelineEvent.action, RIB_PROPOSED),
        sql`${t.timelineEvent.after}->>'documentId' = ${documentId}`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  const digests = (line?.after as { digests?: Record<RibField, string | null> } | undefined)
    ?.digests
  if (!digests) return null
  const fields: Partial<Record<RibField, 'read' | 'corrected'>> = {}
  for (const f of RIB_FIELDS) {
    if (!digests[f]) continue
    const given = typeof account[f] === 'string' ? kept[f](account[f] as string) : null
    fields[f] = digest(given) === digests[f] ? 'read' : 'corrected'
  }
  if (Object.keys(fields).length === 0) return null
  return { documentId, fields, accepted: Object.values(fields).every((v) => v === 'read') }
}
