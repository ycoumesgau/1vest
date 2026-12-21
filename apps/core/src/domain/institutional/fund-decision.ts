import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { statusDecision } from '../files/category'
import type { Tx } from '../write'

/**
 * Compliance's decision on an entity's AIF status (BO-42 block 5, #790), as INV-62's block
 * « Nature de l'entité » reads it (#1298, D1 (suite) v68): confirmed or set aside, with the day and
 * the reason 1vest gave (3 b); reopened by a request 1vest made since on the fund's pieces (1 c).
 */

/** The fund's pieces a request about the fund type is made on (`files/requirements.ts`). */
export const FUND_PIECES = ['fund_rules', 'fund_and_manager_authorisation'] as const

/** `at` null: confirmed with no decision on the timeline (a seeded entity). */
export type FundDecision = {
  value: 'confirmed' | 'not_retained'
  at: Date | null
  reason: string | null
}

/** 1vest's latest refusal of one of the fund's pieces, with the message the team reads. */
export async function fundRequest(
  db: Database | Tx,
  holderId: string,
): Promise<{ message: string; at: Date } | null> {
  const [row] = await db
    .select({ message: t.requirement.rejectionReason, at: t.requirement.decidedAt })
    .from(t.requirement)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.requirement.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        inArray(t.requirement.kind, [...FUND_PIECES]),
        eq(t.requirement.status, 'rejected'),
        isNotNull(t.requirement.decidedAt),
      ),
    )
    .orderBy(desc(t.requirement.decidedAt))
    .limit(1)
  return row?.message && row.at ? { message: row.message, at: row.at } : null
}

/**
 * Whether compliance has decided on the entity's AIF status, and the type is closed to the team:
 * null when nothing was decided, or when 1vest has since refused a piece of the fund, which
 * reopens the choice (« La seule façon de rouvrir le choix : une demande de 1vest », 1 c).
 */
export async function fundDecided(
  db: Database | Tx,
  holderId: string,
): Promise<FundDecision | null> {
  const [org] = await db
    .select({ confirmed: t.organisation.regulatedStatus })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, holderId))
  const decided = await statusDecision(db, holderId)
  const decision: FundDecision | null = decided
    ? { value: decided.decision, at: new Date(decided.at), reason: decided.reason }
    : org?.confirmed === 'aif'
      ? { value: 'confirmed', at: null, reason: null }
      : null
  if (!decision) return null
  const asked = await fundRequest(db, holderId)
  return asked && (decision.at === null || asked.at > decision.at) ? null : decision
}
