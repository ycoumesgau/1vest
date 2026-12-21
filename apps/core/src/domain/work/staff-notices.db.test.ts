import { and, count, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPreferences } from '../account/preferences'
import { getStaffPreferences, setStaffPreference } from '../account/staff-preferences'
import * as t from '../db/schema'
import { listNotifications } from '../reads'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { notify } from '../write'
import { tellLateTasks } from './late-tasks'
import { staffWithRoles, tellStaff } from './staff-notices'

/**
 * BO-10 « Sécurité et préférences » and « Notifications » (D3 v238, #1244), in `core`: a staff
 * member's five categories by two channels, the notices that reach the staff, and a task past its
 * due date told once.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const lines = async (userId: string, code: string) =>
  (
    await kit.db
      .select({ n: count() })
      .from(t.notification)
      .where(and(eq(t.notification.recipientUserId, userId), eq(t.notification.code, code)))
  )[0]?.n ?? 0
const mails = async (userId: string, template: string) =>
  (
    await kit.db
      .select({ n: count() })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientUserId, userId),
          eq(t.outboxMessage.channel, 'email'),
          eq(t.outboxMessage.template, template),
        ),
      )
  )[0]?.n ?? 0
const tell = async (code: 'TASK' | 'STAFF_PAYMENT_RECEIVED') =>
  kit.db.transaction(async (tx) =>
    notify(tx, await kit.compliance(), [PEOPLE.middle], {
      code,
      subjectType: 'holder',
      subjectId: CLIENT_HOLDER,
      target: '/',
    }),
  )

describe('BO-10 « Notifications »: five categories, two channels', () => {
  it('reads each category in the space, by e-mail but answers and operations; staff only', async () => {
    const table = value(await getStaffPreferences(kit.db, await kit.middle()))
    expect(table.categories.map((c) => [c.category, c.inApp, c.email, c.locked])).toEqual([
      ['tasks', true, true, false],
      ['reminders', true, true, false],
      ['responses', true, false, false],
      ['operations', true, false, false],
      ['security', true, true, true],
    ])
    expect(refusal(await getStaffPreferences(kit.db, await kit.adviser()))).toMatchObject({
      status: 403,
    })
  })

  it('switches one box; security cannot be switched off, an unknown box is refused', async () => {
    const w = await kit.compliance()
    const after = value(
      await setStaffPreference(kit.db, w, {
        category: 'operations',
        channel: 'email',
        enabled: true,
      }),
    )
    expect(after.categories.find((c) => c.category === 'operations')?.email).toBe(true)
    expect(
      refusal(
        await setStaffPreference(kit.db, w, {
          category: 'security',
          channel: 'email',
          enabled: false,
        }),
      ),
    ).toMatchObject({ status: 409 })
    for (const body of [
      { category: 'news', channel: 'email', enabled: false },
      { category: 'tasks', channel: 'push', enabled: false },
      { category: 'tasks', channel: 'email', enabled: 'no' },
    ])
      expect(refusal(await setStaffPreference(kit.db, w, body))).toMatchObject({ status: 400 })
    expect(
      refusal(
        await setStaffPreference(kit.db, await kit.adviser(), {
          category: 'tasks',
          channel: 'email',
          enabled: false,
        }),
      ),
    ).toMatchObject({ status: 403 })
  })

  it('sends a task by E5 and an operation in the space alone, until the member says otherwise', async () => {
    const before = {
      task: await lines(PEOPLE.middle, 'TASK'),
      e5: await mails(PEOPLE.middle, 'notice.E5'),
      paid: await lines(PEOPLE.middle, 'STAFF_PAYMENT_RECEIVED'),
      e6: await mails(PEOPLE.middle, 'notice.E6'),
    }
    await tell('TASK')
    await tell('STAFF_PAYMENT_RECEIVED')
    expect(await lines(PEOPLE.middle, 'TASK')).toBe(before.task + 1)
    expect(await mails(PEOPLE.middle, 'notice.E5')).toBe(before.e5 + 1)
    expect(await lines(PEOPLE.middle, 'STAFF_PAYMENT_RECEIVED')).toBe(before.paid + 1)
    expect(await mails(PEOPLE.middle, 'notice.E6')).toBe(before.e6)
    const w = await kit.middle()
    value(
      await setStaffPreference(kit.db, w, { category: 'tasks', channel: 'email', enabled: false }),
    )
    value(
      await setStaffPreference(kit.db, w, { category: 'tasks', channel: 'in_app', enabled: false }),
    )
    value(
      await setStaffPreference(kit.db, w, {
        category: 'operations',
        channel: 'email',
        enabled: true,
      }),
    )
    await tell('TASK')
    await tell('STAFF_PAYMENT_RECEIVED')
    expect(await lines(PEOPLE.middle, 'TASK')).toBe(before.task + 1)
    expect(await mails(PEOPLE.middle, 'notice.E5')).toBe(before.e5 + 1)
    expect(await mails(PEOPLE.middle, 'notice.E6')).toBe(before.e6 + 1)
    for (const [category, channel, enabled] of [
      ['tasks', 'email', true],
      ['tasks', 'in_app', true],
      ['operations', 'email', false],
    ] as const)
      value(await setStaffPreference(kit.db, w, { category, channel, enabled }))
  })

  it('names a staff line’s category and client; tells the role, never the one who acted', async () => {
    const middle = await kit.middle()
    const ids = await kit.db.transaction((tx) => staffWithRoles(tx, ['middle_office']))
    expect(ids.includes(PEOPLE.middle)).toBe(true)
    expect(ids.includes(PEOPLE.compliance)).toBe(false)
    const before = await lines(PEOPLE.middle, 'STAFF_CONTACT_CHANGED')
    await kit.db.transaction((tx) =>
      tellStaff(tx, middle, ['middle_office'], {
        code: 'STAFF_CONTACT_CHANGED',
        subjectType: 'holder',
        subjectId: CLIENT_HOLDER,
        target: `/investisseurs/${CLIENT_HOLDER}`,
      }),
    )
    expect(await lines(PEOPLE.middle, 'STAFF_CONTACT_CHANGED')).toBe(before)
    await kit.db.transaction(async (tx) =>
      tellStaff(tx, await kit.compliance(), ['middle_office'], {
        code: 'STAFF_CONTACT_CHANGED',
        subjectType: 'holder',
        subjectId: CLIENT_HOLDER,
        target: `/investisseurs/${CLIENT_HOLDER}`,
        params: { firm: 'Hélianthe Patrimoine' },
      }),
    )
    const page = value(await listNotifications(kit.db, middle.rights))
    const line = page.items.find((n) => n.code === 'STAFF_CONTACT_CHANGED') as
      | { group: string | null; client: string | null; params: Record<string, string> }
      | undefined
    expect(line?.group).toBe('responses')
    expect(typeof line?.client === 'string' && line.client.length > 0).toBe(true)
    expect(line?.params.firm).toBe('Hélianthe Patrimoine')
  })
})

describe('BO-10 « Profil »', () => {
  it('names the member’s address and the administration that holds it; an admin holds it', async () => {
    const mine = value(await getPreferences(kit.db, await kit.middle())) as {
      staff?: { email: string; admin: string | null }
    }
    expect(mine.staff?.email.includes('@')).toBe(true)
    expect(typeof mine.staff?.admin === 'string' && mine.staff.admin !== 'self').toBe(true)
    const admin = value(await getPreferences(kit.db, await kit.as(PEOPLE.admin, 'backoffice'))) as {
      staff?: { admin: string | null }
    }
    expect(admin.staff?.admin).toBe('self')
    const adviser = value(await getPreferences(kit.db, await kit.adviser())) as { staff?: unknown }
    expect(adviser.staff).toBe(undefined)
  })
})

describe('D3 v238 « Relances et retards »: a task past its due date', () => {
  it('is told once to its assignee, and to its role while nobody took it', async () => {
    const middle = await kit.middle()
    const past = new Date(middle.now.getTime() - 86_400_000)
    const [mine, unassigned, later] = await kit.db
      .insert(t.task)
      .values([
        {
          kind: 'check_subscription',
          role: 'middle_office',
          assigneeUserId: PEOPLE.middle,
          dueAt: past,
        },
        { kind: 'review_file', role: 'compliance', dueAt: past },
        {
          kind: 'check_subscription',
          role: 'middle_office',
          assigneeUserId: PEOPLE.middle,
          dueAt: new Date(middle.now.getTime() + 86_400_000),
        },
      ])
      .returning({ id: t.task.id })
    const about = async (id: string | undefined, userId: string) =>
      (
        await kit.db
          .select({ n: count() })
          .from(t.notification)
          .where(
            and(
              eq(t.notification.code, 'TASK_LATE'),
              eq(t.notification.subjectId, id as string),
              eq(t.notification.recipientUserId, userId),
            ),
          )
      )[0]?.n ?? 0
    const sys = await kit.as(PEOPLE.admin, 'backoffice')
    await kit.db.transaction((tx) => tellLateTasks(tx, sys))
    await kit.db.transaction((tx) => tellLateTasks(tx, sys))
    expect(await about(mine?.id, PEOPLE.middle)).toBe(1)
    expect(await about(unassigned?.id, PEOPLE.compliance)).toBe(1)
    expect(await about(unassigned?.id, PEOPLE.middle)).toBe(0)
    expect(await about(later?.id, PEOPLE.middle)).toBe(0)
  })

  it('is told once even when the space is switched off and only the e-mail goes', async () => {
    const middle = await kit.middle()
    value(
      await setStaffPreference(kit.db, middle, {
        category: 'reminders',
        channel: 'in_app',
        enabled: false,
      }),
    )
    const [task] = await kit.db
      .insert(t.task)
      .values({
        kind: 'check_subscription',
        role: 'middle_office',
        assigneeUserId: PEOPLE.middle,
        dueAt: new Date(middle.now.getTime() - 86_400_000),
      })
      .returning({ id: t.task.id })
    const mails = async () =>
      (
        await kit.db
          .select({ n: count() })
          .from(t.outboxMessage)
          .where(
            and(
              eq(t.outboxMessage.recipientUserId, PEOPLE.middle),
              sql`${t.outboxMessage.params}->>'code' = 'TASK_LATE'`,
            ),
          )
      )[0]?.n ?? 0
    const before = await mails()
    const sys = await kit.as(PEOPLE.admin, 'backoffice')
    for (let night = 0; night < 3; night++) await kit.db.transaction((tx) => tellLateTasks(tx, sys))
    // One e-mail over three nights, no line in the space, one row that it was told.
    expect((await mails()) - before).toBe(1)
    const lines = await kit.db
      .select({ n: count() })
      .from(t.notification)
      .where(eq(t.notification.subjectId, task?.id as string))
    expect(lines[0]?.n).toBe(0)
    const told = await kit.db
      .select({ n: count() })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, task?.id as string))
    expect(told[0]?.n).toBe(1)
    value(
      await setStaffPreference(kit.db, middle, {
        category: 'reminders',
        channel: 'in_app',
        enabled: true,
      }),
    )
  })
})
