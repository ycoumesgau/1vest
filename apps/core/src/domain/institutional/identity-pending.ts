import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'
import { accountsOf, answersOf, missingOf } from './entity-identity-rules'
import { TEAM_OPEN } from './entity-update'

/** INV-61's line of a section sent (`entity-file.ts`), read here without importing it. */
export const SECTION_SENT = 'entity_file.section_sent'
/** `saveBlock`'s line (`files/blocks.ts`). */
const BLOCK_SAVED = 'file.block_saved'

/**
 * Where INV-62's answers stand for the entity's file: an answer still owed (« Encore 1 réponse »),
 * or answers saved since the identity section was last sent, which the next send carries
 * (« la revue de la section reprend alors », v248). Either holds the section open and the file a
 * draft: neither a send nor a decision submits it before (#721 point 28.11). Only while the team
 * may still answer (`OPEN_TO_HOLDER`): a file submitted, approved or closed owes nothing more, and
 * keeps INV-61's own refusals.
 */
export async function identityPending(
  db: Database | Tx,
  file: { id: string; holderId: string; status: string },
): Promise<{ owed: boolean; unsent: boolean }> {
  const none = { owed: false, unsent: false }
  if (!TEAM_OPEN.includes(file.status)) return none
  // INV-62's answers are an LP entity's file's (INV-61): a holder with an institutional order.
  const [order] = await db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(
      and(eq(t.subscription.holderId, file.holderId), eq(t.subscription.channel, 'institutional')),
    )
    .limit(1)
  if (!order) return none
  const [block] = await db
    .select({
      data: t.fileBlock.data,
      source: t.fileBlock.source,
      version: t.fileBlock.version,
      at: t.fileBlock.createdAt,
    })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, file.id),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  const data = block?.data as Record<string, unknown> | undefined
  const answers = answersOf(data)
  const owed = missingOf(answers, accountsOf(data)).length > 0
  if (!block || Object.keys(answers).length === 0) {
    return { owed, unsent: false }
  }
  const [sent] = await db
    .select({ seq: t.timelineEvent.seq, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.holderId, file.holderId),
        eq(t.timelineEvent.action, SECTION_SENT),
        sql`${t.timelineEvent.after}->>'section' = 'identity'`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if (!sent) return { owed, unsent: true }
  // The order the writes committed in, under the register's lock: the timeline's sequence, not
  // the clocks of two requests. A block written without its line (the seed's) reads its time.
  const [saved] = await db
    .select({ seq: t.timelineEvent.seq })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectId, file.id),
        eq(t.timelineEvent.action, BLOCK_SAVED),
        sql`${t.timelineEvent.after}->>'kind' = 'identity'`,
        sql`(${t.timelineEvent.after}->>'version')::int = ${block.version}`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  const later = saved ? saved.seq > sent.seq : block.at.getTime() > sent.at.getTime()
  return { owed, unsent: later }
}
