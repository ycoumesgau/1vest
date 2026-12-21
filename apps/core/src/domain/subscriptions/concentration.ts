import { createHash } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { record, type Tx, type Writer } from '../write'

/**
 * INV-52, rule 7: « A warning when the amount exceeds 10% of the financial investments declared
 * in INV-43 (upper bound of the band). [...] The investor accepts the warning to go on; the
 * middle office sees it. » The acceptance is the holder's own act on one amount (D0,
 * ConcentrationGauge: « the box answers one amount »), a line of the order's history that every
 * party of the order reads (D3, BO-21 « Historique »: « Alerte de concentration affichée et
 * acceptée »). It covers the amount, the top of the band and the threshold it was given on: a
 * change of any of them asks for it again. No column: the latest acceptance is read from the
 * timeline, as a « vu » of BO-21 is. The holder's band is read only by whoever reads the file
 * (`file.read`): the others read whether the order raises the alert and whether it is accepted.
 */
export const CONCENTRATION_ACCEPTED = 'subscription.concentration_accepted'

/** The house parameter of the alert (BO-94), with its demo default (INV-52: 10 %). */
export const CONCENTRATION_PARAMETER = 'subscriptions.concentration_percent'
export const CONCENTRATION_DEFAULT = 10

type Executor = Tx | Database

/** A house parameter that is a number, or its default. */
export async function numberParameter(
  tx: Executor,
  key: string,
  fallback: number,
): Promise<number> {
  const [row] = await tx
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, key))
  return typeof row?.value === 'number' ? row.value : fallback
}

/**
 * The bounds of a band of INV-43, in cents: `300k_to_1m`, `under_50k`, `over_1m`. A code this
 * cannot read gives no bound, as the statement leaves out a band it cannot write.
 */
export function bandBounds(code: unknown): { low: number; high: number | null } | null {
  if (typeof code !== 'string') return null
  const cents = (n: string, unit?: string) =>
    Math.round(Number(n) * (unit === 'm' ? 1_000_000 : unit === 'k' ? 1_000 : 1) * 100)
  const range = /^(\d+(?:\.\d+)?)(k|m)?_(?:to_)?(\d+(?:\.\d+)?)(k|m)?$/.exec(code)
  if (range) {
    return {
      low: cents(range[1] as string, range[2]),
      high: cents(range[3] as string, range[4]),
    }
  }
  const under = /^(?:under|less_than|below)_(\d+(?:\.\d+)?)(k|m)?$/.exec(code)
  if (under) return { low: 0, high: cents(under[1] as string, under[2]) }
  const over = /^(?:over|more_than|above)_(\d+(?:\.\d+)?)(k|m)?$/.exec(code)
  if (over) return { low: cents(over[1] as string, over[2]), high: null }
  return null
}

type Order = Pick<
  typeof t.subscription.$inferSelect,
  'id' | 'amount' | 'holderId' | 'channel' | 'status' | 'signedAt'
>

/**
 * The alert of an order as it stands: the threshold, the band declared and its top (`base`, in
 * cents, null with no top or no band), when it was declared, whether the amount passes the
 * threshold, and when the holder accepted it for this amount, this top and this threshold.
 */
export type Concentration = {
  threshold: number
  band: string | null
  base: number | null
  declaredAt: string | null
  over: boolean
  accepted: { at: string; amount: number } | null
}

/** The holder's declared financial investments: the current block of the current file. */
async function declared(tx: Executor, holderId: string) {
  const [row] = await tx
    .select({ data: t.fileBlock.data, createdAt: t.fileBlock.createdAt })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, 'wealth_and_source_of_funds'),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  return row ?? null
}

/** The alert of a retail order, or null for an LP team's order or one with no holder. */
export async function concentrationOf(tx: Executor, sub: Order): Promise<Concentration | null> {
  if (sub.channel === 'institutional' || !sub.holderId) return null
  const threshold = await numberParameter(tx, CONCENTRATION_PARAMETER, CONCENTRATION_DEFAULT)
  const block = await declared(tx, sub.holderId)
  const band =
    typeof block?.data?.financialAssetsBand === 'string' ? block.data.financialAssetsBand : null
  const bounds = bandBounds(band)
  const base = bounds?.high ?? null
  const over = base !== null && sub.amount !== null && sub.amount * 100 > base * threshold
  const last = over ? await latestAcceptance(tx, sub.id) : null
  // Before the signature the acceptance covers the amount, the top and the threshold it was
  // given on; once signed, the amount signed, as line 10 reads it (a signed order is not
  // accepted again).
  const covers =
    last !== null &&
    last.amount === sub.amount &&
    (sub.signedAt !== null || last.basis === basisOf(base, threshold))
  return {
    threshold,
    band: bounds ? band : null,
    base,
    declaredAt: block && bounds ? block.createdAt.toISOString() : null,
    over,
    accepted: covers && sub.amount !== null ? { at: last.at, amount: sub.amount } : null,
  }
}

