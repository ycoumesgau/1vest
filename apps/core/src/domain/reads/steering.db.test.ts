import { randomUUID } from 'node:crypto'
import { and, eq, ne, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import { listFundEvents } from '../events/reads'
import { listStaffStatements } from '../remuneration/backoffice'
import { shareClassId } from '../seed/funds'
import { act, createDraft, fill } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { getFileReviews } from './file-reviews'
import { getSteering, invalidStuckDays, STUCK_PARAMETER, steeringSheet } from './steering'

/**
 * BO-12 « Pilotage » (D3 v162): the figures are the domain's, counted from the orders, their
 * timeline and their requests; the staff alone read them.
 */
let kit: Kit
/** The seed holds issued units only: two orders are taken through the machine, as S-A does. */
let waiting: string
beforeAll(async () => {
  kit = await openKit()
  await kit.advisedToSigned({
    shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
    amount: 2_000_000,
  })
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 1_500_000,
      entryFeeBp: 0,
    }),
  )
  value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
  value(
    await fill(kit.db, await kit.client(), draft.id, { answers: { paymentMethod: 'transfer' } }),
  )
  value(await act(kit.db, await kit.client(), draft.id, 'complete'))
  waiting = draft.id
}, 180_000)
afterAll(async () => kit?.close())

// The orders above are written at the real time: the year runs to today, in Paris.
const NOW = new Date()
const TODAY = NOW.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
const YEAR = { from: `${TODAY.slice(0, 4)}-01-01`, to: TODAY }
const DAY = 86_400_000
const staff = () => kit.rights(PEOPLE.middle, 'backoffice')

