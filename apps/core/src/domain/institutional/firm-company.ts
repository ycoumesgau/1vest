import { and, eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'

/**
 * A firm's client company whose file its adviser prepared and sent to its representative (#1245,
 * #1247): from then on the representative confirms and signs it in « Dossier de la société »
 * (`company-review.ts`) alone. The doors an LP entity's team uses (INV-61's sends, INV-65's form,
 * INV-71's update, the file's submit) would let him send it unconfirmed and unsigned, so they
 * refuse the investor audience on it (409 `company_review`).
 */
export async function firmCompanySent(db: Database | Tx, holderId: string): Promise<boolean> {
  const [row] = await db
    .select({ sent: t.investorFile.sentToHolderAt })
    .from(t.holder)
    .innerJoin(
      t.investorFile,
      and(eq(t.investorFile.holderId, t.holder.id), eq(t.investorFile.isCurrent, 'yes')),
    )
    .where(eq(t.holder.id, holderId))
    .limit(1)
  if (!row?.sent) return false
  const [h] = await db
    .select({ type: t.holder.type, firm: t.holder.adviserFirmId, group: t.holder.clientGroupId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  return h?.type === 'legal_entity' && !!h.firm && !h.group
}

/** The refusal of those doors, for the investor audience only. */
export const COMPANY_REVIEW_GATE = 'company_review'
