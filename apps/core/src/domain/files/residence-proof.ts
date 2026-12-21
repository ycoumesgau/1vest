import { countryOf } from '@1vest/places'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { DOCUMENT_READ } from '../demo/caps'
import type { InvitationConfig } from '../invitations/service'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { record, type Tx } from '../write'
import { spendAidDrafts } from './aid-draft'
import { DOCUMENT_SOURCES, isDay, parisDay } from './fields'
import { type Reminded, remindInTx, WAITING } from './remind'
import { RESIDENCE_CATEGORY, RESIDENCE_FIELDS, RESIDENCE_PROOF_TYPES } from './residence-reading'
import { openUpdate } from './update'

/** How each field of the proof came: read on it, read and corrected, or typed by the adviser. */
export const RESIDENCE_MARKS = ['read', 'corrected', 'typed'] as const

export type ResidenceProofInput = {
  documentId?: unknown
  /** « Origine de la pièce »: `meeting`, `email`, `post`, `client_upload`. */
  source?: unknown
  /** « Date de réception », `YYYY-MM-DD`, a Paris day not after today. */
  receivedOn?: unknown
  /** The fields as the adviser checked them: `type`, `country`, `name`, `date`. */
  fields?: unknown
  /**
   * How each came (`RESIDENCE_MARKS`), as `read` and the field give it: `read` when the field is
   * what was read, `corrected` when it differs, `typed` when nothing was read; a mark that says
   * otherwise is refused. A field without one takes the one they give.
   */
  marks?: unknown
  /** What the reading proposed, kept beside a corrected field (« Lu sur la pièce : … »). */
  read?: unknown
}

/** Joined with or without its reminder, or (no proof given) the reminder alone. */
export type ResidenceJoined = Reminded & { joined: boolean }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const NAME_MAX = 200

/** The fields as given, each checked: a known type, a real country, a name, a real past day. */
function checked(
  input: ResidenceProofInput,
  today: string,
): Outcome<{
  fields: Record<(typeof RESIDENCE_FIELDS)[number], string>
  marks: Record<string, string>
  read: Record<string, string | null>
}> {
  const f = isObject(input.fields) ? input.fields : {}
  const refused: Record<string, string> = {}
  const text = (k: string) => (typeof f[k] === 'string' ? (f[k] as string).trim() : '')
  const type = text('type')
  const country = text('country').toUpperCase()
  const name = text('name')
  const date = text('date')
  if (!(RESIDENCE_PROOF_TYPES as readonly string[]).includes(type)) {
    refused.type = type ? 'unknown' : 'required'
  }
  if (!country || !countryOf(country)) refused.country = country ? 'unknown_country' : 'required'
  if (!name) refused.name = 'required'
  else if (name.length > NAME_MAX) refused.name = 'too_long'
  if (!date) refused.date = 'required'
  else if (!isDay(date)) refused.date = 'invalid'
  else if (date > today) refused.date = 'in_future'
  const read: Record<string, string | null> = {}
  if (input.read != null && !isObject(input.read)) refused.read = 'invalid'
  for (const k of RESIDENCE_FIELDS) {
    const r = isObject(input.read) ? input.read[k] : null
    if (r == null) read[k] = null
    else if (typeof r === 'string' && r.length <= NAME_MAX) read[k] = r
    else refused.read = 'invalid'
  }
  const fields = { type, country, name, date }
  // What compliance reads of each field's origin (BO-41) agrees with the values themselves.
  const marks: Record<string, string> = {}
  if (input.marks != null && !isObject(input.marks)) refused.marks = 'invalid'
  for (const k of RESIDENCE_FIELDS) {
    const m = isObject(input.marks) ? input.marks[k] : undefined
    const was = read[k]
    const is = was == null ? 'typed' : was === fields[k] ? 'read' : 'corrected'
    if (m != null && !(RESIDENCE_MARKS as readonly unknown[]).includes(m)) refused.marks = 'invalid'
    else if (m != null && m !== is) refused.marks ??= 'inconsistent'
    marks[k] = is
  }
  if (Object.keys(refused).length > 0) return invalid(refused)
  return ok({ fields, marks, read })
}

/**
 * `POST /v1/partner/holders/{id}/file/residence-proof` (D2 v184 `PAR-26-aide` 19 a to 19 d, the
 * foot of « Aider le client » on a declared tax residence): the proof of the new residence the
 * adviser dropped and checked joins the holder's file, marked « Saisi par le conseiller », and
 * the holder is reminded to sign her new self-certification, in one transaction. The reminder
 * keeps PAR-26's 48 hours: sooner, the proof joins alone (19 d, « Joindre le justificatif »),
 * `sent: false` and when the next may go. Only she certifies: nothing of her declaration or of
 * her tax block is written, and the proof answers none of the update's requests (the proof of
 * address stays hers, with the address she enters). A country read other than the one declared
 * does not block (19 b): the line keeps both, for compliance.
 *
 * Without a proof (`documentId` absent or null), the same button reminds her alone (19 c, its
 * drop zone being optional). Joined, or reminded without one, the residence drawer is spent in
 * the same transaction: its draft, and the proofs it or the adviser dropped and left unsent.
 */
