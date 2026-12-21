import { and, asc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { forbidden, notFound, type Outcome, ok } from '../outcome'
import { headOf } from './service'

/** « Rémunération perçue sur ce client » (D2 PAR-21 · États, state 4), for the year. */
export type HolderRemuneration = {
  year: number
  /** Minor units: the entry fees of the firm's advised orders whose units were issued this year. */
  entryFees: number
  /** Minor units: the retrocession lines of this client in the firm's statements of the year. */
  retrocessions: number
  /** Of which, minor units, on statements not yet paid. */
  pending: number
  /** The quarters (1 to 4) of the year's statements that carry a line of this client. */
  quarters: number[]
  /** An advised order of the firm for this client, with a fee, whose units are not yet issued. */
  feeToCome: boolean
  /**
   * The first day the firm was entitled to any of this client's units, when it falls in the year
   * (D2 v203, PAR-21 4 b and 4 c): by the issue of an advised subscription's units, or by the
   * client's coming to the firm with units (a change of adviser, a transfer); null otherwise.
   */
  since: { on: string; by: 'subscription' | 'arrival' } | null
}

/**
 * An order on its way to its units, past the adviser's preparation (« la souscription en
 * cours »): from the client's signature to the funds received.
 */
const ON_ITS_WAY = [
  'awaiting_signature',
  'under_review',
  'info_requested',
  'approved',
  'funded',
] as const

/**
 * D2 PAR-21 · États, state 4: what the firm received on one client in the year, for its head only
 * (« Un conseiller ne la voit pas »), as PAR-52 reads the firm's whole: the entry fees of its
 * advised orders issued this year, and the retrocessions of its issued statements, with what is
 * not paid yet. It feeds the yearly statement of costs the firm gives its client. 403 for an
 * adviser who is not the head; 404 for a client the session does not read or another firm's.
 */
export async function getHolderRemuneration(
  db: Database,
  rights: Rights,
  holderId: string,
  now = new Date(),
): Promise<Outcome<HolderRemuneration>> {
  const read = await authorize(db, rights, 'holder.read', { kind: 'holder', id: holderId })
  if (!read.allowed) return notFound()
  const [holder] = await db
    .select({ firmId: t.holder.adviserFirmId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!holder?.firmId) return notFound()
  const head = headOf(rights, holder.firmId)
  if (!head.ok) return head.status === 403 ? forbidden() : notFound()
  const firmId = head.value
  const today = parisDay(now)
  const year = Number(today.slice(0, 4))
  const lines = await db
    .select({
      statementId: t.retroStatement.id,
      periodStart: t.retroStatement.periodStart,
      paid: sql<boolean>`${t.retroStatement.status} = 'paid'`,
      amount: t.retroLine.amount,
    })
    .from(t.retroLine)
    .innerJoin(t.retroStatement, eq(t.retroStatement.id, t.retroLine.statementId))
    .where(
      and(
        eq(t.retroLine.holderId, holderId),
        eq(t.retroLine.adviserFirmId, firmId),
        eq(t.retroStatement.adviserFirmId, firmId),
        gte(t.retroStatement.periodStart, `${year}-01-01`),
        lte(t.retroStatement.periodStart, `${year}-12-31`),
      ),
    )
  const fees = await db
    .select({ amount: t.subscription.amount, feeBp: t.subscription.entryFeeBp })
    .from(t.subscription)
    .innerJoin(
      t.operation,
      and(eq(t.operation.subscriptionId, t.subscription.id), eq(t.operation.type, 'subscription')),
    )
    .where(
      and(
        eq(t.subscription.holderId, holderId),
        eq(t.subscription.adviserFirmId, firmId),
        eq(t.subscription.channel, 'advised'),
        gte(t.operation.valueDate, `${year}-01-01`),
        lte(t.operation.valueDate, today),
      ),
    )
  const [coming] = await db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .leftJoin(
      t.operation,
      and(eq(t.operation.subscriptionId, t.subscription.id), eq(t.operation.type, 'subscription')),
    )
    .where(
      and(
        eq(t.subscription.holderId, holderId),
        eq(t.subscription.adviserFirmId, firmId),
        eq(t.subscription.channel, 'advised'),
        sql`coalesce(${t.subscription.entryFeeBp}, 0) > 0`,
        inArray(t.subscription.status, [...ON_ITS_WAY]),
        isNull(t.operation.id),
      ),
    )
    .limit(1)
  const [first] = await db
    .select({
      on: t.distributionAttribution.startsOn,
      reason: t.distributionAttribution.reason,
    })
    .from(t.distributionAttribution)
    .where(
      and(
        eq(t.distributionAttribution.holderId, holderId),
        eq(t.distributionAttribution.adviserFirmId, firmId),
      ),
    )
    .orderBy(asc(t.distributionAttribution.startsOn))
    .limit(1)
  return ok({
    year,
    entryFees: fees.reduce(
      (s, f) => s + Math.round(((f.amount ?? 0) * (f.feeBp ?? 0)) / 10_000),
      0,
    ),
    retrocessions: lines.reduce((s, l) => s + l.amount, 0),
    pending: lines.filter((l) => !l.paid).reduce((s, l) => s + l.amount, 0),
    quarters: [
      ...new Set(lines.map((l) => Math.floor((Number(l.periodStart.slice(5, 7)) - 1) / 3) + 1)),
    ].sort(),
    feeToCome: Boolean(coming),
    since:
      first && first.on >= `${year}-01-01` && first.on <= today
        ? { on: first.on, by: first.reason === 'subscription' ? 'subscription' : 'arrival' }
        : null,
  })
}
