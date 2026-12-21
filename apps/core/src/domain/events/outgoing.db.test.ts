import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { attestationSent } from '../remuneration/attestation-sent'
import { approveStatement } from '../remuneration/backoffice'
import { validateInvoice } from '../remuneration/service'
import { insertLaunchedQuarter } from '../seed'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { listPaymentsToSend } from './reads'
import { sendPayment } from './service'

/**
 * BO-80 « Paiements à envoyer » holds a retrocession statement's payment beside a distribution's
 * (#430, D3 v145 BO-80-a-envoyer): approved by BO-84, it is listed with its firm and its number,
 * and « Simuler l'envoi » sends it through BO-84's « Payer », which pays its statement in the
 * same step. The seed's Hélianthe Q3 2026 statement, « Émis », held for the yearly attestation;
 * Q1 and Q2 paid.
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')
const NADIA = seedId('user', 'adviser-admin')
const Q3 = seedId('retro_statement', 'firm-helianthe:2026-T3')
const Q2 = seedId('retro_statement', 'firm-helianthe:2026-T2')
/** The second middle-office persona: approves, so that who sent is not who approved. */
const THEO = seedId('user', 'staff-middle-office-second')

beforeAll(async () => {
  kit = await openKit()
  // 2026 Q3 is launched in the demo, not seeded (#438): its statement as the seed computes it.
  await insertLaunchedQuarter(kit.db)
}, 180_000)
afterAll(async () => kit?.close())

const middle = () => kit.as(PEOPLE.middle, 'backoffice')
const statementPayment = async () =>
  (await kit.db.select().from(t.payment).where(eq(t.payment.retroStatementId, Q3)))[0]
const statement = async () =>
  (await kit.db.select().from(t.retroStatement).where(eq(t.retroStatement.id, Q3)))[0]

/** Q3 approved at `now`: its invoice validated by the firm, the attestation's hold lifted. */
async function approved(now: Date) {
  value(await validateInvoice(kit.db, await kit.as(NADIA, 'partner'), Q3))
  await attestationSent(kit.db, FIRM, 2026, NADIA)
  await kit.db.update(t.retroStatement).set({ holdReasons: [] }).where(eq(t.retroStatement.id, Q3))
  value(await approveStatement(kit.db, await kit.as(THEO, 'backoffice', now), Q3))
  return (await statementPayment()) as typeof t.payment.$inferSelect
}

/** The day after `day` (YYYY-MM-DD), at 23:30 UTC: already the next day in Paris. */
const lateEvening = (day: string, plus: number) => {
  const d = new Date(`${day}T23:30:00Z`)
  d.setUTCDate(d.getUTCDate() + plus)
  return d
}
const dayPlus = (day: string, plus: number) => {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + plus)
  return d.toISOString().slice(0, 10)
}

