import { and, desc, eq, inArray } from 'drizzle-orm'
import * as t from '../db/schema'
import type { Tx } from '../write'
import { type DeclarationGroup, GROUP_OF, HOLDER_ANSWERS, type Subscription } from './service'

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const answersOf = (side: Record<string, unknown> | null) =>
  (side?.answers ?? {}) as Record<string, unknown>

/**
 * The groups of declarations (INV-53) the adviser filled for the client and that are to confirm
 * now (D2 PAR-33 states 9 and 10): for an answer of the group, the newest filling that changed
 * it was the adviser's (a partner account, for the holder), the answer is set, and that filling
 * came after the client last accepted the group (an acceptance always writes its line). Until the
 * client accepts, the group stays to confirm, and may be sent again.
 */
export async function groupsToConfirm(tx: Tx, sub: Subscription): Promise<DeclarationGroup[]> {
  const lines = await tx
    .select({
      seq: t.timelineEvent.seq,
      action: t.timelineEvent.action,
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
      forHolder: t.timelineEvent.onBehalfOfHolderId,
      audience: t.appUser.audience,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'subscription'),
        eq(t.timelineEvent.subjectId, sub.id),
        inArray(t.timelineEvent.action, [
          'subscription.filled',
          'subscription.declarations_accepted',
        ]),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  const answers = sub.answers as Record<string, unknown>
  // The last time the client accepted each group.
  const settled = (group: DeclarationGroup) =>
    lines.find(
      (l) =>
        l.action === 'subscription.declarations_accepted' &&
        Array.isArray(l.after?.groups) &&
        (l.after.groups as unknown[]).includes(group),
    )?.seq ?? 0
  const out = new Set<DeclarationGroup>()
  for (const key of HOLDER_ANSWERS) {
    const group = GROUP_OF[key]
    if (answers[key] === undefined || answers[key] === null) continue
    const newest = lines.find(
      (l) =>
        l.action === 'subscription.filled' &&
        l.after !== null &&
        'answers' in l.after &&
        !same(answersOf(l.before)[key], answersOf(l.after)[key]),
    )
    if (newest?.forHolder && newest.audience === 'partner' && newest.seq > settled(group))
      out.add(group)
  }
  return [...out]
}
