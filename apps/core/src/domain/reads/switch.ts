import { and, desc, eq, inArray } from 'drizzle-orm'
import type { Executor } from '../auth/signIn'
import * as t from '../db/schema'

/**
 * Her switch « Montrer mes souscriptions faites seule » in the lines a firm reads (#253, D2 v133:
 * PAR-21 « Activité », the dashboard's « Activité récente »): each time she showed her direct
 * orders to her firm, or stopped.
 */
export const SWITCH_ACTIONS: readonly string[] = [
  'holder.direct_orders_shown',
  'holder.direct_orders_hidden',
]

/** A line of the switch turned off by a change of firm, not by her. */
export const firmChanged = (after: Record<string, unknown> | null) => after?.firmChanged === true

/**
 * When she joined the firm she has now, by accepting its invitation (`introduction.accepted`) or
 * by following her last holding to it (BO-85, `holder.firm_changed`), or null: a firm reads her
 * switch from then on, not what she did before it advised her.
 */
export async function joinedFirmAt(db: Executor, holderId: string): Promise<Date | null> {
  const [row] = await db
    .select({ at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.holderId, holderId),
        inArray(t.timelineEvent.action, ['introduction.accepted', 'holder.firm_changed']),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  return row?.at ?? null
}

/** Whether a firm reads a line of her switch. */
export const firmReadsSwitchLine = (
  line: { occurredAt: Date; after: Record<string, unknown> | null },
  joined: Date | null,
) =>
  // Strictly after: the switch turned off as she joined is written at the same instant, marked
  // or not (a line written before the marker).
  !firmChanged(line.after) && (!joined || line.occurredAt.getTime() > joined.getTime())