describe('a statement approved among the payments to send', () => {
  it('is listed with its firm, its number and the day it was approved, beside the distributions', async () => {
    const mo = await middle()
    const before = value(await listPaymentsToSend(kit.db, mo.rights, { limit: 100 }))
    expect(before.items.some((p) => p.object === 'retro_statement')).toBe(false)
    // Approved late in the evening a day after the last distribution's day (UTC): due the next
    // day in Paris, after every distribution, so that paging must step over them to reach it.
    const lastDay = before.items.at(-1)?.dueDate as string
    expect(lastDay).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const payment = await approved(lateEvening(lastDay, 1))
    const s = await statement()
    const all = value(await listPaymentsToSend(kit.db, mo.rights, { limit: 100 }))
    const row = all.items.find((p) => p.id === payment.id)
    expect(row).toMatchObject({
      object: 'retro_statement',
      status: 'expected',
      reference: 'RETRO-HEL-2026-T3',
      amount: s?.amountWithTax,
      holder: null,
      event: null,
      fund: null,
      firm: { id: FIRM, name: expect.stringMatching(/\S/) },
      statement: {
        id: Q3,
        number: 'HEL-2026-T3',
        periodStart: s?.periodStart,
        periodEnd: s?.periodEnd,
        approvedOn: row?.dueDate,
      },
      sentAt: null,
      sentBy: null,
    })
    // « À payer le » is the Paris day of its approval, not the UTC one.
    expect(row?.dueDate).toBe(dayPlus(lastDay, 2))
    expect(all.items.at(-1)?.id).toBe(payment.id)
    // The seed's distribution to send is still there; soonest due first across both objects.
    expect(all.items.some((p) => p.object === 'distribution')).toBe(true)
    const days = all.items.map((p) => p.dueDate)
    expect(days).toEqual([...days].sort())
    // « Objet » keeps one of them.
    const statements = value(
      await listPaymentsToSend(kit.db, mo.rights, { object: 'retro_statement', limit: 100 }),
    )
    expect(statements.items.map((p) => p.id)).toEqual([payment.id])
    const distributions = value(
      await listPaymentsToSend(kit.db, mo.rights, { object: 'distribution', limit: 100 }),
    )
    expect(distributions.items.every((p) => p.object === 'distribution')).toBe(true)
    expect(distributions.items.length).toBe(all.items.length - 1)
    expect(refusal(await listPaymentsToSend(kit.db, mo.rights, { object: 'call' }))).toMatchObject({
      status: 400,
      fields: { object: 'invalid' },
    })
    // Paged one at a time across both objects: the same rows in the same order.
    const ids: string[] = []
    let cursor: string | null | undefined
    do {
      const one = value(await listPaymentsToSend(kit.db, mo.rights, { limit: 1, cursor }))
      ids.push(...one.items.map((p) => p.id))
      cursor = one.next
    } while (cursor)
    expect(ids).toEqual(all.items.map((p) => p.id))
  })

  it('sorts by the due day across both kinds: one due the day of a distribution sits among them', async () => {
    const mo = await middle()
    const first = value(
      await listPaymentsToSend(kit.db, mo.rights, { object: 'distribution', limit: 100 }),
    ).items[0]?.dueDate as string
    // Approved at noon on the day the first distribution falls due.
    await kit.db
      .update(t.retroStatement)
      .set({ approvedAt: new Date(`${first}T12:00:00Z`) })
      .where(eq(t.retroStatement.id, Q3))
    const all = value(await listPaymentsToSend(kit.db, mo.rights, { limit: 100 }))
    const keyed = all.items.map((p) => `${p.dueDate}|${p.id}`)
    expect(keyed).toEqual([...keyed].sort())
    const row = all.items.find((p) => p.object === 'retro_statement')
    expect(row?.dueDate).toBe(first)
    const ids: string[] = []
    let cursor: string | null | undefined
    do {
      const one = value(await listPaymentsToSend(kit.db, mo.rights, { limit: 1, cursor }))
      ids.push(...one.items.map((p) => p.id))
      cursor = one.next
    } while (cursor)
    expect(ids).toEqual(all.items.map((p) => p.id))
  })

  it("is sent by « Simuler l'envoi », which pays its statement, and read sent, by whom", async () => {
    const mo = await middle()
    const payment = await statementPayment()
    // An account the house has not checked holds it, as BO-84's « Payer » does.
    const [firm] = await kit.db
      .select({ verifiedOn: t.organisation.billingIbanVerifiedOn })
      .from(t.organisation)
      .where(eq(t.organisation.id, FIRM))
    await kit.db
      .update(t.organisation)
      .set({ billingIbanVerifiedOn: null })
      .where(eq(t.organisation.id, FIRM))
    expect(refusal(await sendPayment(kit.db, mo, payment?.id as string))).toMatchObject({
      status: 409,
      gate: 'bank_details_unverified',
    })
    expect((await statementPayment())?.status).toBe('expected')
    await kit.db
      .update(t.organisation)
      .set({ billingIbanVerifiedOn: firm?.verifiedOn ?? null })
      .where(eq(t.organisation.id, FIRM))

    // Compliance, an adviser, a client: never.
    for (const other of [await kit.compliance(), await kit.adviser(), await kit.client()]) {
      expect((await sendPayment(kit.db, other, payment?.id as string)).ok).toBe(false)
    }
    expect((await statementPayment())?.status).toBe('expected')

    const sent = value(await sendPayment(kit.db, mo, payment?.id as string))
    expect([sent.id, sent.status, sent.sentAt instanceof Date]).toEqual([payment?.id, 'sent', true])
    // Its statement is paid in the same step, and the firm told, as BO-84's « Payer » does.
    expect(await statement()).toMatchObject({
      status: 'paid',
      paidOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    })
    const [notice] = await kit.db
      .select({ id: t.notification.id })
      .from(t.notification)
      .where(
        and(
          eq(t.notification.recipientUserId, NADIA),
          eq(t.notification.code, 'RETRO_STATEMENT_PAID'),
          eq(t.notification.subjectId, Q3),
        ),
      )
    expect(notice).toBeTruthy()
    // Not sent twice, by either screen.
    expect(refusal(await sendPayment(kit.db, mo, payment?.id as string))).toMatchObject({
      status: 409,
      current: 'paid',
    })
    // Gone from the payments to send, first among those sent, with who sent it.
    const toSend = value(await listPaymentsToSend(kit.db, mo.rights, { limit: 100 }))
    expect(toSend.items.some((p) => p.id === payment?.id)).toBe(false)
    const done = value(await listPaymentsToSend(kit.db, mo.rights, { status: 'sent', limit: 100 }))
    expect(done.items[0]).toMatchObject({
      id: payment?.id,
      object: 'retro_statement',
      status: 'sent',
      sentBy: { id: PEOPLE.middle, name: expect.stringMatching(/\S/) },
      statement: { number: 'HEL-2026-T3' },
    })
    // The seed's Q2, paid before: listed among those sent, by nobody named.
    const q2 = done.items.find((p) => p.statement?.id === Q2)
    expect(q2).toMatchObject({ object: 'retro_statement', sentBy: null })
  })
})