describe('BO-12: who reads it', () => {
  it('is the staff’s alone', async () => {
    value(await getSteering(kit.db, await staff(), {}, NOW))
    expect(
      refusal(await getSteering(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), {}, NOW)),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(await getSteering(kit.db, await kit.rights(PEOPLE.client, 'investor'), {}, NOW)),
    ).toMatchObject({ status: 404 })
  })

  it('is refused to a back-office session that holds no staff role, figures and sheet', async () => {
    const none = { ...(await staff()), staffRoles: [] }
    expect(refusal(await getSteering(kit.db, none, {}, NOW))).toMatchObject({ status: 404 })
    expect(refusal(await steeringSheet(kit.db, none, {}, 'fr', NOW))).toMatchObject({
      status: 404,
    })
  })

  it('gives every staff role its events, files and retrocessions, whose own lists keep their roles', async () => {
    const coming = value(
      await listFundEvents(kit.db, await staff(), { when: 'coming', limit: 100 }, NOW),
    )
    const reviews = value(await getFileReviews(kit.db, await staff(), NOW))
    const retro = value(await listStaffStatements(kit.db, await staff()))
    // BO-84's list, summed as its own page holds a statement: unpaid, a reason or its account.
    const sum = (list: { amountBeforeTax: number }[]) => ({
      count: list.length,
      amount: list.reduce((n, r) => n + r.amountBeforeTax, 0),
    })
    const unpaid = retro.statements.filter((s) => s.status !== 'paid')
    const holds = (s: (typeof unpaid)[number]) =>
      s.holdReasons.length > 0 || s.billing.state === 'to_check' || s.billing.state === 'refused'
    const firstIssued = (list: typeof unpaid) => list.map((s) => s.issuedOn).sort()[0] ?? null
    const paid = retro.statements.filter((s) => s.status === 'paid')
    const expected = {
      period: retro.runs[0]
        ? { start: retro.runs[0].period.start, end: retro.runs[0].period.end }
        : null,
      due: {
        ...sum(unpaid.filter((s) => !holds(s))),
        oldestIssuedOn: firstIssued(unpaid.filter((s) => !holds(s))),
      },
      held: { ...sum(unpaid.filter(holds)), oldestIssuedOn: firstIssued(unpaid.filter(holds)) },
      paid: {
        ...sum(paid),
        lastPaidOn:
          paid
            .map((s) => s.paidOn ?? '')
            .sort()
            .at(-1) || null,
      },
      issued: sum(retro.statements),
    }
    expect(coming.items.length).toBeGreaterThan(0)
    expect(retro.statements.length).toBeGreaterThan(0)
    // Every firm, by its id and its name: none may be read in what every role reads.
    const firms = await kit.db
      .select({ id: t.organisation.id, name: t.organisation.legalName })
      .from(t.organisation)
      .where(eq(t.organisation.kind, 'adviser_firm'))
    expect(firms.length).toBeGreaterThan(0)
    for (const person of [PEOPLE.middle, PEOPLE.compliance, PEOPLE.sales, PEOPLE.admin]) {
      const rights = await kit.rights(person, 'backoffice')
      const figures = value(await getSteering(kit.db, rights, {}, NOW))
      expect(figures.events.map((e) => e.id)).toEqual(coming.items.map((e) => e.id))
      // Neither who announced an event nor why it was cancelled.
      for (const e of figures.events) {
        expect('createdBy' in e || 'cancelReason' in e || 'cancelledAt' in e).toBe(false)
      }
      expect(figures.files).toEqual({
        upToDate: reviews.upToDate,
        byReviewDate: reviews.byReviewDate,
      })
      // Sums, and nothing else: no statement, no firm.
      expect(figures.retrocessions).toStrictEqual(expected)
      const served = JSON.stringify(figures.retrocessions)
      for (const firm of firms) {
        expect(served.includes(firm.id) || served.includes(firm.name)).toBe(false)
      }
    }
    // The screens behind keep their roles: the administrator opens neither list.
    const admin = await kit.rights(PEOPLE.admin, 'backoffice')
    expect((await listFundEvents(kit.db, admin, {}, NOW)).ok).toBe(false)
    expect(refusal(await getFileReviews(kit.db, admin, NOW))).toMatchObject({ status: 404 })
  })

  it('reads the last quarter issued, never a later one in preview', async () => {
    const before = value(await getSteering(kit.db, await staff(), {}, NOW)).retrocessions
    expect(before.period).not.toBeNull()
    const [preview] = await kit.db
      .insert(t.retroRun)
      .values({
        periodStart: '2027-01-01',
        periodEnd: '2027-03-31',
        status: 'preview',
        totals: { amount: 0, lines: 0 },
        anomalies: [],
      })
      .returning({ id: t.retroRun.id })
    try {
      const after = value(await getSteering(kit.db, await staff(), {}, NOW)).retrocessions
      expect(after).toStrictEqual(before)
    } finally {
      await kit.db.delete(t.retroRun).where(eq(t.retroRun.id, preview?.id as string))
    }
  })

  it('sums the last quarter as BO-84 holds a statement: a reason of its run, or its account', async () => {
    const [run] = await kit.db
      .select()
      .from(t.retroRun)
      .where(eq(t.retroRun.status, 'issued'))
      .orderBy(sql`${t.retroRun.periodStart} DESC`)
      .limit(1)
    if (!run) throw new Error('the seed issues a quarter')
    const inRun = await kit.db
      .select({ firmId: t.retroStatement.adviserFirmId })
      .from(t.retroStatement)
      .where(eq(t.retroStatement.runId, run.id))
    const firms = (
      await kit.db
        .select({
          id: t.organisation.id,
          iban: t.organisation.billingIban,
          verifiedOn: t.organisation.billingIbanVerifiedOn,
        })
        .from(t.organisation)
        .where(eq(t.organisation.kind, 'adviser_firm'))
    ).filter((f) => !inRun.some((s) => s.firmId === f.id))
    const iban = (
      await kit.db
        .select({ iban: t.organisation.billingIban })
        .from(t.organisation)
        .where(sql`${t.organisation.billingIban} IS NOT NULL`)
        .limit(1)
    )[0]?.iban as string
    expect(firms.length).toBeGreaterThanOrEqual(3)
    const [attested, toCheck, payable] = firms as [
      (typeof firms)[number],
      (typeof firms)[number],
      (typeof firms)[number],
    ]
    const before = value(await getSteering(kit.db, await staff(), {}, NOW)).retrocessions
    const account = (id: string, verifiedOn: string | null) =>
      kit.db
        .update(t.organisation)
        .set({ billingIban: iban, billingIbanVerifiedOn: verifiedOn })
        .where(eq(t.organisation.id, id))
    await account(attested.id, '2026-01-05')
    await account(toCheck.id, null)
    await account(payable.id, '2026-01-05')
    const statement = (
      firmId: string,
      n: number,
      amount: number,
      issuedOn: string,
      holdReasons: (typeof t.retroStatement.$inferInsert)['holdReasons'],
    ) => ({
      runId: run.id,
      adviserFirmId: firmId,
      periodStart: run.periodStart,
      periodEnd: run.periodEnd,
      number: `TEST-${n}-${randomUUID()}`,
      issuedOn,
      status: 'issued' as const,
      holdReasons,
      amountBeforeTax: amount,
      vatBp: 0,
      vat: 0,
      amountWithTax: amount,
      invoiceNumber: `TEST-${n}-${randomUUID()}`,
    })
    const added = await kit.db
      .insert(t.retroStatement)
      .values([
        statement(attested.id, 1, 1_000, '2026-07-10', ['attestation_missing']),
        statement(toCheck.id, 2, 2_000, '2026-07-12', []),
        statement(payable.id, 3, 4_000, '2026-07-11', []),
      ])
      .returning({ id: t.retroStatement.id })
    try {
      const after = value(await getSteering(kit.db, await staff(), {}, NOW)).retrocessions
      // The attestation, then the account to check, hold; the third is due.
      expect(after.held).toEqual({
        count: before.held.count + 2,
        amount: before.held.amount + 3_000,
        oldestIssuedOn: '2026-07-10',
      })
      expect(after.due).toEqual({
        count: before.due.count + 1,
        amount: before.due.amount + 4_000,
        oldestIssuedOn: '2026-07-11',
      })
      expect(after.paid).toEqual(before.paid)
      expect(after.issued).toEqual({
        count: before.issued.count + 3,
        amount: before.issued.amount + 7_000,
      })
    } finally {
      for (const { id } of added) {
        await kit.db.delete(t.retroStatement).where(eq(t.retroStatement.id, id))
      }
      for (const f of [attested, toCheck, payable]) {
        await kit.db
          .update(t.organisation)
          .set({ billingIban: f.iban, billingIbanVerifiedOn: f.verifiedOn })
          .where(eq(t.organisation.id, f.id))
      }
    }
  })

  it("counts the files up to date under the journeys' display filter, as BO-45 does", async () => {
    const [file] = await kit.db
      .select({ holderId: t.investorFile.holderId, visitorId: t.holder.visitorId })
      .from(t.investorFile)
      .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
      .where(
        and(
          eq(t.investorFile.isCurrent, 'yes'),
          eq(t.investorFile.status, 'approved'),
          sql`${t.investorFile.nextReviewAt} IS NOT NULL`,
        ),
      )
      .limit(1)
    const holderId = file?.holderId as string
    const other = randomUUID()
    await kit.db.update(t.holder).set({ visitorId: other }).where(eq(t.holder.id, holderId))
    try {
      const total = async (visitor: string, others: boolean) =>
        withVisitor({ visitor, run: null, others }, async () => {
          const figures = value(await getSteering(kit.db, await staff(), {}, NOW)).files
          const list = value(await getFileReviews(kit.db, await staff(), NOW))
          expect(figures.upToDate).toEqual(list.upToDate)
          return figures.upToDate.total
        })
      const mine = await total(randomUUID(), false)
      expect(await total(other, false)).toBe(mine + 1)
      expect(await total(randomUUID(), true)).toBe(mine + 1)
    } finally {
      await kit.db
        .update(t.holder)
        .set({ visitorId: file?.visitorId ?? null })
        .where(eq(t.holder.id, holderId))
    }
  })

  it('refuses a day that is not one', async () => {
    for (const from of ['2026-00-10', '2026-02-31', '2026-13-01']) {
      expect(refusal(await getSteering(kit.db, await staff(), { from }, NOW))).toMatchObject({
        status: 400,
        fields: { from: 'invalid' },
      })
    }
    expect(
      refusal(await steeringSheet(kit.db, await staff(), { to: '2026-13-01' }, 'fr', NOW)),
    ).toMatchObject({ status: 400, fields: { to: 'invalid' } })
  })

  it('refuses a channel or a fund it does not know', async () => {
    expect(refusal(await getSteering(kit.db, await staff(), { channel: 'x' }, NOW))).toMatchObject({
      status: 400,
      fields: { channel: 'unknown' },
    })
    expect(refusal(await getSteering(kit.db, await staff(), { fundId: 'x' }, NOW))).toMatchObject({
      status: 400,
    })
  })
})

