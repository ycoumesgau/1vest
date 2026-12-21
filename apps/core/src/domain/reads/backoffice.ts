import { and, desc, eq, inArray, lt, or, type SQL } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible, visibleHolder } from '../demo/visitors'
import { forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { isDay, toMicro, unitsFor } from '../payments/centralisation'
import { firstClosedGate } from '../subscriptions/service'
import type { Tx } from '../write'
import { decode, encode, holderNames, limitOf, type Page, type PageInput } from '.'

/**
 * Reads of the back office's runs (lot 1, #138): the preview of a centralisation and the runs
 * already launched (BO-81), and the last restore of the demonstration (BO-94). Each is read by
 * whoever may run it, as `centralise` and `resetDemo` check it: someone else is refused as the
 * run would refuse them.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

async function mayRun(db: Database, rights: Rights, action: 'centralisation.run' | 'demo.reset') {
  const decision = await authorize(db, rights, action, { kind: 'house' })
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

/**
 * BO-81 « Aperçu »: what `centralise` would do now for this class at this cut-off date, without
 * writing. The orders are those the run takes, funded, each with its amount, the units at the
 * NAV of that date with the class's decimals and the remainder, as the run computes them
 * (`unitsFor`). An order whose ELTIF withdrawal period still runs waits, with its end; one a
 * hard gate holds is held, with the gate. A missing NAV blocks the run: no unit is computed.
 */
export async function previewCentralisation(
  db: Database,
  rights: Rights,
  input: { shareClassId: string; cutOffDate: string; now?: Date },
) {
  const refused = await mayRun(db, rights, 'centralisation.run')
  if (refused) return refused
  // The query is checked once the right is: a session refused learns nothing of it.
  if (!UUID.test(input.shareClassId)) return invalid({ shareClassId: 'uuid' })
  if (!isDay(input.cutOffDate)) return invalid({ cutOffDate: 'invalid' })
  const now = input.now ?? new Date()
  const [cls] = await db
    .select({
      id: t.shareClass.id,
      code: t.shareClass.code,
      isin: t.shareClass.isin,
      unitDecimals: t.shareClass.unitDecimals,
      currency: t.shareClass.currency,
      fundId: t.fund.id,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
    })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(eq(t.shareClass.id, input.shareClassId))
  if (!cls) return invalid({ shareClassId: 'unknown' })
  const [nav] = await db
    .select({ id: t.nav.id, date: t.nav.date, value: t.nav.value })
    .from(t.nav)
    .where(and(eq(t.nav.shareClassId, cls.id), eq(t.nav.date, input.cutOffDate)))
  const funded = await db
    .select()
    .from(t.subscription)
    .where(
      and(
        eq(t.subscription.shareClassId, cls.id),
        eq(t.subscription.status, 'funded'),
        // What the run would take (`centralise`): the display filter of the guided journeys.
        visible([t.subscription.visitorId]),
        visibleHolder(t.subscription.holderId),
      ),
    )
    .orderBy(t.subscription.createdAt, t.subscription.id)
  const names = await holderNames(
    db,
    funded.flatMap((s) => (s.holderId ? [s.holderId] : [])),
  )
  const navMicro = nav ? toMicro(nav.value) : null
  const lines = []
  for (const sub of funded) {
    const amount = sub.amount ?? 0
    const waiting = sub.withdrawalEndsAt !== null && sub.withdrawalEndsAt > now
    const gate = waiting ? null : await firstClosedGate(db as unknown as Tx, sub, 'units_issued')
    const state = waiting ? 'withdrawal_period' : gate ? 'held' : 'ready'
    const computed = navMicro !== null ? unitsFor(amount, cls.unitDecimals, navMicro) : null
    lines.push({
      subscriptionId: sub.id,
      reference: sub.reference,
      holderId: sub.holderId,
      holderName: sub.holderId ? (names.get(sub.holderId) ?? null) : null,
      amount,
      currency: sub.currency,
      state,
      gate,
      withdrawalEndsAt: sub.withdrawalEndsAt,
      unitsScaled: state === 'ready' && computed ? computed.unitsScaled : null,
      remainder: state === 'ready' && computed ? computed.remainder : null,
    })
  }
  const ready = lines.filter((l) => l.state === 'ready')
  return ok({
    shareClass: {
      id: cls.id,
      code: cls.code,
      isin: cls.isin,
      unitDecimals: cls.unitDecimals,
      currency: cls.currency,
    },
    fund: { id: cls.fundId, name: cls.fundName, shortName: cls.fundShortName },
    cutOffDate: input.cutOffDate,
    nav: nav ?? null,
    /** What blocks the run: a missing NAV; nothing ready is not a block, the run issues none. */
    blocking: nav ? [] : ['no_published_nav'],
    lines,
    totals: {
      count: ready.length,
      amount: ready.reduce((n, l) => n + l.amount, 0),
      currency: cls.currency,
      unitsScaled: navMicro ? ready.reduce((n, l) => n + (l.unitsScaled ?? 0), 0) : null,
      remainder: navMicro ? ready.reduce((n, l) => n + (l.remainder ?? 0), 0) : null,
    },
  })
}

/**
 * BO-81 « Lancements passés »: the runs, newest first, each with its date, its author, what was
 * chosen (fund, class, cut-off date, NAV) and its totals (orders, amount, units issued). A run is
 * not undone in the application.
 */
export async function listCentralisations(
  db: Database,
  rights: Rights,
  input: PageInput = {},
): Promise<
  Outcome<
    Page<{
      id: string
      runAt: Date
      runBy: { id: string; name: string | null }
      fund: { id: string; name: string; shortName: string | null }
      shareClass: { id: string; code: string; unitDecimals: number; currency: string }
      cutOffDate: string
      nav: { id: string; value: string }
      totals: { count: number; amount: number; currency: string; unitsScaled: number }
    }>
  >
> {
  const refused = await mayRun(db, rights, 'centralisation.run')
  if (refused) return refused
  const limit = limitOf(input)
  const after = decode(input.cursor)
  const where: SQL[] = []
  if (after) {
    where.push(
      or(
        lt(t.centralisation.createdAt, after.at),
        and(eq(t.centralisation.createdAt, after.at), lt(t.centralisation.id, after.id)),
      ) as SQL,
    )
  }
  const rows = await db
    .select({
      run: t.centralisation,
      runByName: t.appUser.displayName,
      navValue: t.nav.value,
      code: t.shareClass.code,
      unitDecimals: t.shareClass.unitDecimals,
      currency: t.shareClass.currency,
      fundId: t.fund.id,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
    })
    .from(t.centralisation)
    .innerJoin(t.nav, eq(t.nav.id, t.centralisation.navId))
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.centralisation.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .leftJoin(t.appUser, eq(t.appUser.id, t.centralisation.runBy))
    .where(where.length > 0 ? and(...where) : undefined)
    .orderBy(desc(t.centralisation.createdAt), desc(t.centralisation.id))
    .limit(limit + 1)
  const page = rows.slice(0, limit)
  // What the runs wrote: the subscription lines of their orders, read once for the page.
  const ids = page.flatMap((r) => r.run.subscriptionIds)
  const ops =
    ids.length === 0
      ? []
      : await db
          .select({
            subscriptionId: t.operation.subscriptionId,
            amount: t.operation.amount,
            unitsScaled: t.operation.unitsScaled,
          })
          .from(t.operation)
          .where(
            and(inArray(t.operation.subscriptionId, ids), eq(t.operation.type, 'subscription')),
          )
  const items = page.map((r) => {
    const own = ops.filter((o) => r.run.subscriptionIds.includes(o.subscriptionId as string))
    return {
      id: r.run.id,
      runAt: r.run.createdAt,
      runBy: { id: r.run.runBy, name: r.runByName },
      fund: { id: r.fundId, name: r.fundName, shortName: r.fundShortName },
      shareClass: {
        id: r.run.shareClassId,
        code: r.code,
        unitDecimals: r.unitDecimals,
        currency: r.currency,
      },
      cutOffDate: r.run.cutOffDate,
      nav: { id: r.run.navId, value: r.navValue },
      totals: {
        count: r.run.subscriptionIds.length,
        amount: own.reduce((n, o) => n + (o.amount ?? 0), 0),
        currency: r.currency,
        unitsScaled: own.reduce((n, o) => n + o.unitsScaled, 0),
      },
    }
  })
  const last = page.at(-1)
  return ok({
    items,
    next: rows.length > limit && last ? encode(last.run.createdAt, last.run.id) : null,
  })
}

/**
 * BO-94: the last restore of the demonstration, a reset or a checkpoint, with its date and its
 * author. A restore replaces the whole state, its own timeline line first (`resetDemo`), so the
 * line read is the last one; none after the deployment's first seed.
 */
export async function lastRestore(db: Database, rights: Rights) {
  const refused = await mayRun(db, rights, 'demo.reset')
  if (refused) return refused
  const [row] = await db
    .select({
      action: t.timelineEvent.action,
      after: t.timelineEvent.after,
      occurredAt: t.timelineEvent.occurredAt,
      actorUserId: t.timelineEvent.actorUserId,
      actorName: t.appUser.displayName,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'demo'),
        inArray(t.timelineEvent.action, ['demo.reset', 'demo.checkpoint']),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.seq))
    .limit(1)
  return ok({
    lastRestore: row
      ? {
          kind: row.action === 'demo.reset' ? ('reset' as const) : ('checkpoint' as const),
          checkpoint:
            row.action === 'demo.checkpoint'
              ? ((row.after as { checkpoint?: string } | null)?.checkpoint ?? null)
              : null,
          // The soft reset (owner, 15 December 2026): « de la démo »; else « complète ».
          soft: (row.after as { soft?: boolean } | null)?.soft === true,
          at: row.occurredAt,
          by: row.actorUserId ? { id: row.actorUserId, name: row.actorName } : null,
        }
      : null,
  })
}
