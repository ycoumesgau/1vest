import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { SECTION_SENT } from '../institutional/identity-pending'
import type { Tx } from '../write'

/** The file statuses in which BO-42 decides whatever the client sent. */
const REVIEWED = ['in_review'] as const

/**
 * Whether compliance may decide BO-42's part of an entity's file (#1228): the file in review, or, still
 * a draft, the INV-61 section that part belongs to already sent for one of its
 * institutional orders being prepared (« Détention et contrôle » for the graph, « Personnes » for
 * the powers). INV-65 sends tax only on a decided graph and validated powers, and the file
 * reaches review only once tax is sent: without this, a new entity's file never would.
 */
export async function decidableFor(
  db: Database | Tx,
  file: { holderId: string; status: string },
  section: 'ownership' | 'people',
): Promise<boolean> {
  if ((REVIEWED as readonly string[]).includes(file.status)) return true
  // Returned for an item (« Retourné », D3 v210 14) or approved, it stays read only.
  if (file.status !== 'draft') return false
  const [sent] = await db
    .select({ seq: t.timelineEvent.seq })
    .from(t.timelineEvent)
    .innerJoin(t.subscription, eq(t.subscription.id, t.timelineEvent.subjectId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'subscription'),
        eq(t.timelineEvent.action, SECTION_SENT),
        sql`${t.timelineEvent.after}->>'section' = ${section}`,
        eq(t.subscription.holderId, file.holderId),
        eq(t.subscription.channel, 'institutional'),
        // The order's states in which a section may still go (`SENDING`, `entity-file.ts`).
        inArray(t.subscription.status, ['vehicle_selected', 'kyb_in_progress']),
      ),
    )
    .limit(1)
  return Boolean(sent)
}

/** A section's latest send: when, and the member who sent it. */
export type SectionSent = { at: string; by: string | null }

/**
 * A draft's sections already sent, for BO-42's banner (D3 v236 `BO-42-brouillon-sections-etats`,
 * #1238): « Détention et contrôle » and « Personnes », each with its latest send; null out of
 * draft, where no such banner stands.
 */
export async function sectionsSentOf(
  db: Database | Tx,
  file: { holderId: string; status: string },
): Promise<{ ownership: SectionSent | null; people: SectionSent | null } | null> {
  if (file.status !== 'draft') return null
  const rows = await db
    .select({
      after: t.timelineEvent.after,
      at: t.timelineEvent.occurredAt,
      by: t.appUser.displayName,
    })
    .from(t.timelineEvent)
    .innerJoin(t.subscription, eq(t.subscription.id, t.timelineEvent.subjectId))
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'subscription'),
        eq(t.timelineEvent.action, SECTION_SENT),
        sql`${t.timelineEvent.after}->>'section' in ('ownership', 'people')`,
        eq(t.subscription.holderId, file.holderId),
        eq(t.subscription.channel, 'institutional'),
        inArray(t.subscription.status, ['vehicle_selected', 'kyb_in_progress']),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  const latest = (section: string): SectionSent | null => {
    const row = rows.find((r) => (r.after as Record<string, unknown> | null)?.section === section)
    return row ? { at: row.at.toISOString(), by: row.by ?? null } : null
  }
  return { ownership: latest('ownership'), people: latest('people') }
}
