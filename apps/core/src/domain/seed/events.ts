import { createHash } from 'node:crypto'
import type {
  commitment,
  document,
  eventEntitlement,
  fundEvent,
  nav,
  operation,
  payment,
  position,
  shareClass,
  subscription,
  timelineEvent,
} from '../db/schema'
import { type Paper, paperKey, paperTitle } from '../documents/assembly-papers'
import { perUnitCents, shareCents } from '../events/service'
import { toMicro, unitsFor } from '../payments/centralisation'
import { dedicatedIbanOf } from '../payments/expected'
import { shareClassId } from './funds'
import { seedId } from './ids'

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert']

const at = (day: string, hour = 9) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00.000Z`)
const MIDDLE_OFFICE = seedId('user', 'staff-middle-office')

/** A day `days` after (or before) another, as `YYYY-MM-DD`. */
export const dayPlus = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

/** Its days are counted from the day the seed runs, a reset's (foundations 14 [D]). */
export type Seeded = {
  key: string
  fund: string
  /** One class, or none for every class of the fund (a call is always on the whole fund). */
  shareClass?: string
  kind: 'capital_call' | 'distribution' | 'assembly'
  announced: number
  due: number
  perUnit?: string
  commitmentShareBp?: number
  confirmed?: number
  /** Paid (a call whose transfers are all matched) or held (an assembly), on this day. */
  closed?: number
  cancelled?: { on: number; reason: string }
  /**
   * An assembly's papers, generic documents of its fund for its holders (INV-29): its
   * convocation, from the day it is announced, and its minutes, once held.
   */
  papers?: { convocation?: boolean; minutes?: boolean }
  /** « Assemblée annuelle » or « extraordinaire », as D1 names it (v269 `AssembleesVotes`). */
  assemblyType?: 'annual' | 'extraordinary'
}

/**
 * The row of one of the seed's papers (`assembly-papers.ts`): a generic document of its fund,
 * for its holders, rendered at its first read; holding no bytes, as the statements.
 */
export function paperRow(id: string, fundId: string, paper: Paper, category: string, on: string) {
  const storageKey = paperKey(paper)
  return {
    id,
    class: 'generic' as const,
    category,
    title: paperTitle(paper),
    fundId,
    language: 'fr',
    visibility: 'fund_holders' as const,
    storageKey,
    mimeType: 'application/pdf',
    sizeBytes: 0,
    sha256: createHash('sha256').update(storageKey).digest('hex'),
    source: 'generated',
    publishedAt: at(on),
    createdAt: at(on),
  } satisfies Insert<typeof document>
}

/**
 * The events of the seed, so that the calendars are never empty (BO-82; foundations, section
 * 14). Each is invented on a published fund and marked « Exemple de démonstration »; each fits its
 * fund and its state, as D3 draws them (BO-82-echeances, frames.md 49): distributions on funds in
 * pre-liquidation, at the amount per unit their report of 30/06/2026 plans (CIP 10: 50 €, OI
 * 2019: 25 €; CI 2018's still to confirm), and QP 2020's hoped-for first one, cancelled; calls by
 * tranches and assemblies on the simulated institutional funds, the only ones with commitments.
 * Their days are D3's, counted from its canvas's day (12/11/2026) and moved to the day of the
 * reset (foundations 14 [D]): CIP 10's falls 22 days after it, Scale-up IV's call is late by 7.
 * D3's distribution paid (CI 2019, 24/09) is not seeded paid: its transfers would write a
 * distribution no report of that fund publishes into its holders' portfolios (AGENTS rule
 * 9); it stays to come, announced. VDL VIII's events are Groupe Montclar's (`institutional.ts`,
 * D1's days): its paid calls are on simulated commitments, whose amount already called includes
 * them, and issue units at its simulated NAV in force; its distribution received is paid on
 * those units.
 */
export const SEEDED_EVENTS: readonly Seeded[] = [
  {
    key: 'cip10-distribution',
    fund: 'cap-innovation-patrimoine-n-10',
    shareClass: 'A',
    kind: 'distribution',
    announced: -23,
    due: 22,
    perUnit: '50',
    confirmed: -2,
  },
  {
    key: 'ci2018-distribution',
    fund: 'cap-innovation-2018',
    shareClass: 'A',
    kind: 'distribution',
    // « Montant à confirmer »: announced without its amount.
    announced: -10,
    due: 33,
  },
  {
    key: 'ci2019-distribution',
    fund: 'cap-innovation-2019',
    shareClass: 'A',
    kind: 'distribution',
    announced: -11,
    due: 80,
    perUnit: '25',
  },
  {
    key: 'qp2020-distribution',
    fund: 'qorval-patrimoine-2020',
    shareClass: 'A',
    kind: 'distribution',
    announced: -47,
    due: -13,
    cancelled: { on: -17, reason: 'Distribution reportée par la société de gestion.' },
  },
  {
    key: 'growth4-call',
    fund: 'onevest-scale-up-fund-iv',
    kind: 'capital_call',
    announced: -37,
    // Past by seven days: its transfer is late (D3, « 1 paiement en retard »).
    due: -7,
    commitmentShareBp: 1_000,
    confirmed: -23,
  },
  {
    key: 'growth4-assembly',
    fund: 'onevest-scale-up-fund-iv',
    kind: 'assembly',
    // Past by two days, still to mark as held (D3, « À marquer comme tenue »), its convocation
    // joined when announced (D3 v153 `BO-82-assemblee`).
    announced: -31,
    due: -2,
    papers: { convocation: true },
    assemblyType: 'annual',
  },
  {
    key: 'planetary-assembly',
    fund: 'onevest-climate-transition-fund',
    kind: 'assembly',
    announced: -51,
    due: -21,
    closed: -21,
    papers: { convocation: true, minutes: true },
    assemblyType: 'annual',
  },
]

/**
 * The units of a holder in a class its direct orders bought and still hold, as
 * `access/firm-units.ts` computes them in SQL: the running sum of its direct subscriptions less
 * its redemptions, which take them first, never below zero.
 */
function directUnitsOf(
  holderId: string,
  classId: string,
  operations: readonly Insert<typeof operation>[],
  direct: ReadonlySet<string>,
) {
  let walk = 0
  let low = 0
  const lines = operations
    .filter(
      (o) =>
        o.holderId === holderId &&
        o.shareClassId === classId &&
        ((o.type === 'subscription' && direct.has(o.subscriptionId as string)) ||
          o.type === 'redemption'),
    )
    .sort(
      (a, b) =>
        String(a.valueDate).localeCompare(String(b.valueDate)) ||
        String(a.id).localeCompare(String(b.id)),
    )
  for (const o of lines) {
    walk += o.type === 'redemption' ? -(o.unitsScaled as number) : (o.unitsScaled as number)
    low = Math.min(low, walk)
  }
  return walk - low
}

/**
 * The events, and for a confirmed one its entitlements and payments, computed as `confirmEvent`
 * computes them from the seed's positions and commitments.
 */
export function eventRows(input: {
  /** The day the seed runs (Paris), from which the events' days are counted. */
  today: string
  shareClasses: Insert<typeof shareClass>[]
  positions: Insert<typeof position>[]
  commitments: Insert<typeof commitment>[]
  operations: Insert<typeof operation>[]
  subscriptions: Insert<typeof subscription>[]
  /** The NAVs a paid call issues its units at (the last one on or before its day). */
  navs?: Insert<typeof nav>[]
  /** Events of a workstream's own file (`institutional.ts`), beside these. */
  extra?: readonly Seeded[]
}) {
  const seeded = [...SEEDED_EVENTS, ...(input.extra ?? [])]
  const day = (offset: number) => dayPlus(input.today, offset)
  // A paid call issues units of the fund's first class at the NAV in force on its day, as
  // `writeOperation` does (foundations 4.4); none without a NAV.
  const firstClass = (fundId: string) =>
    input.shareClasses
      .filter((c) => c.fundId === fundId)
      .sort((a, b) => String(a.code).localeCompare(String(b.code)))[0]
  const navOn = (classId: string, on: string) =>
    (input.navs ?? [])
      .filter((n) => n.shareClassId === classId && String(n.date) <= on)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .at(-1)
  const callUnits: {
    holderId: string
    classId: string
    on: string
    units: number
    cost: number
  }[] = []
  for (const s of seeded) {
    if (s.kind !== 'capital_call' || s.closed === undefined || !s.commitmentShareBp) continue
    const fundId = seedId('fund', s.fund)
    const cls = firstClass(fundId)
    if (!cls) throw new Error(`seed: ${s.fund} has no share class`)
    const on = day(s.closed)
    const price = navOn(cls.id as string, on)
    for (const c of input.commitments) {
      if (c.fundId !== fundId) continue
      const cents = shareCents(c.committedAmount, s.commitmentShareBp)
      callUnits.push({
        holderId: c.holderId,
        classId: cls.id as string,
        on,
        units: price
          ? unitsFor(cents, cls.unitDecimals ?? 3, toMicro(String(price.value))).unitsScaled
          : 0,
        cost: cents,
      })
    }
  }
  /** The units a commitment's paid calls had issued in a class by a day. */
  const calledUnits = (classId: string, on: string) => {
    const held = new Map<string, number>()
    for (const u of callUnits) {
      if (u.classId !== classId || u.on > on) continue
      held.set(u.holderId, (held.get(u.holderId) ?? 0) + u.units)
    }
    return [...held].map(([holderId, unitsScaled]) => ({
      holderId,
      shareClassId: classId,
      unitsScaled,
    }))
  }
  const directOrders = new Set(
    input.subscriptions.filter((o) => o.channel === 'direct').map((o) => o.id as string),
  )
  const events: Insert<typeof fundEvent>[] = []
  const entitlements: Insert<typeof eventEntitlement>[] = []
  const payments: Insert<typeof payment>[] = []
  const operations: Insert<typeof operation>[] = []
  const timeline: Insert<typeof timelineEvent>[] = []
  const documents: Insert<typeof document>[] = []
  const decimals = new Map(input.shareClasses.map((c) => [c.id as string, c.unitDecimals ?? 3]))
  for (const s of seeded) {
    const id = seedId('fund_event', s.key)
    const fundId = seedId('fund', s.fund)
    const classId = s.shareClass ? shareClassId(s.fund, s.shareClass) : null
    const amount = s.perUnit
      ? { amountBasis: 'per_unit', perUnit: s.perUnit, commitmentShareBp: null }
      : s.commitmentShareBp
        ? { amountBasis: 'commitment_share', perUnit: null, commitmentShareBp: s.commitmentShareBp }
        : { amountBasis: null, perUnit: null, commitmentShareBp: null }
    const closedOn = s.closed === undefined ? null : day(s.closed)
    const status = s.cancelled
      ? 'cancelled'
      : closedOn
        ? s.kind === 'assembly'
          ? 'held'
          : 'paid'
        : s.confirmed !== undefined
          ? 'confirmed'
          : 'announced'
    const confirmedOn = s.confirmed === undefined ? null : day(s.confirmed)
    const cancelledOn = s.cancelled ? day(s.cancelled.on) : null
    const paper = (kind: 'convocation' | 'minutes', on: string) => {
      const docId = seedId('document', `${s.key}:${kind}`)
      documents.push(
        paperRow(
          docId,
          fundId,
          { kind, fund: s.fund, day: day(s.due) },
          kind === 'convocation' ? 'assembly_notice' : 'assembly_minutes',
          on,
        ),
      )
      return docId
    }
    const noticeDocumentId =
      s.kind === 'assembly' && s.papers?.convocation ? paper('convocation', day(s.announced)) : null
    const minutesDocumentId =
      s.kind === 'assembly' && s.papers?.minutes && closedOn ? paper('minutes', closedOn) : null
    events.push({
      id,
      fundId,
      shareClassId: classId,
      kind: s.kind,
      status,
      announcedOn: day(s.announced),
      dueDate: day(s.due),
      ...amount,
      noticeDocumentId,
      minutesDocumentId,
      assemblyType: s.kind === 'assembly' ? (s.assemblyType ?? null) : null,
      example: true,
      createdBy: MIDDLE_OFFICE,
      confirmedAt: confirmedOn ? at(confirmedOn, 10) : null,
      closedAt: closedOn ? at(closedOn, 11) : null,
      cancelledAt: cancelledOn ? at(cancelledOn, 10) : null,
      cancelledBy: s.cancelled ? MIDDLE_OFFICE : null,
      cancelReason: s.cancelled?.reason ?? null,
      createdAt: at(day(s.announced)),
      updatedAt: at(cancelledOn ?? closedOn ?? confirmedOn ?? day(s.announced), 11),
    })
    if (!confirmedOn) continue
    const lines: Omit<Insert<typeof eventEntitlement>, 'id' | 'fundEventId'>[] = []
    if (s.perUnit) {
      // The units held: the positions, and on a fund with commitments those its paid calls issued
      // by the distribution's day.
      const held = [...input.positions, ...(classId ? calledUnits(classId, confirmedOn) : [])]
      for (const p of held) {
        if (p.shareClassId !== classId || (p.unitsScaled ?? 0) <= 0) continue
        const units = p.unitsScaled as number
        const direct = Math.min(
          units,
          directUnitsOf(p.holderId, p.shareClassId, input.operations, directOrders),
        )
        for (const [origin, part] of [
          ['advised', units - direct],
          ['direct', direct],
        ] as const) {
          if (part <= 0) continue
          const cents = perUnitCents(part, decimals.get(p.shareClassId) as number, s.perUnit)
          if (cents > 0)
            lines.push({
              holderId: p.holderId,
              shareClassId: p.shareClassId,
              origin,
              unitsScaled: part,
              amount: cents,
            })
        }
      }
    } else {
      for (const c of input.commitments) {
        if (c.fundId !== fundId) continue
        const cents = shareCents(c.committedAmount, s.commitmentShareBp as number)
        if ((c.calledAmount ?? 0) + cents > c.committedAmount)
          throw new Error(`seed: ${s.key} passes the commitment of ${c.holderId}`)
        if (closedOn && cents > (c.calledAmount ?? 0))
          throw new Error(`seed: ${s.key} is paid beyond what ${c.holderId} has called`)
        lines.push({
          holderId: c.holderId,
          commitmentId: c.id,
          commitmentAmount: c.committedAmount,
          amount: cents,
        })
      }
    }
    if (lines.length === 0) throw new Error(`seed: ${s.key} has no holder`)
    const short = id.slice(0, 8).toUpperCase()
    lines.forEach((line, i) => {
      const lineKey = `${s.key}:${line.holderId}:${line.origin ?? line.commitmentId}`
      const entitlementId = seedId('event_entitlement', lineKey)
      entitlements.push({
        id: entitlementId,
        fundEventId: id,
        ...line,
        createdAt: at(confirmedOn, 10),
      })
      const paymentId = seedId('payment', lineKey)
      // A call paid: its transfer received and matched, its operation on the fund's first class
      // (as `writeOperation` writes it for a commitment no order of the fund subscribed).
      const paidOn = closedOn && s.kind === 'capital_call' ? closedOn : null
      if (paidOn) {
        const first = firstClass(fundId)
        if (!first) throw new Error(`seed: ${s.fund} has no share class`)
        const price = navOn(first.id as string, paidOn)
        const operationId = seedId('operation', lineKey)
        operations.push({
          id: operationId,
          holderId: line.holderId,
          shareClassId: first.id as string,
          type: 'capital_call',
          unitsScaled: price
            ? unitsFor(line.amount, first.unitDecimals ?? 3, toMicro(String(price.value)))
                .unitsScaled
            : 0,
          amount: line.amount,
          navValue: price ? String(price.value) : null,
          valueDate: paidOn,
          createdAt: at(paidOn, 11),
        })
        ;(entitlements.at(-1) as Insert<typeof eventEntitlement>).operationId = operationId
      }
      // A distribution received: sent, and written to the ledger on its day.
      const sentOn = closedOn && s.kind === 'distribution' ? closedOn : null
      if (sentOn) {
        const operationId = seedId('operation', lineKey)
        operations.push({
          id: operationId,
          holderId: line.holderId,
          shareClassId: line.shareClassId as string,
          type: 'distribution',
          unitsScaled: 0,
          amount: line.amount,
          valueDate: sentOn,
          createdAt: at(sentOn, 11),
        })
        ;(entitlements.at(-1) as Insert<typeof eventEntitlement>).operationId = operationId
        // « Le …, par Sarah B. »: who sent it, as `send` records it (BO-80).
        timeline.push({
          id: seedId('timeline_event', `${lineKey}:sent`),
          subjectType: 'payment',
          subjectId: paymentId,
          holderId: line.holderId,
          actorUserId: MIDDLE_OFFICE,
          source: 'in_app',
          action: 'payment.sent',
          before: { status: 'expected' },
          after: { status: 'sent', amount: line.amount },
          occurredAt: at(sentOn, 10),
        })
      }
      payments.push({
        id: paymentId,
        entitlementId,
        direction: s.kind === 'capital_call' ? 'incoming' : 'outgoing',
        expectedAmount: line.amount,
        method: 'transfer',
        dedicatedIban: s.kind === 'capital_call' ? dedicatedIbanOf(paymentId) : null,
        reference: `DEMO-${s.kind === 'capital_call' ? 'APPEL' : 'DISTRIB'}-${short}-${i + 1}`,
        status: paidOn ? 'matched' : sentOn ? 'sent' : 'expected',
        ...(paidOn
          ? {
              receivedAmount: line.amount,
              receivedAt: at(paidOn, 9),
              matchedAt: at(paidOn, 11),
              matchedBy: MIDDLE_OFFICE,
            }
          : {}),
        ...(sentOn ? { sentAt: at(sentOn, 10) } : {}),
        createdAt: at(confirmedOn, 10),
        updatedAt: at(paidOn ?? sentOn ?? confirmedOn, 11),
      })
    })
  }
  // The positions the paid calls opened: the units they issued and what was paid for them.
  const opened = new Map<string, Insert<typeof position>>()
  for (const u of callUnits) {
    const key = `${u.holderId}:${u.classId}`
    const row = opened.get(key) ?? {
      id: seedId('position', key),
      holderId: u.holderId,
      shareClassId: u.classId,
      unitsScaled: 0,
      cost: 0,
    }
    row.unitsScaled = (row.unitsScaled ?? 0) + u.units
    row.cost = (row.cost ?? 0) + u.cost
    opened.set(key, row)
  }
  return {
    documents,
    events,
    entitlements,
    payments,
    operations,
    timeline,
    positions: [...opened.values()].filter((p) => (p.unitsScaled ?? 0) > 0),
  }
}
