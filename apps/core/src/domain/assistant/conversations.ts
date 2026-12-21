import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { invalid, notFound, type Outcome, ok } from '../outcome'
import { record, type Tx, type Writer, write, writer } from '../write'
import type { Channel } from './prompt'
import { purgeExpiredReports, reportedMessages } from './reports'
import { retentionEnd } from './retention'
import { answering, conversationMessages, conversationRow } from './turns'

/**
 * Claire's conversations (INV-90 « Vos conversations », PAR-70, BO-95): one thread per
 * conversation, the chat and the video session alike (the owner, 1 December 2026, #395), each the
 * user's own. The user reads them and deletes one; nobody else reads them, the staff included.
 */

/** The timeline row of a conversation opened: staff only, with no words. */
export const CONVERSATION_STARTED = 'assistant.conversation_started'
export const CONVERSATION_DELETED = 'assistant.conversation_deleted'

/** The timeline row of a conversation the daily purge deleted: staff only, no words. */
export const CONVERSATION_PURGED = 'assistant.conversation_purged'

/** What a conversation may say of where it was opened (a screen, a client, a file). */
const MAX_CONTEXT = 1000

/**
 * Opens a conversation for the writer's user, in the transaction given (the chat's route, and the
 * video session's opening, #395). `channel` is where it was opened; its messages carry their own.
 */
export async function startConversation(
  tx: Tx,
  w: Writer,
  input: {
    channel: Channel
    context?: Record<string, unknown> | null
    /** Named before it is written: the video session puts it in its room's metadata first. */
    id?: string
  },
): Promise<typeof t.aiConversation.$inferSelect> {
  const [row] = await tx
    .insert(t.aiConversation)
    .values({
      ...(input.id ? { id: input.id } : {}),
      userId: w.rights.userId,
      channel: input.channel,
      context: input.context ?? {},
      createdAt: w.now,
      expiresAt: retentionEnd(w.rights.audience, w.now),
    })
    .returning()
  const conversation = row as typeof t.aiConversation.$inferSelect
  await record(tx, w, {
    subjectType: 'ai_conversation',
    subjectId: conversation.id,
    action: CONVERSATION_STARTED,
    after: { channel: input.channel },
    staffOnly: true,
  })
  return conversation
}

/** The context a screen gives, kept small and flat: strings, numbers and booleans only. */
export function checkedContext(value: unknown): Record<string, unknown> | 'invalid' {
  if (value === undefined || value === null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) return 'invalid'
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(k)) return 'invalid'
    if (typeof v === 'string' ? v.length > 200 : !['number', 'boolean'].includes(typeof v)) {
      return 'invalid'
    }
    out[k] = v
  }
  return JSON.stringify(out).length > MAX_CONTEXT ? 'invalid' : out
}

/** `POST …/assistant/conversations`: a new conversation of the session's user. */
export async function openConversation(
  db: Database,
  rights: Rights,
  input: { context?: unknown; channel?: unknown },
  now: Date = new Date(),
) {
  const context = checkedContext(input.context)
  if (context === 'invalid') return invalid({ context: 'flat_object' })
  const channel = input.channel ?? 'chat'
  if (channel !== 'chat' && channel !== 'video') return invalid({ channel: 'unknown' })
  const conversation = await write(db, (tx) =>
    startConversation(tx, writer(rights, { now }), { channel, context }),
  )
  return ok(shownConversation(conversation, null))
}

const shownConversation = (
  c: typeof t.aiConversation.$inferSelect,
  last: { at: Date; text: string | null } | null,
) => ({
  id: c.id,
  channel: c.channel,
  context: c.context,
  title: c.title ?? last?.text?.slice(0, 80) ?? null,
  createdAt: c.createdAt,
  lastAt: last?.at ?? c.createdAt,
})

/** `GET …/assistant/conversations`: the user's conversations, the latest first. */
export async function listConversations(db: Database, rights: Rights, now: Date = new Date()) {
  const rows = await db
    .select()
    .from(t.aiConversation)
    .where(
      and(
        eq(t.aiConversation.userId, rights.userId),
        sql`(${t.aiConversation.expiresAt} IS NULL OR ${t.aiConversation.expiresAt} > ${now})`,
      ),
    )
    .orderBy(desc(t.aiConversation.createdAt))
    .limit(50)
  const ids = rows.map((r) => r.id)
  const firsts =
    ids.length === 0
      ? []
      : await db
          .select({
            conversationId: t.aiMessage.conversationId,
            parts: t.aiMessage.parts,
            role: t.aiMessage.role,
            createdAt: t.aiMessage.createdAt,
          })
          .from(t.aiMessage)
          .where(inArray(t.aiMessage.conversationId, ids))
          .orderBy(t.aiMessage.createdAt)
  const info = new Map<string, { at: Date; text: string | null }>()
  for (const m of firsts) {
    const e = info.get(m.conversationId)
    const text =
      m.role === 'user'
        ? ((m.parts as { type: string; text?: string }[]).find((p) => p.type === 'text')?.text ??
          null)
        : null
    info.set(m.conversationId, { at: m.createdAt, text: e?.text ?? text })
  }
  // A conversation never asked anything is not listed.
  return ok(
    rows
      .filter((r) => info.has(r.id))
      .map((r) => shownConversation(r, info.get(r.id) ?? null))
      .sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime()),
  )
}

