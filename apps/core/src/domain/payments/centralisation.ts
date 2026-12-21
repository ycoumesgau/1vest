import { and, eq, isNull, lte, or, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible, visibleHolder } from '../demo/visitors'
import type { Storage } from '../documents/storage'
import { atomically, forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { firstClosedGate, move } from '../subscriptions/service'
import { tellStaff } from '../work/staff-notices'
import { record, type Writer } from '../write'

export type CentralisationResult = {
  centralisationId: string | null
  issued: { subscriptionId: string; unitsScaled: number }[]
  /** Funded orders left out because a hard gate is closed (a reopened file, a hit, payments whose net is not what the order asks). */
  held: string[]
}

/**
 * Units issued at the published NAV of the cut-off date (6.1): for each funded order of the
 * class, units = amount ÷ NAV, rounded down to the class's unit decimals, written to the ledger
 * and the position, and the order moves to `units_issued`. The hard gates of `units_issued` are
 * checked again for each order: a file reopened or a possible match found after funding holds it.
 * Each order issued gets its « avis d'opéré » in the store (#919): the store is needed to run.
 * Should the run not commit, the notices already written are removed from the store.
 */
export async function centralise(
  db: Database,
  w: Writer,
  storage: Storage,
  input: { shareClassId: string; cutOffDate: string },
  /** A guided journey's start (J5): its client's order alone (`centraliseIn`). */
  only?: string,
): Promise<Outcome<CentralisationResult>> {
  const written: string[] = []
  const notices: Storage = {
    ...storage,
    // Recorded before the write: one that times out here may still have stored the object.
    async write(key, bytes, mimeType, replace) {
      written.push(key)
      await storage.write(key, bytes, mimeType, replace)
    },
  }
  // A notice written for a run that does not commit holds her data with no row: removed.
  const discard = () => Promise.allSettled(written.map((key) => storage.remove(key)))
  try {
    const outcome = await centraliseIn(db, w, notices, input, only)
    if (!outcome.ok) await discard()
    return outcome
  } catch (e) {
    await discard()
    throw e
  }
}

async function centraliseIn(
  db: Database,
  w: Writer,
  storage: Storage,
  input: { shareClassId: string; cutOffDate: string },
  /**
   * A guided journey's start (J5, `demo/prepare.ts`): its client's order alone, never the other
   * funded orders of the class, which wait for the middle office's own run.
   */
  only?: string,
): Promise<Outcome<CentralisationResult>> {
  const decision = await authorize(db, w.rights, 'centralisation.run', { kind: 'house' })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  // A day that does not exist (« 2026-02-30 ») is refused here, not by the database.
  if (!isDay(input.cutOffDate)) return invalid({ cutOffDate: 'invalid' })
  return atomically(db, async (tx) => {
    const [cls] = await tx
      .select()
      .from(t.shareClass)
      .where(eq(t.shareClass.id, input.shareClassId))
    if (!cls) return invalid({ shareClassId: 'unknown' })
    const [nav] = await tx
      .select()
      .from(t.nav)
      .where(and(eq(t.nav.shareClassId, cls.id), eq(t.nav.date, input.cutOffDate)))
      // A correction of BO-62 waits for this run, which then locks the value it used.
      .for('share')
    if (!nav) return invalid({ cutOffDate: 'no_published_nav' })
    // An ELTIF still within its withdrawal period waits: issuing its units would end the right
    // to withdraw that 6.1 keeps after the payment.
    const funded = await tx
      .select()
      .from(t.subscription)
      .where(
        and(
          eq(t.subscription.shareClassId, cls.id),
          eq(t.subscription.status, 'funded'),
          or(isNull(t.subscription.withdrawalEndsAt), lte(t.subscription.withdrawalEndsAt, w.now)),
          // A batch acts on what its screen lists (owner, 7 December 2026, point 6): the seed's
          // orders and the visitor's own, unless the switch shows everyone's.
          visible([t.subscription.visitorId]),
          visibleHolder(t.subscription.holderId),
          only ? eq(t.subscription.id, only) : undefined,
        ),
      )
      .for('update')
    const ready: typeof funded = []
    const held: string[] = []
    for (const sub of funded) {
      if (await firstClosedGate(tx, sub, 'units_issued')) held.push(sub.id)
      else ready.push(sub)
    }
    if (ready.length === 0) return ok({ centralisationId: null, issued: [], held })
    const navMicro = toMicro(nav.value)
    // Loaded here: the notice reads `events/service`, which reads this module (`unitsFor`).
    const { issueSubscriptionNotice } = await import('../subscriptions/notice')
    const issued: CentralisationResult['issued'] = []
    for (const sub of ready) {
      const amount = sub.amount as number
      const { unitsScaled, remainder } = unitsFor(amount, cls.unitDecimals, navMicro)
      await tx.insert(t.operation).values({
        holderId: sub.holderId as string,
        shareClassId: cls.id,
        type: 'subscription',
        unitsScaled,
        amount,
        currency: sub.currency,
        navValue: nav.value,
        valueDate: input.cutOffDate,
        subscriptionId: sub.id,
        createdAt: w.now,
      })
      await tx
        .insert(t.position)
        .values({
          holderId: sub.holderId as string,
          shareClassId: cls.id,
          unitsScaled,
          cost: amount,
        })
        .onConflictDoUpdate({
          target: [t.position.holderId, t.position.shareClassId],
          set: {
            unitsScaled: sql`${t.position.unitsScaled} + ${unitsScaled}`,
            cost: sql`${t.position.cost} + ${amount}`,
            updatedAt: w.now,
          },
        })
      // The firm of an advised order is entitled to the units it issued, from their day
      // (foundations 4.5, `distribution_attribution`; open point 24 b): one row per order.
      if (sub.channel === 'advised' && sub.adviserFirmId) {
        await tx
          .insert(t.distributionAttribution)
          .values({
            holderId: sub.holderId as string,
            shareClassId: cls.id,
            adviserFirmId: sub.adviserFirmId,
            subscriptionId: sub.id,
            unitsScaled,
            amount,
            startsOn: input.cutOffDate,
            reason: 'subscription',
            createdAt: w.now,
          })
          .onConflictDoNothing({
            target: t.distributionAttribution.subscriptionId,
            where: sql`${t.distributionAttribution.subscriptionId} IS NOT NULL`,
          })
      }
      await move(tx, w, sub, 'units_issued', { action: 'units_issued' })
      // Her « avis d'opéré », once the position counts the units (#919, D1 (suite) v11).
      if (sub.holderId) {
        await issueSubscriptionNotice(tx, w, storage, sub, {
          nav,
          cutOffDate: input.cutOffDate,
          unitsScaled,
          remainder,
        })
      }
      issued.push({ subscriptionId: sub.id, unitsScaled })
    }
    const [run] = await tx
      .insert(t.centralisation)
      .values({
        shareClassId: cls.id,
        cutOffDate: input.cutOffDate,
        navId: nav.id,
        runBy: w.rights.userId,
        subscriptionIds: ready.map((s) => s.id),
        createdAt: w.now,
      })
      .returning({ id: t.centralisation.id })
    await record(tx, w, {
      subjectType: 'centralisation',
      subjectId: run?.id as string,
      action: 'centralisation.run',
      after: { shareClassId: cls.id, cutOffDate: input.cutOffDate, count: ready.length },
      staffOnly: true,
    })
    // D3 v238 « Suivi des opérations »: « Centralisation du … exécutée », to the middle office.
    if (run)
      await tellStaff(tx, w, ['middle_office'], {
        code: 'STAFF_CENTRALISED',
        subjectType: 'centralisation',
        subjectId: run.id,
        target: '/operations/centralisation',
        params: { cutOffDate: input.cutOffDate },
      })
    return ok({ centralisationId: run?.id ?? null, issued, held })
  })
}

/**
 * The units an amount buys at a NAV (6.1), rounded down to the class's unit decimals, and the
 * remainder: what is left of the amount once the units are paid, in cents rounded half up.
 */
export function unitsFor(amount: number, unitDecimals: number, navMicro: bigint) {
  // amount (cents) × 10^decimals × 10^6 ÷ (NAV in micro-euros × 100)
  const scale = 10n ** BigInt(unitDecimals) * 1_000_000n
  const units = (BigInt(amount) * scale) / (navMicro * 100n)
  const left = BigInt(amount) * scale - units * navMicro * 100n
  return { unitsScaled: Number(units), remainder: Number((2n * left + scale) / (2n * scale)) }
}

/** A day of the calendar as YYYY-MM-DD: « 2026-02-30 » is refused, not sent to the database. */
export function isDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const at = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === s
}

/** A NAV as published ("123.456789") in micro-units, exactly. */
export function toMicro(value: string): bigint {
  const [whole = '0', fraction = ''] = value.split('.')
  return BigInt(whole) * 1_000_000n + BigInt(`${fraction}000000`.slice(0, 6))
}
