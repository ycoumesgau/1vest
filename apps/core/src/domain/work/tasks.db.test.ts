import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { listTasks } from '../reads'
import { menuCounts } from '../reads/counts'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { assignTask, listStaff, takeTask } from './tasks'

/**
 * A task of the work queue, taken or given to another member of its team (BO-10; owner,
 * 29 November 2026): the team only, a member only, an open task only; the new holder is told,
 * the history keeps who gave it, to whom and why.
 */
let kit: Kit
const FILE = seedId('investor_file', 'client-1')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const task = async (role: 'compliance' | 'middle_office') => {
  const [row] = await kit.db
    .insert(t.task)
    .values({ kind: 'review_file', role, investorFileId: FILE })
    .returning()
  return row as typeof t.task.$inferSelect
}
const compliance2 = () => kit.as(PEOPLE.compliance2, 'backoffice')

describe('a task taken or given (BO-10)', () => {
  it('is taken by a member of its team, and given to another with a reason', async () => {
    const x = await task('compliance')
    const taken = value(await takeTask(kit.db, await kit.compliance(), x.id))
    expect(taken.assigneeUserId).toBe(PEOPLE.compliance)
    const given = value(
      await assignTask(kit.db, await kit.compliance(), x.id, {
        userId: PEOPLE.compliance2,
        reason: 'Second regard demandé',
      }),
    )
    expect([given.assigneeUserId, given.status, given.kind]).toEqual([
      PEOPLE.compliance2,
      'open',
      'review_file',
    ])
    const lines = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectType, 'task'), eq(t.timelineEvent.subjectId, x.id)))
      .orderBy(t.timelineEvent.seq)
    expect(lines.map((l) => [l.action, l.actorUserId, l.reason, l.visibleToClient])).toEqual([
      ['task.taken', PEOPLE.compliance, null, 'no'],
      ['task.assigned', PEOPLE.compliance, 'Second regard demandé', 'no'],
    ])
    expect(lines[1]?.after).toEqual({ assigneeUserId: PEOPLE.compliance2 })
    expect(lines[1]?.holderId).toBe(seedId('holder', 'client-1'))
    // The new holder is told; whoever took it for themselves is not.
    const told = async (userId: string) =>
      (
        await kit.db
          .select({ code: t.notification.code })
          .from(t.notification)
          .where(
            and(eq(t.notification.subjectId, x.id), eq(t.notification.recipientUserId, userId)),
          )
      ).map((n) => n.code)
    expect([await told(PEOPLE.compliance2), await told(PEOPLE.compliance)]).toEqual([['TASK'], []])
    // In the app and by e-mail, as D3 v238 draws the default for « Tâches » (BO-10).
    const sent = await kit.db
      .select({ template: t.outboxMessage.template })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientUserId, PEOPLE.compliance2))
    expect(sent).toEqual([{ template: 'notice.E5' }])
    // The work queue says who holds it and what it is about.
    const row = value(await listTasks(kit.db, (await compliance2()).rights)).find(
      (r) => r.id === x.id,
    )
    expect(row).toMatchObject({
      assignee: { id: PEOPLE.compliance2, name: expect.any(String) },
      subject: { kind: 'investor_file', id: FILE, label: 'Camille Vasseur' },
    })
  })

  it('names the order of a task about an order, and the order of a task about its payment', async () => {
    const [order] = await kit.db
      .select({ id: t.subscription.id, reference: t.subscription.reference })
      .from(t.subscription)
      .limit(1)
    const [payment] = await kit.db
      .insert(t.payment)
      .values({
        subscriptionId: order?.id as string,
        direction: 'incoming',
        expectedAmount: 100,
        method: 'transfer',
        reference: 'DEMO-TACHE',
        status: 'expected',
      })
      .returning({ id: t.payment.id })
    const [onOrder, onPayment] = await kit.db
      .insert(t.task)
      .values([
        { kind: 'check_subscription', role: 'middle_office', subscriptionId: order?.id },
        {
          kind: 'payment_mismatch',
          role: 'middle_office',
          subscriptionId: order?.id,
          paymentId: payment?.id,
        },
      ])
      .returning({ id: t.task.id })
    const rows = value(await listTasks(kit.db, (await kit.middle()).rights))
    expect(rows.find((r) => r.id === onOrder?.id)).toMatchObject({
      assignee: null,
      subject: { kind: 'subscription', id: order?.id, label: order?.reference },
    })
    expect(rows.find((r) => r.id === onPayment?.id)?.subject).toEqual({
      kind: 'payment',
      id: payment?.id,
      label: order?.reference,
    })
  })

  it('is refused to someone outside its team, to a stranger, and once done', async () => {
    const x = await task('compliance')
    // The middle office is not of the team: the task does not exist for it.
    expect(refusal(await takeTask(kit.db, await kit.middle(), x.id))).toMatchObject({
      status: 404,
    })
    expect(refusal(await takeTask(kit.db, await kit.adviser(), x.id))).toMatchObject({
      status: 404,
    })
    // Given to someone outside the team, or to no one.
    for (const [userId, field] of [
      [PEOPLE.middle, 'not_in_team'],
      [42, 'required'],
    ] as const) {
      expect(
        refusal(await assignTask(kit.db, await kit.compliance(), x.id, { userId })),
      ).toMatchObject({ error: 'invalid', fields: { userId: field } })
    }
    // A reason is bounded; a task a colleague holds is given on, not taken.
    expect(
      refusal(
        await assignTask(kit.db, await kit.compliance(), x.id, {
          userId: PEOPLE.compliance2,
          reason: 'x'.repeat(1001),
        }),
      ),
    ).toMatchObject({ fields: { reason: 'invalid' } })
    value(await takeTask(kit.db, await compliance2(), x.id))
    expect(refusal(await takeTask(kit.db, await kit.compliance(), x.id))).toMatchObject({
      error: 'wrong_status',
      current: 'assigned',
    })
    value(await takeTask(kit.db, await compliance2(), x.id))
    await kit.db.update(t.task).set({ assigneeUserId: null }).where(eq(t.task.id, x.id))
    await kit.db.update(t.task).set({ status: 'done' }).where(eq(t.task.id, x.id))
    expect(refusal(await takeTask(kit.db, await kit.compliance(), x.id))).toMatchObject({
      error: 'wrong_status',
      current: 'done',
    })
    const unchanged = await kit.db.select().from(t.task).where(eq(t.task.id, x.id))
    expect(unchanged[0]?.assigneeUserId).toBe(null)
  })

  it('never takes a task a colleague takes at the same moment', async () => {
    const x = await task('compliance')
    // A colleague's take holds the row, uncommitted, while the session takes the task: the
    // session's take waits on the lock, then reads the colleague as the holder.
    let pending: ReturnType<typeof takeTask> | undefined
    await kit.db.transaction(async (tx) => {
      await tx.update(t.task).set({ assigneeUserId: PEOPLE.compliance2 }).where(eq(t.task.id, x.id))
      pending = takeTask(kit.db, await kit.compliance(), x.id)
      await new Promise((done) => setTimeout(done, 400))
    })
    expect(refusal(await (pending as ReturnType<typeof takeTask>))).toMatchObject({
      error: 'wrong_status',
      current: 'assigned',
    })
    const [row] = await kit.db.select().from(t.task).where(eq(t.task.id, x.id))
    expect(row?.assigneeUserId).toBe(PEOPLE.compliance2)
  })

  it('reads a task of no team to the person it is given to only', async () => {
    const [x] = await kit.db
      .insert(t.task)
      .values({ kind: 'test.personal', role: null, assigneeUserId: PEOPLE.compliance2 })
      .returning()
    try {
      const listed = async (rights: Awaited<ReturnType<typeof compliance2>>['rights']) =>
        value(await listTasks(kit.db, rights)).some((r) => r.id === x?.id)
      const counted = async (rights: Awaited<ReturnType<typeof compliance2>>['rights']) =>
        value(await menuCounts(kit.db, rights)).sections.queue?.kinds['test.personal']
      const theirs = (await compliance2()).rights
      const colleague = (await kit.compliance()).rights
      expect([await listed(theirs), await listed(colleague)]).toEqual([true, false])
      expect([await counted(theirs), await counted(colleague)]).toEqual([1, undefined])
    } finally {
      await kit.db.delete(t.task).where(eq(t.task.id, x?.id as string))
    }
  })

  it('lists the members of the session’s own teams only', async () => {
    const team = value(await listStaff(kit.db, (await kit.compliance()).rights, 'compliance'))
    expect(team.map((m) => m.id).sort()).toEqual([PEOPLE.compliance, PEOPLE.compliance2].sort())
    expect(
      value(await listStaff(kit.db, (await kit.compliance()).rights, 'middle_office')),
    ).toEqual([])
    expect(refusal(await listStaff(kit.db, (await kit.compliance()).rights, 'chef'))).toMatchObject(
      { fields: { role: 'unknown' } },
    )
    expect(refusal(await listStaff(kit.db, (await kit.adviser()).rights, 'compliance'))).toEqual({
      ok: false,
      status: 404,
    })
  })

  it('stops at a revoked role or a disabled account', async () => {
    const x = await task('compliance')
    value(await assignTask(kit.db, await kit.compliance(), x.id, { userId: PEOPLE.compliance2 }))
    const revoke = (at: Date | null) =>
      kit.db
        .update(t.staffRole)
        .set({ revokedAt: at })
        .where(and(eq(t.staffRole.userId, PEOPLE.compliance2), eq(t.staffRole.role, 'compliance')))
    await revoke(new Date())
    try {
      // The former member, now of the middle office, no longer reads the task given to them, nor
      // counts it in the menu, nor counts as of the team.
      const [added] = await kit.db
        .insert(t.staffRole)
        .values({ userId: PEOPLE.compliance2, role: 'middle_office' })
        .returning({ id: t.staffRole.id })
      try {
        const theirs = await kit.as(PEOPLE.compliance2, 'backoffice')
        expect(value(await listTasks(kit.db, theirs.rights)).some((r) => r.id === x.id)).toBe(false)
        const queue = async (rights: typeof theirs.rights) =>
          value(await menuCounts(kit.db, rights)).sections.queue
        const counted = await queue(theirs.rights)
        const open = await kit.db
          .select({ id: t.task.id })
          .from(t.task)
          .where(and(eq(t.task.role, 'middle_office'), eq(t.task.status, 'open')))
        expect((counted?.block ?? 0) + (counted?.todo ?? 0)).toBe(open.length)
      } finally {
        await kit.db.delete(t.staffRole).where(eq(t.staffRole.id, added?.id as string))
      }
      expect(
        value(await listStaff(kit.db, (await kit.compliance()).rights, 'compliance')).map(
          (m) => m.id,
        ),
      ).toEqual([PEOPLE.compliance])
      expect(
        refusal(
          await assignTask(kit.db, await kit.compliance(), x.id, { userId: PEOPLE.compliance2 }),
        ),
      ).toMatchObject({ fields: { userId: 'not_in_team' } })
    } finally {
      await revoke(null)
    }
    await kit.db
      .update(t.appUser)
      .set({ disabledAt: new Date() })
      .where(eq(t.appUser.id, PEOPLE.compliance2))
    try {
      expect(
        refusal(
          await assignTask(kit.db, await kit.compliance(), x.id, { userId: PEOPLE.compliance2 }),
        ),
      ).toMatchObject({ fields: { userId: 'not_in_team' } })
    } finally {
      await kit.db
        .update(t.appUser)
        .set({ disabledAt: null })
        .where(eq(t.appUser.id, PEOPLE.compliance2))
    }
  })
})

describe('the administration’s count of failed e-mails (#728)', () => {
  it('counts a failed e-mail, never a failed push', async () => {
    const admin = (await kit.as(PEOPLE.admin, 'backoffice')).rights
    const failed = async () =>
      value(await menuCounts(kit.db, admin)).sections.admin?.kinds['outbox.failed'] ?? 0
    const before = await failed()
    const line = (channel: 'email' | 'push') => ({
      channel,
      recipientAddress: channel === 'email' ? 'demo@example.test' : 'device',
      template: 'test',
      sendingApp: 'core',
      status: 'failed' as const,
    })
    const rows = await kit.db
      .insert(t.outboxMessage)
      .values([line('push'), line('push'), line('email')])
      .returning({ id: t.outboxMessage.id })
    try {
      expect(await failed()).toBe(before + 1)
    } finally {
      for (const r of rows) await kit.db.delete(t.outboxMessage).where(eq(t.outboxMessage.id, r.id))
    }
  })
})