/** The holder's latest acceptance of the order's alert, and what it was given on. */
export async function latestAcceptance(tx: Executor, subscriptionId: string) {
  const [row] = await tx
    .select({ after: t.timelineEvent.after, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'subscription'),
        eq(t.timelineEvent.subjectId, subscriptionId),
        eq(t.timelineEvent.action, CONCENTRATION_ACCEPTED),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.seq))
    .limit(1)
  if (!row) return null
  return {
    at: row.at.toISOString(),
    amount: typeof row.after?.amount === 'number' ? row.after.amount : null,
    basis: typeof row.after?.basis === 'string' ? row.after.basis : null,
  }
}

/**
 * What an acceptance was given on beside its amount: the top of the band and the threshold, as
 * a hash. The history line every party of the order reads never names the holder's band.
 */
export const basisOf = (base: number | null, threshold: number) =>
  createHash('sha256').update(JSON.stringify({ base, threshold })).digest('hex').slice(0, 32)

/** Whether this session reads the holder's current file (`file.read`), where the band lives. */
export async function readsFile(db: Database, rights: Rights, holderId: string | null) {
  if (!holderId) return false
  const [file] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  return (
    file !== undefined &&
    (await authorize(db, rights, 'file.read', { kind: 'investor_file', id: file.id })).allowed
  )
}

/** The alert as this session reads it: the band, its top and its date with `file.read` only. */
export async function shownConcentration(db: Database, rights: Rights, sub: Order) {
  const alert = await concentrationOf(db, sub)
  if (!alert) return alert
  return (await readsFile(db, rights, sub.holderId))
    ? alert
    : { ...alert, band: null, base: null, declaredAt: null }
}

/** Whether the order may be signed online: no alert, or the alert accepted (INV-52, rule 7). */
export async function concentrationAnswered(tx: Executor, sub: Order): Promise<boolean> {
  const alert = await concentrationOf(tx, sub)
  return !alert?.over || alert.accepted !== null
}

/** The statuses where the holder accepts, as they accept the declarations (INV-53). */
const ACCEPTING: readonly string[] = ['awaiting_investor', 'awaiting_signature', 'draft']

/**
 * `POST subscriptions/{id}/concentration { amount, threshold?, base? }`: the holder accepts the
 * alert for the amount they read, and the threshold and top they were shown when the screen
 * sends them. Their own session only, never on behalf (7.4, rule 5), as the declarations;
 * refused when the amount is no longer the order's, when the alert changed under the screen, or
 * when the order raises no alert.
 */
export async function acceptConcentration(
  db: Database,
  w: Writer,
  id: string,
  amount: number | null | undefined,
  shown: { threshold?: number; base?: number } = {},
): Promise<Outcome<Concentration>> {
  const decision = await authorize(db, w.rights, 'subscription.sign', { kind: 'subscription', id })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience !== 'investor' || w.onBehalfOfHolderId) return forbidden()
  if (typeof amount !== 'number' || !Number.isInteger(amount))
    return invalid({ amount: 'required' })
  return atomically(db, async (tx) => {
    const [sub] = await tx
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.id, id))
      .for('update')
    if (!sub) return notFound()
    if (!ACCEPTING.includes(sub.status)) return wrongStatus(sub.status)
    if (sub.amount !== amount) return invalid({ amount: 'changed' })
    const alert = await concentrationOf(tx, sub)
    if (!alert?.over) return invalid({ concentration: 'not_over' })
    if (
      (shown.threshold !== undefined && shown.threshold !== alert.threshold) ||
      (shown.base !== undefined && shown.base !== alert.base)
    ) {
      return invalid({ concentration: 'changed' })
    }
    // Accepted already for this amount, this band and this threshold: nothing to write again.
    if (alert.accepted) return ok(alert)
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: id,
      holderId: sub.holderId,
      action: CONCENTRATION_ACCEPTED,
      after: { amount, basis: basisOf(alert.base, alert.threshold) },
    })
    return ok({ ...alert, accepted: { at: w.now.toISOString(), amount } })
  })
}