describe('BO-12: the thresholds’ parameter', () => {
  it('takes a known open status and a whole number of days from 1 to 365', () => {
    expect(invalidStuckDays({ awaiting_adviser: 3, kyb_in_progress: 365 })).toBeNull()
    expect(invalidStuckDays([])).toEqual({ value: 'object_of_statuses' })
    expect(invalidStuckDays({ units_issued: 3 })).toEqual({ units_issued: 'unknown_status' })
    for (const key of ['constructor', 'toString', 'hasOwnProperty']) {
      expect(invalidStuckDays({ [key]: 5 })).toEqual({ [key]: 'unknown_status' })
    }
    for (const days of [0, 366, 2.5, '5']) {
      expect(invalidStuckDays({ under_review: days })).toEqual({ under_review: 'days_1_to_365' })
    }
  })
})

const read = async () => value(await getSteering(kit.db, await staff(), YEAR, NOW))

describe('BO-12: the figures', () => {
  it('counts every open order at its status, drafts aside, with its amount', async () => {
    const s = value(await getSteering(kit.db, await staff(), YEAR, NOW))
    const open = await kit.db
      .select({
        status: t.subscription.status,
        n: sql<number>`count(*)::int`,
        amount: sql<number>`coalesce(sum(${t.subscription.amount}), 0)::bigint`,
      })
      .from(t.subscription)
      .where(
        and(
          ne(t.subscription.status, 'draft'),
          sql`${t.subscription.status} NOT IN ('units_issued', 'commitment_confirmed', 'rejected', 'cancelled')`,
        ),
      )
      .groupBy(t.subscription.status)
    expect(open.length > 0).toBe(true)
    for (const row of open) {
      const shown = s.statuses.find((x) => x.status === row.status)
      expect(shown?.count).toBe(row.n)
      expect(shown?.amount).toBe(Number(row.amount))
    }
    expect(s.statuses.some((x) => x.status === 'draft')).toBe(false)
    expect(s.period).toEqual(YEAR)
  })

  it('sums what ended collected in the period, by fund and by channel', async () => {
    const s = await read()
    const [done] = await kit.db
      .select({ amount: sql<number>`coalesce(sum(${t.subscription.amount}), 0)::bigint` })
      .from(t.subscription)
      .where(
        and(
          sql`${t.subscription.status} IN ('units_issued', 'commitment_confirmed')`,
          sql`${t.subscription.statusChangedAt} >= ${`${YEAR.from}T00:00:00+01:00`}::timestamptz`,
        ),
      )
    const total = Number(done?.amount)
    expect(total > 0).toBe(true)
    expect(s.collection.byFund.reduce((a, f) => a + f.amount, 0)).toBe(total)
    expect(s.collection.byChannel.reduce((a, c) => a + c.amount, 0)).toBe(total)
    // An order still under way is not collected.
    const [open] = await kit.db
      .select({ amount: t.subscription.amount })
      .from(t.subscription)
      .where(eq(t.subscription.id, waiting))
    expect(open?.amount).toBe(1_500_000)
  })

  it('keeps one fund, and one channel', async () => {
    const [one] = await kit.db
      .select({ fundId: t.subscription.fundId })
      .from(t.subscription)
      .where(and(ne(t.subscription.status, 'draft'), sql`${t.subscription.fundId} IS NOT NULL`))
      .limit(1)
    const fundId = one?.fundId as string
    const all = value(await getSteering(kit.db, await staff(), YEAR, NOW))
    const fund = value(await getSteering(kit.db, await staff(), { ...YEAR, fundId }, NOW))
    const [n] = await kit.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.subscription)
      .where(
        and(
          ne(t.subscription.status, 'draft'),
          eq(t.subscription.fundId, fundId),
          sql`${t.subscription.status} NOT IN ('units_issued', 'commitment_confirmed', 'rejected', 'cancelled')`,
        ),
      )
    const open = (x: typeof all) =>
      x.statuses
        .filter(
          (r) =>
            !['units_issued', 'commitment_confirmed', 'refused_or_cancelled'].includes(r.status),
        )
        .reduce((a, r) => a + r.count, 0)
    expect(open(fund)).toBe(n?.n)
    expect(open(fund) <= open(all)).toBe(true)
    const direct = value(
      await getSteering(kit.db, await staff(), { ...YEAR, channel: 'direct' }, NOW),
    )
    expect(direct.statuses.every((r) => r.channel === 'retail')).toBe(true)
  })

  it('reads the time at each status from the timeline', async () => {
    const s = value(await getSteering(kit.db, await staff(), YEAR, NOW))
    expect(s.delays.length > 0).toBe(true)
    for (const d of s.delays) {
      expect(d.days >= 0).toBe(true)
      expect(d.orders > 0).toBe(true)
    }
    // A period before any order: nothing to measure, nothing invented.
    const empty = value(
      await getSteering(kit.db, await staff(), { from: '2020-01-01', to: '2020-01-31' }, NOW),
    )
    expect(empty.delays).toEqual([])
    expect(empty.signatureToUnits).toBeNull()
    expect(empty.requests.reasons).toEqual([])
  })

  it('names who an order waits on once it is past its status’s threshold', async () => {
    const [order] = await kit.db
      .select({
        id: t.subscription.id,
        at: t.subscription.statusChangedAt,
        status: t.subscription.status,
      })
      .from(t.subscription)
      .where(eq(t.subscription.id, waiting))
    expect(order?.status).toBe('awaiting_adviser')
    const adviser = (x: Awaited<ReturnType<typeof read>>) =>
      x.stuck.find((r) => r.owner === 'adviser')?.count ?? 0
    await kit.db
      .update(t.subscription)
      .set({ statusChangedAt: new Date(NOW.getTime() - 42 * DAY) })
      .where(eq(t.subscription.id, order?.id as string))
    try {
      const after = value(await getSteering(kit.db, await staff(), YEAR, NOW))
      expect(adviser(after) >= 1).toBe(true)
      expect((after.stuck.find((r) => r.owner === 'adviser')?.oldestDays ?? 0) >= 41).toBe(true)
      // The house parameter moves the threshold: 60 days, and it is no longer stuck.
      await kit.db
        .insert(t.parameter)
        .values({ key: STUCK_PARAMETER, value: { awaiting_adviser: 60 } })
        .onConflictDoUpdate({ target: t.parameter.key, set: { value: { awaiting_adviser: 60 } } })
      const later = value(await getSteering(kit.db, await staff(), YEAR, NOW))
      expect(later.stuck.find((r) => r.owner === 'adviser')?.oldestDays ?? 0).toBeLessThan(41)
    } finally {
      await kit.db.delete(t.parameter).where(eq(t.parameter.key, STUCK_PARAMETER))
      await kit.db
        .update(t.subscription)
        .set({ statusChangedAt: order?.at as Date })
        .where(eq(t.subscription.id, order?.id as string))
    }
  })

  it('measures only what left a status within the period', async () => {
    // Forty days on, a period of the last five: today's changes are before it.
    const later = new Date(NOW.getTime() + 40 * DAY)
    const day = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
    const s = value(
      await getSteering(
        kit.db,
        await staff(),
        { from: day(new Date(later.getTime() - 5 * DAY)), to: day(later) },
        later,
      ),
    )
    expect(s.delays).toEqual([])
    const today = value(await getSteering(kit.db, await staff(), { from: TODAY, to: TODAY }, NOW))
    // Each order counted once at a status, however often it passed there.
    expect(today.delays.find((d) => d.status === 'awaiting_investor')?.orders).toBe(2)
  })

  it('counts an order once for compliance, late by its task’s delay', async () => {
    const due = new Date(NOW.getTime() - 3 * DAY)
    const tasks = await kit.db
      .insert(t.task)
      .values([
        { kind: 'review_file', role: 'compliance', subscriptionId: waiting, dueAt: due },
        { kind: 'screening_hit', role: 'compliance', subscriptionId: waiting, dueAt: due },
      ])
      .returning({ id: t.task.id })
    try {
      const s = await read()
      expect(s.stuck.find((r) => r.owner === 'compliance')).toEqual({
        owner: 'compliance',
        count: 1,
        oldestDays: 3,
      })
    } finally {
      for (const task of tasks) await kit.db.delete(t.task).where(eq(t.task.id, task.id))
    }
  })

  it('counts the refusals of a piece of a kept order, or of its holder’s file', async () => {
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, CLIENT_HOLDER))
      .limit(1)
    const pieces = await kit.db
      .insert(t.requirement)
      .values([
        { subscriptionId: waiting, kind: 'identity' },
        { investorFileId: file?.id as string, kind: 'proof_of_address' },
      ])
      .returning({ id: t.requirement.id })
    for (const [i, piece] of pieces.entries()) {
      await kit.db.insert(t.timelineEvent).values({
        subjectType: 'requirement',
        subjectId: piece.id,
        holderId: CLIENT_HOLDER,
        actorUserId: PEOPLE.middle,
        source: 'in_app',
        action: 'requirement.rejected',
        after: { code: i === 0 ? 'illegible' : 'too_old' },
        visibleToClient: 'no',
      })
    }
    const s = await read()
    expect(s.requests.reasons).toEqual(
      expect.arrayContaining([
        { code: 'illegible', count: 1 },
        { code: 'too_old', count: 1 },
      ]),
    )
    // A fund kept that is not the order's: neither is counted.
    const [other] = await kit.db
      .select({ id: t.fund.id })
      .from(t.fund)
      .where(ne(t.fund.id, sql`(SELECT fund_id FROM app.subscription WHERE id = ${waiting})`))
      .limit(1)
    const none = value(
      await getSteering(kit.db, await staff(), { ...YEAR, fundId: other?.id as string }, NOW),
    )
    expect(none.requests.reasons.some((r) => r.code === 'illegible')).toBe(false)
  })

  it('measures from the signature to the units issued', async () => {
    const [n] = await kit.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.subscription)
      .where(
        and(
          eq(t.subscription.status, 'units_issued'),
          sql`${t.subscription.signedAt} IS NOT NULL`,
          ne(t.subscription.channel, 'institutional'),
          sql`${t.subscription.statusChangedAt} >= ${`${YEAR.from}T00:00:00+01:00`}::timestamptz`,
        ),
      )
    const s = await read()
    if ((n?.n ?? 0) === 0) expect(s.signatureToUnits).toBeNull()
    else {
      expect(s.signatureToUnits?.orders).toBe(n?.n)
      expect((s.signatureToUnits?.days ?? 0) > 0).toBe(true)
    }
  })
})

