import { type SQL, sql } from 'drizzle-orm'
import * as t from '../db/schema'

/**
 * The units of a position a firm reads (#253, foundations open point 24 a and b, accepted on 30
 * November 2026): without those bought by a direct order of a holder who does not show her
 * direct orders to it. A redemption she asked takes her direct units first (one her adviser
 * prepared, the firm's only: #562), so what stays hidden is the running sum of her direct
 * purchases less the redemptions she asked, never below zero at any date: the
 * last partial sum less the lowest one (zero included), in the ledger's order. `reads/positions.ts`
 * walks the same ledger line by line. Also how a fund event's entitlement is split by origin
 * (open point 24 b): the units her direct orders bought and still hold.
 */
export const directUnits = (
  holderId: SQL | typeof t.position.holderId,
  classId: SQL | typeof t.position.shareClassId,
) =>
  sql`COALESCE((SELECT sum(x.delta) - LEAST(0, min(x.walk)) FROM (
        SELECT d.delta, sum(d.delta) OVER (ORDER BY d.value_date, d.created_at, d.id) AS walk
        FROM (SELECT o.id, o.value_date, o.created_at,
                CASE WHEN o.type = 'redemption' THEN -o.units_scaled ELSE o.units_scaled END AS delta
              FROM app.operation o LEFT JOIN app.subscription s ON s.id = o.subscription_id
                LEFT JOIN app.redemption_request r ON r.operation_id = o.id
              WHERE o.holder_id = ${holderId} AND o.share_class_id = ${classId}
                AND ((o.type = 'subscription' AND s.channel = 'direct')
                  OR (o.type = 'redemption' AND r.adviser_firm_id IS NULL))) d
      ) x), 0)`

const shownOf = (holderId: SQL | typeof t.position.holderId) =>
  sql`(SELECT h.direct_orders_shown FROM app.holder h WHERE h.id = ${holderId})`

const hiddenUnits = (
  holderId: SQL | typeof t.position.holderId,
  classId: SQL | typeof t.position.shareClassId,
) => sql`CASE WHEN ${shownOf(holderId)} THEN 0 ELSE ${directUnits(holderId, classId)} END`

/**
 * Of a position's units a firm reads, those her direct orders bought, while she shows them (D2
 * v133 « dont … souscrits en direct »; open point 24 b, units keep their origin): 0 otherwise.
 */
export const firmDirectUnits = sql<number>`(CASE WHEN ${shownOf(t.position.holderId)}
  THEN LEAST(${directUnits(t.position.holderId, t.position.shareClassId)}, ${t.position.unitsScaled})
  ELSE 0 END)::bigint`.mapWith(Number)

/** A position's units as a firm reads them. */
export const firmUnits = sql<number>`GREATEST(${t.position.unitsScaled} - ${hiddenUnits(
  t.position.holderId,
  t.position.shareClassId,
)}, 0)::bigint`.mapWith(Number)

/** The same, for a position row aliased `p` in raw SQL. */
export const firmUnitsOfP = sql`GREATEST(p.units_scaled - ${hiddenUnits(sql`p.holder_id`, sql`p.share_class_id`)}, 0)`
