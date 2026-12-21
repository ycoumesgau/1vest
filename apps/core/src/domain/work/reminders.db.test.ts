import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { runFileSchedule } from '../files/reviews'
import { shareClassId } from '../seed/funds'
import { act, createDraft } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, value } from '../test-kit'
import { ESCALATION_TASK } from './reminders'

/**
 * Foundations 7.4, rule 7: an owner who does not act gets a reminder (N12, E9); after a set
 * delay a task goes to the adviser or the middle office. A request unanswered at its due date
 * escalates to the adviser, then to the middle office (back-office PRD 5.3). Default delays:
 * a reminder after 7 days, the escalation after 14.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const start = Date.now()
const at = (days: number) => new Date(start + days * 86_400_000 + 3_600_000)

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const run = async (days: number) =>
  value(await runFileSchedule(kit.db, await kit.as(PEOPLE.admin, 'backoffice', at(days))))
const reminders = async (subjectId: string, to: string) =>
  (
    await kit.db
      .select({ id: t.notification.id })
      .from(t.notification)
      .where(
        and(
          eq(t.notification.subjectId, subjectId),
          eq(t.notification.code, 'N12'),
          eq(t.notification.recipientUserId, to),
        ),
      )
  ).length
const escalations = async (subscriptionId: string) =>
  kit.db
    .select({ role: t.task.role, firm: t.task.adviserFirmId })
    .from(t.task)
    .where(and(eq(t.task.subscriptionId, subscriptionId), eq(t.task.kind, ESCALATION_TASK)))

describe('an owner who does not act', () => {
  it('is reminded once, then the adviser gets a task (investor waited on)', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    await run(6)
    expect(await reminders(draft.id, PEOPLE.client)).toBe(0)
    await run(8)
    await run(9)
    expect(await reminders(draft.id, PEOPLE.client)).toBe(1)
    expect(await escalations(draft.id)).toEqual([])
    await run(15)
    await run(16)
    const tasks = await escalations(draft.id)
    expect(tasks.length).toBe(1)
    expect(tasks[0]?.firm !== null && tasks[0]?.role === null).toBe(true)
    expect(await reminders(draft.id, PEOPLE.adviser)).toBe(1)
  })

  it('is reminded at a request’s due date, then the adviser, then the middle office', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    value(
      await act(kit.db, await kit.middle(), signed.id, 'request_info', {
        subject: 'Justificatif de domicile',
        addressee: 'investor',
      }),
    )
    const [request] = await kit.db
      .select({ id: t.request.id })
      .from(t.request)
      .where(eq(t.request.subscriptionId, signed.id))
    const id = request?.id as string
    await run(6)
    expect(await reminders(id, PEOPLE.client)).toBe(0)
    await run(8)
    expect([await reminders(id, PEOPLE.client), await reminders(id, PEOPLE.adviser)]).toEqual([
      1, 0,
    ])
    await run(15)
    expect(await reminders(id, PEOPLE.adviser)).toBe(1)
    expect(await escalations(signed.id)).toEqual([])
    await run(22)
    await run(23)
    expect(await escalations(signed.id)).toEqual([{ role: 'middle_office', firm: null }])
  })
})