describe('BO-12: a guided journey’s orders', () => {
  it('shows a visitor’s order to that visitor alone; the sheet keeps every order', async () => {
    const A = randomUUID()
    const B = randomUUID()
    const awaiting = (s: Awaited<ReturnType<typeof read>>) =>
      s.statuses.find((r) => r.status === 'awaiting_adviser')?.count ?? 0
    await kit.db.update(t.subscription).set({ visitorId: A }).where(eq(t.subscription.id, waiting))
    try {
      const as = <T>(visitor: string, fn: () => Promise<T>) =>
        withVisitor({ visitor, run: null, others: false }, fn)
      expect(await as(A, async () => awaiting(await read()))).toBe(1)
      expect(await as(B, async () => awaiting(await read()))).toBe(0)
      const [order] = await kit.db
        .select({ reference: t.subscription.reference })
        .from(t.subscription)
        .where(eq(t.subscription.id, waiting))
      const sheet = await as(B, async () =>
        value(await steeringSheet(kit.db, await staff(), YEAR, 'fr', NOW)),
      )
      expect(sheet.csv.includes(order?.reference as string)).toBe(true)
      expect(sheet.csv.startsWith('Référence;')).toBe(true)
      expect(sheet.fileName).toBe(`pilotage-${YEAR.from}-${YEAR.to}.csv`)
    } finally {
      await kit.db
        .update(t.subscription)
        .set({ visitorId: null })
        .where(eq(t.subscription.id, waiting))
    }
  })
})
