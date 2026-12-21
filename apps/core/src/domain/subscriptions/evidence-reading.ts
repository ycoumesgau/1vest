import { createHash } from 'node:crypto'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Storage } from '../documents/storage'
import { EVIDENCE_KINDS, type EvidenceKind } from '../files/fields'
import { invalid, notFound, type Outcome, ok } from '../outcome'
import { record, type Tx, type Writer, write } from '../write'
import { ReadingUnavailable, type Scan, scanOf, spendReading } from './paper-reading'
import { mayFillForClient, SOURCES_OF_FUNDS } from './service'

/**
 * The automatic reading of the evidence of the origin of the funds the adviser drops on
 * « Remplir pour le client » (#239, D2 PAR-33-remplir), by the engine of the paper form (#243).
 * The reading proposes the origins and the details; the adviser checks them before saving, and
 * the line of the filling says which were kept as read (foundations 11.1, point 3).
 */
export const EVIDENCE_CATEGORY = 'source_of_funds'
/** The line of a reading's proposal, staff-only: what the filling compares with. */
export const EVIDENCE_PROPOSED = 'subscription.evidence_proposed'

export type SourceOfFunds = (typeof SOURCES_OF_FUNDS)[number]

/**
 * The kinds of evidence a reading names (« d'après l'attestation de vente »), a closed list the
 * portals say in both languages (`partner.evidence.kind.*`); never the file's name. Kept with the
 * blocks' fields, which an entity's evidence uses too.
 */
export { EVIDENCE_KINDS, type EvidenceKind } from '../files/fields'

export type EvidenceRead = {
  /** The kind of document read, among `EVIDENCE_KINDS`; null when the engine named none. */
  kind: EvidenceKind | null
  sourceOfFunds: SourceOfFunds[]
  sourceOfFundsDetail: string | null
}

export type EvidenceEngine = { evidence(scan: Scan): Promise<EvidenceRead> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The evidence of this order: of its holder, of its category, not deleted. */
async function evidenceOf(db: Database | Tx, sub: typeof t.subscription.$inferSelect, id?: string) {
  if (!id || !sub.holderId || !UUID.test(id)) return null
  const [doc] = await db
    .select({ id: t.document.id })
    .from(t.document)
    .where(
      and(
        eq(t.document.id, id),
        eq(t.document.subscriptionId, sub.id),
        eq(t.document.holderId, sub.holderId),
        eq(t.document.category, EVIDENCE_CATEGORY),
        isNull(t.document.deletedAt),
      ),
    )
  return doc?.id ?? null
}

/** What the line of a proposal keeps: the answers' codes, and the detail as its digest. */
type Proposal = {
  documentId: string
  kind: EvidenceKind | null
  sourceOfFunds: SourceOfFunds[]
  detailDigest: string | null
}
const digest = (text: string | null) =>
  text ? createHash('sha256').update(text).digest('hex') : null

/** The answers a reading proposes, as the order holds them: known origins, once each. */
const proposed = (read: EvidenceRead): EvidenceRead => ({
  kind: (EVIDENCE_KINDS as readonly string[]).includes(read.kind ?? '') ? read.kind : null,
  sourceOfFunds: [...new Set(read.sourceOfFunds)].filter((s) =>
    (SOURCES_OF_FUNDS as readonly string[]).includes(s),
  ),
  sourceOfFundsDetail: read.sourceOfFundsDetail?.trim().slice(0, 2000) || null,
})

/**
 * `POST /v1/partner/subscriptions/{id}/evidence-reading` `{ documentId }`: what the engine read
 * on the evidence, proposed for the group « Origine des fonds », and how many answers it gives.
 */
export async function readEvidence(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: EvidenceEngine | null,
  id: string,
  input: { documentId?: string },
): Promise<Outcome<EvidenceRead & { documentId: string; read: number }>> {
  const refusal = await mayFillForClient(db, w, id)
  if (refusal) return refusal
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (!sub) return notFound()
  const documentId = await evidenceOf(db, sub, input.documentId)
  if (!documentId) return invalid({ documentId: 'required' })
  if (!engine) throw new ReadingUnavailable()
  const spent = await spendReading(db, w, sub, { evidence: documentId })
  if (spent) return spent
  const read = proposed(await engine.evidence(await scanOf(db, storage, documentId)))
  // The timeline keeps forever: the line holds what the filling compares with, never the text
  // read (the detail is kept as its digest). Kept by the adviser, the detail is an answer of the
  // order, and the filling's line holds it as every answer.
  await write(db, (tx) =>
    record(tx, w, {
      subjectType: 'subscription',
      subjectId: sub.id,
      holderId: sub.holderId,
      action: EVIDENCE_PROPOSED,
      after: {
        documentId,
        kind: read.kind,
        sourceOfFunds: read.sourceOfFunds,
        detailDigest: digest(read.sourceOfFundsDetail),
      },
      staffOnly: true,
    }),
  )
  const count = (read.sourceOfFunds.length > 0 ? 1 : 0) + (read.sourceOfFundsDetail ? 1 : 0)
  return ok({ documentId, ...read, read: count })
}

/**
 * What a filling of the origin of the funds kept of the latest reading of the evidence it gives
 * (#239): each answer `read` (as proposed) or `corrected`, and whether all were kept. Null when
 * the filling gives no evidence, or no reading of that evidence, still on the order, proposed
 * anything: a reading of another document is not what the adviser kept.
 */
export async function keptOfReading(
  tx: Tx,
  sub: typeof t.subscription.$inferSelect,
  answers: Record<string, unknown>,
  documentId: string | null,
) {
  if (!documentId) return null
  const [line] = await tx
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'subscription'),
        eq(t.timelineEvent.subjectId, sub.id),
        eq(t.timelineEvent.action, EVIDENCE_PROPOSED),
        sql`${t.timelineEvent.after}->>'documentId' = ${documentId}`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  const proposal = line?.after as Proposal | undefined
  if (!proposal || !(await evidenceOf(tx, sub, proposal.documentId))) return null
  const fields: Record<string, 'read' | 'corrected'> = {}
  if ('sourceOfFunds' in answers && proposal.sourceOfFunds.length > 0) {
    const same =
      Array.isArray(answers.sourceOfFunds) &&
      [...answers.sourceOfFunds].sort().join() === [...proposal.sourceOfFunds].sort().join()
    fields.sourceOfFunds = same ? 'read' : 'corrected'
  }
  if ('sourceOfFundsDetail' in answers && proposal.detailDigest) {
    const given =
      typeof answers.sourceOfFundsDetail === 'string' ? answers.sourceOfFundsDetail.trim() : null
    fields.sourceOfFundsDetail = digest(given) === proposal.detailDigest ? 'read' : 'corrected'
  }
  if (Object.keys(fields).length === 0) return null
  return {
    documentId: proposal.documentId,
    kind: proposal.kind,
    fields,
    accepted: Object.values(fields).every((f) => f === 'read'),
  }
}
