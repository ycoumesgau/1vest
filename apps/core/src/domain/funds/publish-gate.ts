import { and, desc, eq, isNull } from 'drizzle-orm'
import type { Executor } from '../auth/signIn'
import * as t from '../db/schema'

/** Why « Publier la part » cannot be done by this person now, or null when it can. */
export type PublishGate = 'isin_missing' | 'kid_missing' | 'same_person'

/**
 * The gates of « Publier la part » (BO-61): an ISIN, a filed KID, and a second look, not by who
 * created the draft (D3 v145, #584). The write refuses on them; the sheet reads them first, so
 * the button says why before the click (the owner's rule of 7 December, #897).
 */
export async function publishGate(
  db: Executor,
  cls: { id: string; isin: string | null },
  userId: string,
): Promise<PublishGate | null> {
  if (!cls.isin) return 'isin_missing'
  const [kid] = await db
    .select({ id: t.document.id })
    .from(t.document)
    .where(
      and(
        eq(t.document.shareClassId, cls.id),
        eq(t.document.class, 'generic'),
        eq(t.document.category, 'kid'),
        isNull(t.document.deletedAt),
      ),
    )
    .limit(1)
  if (!kid) return 'kid_missing'
  const [created] = await db
    .select({ actor: t.timelineEvent.actorUserId })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'share_class'),
        eq(t.timelineEvent.subjectId, cls.id),
        eq(t.timelineEvent.action, 'share_class.created'),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  return created?.actor === userId ? 'same_person' : null
}
