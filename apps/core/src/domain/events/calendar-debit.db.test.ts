import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import { accountChanged } from '../payments/account'
import { addBusinessDays, parisDay } from '../payments/calendar'
import { simulateIncoming } from '../payments/service'
import { shareClassId } from '../seed/funds'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, value } from '../test-kit'
import { write, writer } from '../write'
import { type CalendarInput, type CalendarItem, listCalendar } from './calendar'

/**
 * INV-27 and PAR-27: a subscription's direct debit, on the day it is planned (the owner,
 * 14 December 2026: « au moment où je vais être prélevé, il faudrait que je le sache dans mon
 * calendrier »), planned then collected; one sent back leaves the calendar.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const DEBIT = { paymentMethod: 'direct_debit' }

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const items = async (
  rights: Awaited<ReturnType<Kit['rights']>>,
  input: CalendarInput = {},
): Promise<CalendarItem[]> =>
  value(await listCalendar(kit.db, rights, { limit: 100, ...input })).items
const client = () => kit.rights(PEOPLE.client, 'investor')
const adviser = () => kit.rights(PEOPLE.adviser, 'partner')
const debitsOf = (list: CalendarItem[], subscriptionId: string) =>
  list.filter((i) => i.kind === 'debit' && i.subjectId === subscriptionId)

async function approvedByDebit(answers: Record<string, unknown> = DEBIT) {
  const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000, answers })
  const now = new Date()
  const approved = value(await kit.check(await kit.as(PEOPLE.middle, 'backoffice', now), signed.id))
  expect(approved.status).toBe('approved')
  return { id: signed.id, plannedOn: addBusinessDays(parisDay(now), 2) }
}

describe('a subscription’s direct debit in the calendar', () => {
  it('is dated the day it is planned, with its amount, for the holder and her adviser', async () => {
    const order = await approvedByDebit()
    const [mine] = debitsOf(await items(await client()), order.id)
    expect(mine).toMatchObject({
      kind: 'debit',
      date: order.plannedOn,
      status: 'debit_planned',
      amount: 2_500_000,
      example: false,
      subscription: { shareClass: 'A' },
      holder: { id: CLIENT_HOLDER },
    })
    expect(mine?.fund?.name).toBeTruthy()
    // The firm reads the advised order's debit too, on the same day.
    const [theirs] = debitsOf(await items(await adviser()), order.id)
    expect([theirs?.date, theirs?.status]).toEqual([order.plannedOn, 'debit_planned'])
    // The kind filters it; another kind leaves it out; a period without its day too.
    expect(debitsOf(await items(await client(), { kind: 'debit' }), order.id).length).toBe(1)
    expect(debitsOf(await items(await client(), { kind: 'distribution' }), order.id).length).toBe(0)
    expect(
      debitsOf(await items(await client(), { from: addBusinessDays(order.plannedOn, 1) }), order.id)
        .length,
    ).toBe(0)
  })

  it('reads « Prélevé » once collected, « Non abouti » once sent back, on its day', async () => {
    const order = await approvedByDebit()
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'debit_collected'))
    expect(debitsOf(await items(await client()), order.id).map((i) => i.status)).toEqual([
      'debit_collected',
    ])
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'debit_rejected'))
    expect(debitsOf(await items(await client()), order.id).map((i) => [i.status, i.date])).toEqual([
      ['debit_rejected', order.plannedOn],
    ])
  })

  it('a firm reads neither « Non abouti » nor an order its client made alone', async () => {
    const order = await approvedByDebit()
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'debit_collected'))
    value(await simulateIncoming(kit.db, await kit.middle(), order.id, 'debit_rejected'))
    expect(debitsOf(await items(await adviser()), order.id)).toEqual([])
    const advised = await approvedByDebit()
    await kit.db
      .update(t.subscription)
      .set({ adviserFirmId: null })
      .where(eq(t.subscription.id, advised.id))
    expect(debitsOf(await items(await adviser()), advised.id)).toEqual([])
    expect(debitsOf(await items(await client()), advised.id).length).toBe(1)
  })

  it('leaves the calendar once its order ended without units', async () => {
    const order = await approvedByDebit()
    await kit.db
      .update(t.subscription)
      .set({ status: 'cancelled' })
      .where(eq(t.subscription.id, order.id))
    expect(debitsOf(await items(await client()), order.id)).toEqual([])
  })

  it('a visitor’s order is hers alone, in the list and in one client’s read', async () => {
    const order = await approvedByDebit()
    const A = randomUUID()
    await kit.db.update(t.subscription).set({ visitorId: A }).where(eq(t.subscription.id, order.id))
    const as = <T>(visitor: string, fn: () => Promise<T>) =>
      withVisitor({ visitor, run: null, others: false }, fn)
    const seen = async (input: CalendarInput) =>
      debitsOf(await items(await client(), input), order.id).length
    expect(await as(A, () => seen({}))).toBe(1)
    expect(await as(randomUUID(), () => seen({}))).toBe(0)
    expect(await as(randomUUID(), () => seen({ holderId: CLIENT_HOLDER }))).toBe(0)
  })

  it('a firm reads no amount: D2 shows none', async () => {
    const order = await approvedByDebit()
    const [line] = debitsOf(await items(await adviser()), order.id)
    expect([line?.status, line?.amount]).toEqual(['debit_planned', null])
  })

  it('a transfer has no date to show', async () => {
    const order = await approvedByDebit({ paymentMethod: 'transfer' })
    const [payment] = await kit.db
      .select({ method: t.payment.method })
      .from(t.payment)
      .where(eq(t.payment.subscriptionId, order.id))
    expect(payment?.method).toBe('transfer')
    expect(debitsOf(await items(await client()), order.id)).toEqual([])
  })

  // Last: the change of account ends every mandate of client 1 in force.
  it('reads « Suspendu » at the day it was planned on, once its account changed', async () => {
    const order = await approvedByDebit()
    const ended = await write(kit.db, async (tx) =>
      accountChanged(tx, writer(await client()), CLIENT_HOLDER, {
        iban: 'FR29 0000 0000 0000 0000 0001 234',
        holder: 'Titulaire Démo',
      }),
    )
    expect(ended).toBeGreaterThan(0)
    const [payment] = await kit.db
      .select({ plannedOn: t.payment.plannedOn, mandate: t.payment.mandate })
      .from(t.payment)
      .where(eq(t.payment.subscriptionId, order.id))
    expect([payment?.plannedOn, payment?.mandate]).toEqual([null, null])
    expect(debitsOf(await items(await client()), order.id).map((i) => [i.status, i.date])).toEqual([
      ['debit_suspended', order.plannedOn],
    ])
  })
})
