import { and, eq, gte, lte, notInArray } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { parisDay } from '../domain/documents/received'
import { shareClassId } from '../domain/seed/funds'
import { seedId } from '../domain/seed/ids'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * « Rémunération perçue sur ce client » (D2 PAR-21 · États, state 4; #148) through its route: the
 * firm head reads, for the year, what the firm received on one client; an adviser of the firm is
 * refused, another firm's head reads nothing of the client.
 */
const HOLDER = seedId('holder', 'client-1')
let kit: RouteKit

beforeAll(async () => {
  kit = await openRoutes()
}, 240_000)
afterAll(async () => kit?.close())

const read = (token: string, id = HOLDER) =>
  kit.call('GET', '[audience]/holders/[id]/remuneration', { audience: 'partner', id }, { token })

it('serves the head the year’s fees and retrocessions, with what is not paid yet', async () => {
  const head = await kit.signIn('cgp-admin', 'partner')
  const answer = await read(head)
  expect(answer.status, JSON.stringify(answer.body)).toBe(200)
  const year = Number(parisDay(new Date()).slice(0, 4))
  // The year's statements of the firm that carry her lines, summed from them.
  const ofYear = await kit.db
    .select({ amount: t.retroLine.amount, status: t.retroStatement.status })
    .from(t.retroLine)
    .innerJoin(t.retroStatement, eq(t.retroStatement.id, t.retroLine.statementId))
    .where(
      and(
        eq(t.retroLine.holderId, HOLDER),
        gte(t.retroStatement.periodStart, `${year}-01-01`),
        lte(t.retroStatement.periodStart, `${year}-12-31`),
      ),
    )
  expect(answer.body).toMatchObject({
    year,
    retrocessions: ofYear.reduce((s, l) => s + l.amount, 0),
    pending: ofYear.filter((l) => l.status !== 'paid').reduce((s, l) => s + l.amount, 0),
  })
  expect(answer.body.retrocessions as number).toBeGreaterThan(0)
  expect((answer.body.quarters as number[]).length).toBeGreaterThan(0)
  // A statement not paid yet counts in « dont … en attente de paiement ».
  const [statement] = await kit.db
    .select({ id: t.retroStatement.id })
    .from(t.retroStatement)
    .innerJoin(t.retroLine, eq(t.retroLine.statementId, t.retroStatement.id))
    .where(and(eq(t.retroLine.holderId, HOLDER), eq(t.retroStatement.status, 'paid')))
    .limit(1)
  await kit.db
    .update(t.retroStatement)
    .set({ status: 'approved', paidOn: null })
    .where(eq(t.retroStatement.id, statement?.id as string))
  const later = await read(head)
  expect(later.body.pending as number).toBeGreaterThan(0)
  expect(later.body.retrocessions).toBe(answer.body.retrocessions)
})

it('is the head’s alone: an adviser of the firm is refused, another firm reads nothing', async () => {
  const adviser = await kit.signIn('cgp-conseillere', 'partner')
  expect((await read(adviser)).status).toBe(403)
  const other = await kit.signIn('cgp-lormel', 'partner')
  expect((await read(other)).status).toBe(404)
})

it('gives an adviser each open class’s retrocession rule beside the firm’s rate (D2 PAR-31)', async () => {
  const adviser = await kit.signIn('cgp-conseillere', 'partner')
  const funds = await kit.call(
    'GET',
    '[audience]/funds',
    { audience: 'partner' },
    { token: adviser },
  )
  expect(funds.status).toBe(200)
  const classes = (funds.body.items as { shareClasses: Record<string, unknown>[] }[]).flatMap(
    (f) => f.shareClasses,
  )
  const vce3a = classes.find((c) => c.id === shareClassId('onevest-capital-europe-3', 'A'))
  expect(vce3a).toMatchObject({
    retrocessionBp: 81,
    retrocessionRule: {
      feeBp: 180,
      unit: 'pct_of_fee',
      maxBp: 5000,
      isMaximum: true,
      base: 'nav_share',
      pureRegisteredBp: null,
      validUntil: null,
    },
  })
  // An investor reads neither.
  const client = await kit.signIn('client1', 'investor')
  const own = await kit.call('GET', '[audience]/funds', { audience: 'investor' }, { token: client })
  const theirs = (own.body.items as { shareClasses: Record<string, unknown>[] }[]).flatMap(
    (f) => f.shareClasses,
  )
  expect(theirs.some((c) => 'retrocessionRule' in c || 'retrocessionBp' in c)).toBe(false)
})

it('counts the entry fees of her orders issued this year, never another client’s, and a fee to come', async () => {
  const head = await kit.signIn('cgp-admin', 'partner')
  const year = Number(parisDay(new Date()).slice(0, 4))
  const before = (await read(head)).body
  // An advised order of the firm, issued on 2 January: its fee counts for its client only.
  const issued = async (holderKey: string) => {
    const [row] = await kit.db
      .select({ sub: t.subscription.id, op: t.operation.id, amount: t.subscription.amount })
      .from(t.subscription)
      .innerJoin(t.operation, eq(t.operation.subscriptionId, t.subscription.id))
      .where(
        and(
          eq(t.subscription.holderId, seedId('holder', holderKey)),
          eq(t.subscription.channel, 'advised'),
          eq(t.operation.type, 'subscription'),
        ),
      )
      .limit(1)
    expect(row, holderKey).toBeDefined()
    await kit.db
      .update(t.subscription)
      .set({ entryFeeBp: 300 })
      .where(eq(t.subscription.id, row?.sub as string))
    await kit.db
      .update(t.operation)
      .set({ valueDate: `${year}-01-02` })
      .where(eq(t.operation.id, row?.op as string))
    return Math.round(((row?.amount ?? 0) * 300) / 10_000)
  }
  const mine = await issued('client-1')
  await issued('client-barthes')
  const after = (await read(head)).body
  expect(mine).toBeGreaterThan(0)
  expect(after.entryFees).toBe((before.entryFees as number) + mine)

  // A signed order with a fee, its units not yet issued: its fee will count at the issue.
  expect(after.feeToCome).toBe(false)
  const adviser = await kit.signIn('cgp-conseillere', 'partner')
  const started = await kit.call(
    'POST',
    '[audience]/subscriptions',
    { audience: 'partner' },
    {
      token: adviser,
      body: {
        holderId: HOLDER,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 2_000_000,
        entryFeeBp: 200,
      },
    },
  )
  expect(started.status, JSON.stringify(started.body)).toBe(201)
  // Prepared only: not yet on its way.
  expect((await read(head)).body.feeToCome).toBe(false)
  const open = { id: started.body.id as string }
  await kit.db
    .update(t.subscription)
    .set({ status: 'under_review', entryFeeBp: 200 })
    .where(eq(t.subscription.id, open?.id as string))
  expect((await read(head)).body.feeToCome).toBe(true)
})

it('says from which day the firm counts the client this year, by an issue or an arrival (D2 v203)', async () => {
  const head = await kit.signIn('cgp-admin', 'partner')
  const year = Number(parisDay(new Date()).slice(0, 4))
  const [firm] = await kit.db
    .select({ id: t.holder.adviserFirmId })
    .from(t.holder)
    .where(eq(t.holder.id, HOLDER))
  // A client of the firm to whose units it is not entitled yet (the table is append-only).
  const counted = kit.db
    .select({ id: t.distributionAttribution.holderId })
    .from(t.distributionAttribution)
  const [fresh] = await kit.db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(and(eq(t.holder.adviserFirmId, firm?.id as string), notInArray(t.holder.id, counted)))
    .limit(1)
  expect(fresh, 'a client of the firm with no entitlement').toBeDefined()
  const id = fresh?.id as string
  const since = async () => {
    const answer = await read(head, id)
    expect(answer.status, JSON.stringify(answer.body)).toBe(200)
    return answer.body.since
  }
  expect(await since()).toBeNull()
  const entitled = (startsOn: string, reason: 'subscription' | 'transfer') =>
    kit.db.insert(t.distributionAttribution).values({
      holderId: id,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      adviserFirmId: firm?.id as string,
      unitsScaled: 1_000_000,
      amount: 100_000,
      startsOn,
      reason,
    })
  // Units that came with the client from another firm: « … est au cabinet depuis le … » (4 c).
  await entitled(`${year}-01-03`, 'transfer')
  expect(await since()).toEqual({ on: `${year}-01-03`, by: 'arrival' })
  // Units issued before, this year: « ses parts, émises le … » (4 b).
  await entitled(`${year}-01-02`, 'subscription')
  expect(await since()).toEqual({ on: `${year}-01-02`, by: 'subscription' })
  // Counted since a year before: nothing to say.
  await entitled(`${year - 1}-03-01`, 'subscription')
  expect(await since()).toBeNull()
})

it('serves the client of an advised order what the firm receives on its class (D1 suite v36)', async () => {
  const adviser = await kit.signIn('cgp-conseillere', 'partner')
  const started = await kit.call(
    'POST',
    '[audience]/subscriptions',
    { audience: 'partner' },
    {
      token: adviser,
      body: {
        holderId: HOLDER,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 2_000_000,
        entryFeeBp: 200,
      },
    },
  )
  expect(started.status, JSON.stringify(started.body)).toBe(201)
  const id = started.body.id as string
  // Sent to her for her signature: she reads it.
  await kit.db
    .update(t.subscription)
    .set({ status: 'awaiting_signature' })
    .where(eq(t.subscription.id, id))
  const client = await kit.signIn('client1', 'investor')
  const own = () =>
    kit.call(
      'GET',
      '[audience]/subscriptions/[id]',
      { audience: 'investor', id },
      { token: client },
    )
  const read1 = await own()
  expect(read1.status, JSON.stringify(read1.body)).toBe(200)
  expect(read1.body.firmShare).toEqual({ bp: 81 })
  // An agreement that sets no rate on the class: « Aucune ».
  const [sub] = await kit.db
    .select({ firm: t.subscription.adviserFirmId })
    .from(t.subscription)
    .where(eq(t.subscription.id, id))
  await kit.db
    .update(t.distributionAgreement)
    .set({ retrocessionBp: null })
    .where(
      and(
        eq(t.distributionAgreement.adviserFirmId, sub?.firm as string),
        eq(t.distributionAgreement.shareClassId, shareClassId('onevest-capital-europe-3', 'A')),
      ),
    )
  expect((await own()).body.firmShare).toEqual({ bp: null })
  // A direct order of hers carries none.
  await kit.db.update(t.subscription).set({ channel: 'direct' }).where(eq(t.subscription.id, id))
  expect('firmShare' in (await own()).body).toBe(false)
})
