import { eq, inArray, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { dayPlus } from '../seed/events'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { lastQuarterEnd } from '../seed/institutional'
import { act, createDraft } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, user, value } from '../test-kit'
import { exportOperations, listOperations, type OperationItem } from './operations'
import { statementOfOperations } from './operations-pdf'
import { listPositions } from './positions'

/**
 * INV-23 « Opérations » (D1 `Operations`, `OperationsInstit`): her operations and open orders,
 * newest first, filtered and paged; the spreadsheet of the filtered list, and the CSV of an LP
 * team with its entities.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const all = async (rights: Awaited<ReturnType<Kit['client']>>['rights'], query = {}) =>
  value(await listOperations(kit.db, rights, CLIENT_HOLDER, { limit: 100, ...query }))

describe('a client’s operations', () => {
  it('lists the ledger and her open orders, newest first, with fees, per-unit and states', async () => {
    const adviser = await kit.adviser()
    const draft = value(
      await createDraft(kit.db, adviser, {
        holderId: CLIENT_HOLDER,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 2_000_000,
        entryFeeBp: 300,
      }),
    )
    const client = (await kit.client()).rights
    // A draft is the adviser's: not hers yet.
    expect((await all(client)).items.some((i) => i.id === draft.id)).toBe(false)
    value(await act(kit.db, adviser, draft.id, 'send_to_client'))
    const { items, filters } = await all(client)
    const dates = items.map((i) => i.date)
    expect(dates).toEqual([...dates].sort().reverse())
    // The order sent: its status, its amount with the fee, no units yet.
    const open = items.find((i) => i.id === draft.id)
    expect(open).toMatchObject({
      type: 'subscription',
      status: 'awaiting_investor',
      subscriptionId: draft.id,
      positionId: null,
      unitsScaled: null,
      navValue: null,
      amount: 2_060_000,
      example: false,
      navKind: null,
    })
    // An operation done: its position, no status; a subscription with its entry fee.
    const [ledger] = await kit.db
      .select({ op: t.operation, sub: t.subscription })
      .from(t.operation)
      .innerJoin(t.subscription, eq(t.subscription.id, t.operation.subscriptionId))
      .where(eq(t.operation.holderId, CLIENT_HOLDER))
      .limit(1)
    const done = items.find((i) => i.id === ledger?.op.id)
    const fee = Math.round(((ledger?.sub.amount ?? 0) * (ledger?.sub.entryFeeBp ?? 0)) / 10_000)
    expect([done?.status, done?.amount, done?.unitsScaled, Boolean(done?.positionId)]).toEqual([
      null,
      (ledger?.op.amount ?? 0) + fee,
      ledger?.op.unitsScaled,
      true,
    ])
    // The seed's rows are examples; each unit value names what it is, nominal or NAV of the day.
    expect(done?.example).toBe(true)
    const ledgerRows = await kit.db
      .select({ id: t.operation.id, nav: t.operation.navValue, nominal: t.shareClass.nominal })
      .from(t.operation)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.operation.shareClassId))
      .where(eq(t.operation.holderId, CLIENT_HOLDER))
    const kinds = ledgerRows.map((r) => [
      items.find((i) => i.id === r.id)?.navKind,
      r.nav === null ? null : Math.round(Number(r.nav) * 100) === r.nominal ? 'nominal' : 'nav',
    ])
    expect(kinds.every(([got, want]) => got === want)).toBe(true)
    expect(kinds.some(([got]) => got === 'nav') && kinds.some(([got]) => got === 'nominal')).toBe(
      true,
    )
    // A distribution: the total to the report's date and per unit, no units of its own.
    const distribution = items.find((i) => i.type === 'distribution') as OperationItem
    expect([distribution.unitsScaled, distribution.navKind]).toEqual([null, null])
    expect(distribution.cumulative?.asOf).toBe(distribution.date)
    expect(Number(distribution.cumulative?.perUnit)).toBeGreaterThan(0)
    // Her redemption request of D1 v220 (`DocOperations`), received and not executed yet.
    const [asked] = await kit.db
      .select({ id: t.redemptionRequest.id })
      .from(t.redemptionRequest)
      .where(eq(t.redemptionRequest.holderId, CLIENT_HOLDER))
    expect(items.find((i) => i.id === asked?.id)).toMatchObject({
      date: '2026-11-27',
      type: 'redemption',
      requestId: asked?.id,
      subscriptionId: null,
      positionId: null,
      status: 'redemption_requested',
      unitsScaled: 50_000,
      unitDecimals: 3,
      amount: null,
      example: true,
    })
    // One still to confirm is not received yet: not listed. One asked by amount: no amount and
    // no units before its execution. Another holder's: never hers.
    const [stranger] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(ne(t.holder.id, CLIENT_HOLDER))
      .limit(1)
    const ask = (holderId: string, status: 'awaiting_confirmation' | 'requested') => ({
      holderId,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      kind: 'amount',
      amount: 100_000,
      unitsScaled: 630_000,
      status,
      requestedBy: PEOPLE.adviser,
      adviserFirmId: seedId('organisation', 'firm-helianthe'),
      requestedAt: new Date(),
      confirmedAt: status === 'requested' ? new Date() : null,
    })
    const added = await kit.db
      .insert(t.redemptionRequest)
      .values([
        ask(CLIENT_HOLDER, 'awaiting_confirmation'),
        ask(CLIENT_HOLDER, 'requested'),
        ask(stranger?.id as string, 'requested'),
      ])
      .returning({ id: t.redemptionRequest.id })
    try {
      const [unconfirmed, byAmount, theirs] = added.map((r) => r.id)
      const listed = (await all(client)).items
      expect(listed.some((i) => i.id === unconfirmed)).toBe(false)
      expect(listed.some((i) => i.id === theirs)).toBe(false)
      expect(listed.find((i) => i.id === byAmount)).toMatchObject({
        status: 'redemption_requested',
        unitsScaled: null,
        amount: null,
      })
    } finally {
      await kit.db.delete(t.redemptionRequest).where(
        inArray(
          t.redemptionRequest.id,
          added.map((r) => r.id),
        ),
      )
    }
    // The filters offer what the list holds.
    expect(filters.types).toEqual(['subscription', 'distribution', 'redemption'])
    expect(filters.years.includes(open?.date.slice(0, 4) as string)).toBe(true)
    expect(filters.funds.some((f) => f.id === open?.fund.id)).toBe(true)
    expect(filters.entities).toEqual([])
  })

  it('filters by fund, type and year, and pages without a gap or a repeat', async () => {
    const client = (await kit.client()).rights
    const { items } = await all(client)
    const fund = items[0]?.fund.id as string
    expect((await all(client, { fund })).items.every((i) => i.fund.id === fund)).toBe(true)
    const distributions = (await all(client, { type: 'distribution' })).items
    expect(distributions.length > 0 && distributions.every((i) => i.type === 'distribution')).toBe(
      true,
    )
    const year = items.at(-1)?.date.slice(0, 4) as string
    expect((await all(client, { year })).items.every((i) => i.date.startsWith(year))).toBe(true)
    const pages: string[] = []
    let cursor: string | null = null
    do {
      const page = value(
        await listOperations(kit.db, client, CLIENT_HOLDER, { limit: 2, cursor }),
      ) as { items: OperationItem[]; next: string | null }
      pages.push(...page.items.map((i) => i.id))
      cursor = page.next
    } while (cursor)
    expect(pages).toEqual(items.map((i) => i.id))
    expect(
      refusal(await listOperations(kit.db, client, CLIENT_HOLDER, { type: 'gift', year: '26' })),
    ).toMatchObject({ status: 400, fields: { type: 'invalid', year: 'invalid' } })
  })

  it('is read only by who reads the holder, and an order only by who reads it', async () => {
    const other = await kit.rights(user('lp2-admin'), 'investor')
    expect(refusal(await listOperations(kit.db, other, CLIENT_HOLDER))).toMatchObject({
      status: 404,
    })
    // A page is 100 lines at most; a cursor is one the list gave.
    const client = (await kit.client()).rights
    expect(
      refusal(await listOperations(kit.db, client, CLIENT_HOLDER, { limit: 101 })),
    ).toMatchObject({ status: 400, fields: { limit: 'invalid' } })
    expect(
      refusal(await listOperations(kit.db, client, CLIENT_HOLDER, { cursor: 'not-a-cursor' })),
    ).toMatchObject({ status: 400 })
    // An order she made alone is her firm's to read only while she shows it (#253).
    const adviser = await kit.adviser()
    const order = value(
      await createDraft(kit.db, adviser, {
        holderId: CLIENT_HOLDER,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 7_777_700,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, adviser, order.id, 'send_to_client'))
    await kit.db
      .update(t.subscription)
      .set({ channel: 'direct' })
      .where(eq(t.subscription.id, order.id))
    await kit.db
      .update(t.holder)
      .set({ directOrdersShown: false })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    const has = async (rights: typeof client) =>
      (await all(rights)).items.some((i) => i.subscriptionId === order.id)
    try {
      expect(await has(client)).toBe(true)
      expect(await has(adviser.rights)).toBe(false)
      // Her redemption requests are hers and staff's: no firm reads them (the redemption ADR).
      const redemptions = async (rights: typeof client) =>
        (await all(rights)).items.some((i) => i.requestId !== null)
      expect([
        await redemptions(client),
        await redemptions((await kit.middle()).rights),
        await redemptions(adviser.rights),
      ]).toEqual([true, true, false])
    } finally {
      await kit.db
        .update(t.subscription)
        .set({ status: 'cancelled' })
        .where(eq(t.subscription.id, order.id))
    }
  })

  it('exports the filtered list as a spreadsheet; a CSV is an LP team’s', async () => {
    const client = (await kit.client()).rights
    const file = value(
      await exportOperations(kit.db, client, CLIENT_HOLDER, { type: 'distribution' }, 'xlsx', 'fr'),
    )
    expect(file.bytes.subarray(0, 2).toString()).toBe('PK')
    expect(file.filename.endsWith('.xlsx')).toBe(true)
    expect(
      refusal(await exportOperations(kit.db, client, CLIENT_HOLDER, {}, 'csv', 'fr')),
    ).toMatchObject({ status: 400, fields: { format: 'not_for_this_holder' } })
  })

  it('dates a distribution a fund event paid as its own payment, not the reports’ cumulated total', async () => {
    const client = (await kit.client()).rights
    const before = (await all(client)).items.filter((i) => i.type === 'distribution')
    expect(before.length > 0 && before.every((i) => i.dated === false)).toBe(true)
    const paid = before[0] as OperationItem
    // A confirmed event's entitlement of hers, its payment sent: it wrote that operation.
    const [ent] = await kit.db
      .select({ id: t.eventEntitlement.id, operationId: t.eventEntitlement.operationId })
      .from(t.eventEntitlement)
      .where(eq(t.eventEntitlement.holderId, CLIENT_HOLDER))
      .limit(1)
    if (!ent) throw new Error('the seed confirms an event on her holdings')
    await kit.db
      .update(t.eventEntitlement)
      .set({ operationId: paid.id })
      .where(eq(t.eventEntitlement.id, ent.id))
    try {
      const after = (await all(client)).items.filter((i) => i.type === 'distribution')
      expect(after.filter((i) => i.dated).map((i) => i.id)).toEqual([paid.id])
    } finally {
      await kit.db
        .update(t.eventEntitlement)
        .set({ operationId: ent.operationId })
        .where(eq(t.eventEntitlement.id, ent.id))
    }
  })
})

describe('an LP team’s operations', () => {
  it('lists its entities’ operations, each named, filtered by entity, and as a CSV', async () => {
    const vie = seedId('holder', 'lp2-vie')
    const [growth] = await kit.db
      .select({ id: t.shareClass.id })
      .from(t.shareClass)
      .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
      .where(eq(t.fund.code, 'onevest-scale-up-fund-iv'))
      .limit(1)
    const classId = growth?.id as string
    await kit.db.insert(t.position).values({
      holderId: vie,
      shareClassId: classId,
      unitsScaled: 0,
      cost: 0,
    })
    await kit.db.insert(t.operation).values({
      holderId: vie,
      shareClassId: classId,
      type: 'capital_call',
      unitsScaled: 0,
      amount: 300_000_000,
      valueDate: '2026-06-18',
    })
    // Sales' institutional order before its invitation is not hers yet: neither listed nor exported.
    const [{ group } = { group: null }] = await kit.db
      .select({ group: t.holder.clientGroupId })
      .from(t.holder)
      .where(eq(t.holder.id, vie))
    const [initiated] = await kit.db
      .insert(t.subscription)
      .values({
        reference: 'SOUS-TEST-INITIATED',
        clientGroupId: group,
        fundId: (
          await kit.db
            .select({ id: t.shareClass.fundId })
            .from(t.shareClass)
            .where(eq(t.shareClass.id, classId))
        )[0]?.id as string,
        channel: 'institutional',
        status: 'initiated',
        ownerRole: 'sales',
        initiatorUserId: PEOPLE.sales,
        amount: 500_000_000,
      })
      .returning({ id: t.subscription.id })
    const team = await kit.rights(user('lp2-admin'), 'investor')
    const list = value(await listOperations(kit.db, team, vie))
    expect(list.items.some((i) => i.subscriptionId === initiated?.id)).toBe(false)
    expect(value(await exportOperations(kit.db, team, vie, {}, 'xlsx', 'fr')).filename).toBeTruthy()
    const call = list.items.find((i) => i.type === 'capital_call')
    expect(call?.entity).toEqual({ id: vie, name: 'Quercine Vie' })
    expect(list.filters.entities.map((e) => e.name)).toEqual(['Quercine Vie'])
    const other = seedId('holder', 'lp2-retraite')
    expect(value(await listOperations(kit.db, team, vie, { entity: other })).items).toEqual([])
    const csv = value(await exportOperations(kit.db, team, vie, {}, 'csv', 'fr'))
    const lines = csv.bytes.toString('utf8').replace('﻿', '').split('\r\n')
    expect(lines[0]).toBe('Date;Entité;Fonds;Opération;État;Montant (€)')
    expect(
      lines.some((l) => l.startsWith('2026-06-18;Quercine Vie;') && l.endsWith(';Payé;3000000')),
    ).toBe(true)
    // A name a spreadsheet would read as a formula is written as text.
    await kit.db
      .update(t.organisation)
      .set({ legalName: '=HYPERLINK("x")' })
      .where(eq(t.organisation.legalName, 'Quercine Vie'))
    try {
      const raw = value(await exportOperations(kit.db, team, vie, {}, 'csv', 'fr')).bytes.toString()
      expect(raw.includes(';"\'=HYPERLINK(""x"")";')).toBe(true)
      expect(raw.includes(';=HYPERLINK')).toBe(false)
    } finally {
      await kit.db
        .update(t.organisation)
        .set({ legalName: 'Quercine Vie' })
        .where(eq(t.organisation.legalName, '=HYPERLINK("x")'))
    }
  })
  it('counts the units a paid call issued beside a distribution (#636)', async () => {
    // LP 3's Ormelune Investissements holds VDL VIII I by three paid calls only (#618): its
    // distribution is paid on those units, and gives its amount per unit.
    const lp3 = seedId('holder', 'lp3-entity')
    const middle = (await kit.middle()).rights
    const { items } = value(await listOperations(kit.db, middle, lp3, { limit: 100 }))
    const calls = items.filter((i) => i.type === 'capital_call')
    // The distribution paid 15 days before the last NAV (#618's « 15/09/2026 »).
    const paidOn = dayPlus(lastQuarterEnd(parisDay(new Date())), -15)
    const distribution = items.find((i) => i.type === 'distribution' && i.date === paidOn)
    expect(distribution === undefined).toBe(false)
    expect(calls.length).toBeGreaterThan(0)
    const before = calls
      .filter((c) => c.date <= (distribution?.date as string))
      .reduce((n, c) => n + (c.unitsScaled ?? 0), 0)
    expect(before).toBeGreaterThan(0)
    expect(distribution?.heldScaled).toBe(before)
    expect(typeof distribution?.cumulative?.perUnit).toBe('string')
  })
})

describe('the statement of operations as a PDF', () => {
  it('is a person’s, named by its day and language; an LP team exports a CSV', async () => {
    const client = (await kit.client()).rights
    const at = new Date('2026-11-30T17:45:00Z')
    const fr = value(await exportOperations(kit.db, client, CLIENT_HOLDER, {}, 'pdf', 'fr', at))
    expect([fr.bytes.subarray(0, 5).toString(), fr.type, fr.filename]).toEqual([
      '%PDF-',
      'application/pdf',
      'Releve-operations-2026-11-30.pdf',
    ])
    const en = value(
      await exportOperations(kit.db, client, CLIENT_HOLDER, { year: '2026' }, 'pdf', 'en', at),
    )
    expect(en.filename).toBe('Transactions-statement-2026-11-30.pdf')
    const team = await kit.rights(user('lp2-admin'), 'investor')
    const vie = seedId('holder', 'lp2-vie')
    expect(refusal(await exportOperations(kit.db, team, vie, {}, 'pdf', 'fr'))).toMatchObject({
      status: 400,
      fields: { format: 'not_for_this_holder' },
    })
    // Addressed to her: not her firm's to print, nor staff's.
    for (const who of [(await kit.adviser()).rights, (await kit.middle()).rights]) {
      expect(
        refusal(await exportOperations(kit.db, who, CLIENT_HOLDER, {}, 'pdf', 'fr')),
      ).toMatchObject({ status: 400, fields: { format: 'not_for_this_holder' } })
    }
  })

  it('names the investor, the adviser and the filters, and holds the lines the filters keep', async () => {
    const client = (await kit.client()).rights
    const { items } = await all(client)
    const fund = items.find((i) => i.example)?.fund as { id: string; name: string }
    const kept = items.filter((i) => i.fund.id === fund.id)
    const facts = await statementOfOperations(
      kit.db,
      CLIENT_HOLDER,
      { fund: fund.id },
      kept,
      items,
      'fr',
      new Date('2026-11-30T17:45:00Z'),
    )
    expect(facts.investor).toMatchObject({ civility: 'Mme', lastName: 'Vasseur' })
    expect(facts.investor.address?.city).toBe('Lyon')
    expect(facts.adviser).toEqual({ name: 'Julien Abadie', firm: 'Hélianthe Patrimoine' })
    expect(facts.filters).toEqual({ fund: fund.name, type: null, year: null })
    expect(facts.items.map((i) => i.id)).toEqual(kept.map((i) => i.id))
    const typed = await statementOfOperations(
      kit.db,
      CLIENT_HOLDER,
      { type: 'distribution', year: '2026' },
      [],
      items,
      'en',
      new Date(),
    )
    expect(typed.filters).toEqual({ fund: null, type: 'Distribution', year: '2026' })
  })
})

describe('a firm’s view of a class she bought alone and was called in (#636)', () => {
  it('shares a distribution by the units the firm reads, a call’s included', async () => {
    const [growth] = await kit.db
      .select({ id: t.shareClass.id, fundId: t.shareClass.fundId })
      .from(t.shareClass)
      .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
      .where(eq(t.fund.code, 'onevest-scale-up-fund-iv'))
      .limit(1)
    const classId = growth?.id as string
    const [{ shown } = { shown: false }] = await kit.db
      .select({ shown: t.holder.directOrdersShown })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    // Her direct order of 1 unit, then a paid call of 3 units, then a distribution of 400 €:
    // her firm reads the call's 3 units of 4, so 300 € of it.
    const [direct] = await kit.db
      .insert(t.subscription)
      .values({
        reference: 'SOUS-TEST-DIRECT-CALL',
        holderId: CLIENT_HOLDER,
        fundId: growth?.fundId as string,
        shareClassId: classId,
        channel: 'direct',
        status: 'units_issued',
        ownerRole: 'investor',
        initiatorUserId: PEOPLE.client,
        amount: 10_000,
      })
      .returning({ id: t.subscription.id })
    const ops = await kit.db
      .insert(t.operation)
      .values([
        {
          holderId: CLIENT_HOLDER,
          shareClassId: classId,
          type: 'subscription' as const,
          subscriptionId: direct?.id,
          unitsScaled: 1_000,
          amount: 10_000,
          valueDate: '2026-01-10',
        },
        {
          holderId: CLIENT_HOLDER,
          shareClassId: classId,
          type: 'capital_call' as const,
          unitsScaled: 3_000,
          amount: 30_000,
          valueDate: '2026-02-10',
        },
        {
          holderId: CLIENT_HOLDER,
          shareClassId: classId,
          type: 'distribution' as const,
          unitsScaled: 0,
          amount: 40_000,
          valueDate: '2026-03-10',
        },
      ])
      .returning({ id: t.operation.id })
    const [position] = await kit.db
      .insert(t.position)
      .values({ holderId: CLIENT_HOLDER, shareClassId: classId, unitsScaled: 4_000, cost: 40_000 })
      .returning({ id: t.position.id })
    await kit.db
      .update(t.holder)
      .set({ directOrdersShown: false })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    try {
      const adviser = await kit.adviser()
      const read = value(await listPositions(kit.db, adviser.rights, CLIENT_HOLDER))
      const line = read.positions.find((p) => p.shareClass.id === classId)
      expect(line?.operations.map((o) => [o.type, o.amount])).toEqual([
        ['capital_call', 30_000],
        ['distribution', 30_000],
      ])
      expect(line?.unitsScaled).toBe(3_000)
    } finally {
      await kit.db.delete(t.position).where(eq(t.position.id, position?.id as string))
      await kit.db.delete(t.operation).where(
        inArray(
          t.operation.id,
          ops.map((o) => o.id),
        ),
      )
      await kit.db.delete(t.subscription).where(eq(t.subscription.id, direct?.id as string))
      await kit.db
        .update(t.holder)
        .set({ directOrdersShown: shown })
        .where(eq(t.holder.id, CLIENT_HOLDER))
    }
  })
})