/** `GET …/assistant/conversations/{id}`: one conversation, its messages, and whether it answers. */
export async function readConversation(
  db: Database,
  rights: Rights,
  id: string,
  now: Date = new Date(),
): Promise<Outcome<unknown>> {
  const c = await conversationRow(db, rights, id, now)
  if (!c) return notFound()
  const messages = await conversationMessages(db, c.id)
  // « Réponse signalée » on the answers the person reported (#1106), kept across reloads.
  const reported = await reportedMessages(
    db,
    rights.userId,
    messages.filter((m) => m.role === 'assistant').map((m) => m.id),
  )
  return ok({
    ...shownConversation(c, null),
    // A turn is being answered (another tab, a reload mid-answer): its answer joins the messages
    // once kept, and a question meanwhile is refused (`turns.ts`). On the lock's own clock.
    answering: answering(c, new Date()),
    messages: messages.map((m) => ({
      id: m.id,
      role: m.role,
      parts: m.parts,
      channel: m.channel,
      createdAt: m.createdAt,
      ...(reported.has(m.id) ? { reported: true } : {}),
    })),
  })
}

/** `DELETE …/assistant/conversations/{id}`: the user deletes it, messages and all (INV-90). */
export async function deleteConversation(
  db: Database,
  rights: Rights,
  id: string,
  now: Date = new Date(),
): Promise<Outcome<{ deleted: true }>> {
  const c = await conversationRow(db, rights, id, now)
  if (!c) return notFound()
  await write(db, async (tx) => {
    await tx.delete(t.aiMessage).where(eq(t.aiMessage.conversationId, c.id))
    await tx
      .update(t.aiProposal)
      .set({ conversationId: null })
      .where(eq(t.aiProposal.conversationId, c.id))
    await tx.delete(t.aiConversation).where(eq(t.aiConversation.id, c.id))
    await record(tx, writer(rights, { now }), {
      subjectType: 'ai_conversation',
      subjectId: c.id,
      action: CONVERSATION_DELETED,
      staffOnly: true,
    })
  })
  return ok({ deleted: true })
}

/** For the video session (#395): the conversation's id when it is the writer's user's. */
export { ownConversation } from './turns'

/**
 * The daily run's purge (#454): the conversations past their retention, messages and all, as a
 * deletion by their user; a proposal they made keeps its decision without them.
 */
export async function purgeExpiredConversations(tx: Tx, w: Writer): Promise<number> {
  // A conversation opened before its end was written (#422 to #454) has none: it ends twelve
  // months after its last message, the longest period. The rows are locked, so that a turn
  // answering meanwhile waits and then finds its conversation gone (`endTurn`, `turns.ts`).
  const last = sql`coalesce((SELECT max(m.created_at) FROM app.ai_message m WHERE m.conversation_id = ${t.aiConversation.id}), ${t.aiConversation.createdAt})`
  const expired = await tx
    .select({ id: t.aiConversation.id })
    .from(t.aiConversation)
    .where(
      sql`${t.aiConversation.expiresAt} <= ${w.now} OR (${t.aiConversation.expiresAt} IS NULL AND ${last} <= ${w.now}::timestamptz - interval '12 months')`,
    )
    .for('update')
  const ids = expired.map((c) => c.id)
  // Reports of Claire's answers (#1106) outlive their conversation, not its retention.
  await purgeExpiredReports(tx, w)
  if (ids.length === 0) return 0
  await tx.delete(t.aiMessage).where(inArray(t.aiMessage.conversationId, ids))
  await tx
    .update(t.aiProposal)
    .set({ conversationId: null })
    .where(inArray(t.aiProposal.conversationId, ids))
  await tx.delete(t.aiConversation).where(inArray(t.aiConversation.id, ids))
  for (const id of ids) {
    await record(tx, w, {
      subjectType: 'ai_conversation',
      subjectId: id,
      action: CONVERSATION_PURGED,
      staffOnly: true,
    })
  }
  return ids.length
}
