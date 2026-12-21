import { createHash } from 'node:crypto'
import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { invalid, notFound, type Outcome, ok } from '../outcome'
import { record, type Tx, type Writer, write, writer } from '../write'
import { conversationRow } from './turns'

/**
 * « Signaler cette réponse » (#1106, D1 suite v40), what Google Play asks of an app that answers
 * with AI: a person reports one of Claire's written answers, once. The report keeps the answer's
 * text, so deleting the conversation afterwards does not remove it; the team that runs the
 * platform reads it, and the person gets no answer by e-mail. The timeline says that an answer
 * was reported, to the staff, with no words.
 */

export const ANSWER_REPORTED = 'assistant.answer_reported'
/** The timeline row of a report the daily purge deleted: staff only, no words. */
export const REPORT_PURGED = 'assistant.report_purged'

export const REPORT_REASONS = ['offensive', 'wrong', 'other'] as const
export type ReportReason = (typeof REPORT_REASONS)[number]

/** « 1 000 caractères au plus » (D1 v40). */
export const MAX_DETAILS = 1000

const HASH = /^[0-9a-f]{64}$/

/** An answer's words: its text parts, its spacing set aside (the chat and `core` agree on it). */
export function answerText(parts: unknown): string {
  if (!Array.isArray(parts)) return ''
  return parts
    .filter(
      (p): p is { type: 'text'; text: string } =>
        !!p &&
        typeof p === 'object' &&
        (p as { type?: unknown }).type === 'text' &&
        typeof (p as { text?: unknown }).text === 'string',
    )
    .map((p) => p.text)
    .join('\n\n')
}

/**
 * What names an answer from the browser: the SHA-256 of its words, spacing collapsed. The chat
 * sends it rather than the words, so a long answer fits the portal's bound on a body, and the
 * streamed answer (whose id is the browser's) is found once `core` has kept it.
 */
export const answerHash = (text: string) =>
  createHash('sha256').update(text.replace(/\s+/g, ' ').trim()).digest('hex')

/** The person's own reports in a conversation, by message: the history's « Réponse signalée ». */
export async function reportedMessages(
  db: Database | Tx,
  userId: string,
  messageIds: string[],
): Promise<Set<string>> {
  if (messageIds.length === 0) return new Set()
  const rows = await db
    .select({ messageId: t.aiReport.messageId })
    .from(t.aiReport)
    .where(
      and(
        eq(t.aiReport.userId, userId),
        isNotNull(t.aiReport.messageId),
        inArray(t.aiReport.messageId, messageIds),
      ),
    )
  return new Set(rows.map((r) => r.messageId as string))
}

/**
 * `POST …/assistant/conversations/{id}/reports` `{ answerHash, reason, details? }`: the person
 * reports one of Claire's written answers in her own conversation. The same answer reported again
 * answers the report it has. An answer not (yet) kept is not found: the dialog says to try again.
 */
export async function reportAnswer(
  db: Database,
  rights: Rights,
  conversationId: string,
  input: { answerHash?: unknown; reason?: unknown; details?: unknown },
  now: Date = new Date(),
): Promise<Outcome<{ reported: true; created: boolean }>> {
  const { answerHash: hash, reason, details } = input
  if (typeof hash !== 'string' || !HASH.test(hash)) return invalid({ answerHash: 'sha256' })
  if (typeof reason !== 'string' || !(REPORT_REASONS as readonly string[]).includes(reason)) {
    return invalid({ reason: 'required' })
  }
  if (details !== undefined && details !== null && typeof details !== 'string') {
    return invalid({ details: 'text' })
  }
  const said = typeof details === 'string' ? details.trim() : ''
  if (said.length > MAX_DETAILS) return invalid({ details: 'too_long' })
  const c = await conversationRow(db, rights, conversationId, now)
  if (!c) return notFound()
  // Claire's written answers, the latest first: the one whose words the chat showed.
  const answers = await db
    .select({ id: t.aiMessage.id, parts: t.aiMessage.parts })
    .from(t.aiMessage)
    .where(
      and(
        eq(t.aiMessage.conversationId, c.id),
        eq(t.aiMessage.role, 'assistant'),
        eq(t.aiMessage.channel, 'chat'),
      ),
    )
    .orderBy(desc(t.aiMessage.createdAt), desc(t.aiMessage.id))
  const found = answers.find((m) => {
    const text = answerText(m.parts)
    return text.trim() !== '' && answerHash(text) === hash
  })
  if (!found) return notFound()
  const created = await write(db, async (tx) => {
    // Again in the transaction: the conversation may have been deleted meanwhile, and two
    // clicks (two tabs) make one report, never a failure.
    if (!(await conversationRow(tx, rights, c.id, now))) return null
    const [row] = await tx
      .insert(t.aiReport)
      .values({
        userId: rights.userId,
        conversationId: c.id,
        messageId: found.id,
        audience: rights.audience,
        answer: answerText(found.parts),
        reason,
        details: said || null,
        createdAt: now,
      })
      .onConflictDoNothing({ target: [t.aiReport.userId, t.aiReport.messageId] })
      .returning({ id: t.aiReport.id })
    if (!row) return false
    await record(tx, writer(rights, { now }), {
      subjectType: 'ai_report',
      subjectId: row.id,
      action: ANSWER_REPORTED,
      after: { reason },
      staffOnly: true,
    })
    return true
  })
  if (created === null) return notFound()
  return ok({ reported: true, created })
}

/**
 * The daily run's purge of reports past the retention of the conversations they came from
 * (`retention.ts`): a report lives while its conversation does, then twelve months from its making
 * (ninety days for the staff's) if that is later. Called with the conversations' purge.
 */
export async function purgeExpiredReports(tx: Tx, w: Writer): Promise<number> {
  const gone = await tx
    .delete(t.aiReport)
    .where(
      sql`${t.aiReport.conversationId} IS NULL AND ${t.aiReport.createdAt} <= ${w.now}::timestamptz - (CASE WHEN ${t.aiReport.audience} = 'backoffice' THEN interval '90 days' ELSE interval '12 months' END)`,
    )
    .returning({ id: t.aiReport.id })
  for (const r of gone) {
    await record(tx, w, {
      subjectType: 'ai_report',
      subjectId: r.id,
      action: REPORT_PURGED,
      staffOnly: true,
    })
  }
  return gone.length
}
