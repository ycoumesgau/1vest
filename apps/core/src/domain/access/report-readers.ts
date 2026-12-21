import { type AnyColumn, and, eq, inArray, type SQL, sql } from 'drizzle-orm'
import type { Executor } from '../auth/signIn'
import * as t from '../db/schema'
import { firmUnitsOfP } from './firm-units'

/**
 * Whether a holder reads a fund's report (foundations 10), the one rule of the read
 * (`authorize`) and of the count of its readers (BO-70 « Qui verra ce document »): units of the
 * fund, or a commitment to it; a subscription in progress does not make a holder. A report on
 * one share class (#868, D3 v160 « Une part restreint le document à ses porteurs ») is read only
 * for units of that class, or a commitment whose subscription is on that class: a commitment with
 * no subscription names no class. A firm counts the units it reads (#253): not those of direct
 * orders she does not show it.
 */
export function readsFundReport(
  holderId: SQL | AnyColumn,
  fundId: string,
  shareClassId: string | null,
  firm: boolean,
): SQL {
  const units = firm ? firmUnitsOfP : sql`p.units_scaled`
  const position = shareClassId
    ? sql`EXISTS (SELECT 1 FROM app.position p
          WHERE p.holder_id = ${holderId} AND p.share_class_id = ${shareClassId} AND ${units} > 0)`
    : sql`EXISTS (SELECT 1 FROM app.position p JOIN app.share_class c ON c.id = p.share_class_id
          WHERE p.holder_id = ${holderId} AND c.fund_id = ${fundId} AND ${units} > 0)`
  const commitment = shareClassId
    ? sql`EXISTS (SELECT 1 FROM app.commitment m JOIN app.subscription s ON s.id = m.subscription_id
          WHERE m.holder_id = ${holderId} AND m.fund_id = ${fundId}
            AND s.share_class_id = ${shareClassId})`
    : sql`EXISTS (SELECT 1 FROM app.commitment m
          WHERE m.holder_id = ${holderId} AND m.fund_id = ${fundId})`
  return sql`(${position} OR ${commitment})`
}

/**
 * Whether a document of a fund is one of these holders' to read by the rule above: any but a
 * report on a class, or one at least one of them reads. For a list made for given holders (a
 * meeting pack, a holder's look-through), where the session's own rights reach wider (#868).
 */
export async function holdersRead(
  db: Executor,
  holderIds: readonly string[],
  documentId: string,
  firm: boolean,
): Promise<boolean> {
  const [doc] = await db
    .select({
      fundId: t.document.fundId,
      shareClassId: t.document.shareClassId,
      visibility: t.document.visibility,
    })
    .from(t.document)
    .where(eq(t.document.id, documentId))
  if (!doc) return false
  if (doc.visibility !== 'fund_holders' || !doc.shareClassId || !doc.fundId) return true
  if (holderIds.length === 0) return false
  const [held] = await db
    .select({ n: sql<number>`1` })
    .from(t.holder)
    .where(
      and(
        inArray(t.holder.id, [...holderIds]),
        readsFundReport(t.holder.id, doc.fundId, doc.shareClassId, firm),
      ),
    )
    .limit(1)
  return Boolean(held)
}
