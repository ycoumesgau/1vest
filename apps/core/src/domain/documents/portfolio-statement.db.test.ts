import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { listDocuments } from '../reads'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, value } from '../test-kit'
import { portfolioStatementFacts, renderPortfolioStatement } from './portfolio-statement'
import { withSeedDocuments } from './seed-documents'
import { downloadUrl } from './service'
import { memoryStorage } from './storage'

let kit: Kit
beforeAll(async () => {
  kit = await openKit()
})
afterAll(async () => {
  await kit.close()
})

const CLIENT = seedId('holder', 'client-1')
const total = (lines: { value: number | null; paid: number; distributed: number }[]) => ({
  value: lines.reduce((n, l) => n + (l.value ?? 0), 0),
  paid: lines.reduce((n, l) => n + l.paid, 0),
  distributed: lines.reduce((n, l) => n + l.distributed, 0),
})

describe('the portfolio statements of « Mes documents » (D1 suite v11 `DocReleve`)', () => {
  it('lists client 1’s at 30 June and 30 September 2026, and renders one at its first download', async () => {
    const w = await kit.as(PEOPLE.client, 'investor')
    const docs = value(await listDocuments(kit.db, w.rights, CLIENT)) as unknown as {
      id: string
      category: string
      periodEnd: string | null
    }[]
    const statements = docs.filter((d) => d.category === 'statement')
    expect(statements.map((d) => d.periodEnd).sort()).toEqual(['2026-06-30', '2026-09-30'])

    const memory = memoryStorage()
    const store = withSeedDocuments(memory, {
      form: async () => null,
      statement: (holder, asOf) => renderPortfolioStatement(kit.db, holder, asOf),
      eventNotice: async () => null,
      fundReport: async () => null,
      fundTerms: async () => null,
    })
    const [doc] = await kit.db
      .select()
      .from(t.document)
      .where(eq(t.document.id, statements[0]?.id ?? ''))
    value(await downloadUrl(kit.db, w, store, doc?.id ?? ''))
    expect(
      memory.objects
        .get(doc?.storageKey ?? '')
        ?.subarray(0, 4)
        .toString(),
    ).toBe('%PDF')
  })

  it('counts client 1’s positions as the design does, at each date', async () => {
    const june = await portfolioStatementFacts(kit.db, CLIENT, '2026-06-30', '2026-07-03')
    const september = await portfolioStatementFacts(kit.db, CLIENT, '2026-09-30', '2026-10-02')
    expect(total(june?.lines ?? [])).toEqual({
      value: 18_302_341,
      paid: 18_555_584,
      distributed: 787_500,
    })
    expect(total(september?.lines ?? [])).toEqual({
      value: 18_423_665,
      paid: 18_555_584,
      distributed: 787_500,
    })
    expect(june?.adviser?.firm).toBe('Hélianthe Patrimoine')
    // Every line valued at a unit value published by the date.
    for (const line of june?.lines ?? [])
      expect((line.nav?.date ?? '9999') <= '2026-06-30').toBe(true)
  })

  it('renders none at a date the demonstration holds no statement at, nor for an entity', async () => {
    expect(await renderPortfolioStatement(kit.db, CLIENT, '2026-03-31')).toBe(null)
    const [entity] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(and(eq(t.holder.type, 'legal_entity')))
      .limit(1)
    expect(await renderPortfolioStatement(kit.db, entity?.id ?? '', '2026-06-30')).toBe(null)
  })

  it('is not her firm’s while it counts a direct order she hides, read at each request (#253)', async () => {
    const adviser = await kit.as(PEOPLE.adviser, 'partner')
    const staff = await kit.as(PEOPLE.middle, 'backoffice')
    const store = memoryStorage()
    const statementAt = async (asOf: string) =>
      (
        await kit.db
          .select({ id: t.document.id })
          .from(t.document)
          .where(
            and(
              eq(t.document.holderId, CLIENT),
              eq(t.document.category, 'statement'),
              eq(t.document.periodEnd, asOf),
            ),
          )
      )[0]?.id ?? ''
    const june = await statementAt('2026-06-30')
    const september = await statementAt('2026-09-30')
    const reads = async () => [
      (await downloadUrl(kit.db, adviser, store, june)).ok,
      (await downloadUrl(kit.db, adviser, store, september)).ok,
    ]
    expect(await reads()).toEqual([true, true])
    // One of her orders made direct, its units issued on 25 September, after the rows were filed.
    const [op] = await kit.db
      .select({ id: t.operation.id, sub: t.operation.subscriptionId, on: t.operation.valueDate })
      .from(t.operation)
      .where(and(eq(t.operation.holderId, CLIENT), eq(t.operation.type, 'subscription')))
      .limit(1)
    const [order] = await kit.db
      .select({ channel: t.subscription.channel })
      .from(t.subscription)
      .where(eq(t.subscription.id, op?.sub ?? ''))
    try {
      await kit.db
        .update(t.subscription)
        .set({ channel: 'direct' })
        .where(eq(t.subscription.id, op?.sub ?? ''))
      await kit.db
        .update(t.operation)
        .set({ valueDate: '2026-09-25' })
        .where(eq(t.operation.id, op?.id ?? ''))
      // Hidden: the statement of 30 September counts it, the one of 30 June does not.
      expect(await reads()).toEqual([true, false])
      expect((await downloadUrl(kit.db, staff, store, september)).ok).toBe(true)
      await kit.db.update(t.holder).set({ directOrdersShown: true }).where(eq(t.holder.id, CLIENT))
      expect(await reads()).toEqual([true, true])
    } finally {
      await kit.db.update(t.holder).set({ directOrdersShown: false }).where(eq(t.holder.id, CLIENT))
      await kit.db
        .update(t.operation)
        .set({ valueDate: op?.on ?? '' })
        .where(eq(t.operation.id, op?.id ?? ''))
      await kit.db
        .update(t.subscription)
        .set({ channel: order?.channel ?? 'advised' })
        .where(eq(t.subscription.id, op?.sub ?? ''))
    }
  })
})
