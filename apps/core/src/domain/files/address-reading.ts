import { countryOf } from '@1vest/places'
import { and, eq, isNull, ne, or } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, DOCUMENT_READ, dailyCap } from '../demo/caps'
import type { Storage } from '../documents/storage'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { ReadingUnavailable, type Scan, scanOf } from '../subscriptions/paper-reading'
import { record } from '../write'
import { isDay, PROOF_TYPES } from './fields'
import { SUBMITTABLE } from './service'

/**
 * The automatic reading of a proof of address (« Pièce d'abord »; D1 v228 `MiseAJour`, « Nous y
 * lisons votre nouvelle adresse : vous n'avez plus qu'à la vérifier »): the address of the
 * « Coordonnées » block, its proof dropped first, read by the engine of the paper form and
 * proposed; the person checks it before saving (foundations 11.1, point 3). Each reading counts
 * in the day's share of readings (`demo/caps.ts`). Nothing read is kept: the block keeps what
 * the person saves.
 */
/** The category a proof of address is filed under. */
export const PROOF_CATEGORY = 'proof_of_address'

export type AddressRead = {
  type: string | null
  /** The proof's date, `YYYY-MM-DD`. */
  date: string | null
  line1: string | null
  line2: string | null
  postalCode: string | null
  city: string | null
  /** ISO 3166-1 alpha-2. */
  country: string | null
}
export type AddressEngine = { address(scan: Scan): Promise<AddressRead> }

/** The statuses where the block is written: open to its blocks (an update among them). An
 * approved file takes its phone alone (`blocks.ts`): a piece read there could not be saved. */
const READ_ON: readonly string[] = SUBMITTABLE
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const FIELDS = ['type', 'date', 'line1', 'line2', 'postalCode', 'city', 'country'] as const

const line = (v: string | null, max: number) => v?.trim().slice(0, max) || null
/** What a reading proposes, as the block holds it: a known type, a real day and country. */
export const proposedAddress = (read: AddressRead): AddressRead => {
  const country = read.country?.trim().toUpperCase() ?? null
  return {
    type: read.type && (PROOF_TYPES as readonly string[]).includes(read.type) ? read.type : null,
    date: read.date && isDay(read.date) ? read.date : null,
    line1: line(read.line1, 200),
    line2: line(read.line2, 200),
    postalCode: line(read.postalCode, 20),
    city: line(read.city, 100),
    country: country && countryOf(country) ? country : null,
  }
}

/**
 * A piece of the holder's current file read by the engine (« Pièce d'abord »): her own document
 * of `category`, not deleted, on a file open to its blocks (never an approved one); the reading counted in
 * the day's share before the engine is called. Nothing read is kept on the timeline.
 */
export async function readPiece<T>(
  db: Database,
  w: Parameters<typeof record>[1],
  storage: Storage,
  fileId: string,
  input: { documentId?: unknown },
  category: string,
  run: ((scan: Scan) => Promise<T>) | null,
): Promise<Outcome<{ documentId: string; read: T }>> {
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
  const id = input.documentId
  const [doc] =
    typeof id === 'string' && UUID.test(id)
      ? await db
          .select({ id: t.document.id })
          .from(t.document)
          .where(
            and(
              eq(t.document.id, id.toLowerCase()),
              eq(t.document.holderId, file.holderId),
              eq(t.document.category, category),
              isNull(t.document.deletedAt),
              // A piece kept from the holder (an adviser's unsent one, D2 v184) is read by whoever
              // filed it, and by the staff; never by the holder before it joins her file.
              ...(w.rights.audience === 'backoffice'
                ? []
                : [
                    or(
                      ne(t.document.visibility, 'staff_only'),
                      eq(t.document.uploadedBy, w.rights.userId),
                    ),
                  ]),
            ),
          )
      : []
  if (!doc) {
    const named = typeof id === 'string' && id.trim() !== ''
    return invalid({ documentId: named ? 'unknown_document' : 'required' })
  }
  if (!run) throw new ReadingUnavailable()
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
      after: { pieceDocumentId: doc.id, category },
      staffOnly: true,
    })
    return ok(null)
  })
  if (!spent.ok) return spent
  return ok({ documentId: doc.id, read: await run(await scanOf(db, storage, doc.id)) })
}

/**
 * `POST /v1/{audience}/files/{id}/address-reading` `{ documentId }`: the address the engine read
 * on the proof, proposed for the block, and how many fields it gives.
 */
export async function readAddress(
  db: Database,
  w: Parameters<typeof record>[1],
  storage: Storage,
  engine: AddressEngine | null,
  fileId: string,
  input: { documentId?: unknown },
): Promise<Outcome<AddressRead & { documentId: string; read: number }>> {
  const outcome = await readPiece(
    db,
    w,
    storage,
    fileId,
    input,
    PROOF_CATEGORY,
    engine ? (scan) => engine.address(scan) : null,
  )
  if (!outcome.ok) return outcome
  const read = proposedAddress(outcome.value.read)
  return ok({
    documentId: outcome.value.documentId,
    ...read,
    read: FIELDS.filter((f) => read[f]).length,
  })
}