export async function joinResidenceProof(
  db: Database,
  w: Parameters<typeof record>[1],
  holderId: string,
  input: ResidenceProofInput,
  config: InvitationConfig,
): Promise<Outcome<ResidenceJoined>> {
  if (w.rights.audience !== 'partner') return notFound()
  const [current] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!current) return notFound()
  const decision = await authorize(db, w.rights, 'file.fill', {
    kind: 'investor_file',
    id: current.id,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (input.documentId == null) return remindWithoutProof(db, w, holderId, current.id, config)
  const today = parisDay(w.now)
  const id = typeof input.documentId === 'string' ? input.documentId.toLowerCase() : ''
  if (!UUID.test(id)) return invalid({ documentId: id ? 'unknown_document' : 'required' })
  if (!(DOCUMENT_SOURCES as readonly unknown[]).includes(input.source)) {
    return invalid({ source: input.source == null ? 'required' : 'unknown' })
  }
  const received = typeof input.receivedOn === 'string' ? input.receivedOn : ''
  if (!received) return invalid({ receivedOn: 'required' })
  if (!isDay(received)) return invalid({ receivedOn: 'invalid' })
  if (received > today) return invalid({ receivedOn: 'in_future' })
  const given = checked(input, today)
  if (!given.ok) return given
  return atomically<ResidenceJoined>(db, async (tx) => {
    const opened = await declaredFile(tx, current.id)
    if (!opened.ok) return opened
    const { file, change } = opened.value
    // The adviser's own unsent proof, dropped on this file and not withdrawn.
    const [doc] = await tx
      .select({ id: t.document.id })
      .from(t.document)
      .where(
        and(
          eq(t.document.id, id),
          eq(t.document.investorFileId, file.id),
          eq(t.document.holderId, holderId),
          eq(t.document.category, RESIDENCE_CATEGORY),
          eq(t.document.visibility, 'staff_only'),
          isNull(t.document.publishedAt),
          isNull(t.document.deletedAt),
          eq(t.document.uploadedBy, w.rights.userId),
        ),
      )
      .for('update')
    if (!doc) return invalid({ documentId: 'unknown_document' })
    // Nothing read is kept (`residence-reading.ts`); what was read is the adviser's to give, but
    // only of a proof they had read: never read, every field is theirs (« Saisi par vous »).
    const readSome = Object.values(given.value.read).some((r) => r != null)
    if (readSome && !(await readBy(tx, file.id, doc.id, w.rights.userId))) {
      return invalid({ read: 'unread' })
    }
    await tx
      .update(t.document)
      .set({ visibility: 'holder', publishedAt: w.now })
      .where(eq(t.document.id, doc.id))
    const reminded = await remindInTx(tx, w, holderId, file.id, config)
    if (!reminded.ok) return reminded
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: 'file.residence_proof_joined',
      after: {
        documentId: doc.id,
        ...given.value,
        source: input.source,
        receivedOn: received,
        declared: change.residenceCountry,
        matches: given.value.fields.country === change.residenceCountry,
        reminded: reminded.value.sent,
      },
      staffOnly: true,
    })
    // The drawer's draft is spent, and the proofs it or the adviser dropped and left unsent.
    await spendAidDrafts(tx, w, file.id, ['residence'], [RESIDENCE_CATEGORY])
    return ok({ ...reminded.value, joined: true })
  })
}

/** Whether `userId` had the engine read the piece `documentId` of the file (its counted line). */
async function readBy(tx: Tx, fileId: string, documentId: string, userId: string) {
  const [line] = await tx
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        eq(t.timelineEvent.action, DOCUMENT_READ),
        eq(t.timelineEvent.actorUserId, userId),
        sql`${t.timelineEvent.after} ->> 'pieceDocumentId' = ${documentId}`,
      ),
    )
    .limit(1)
  return Boolean(line)
}

/** The current file, locked, waiting on its holder, with a new country declared in its update. */
async function declaredFile(tx: Tx, fileId: string) {
  const [file] = await tx
    .select()
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
    .for('update')
  if (!file) return notFound()
  if (file.isCurrent !== 'yes' || !(WAITING as readonly string[]).includes(file.status)) {
    return wrongStatus(file.status)
  }
  // A new country declared in this update: the drawer of a tax residence (PAR-26-suite 4).
  const change = (await openUpdate(tx, file))?.change
  if (change?.kind !== 'country') return wrongStatus('no_residence_change')
  return ok({ file, change })
}

/** « Rappeler à … de signer » with no proof: the reminder, and the drawer spent once it went. */
function remindWithoutProof(
  db: Database,
  w: Parameters<typeof record>[1],
  holderId: string,
  fileId: string,
  config: InvitationConfig,
): Promise<Outcome<ResidenceJoined>> {
  return atomically<ResidenceJoined>(db, async (tx) => {
    const opened = await declaredFile(tx, fileId)
    if (!opened.ok) return opened
    const reminded = await remindInTx(tx, w, holderId, fileId, config)
    if (!reminded.ok) return reminded
    // Held by the 48 hours, nothing went: the drawer stays as it is.
    if (reminded.value.sent) {
      await spendAidDrafts(tx, w, fileId, ['residence'], [RESIDENCE_CATEGORY])
    }
    return ok({ ...reminded.value, joined: false })
  })
}
