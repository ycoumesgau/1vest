import { and, desc, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PROFILES_PER_IP_PER_HOUR, PROFILES_PER_VISITOR_PER_HOUR } from '../domain/auth/demo'
import * as t from '../domain/db/schema'
import { RESTRICTION_TASK } from '../domain/files/reviews'
import { shareClassId } from '../domain/seed/funds'
import { seedId } from '../domain/seed/ids'
import { ESCALATION_TASK } from '../domain/work/reminders'
import { type Json, openRoutes, type RouteKit } from './route-kit'

/**
 * What the portals' foundation asks of `core` (issue #135): the demo profiles of the sign-in
 * screens, which open a session of their own audience only, and the menu's counts (issue #132).
 */
const KEY = 'p'.repeat(40)
let kit: RouteKit

beforeAll(async () => {
  kit = await openRoutes()
  vi.stubEnv('PORTAL_KEY', KEY)
  vi.stubEnv('DEMO_PROFILES', 'on')
  // The mailbox the seed was written with (`openRoutes`).
  vi.stubEnv('DEMO_MAILBOX', 'demo.mailbox@example.test')
}, 240_000)
afterAll(async () => {
  await kit?.close()
})

type Profile = { key: string; name: string; audience: string; role: string; place: string | null }

// Each call comes from its own address, unless a test names one: the door's limit counts per IP.
let visitor = 0
async function portal(
  method: 'GET' | 'POST',
  audience: string,
  body?: unknown,
  ip?: string,
  mark?: string,
) {
  visitor += 1
  const module = (await import('../app/v1/auth/[audience]/profiles/route')) as unknown as Record<
    string,
    (r: Request, c: unknown) => Promise<Response>
  >
  const request = new Request(`http://core.test/v1/auth/${audience}/profiles`, {
    method,
    headers: {
      'x-portal-key': KEY,
      'content-type': 'application/json',
      'x-client-ip': ip ?? `198.51.100.${visitor % 250}`,
      ...(mark ? { 'x-visitor': mark } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const response = await module[method]?.(request, { params: Promise.resolve({ audience }) })
  if (!response) throw new Error('no handler')
  const text = await response.text()
  return { status: response.status, body: (text ? JSON.parse(text) : {}) as Json }
}
const profiles = async (audience: string) => (await portal('GET', audience)).body.items as Profile[]
const open = async (audience: string, profile: string) => {
  const answer = await portal('POST', audience, { profile })
  return {
    status: answer.status,
    token: answer.body.token as string | undefined,
    body: answer.body,
  }
}

describe('demo profiles', () => {
  // Owner's request of 30 November 2026: the same list in the three portals, the portal's own
  // space first, so that a demo moves from any space to any other, the back office included.
  const INVESTOR = ['client-1', 'montclar-hugues', 'lp2-admin']
  const PARTNER = ['adviser', 'adviser-admin', 'other-adviser']
  const STAFF = [
    'staff-middle-office',
    'staff-middle-office-second',
    'staff-sales',
    'staff-compliance',
    'staff-compliance-second',
    'staff-admin',
  ]

  it("show every profile in every portal, the portal's own space first", async () => {
    const keys = async (audience: string) => (await profiles(audience)).map((p) => p.key)
    expect(await keys('investor')).toEqual([...INVESTOR, ...PARTNER, ...STAFF])
    expect(await keys('partner')).toEqual([...PARTNER, ...INVESTOR, ...STAFF])
    expect(await keys('backoffice')).toEqual([...STAFF, ...INVESTOR, ...PARTNER])
    const investor = await profiles('investor')
    expect(investor[1]).toMatchObject({ role: 'lp_team_admin', place: 'Groupe Montclar' })
    expect(investor[3]).toMatchObject({ audience: 'partner', role: 'adviser' })
    expect(investor[3]?.place).toBeTruthy()
  })

  it('give each profile its own space, whichever portal lists it', async () => {
    const office = await profiles('backoffice')
    const audienceOf = (key: string) => office.find((p) => p.key === key)?.audience
    expect(STAFF.every((k) => audienceOf(k) === 'backoffice')).toBe(true)
    expect(INVESTOR.every((k) => audienceOf(k) === 'investor')).toBe(true)
    expect(PARTNER.every((k) => audienceOf(k) === 'partner')).toBe(true)
    expect(office.slice(0, 6).map((p) => p.role)).toEqual([
      'middle_office',
      'middle_office_second',
      'sales',
      'compliance',
      'compliance_second',
      'admin',
    ])
  })

  it('open a session of their own audience, written on the timeline', async () => {
    const opened = await open('investor', 'client-1')
    expect(opened.status).toBe(201)
    const me = await kit.call(
      'GET',
      '[audience]/me',
      { audience: 'investor' },
      { token: opened.token },
    )
    expect(me.status).toBe(200)
    expect((me.body.user as Json).id).toBe(seedId('user', 'client-1'))
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, seedId('user', 'client-1')),
          eq(t.timelineEvent.action, 'auth.session_opened'),
        ),
      )
      .orderBy(desc(t.timelineEvent.occurredAt))
      .limit(1)
    expect(line?.after).toMatchObject({ audience: 'investor', method: 'demo_profile' })
  })

  it("open Groupe Montclar's administrator on the group he reads (D1 v252, #573)", async () => {
    const opened = await open('investor', 'montclar-hugues')
    expect(opened.status).toBe(201)
    const group = await kit.call(
      'GET',
      '[audience]/client-groups/[id]',
      { audience: 'investor', id: seedId('organisation', 'montclar-group') },
      { token: opened.token },
    )
    expect(group.status).toBe(200)
    expect((group.body.reader as Json).groupRole).toBe('team_admin')
    // « Exporter »: a spreadsheet only; any other format is refused, never served as something.
    const asked = (query: Record<string, string>) =>
      kit.call(
        'GET',
        '[audience]/client-groups/[id]',
        { audience: 'investor', id: seedId('organisation', 'montclar-group') },
        { token: opened.token, query },
      )
    expect((await asked({ format: 'csv' })).status).toBe(400)
    // The route passes its filters on: a fund the group does not hold empties the figures, an
    // entity of another team is refused.
    const growth = await asked({ fund: seedId('fund', 'onevest-scale-up-fund-iv') })
    expect(growth.status).toBe(200)
    expect(growth.body.lines).toEqual([])
    expect((await asked({ holder: seedId('holder', 'lp3-entity') })).status).toBe(400)
  })

  it("never open a session for another audience's profile", async () => {
    expect((await open('partner', 'client-1')).body).toEqual({ error: 'unknown_profile' })
    expect((await open('investor', 'staff-admin')).body).toEqual({ error: 'unknown_profile' })
    expect((await open('backoffice', 'adviser')).body).toEqual({ error: 'unknown_profile' })
    expect((await open('investor', 'nobody')).body).toEqual({ error: 'unknown_profile' })
    // And a session of one audience opens nothing on another's path.
    const investor = await open('investor', 'client-1')
    const elsewhere = await kit.call(
      'GET',
      '[audience]/me',
      { audience: 'partner' },
      { token: investor.token },
    )
    expect(elsewhere.status).toBe(401)
  })

  it('leave out and refuse a disabled user', async () => {
    const id = seedId('user', 'staff-sales')
    await kit.db.update(t.appUser).set({ disabledAt: new Date() }).where(eq(t.appUser.id, id))
    try {
      expect((await profiles('backoffice')).some((p) => p.key === 'staff-sales')).toBe(false)
      expect((await open('backoffice', 'staff-sales')).status).toBe(400)
    } finally {
      await kit.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, id))
    }
  })
})

type Section = { block: number; todo: number; info: number; unread: number; kinds: Json }
async function counts(audience: string, profile: string) {
  const session = await open(audience, profile)
  const answer = await kit.call('GET', '[audience]/counts', { audience }, { token: session.token })
  expect(answer.status).toBe(200)
  return answer.body as { sections: Record<string, Section>; unread: number }
}
const total = (s: Section | undefined) => (s ? s.block + s.todo + s.info + s.unread : 0)

describe('the door of the demo profiles', () => {
  it('stops one address past its limit of the hour, and lets another through', async () => {
    const ip = '203.0.113.99'
    for (let i = 0; i < PROFILES_PER_IP_PER_HOUR; i++) {
      expect((await portal('POST', 'investor', { profile: 'client-1' }, ip)).status).toBe(201)
    }
    const refused = await portal('POST', 'investor', { profile: 'client-1' }, ip)
    expect([refused.status, refused.body.error]).toEqual([429, 'too_many_requests'])
    expect(
      (await portal('POST', 'investor', { profile: 'client-1' }, '203.0.113.100')).status,
    ).toBe(201)
  })

  it('counts per visitor with a mark, the address then ten times higher (point D)', async () => {
    const ip = '203.0.113.120'
    const [one, two] = [crypto.randomUUID(), crypto.randomUUID()]
    for (let i = 0; i < PROFILES_PER_VISITOR_PER_HOUR; i++) {
      expect((await portal('POST', 'investor', { profile: 'client-1' }, ip, one)).status).toBe(201)
    }
    const refused = await portal('POST', 'investor', { profile: 'client-1' }, ip, one)
    expect([refused.status, refused.body.error]).toEqual([429, 'too_many_requests'])
    // Another visitor behind the same address goes on: the address counts to 600.
    expect((await portal('POST', 'investor', { profile: 'client-1' }, ip, two)).status).toBe(201)
    // Without a mark, the address's own limit of 60 holds, already passed here.
    expect((await portal('POST', 'investor', { profile: 'client-1' }, ip)).status).toBe(429)
  })

  it('counts the last hour only', async () => {
    const ip = '203.0.113.150'
    const start = Date.now() - 3 * 3_600_000
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(start)
      for (let i = 0; i < PROFILES_PER_IP_PER_HOUR; i++) {
        expect((await portal('POST', 'investor', { profile: 'client-1' }, ip)).status).toBe(201)
      }
      vi.setSystemTime(start + 59 * 60_000)
      expect((await portal('POST', 'investor', { profile: 'client-1' }, ip)).status).toBe(429)
      vi.setSystemTime(start + 61 * 60_000)
      expect((await portal('POST', 'investor', { profile: 'client-1' }, ip)).status).toBe(201)
    } finally {
      vi.useRealTimers()
    }
  })

  it("open the seed's own user only, never an account at the same address (issue #160)", async () => {
    // An account of the sign-up or of an invitation at a persona's alias: here the seed's user
    // moved aside, and another account at its address with a name a visitor typed.
    const seeded = seedId('user', 'client-1')
    const [user] = await kit.db.select().from(t.appUser).where(eq(t.appUser.id, seeded))
    if (!user) throw new Error('no seed user client-1')
    const squatter = crypto.randomUUID()
    await kit.db
      .update(t.appUser)
      .set({ email: 'moved.client-1@example.test' })
      .where(eq(t.appUser.id, seeded))
    await kit.db.insert(t.appUser).values({
      id: squatter,
      email: user.email,
      audience: 'investor',
      displayName: 'Appelez le 01 00 00 00 00',
    })
    try {
      const listed = (await profiles('investor')).find((p) => p.key === 'client-1')
      expect(listed?.name).toBe(user.displayName)
      const opened = await open('investor', 'client-1')
      const me = await kit.call(
        'GET',
        '[audience]/me',
        { audience: 'investor' },
        { token: opened.token },
      )
      expect((me.body.user as Json).id).toBe(seeded)
    } finally {
      await kit.db.delete(t.appUser).where(eq(t.appUser.id, squatter))
      await kit.db.update(t.appUser).set({ email: user.email }).where(eq(t.appUser.id, seeded))
    }
  })
})

describe('menu counts', () => {
  it("count a late task of the profile's role in red, in the queue and in its section", async () => {
    const before = await counts('backoffice', 'staff-middle-office')
    const [task] = await kit.db
      .insert(t.task)
      .values({
        kind: 'test.late',
        role: 'middle_office',
        investorFileId: seedId('investor_file', 'client-1'),
        dueAt: new Date(Date.now() - 60_000),
      })
      .returning({ id: t.task.id })
    try {
      const after = await counts('backoffice', 'staff-middle-office')
      expect(after.sections.queue?.block).toBe((before.sections.queue?.block ?? 0) + 1)
      expect(after.sections.investors?.block).toBe((before.sections.investors?.block ?? 0) + 1)
      expect(after.sections.investors?.kinds['test.late']).toBe(1)
      // Another role's profile does not see it.
      const sales = await counts('backoffice', 'staff-sales')
      expect(sales.sections.queue?.kinds['test.late']).toBeUndefined()
      // Done, it no longer counts.
      await kit.db
        .update(t.task)
        .set({ status: 'done' })
        .where(eq(t.task.id, task?.id as string))
      const done = await counts('backoffice', 'staff-middle-office')
      expect(total(done.sections.queue)).toBe(total(before.sections.queue))
    } finally {
      await kit.db.delete(t.task).where(eq(t.task.id, task?.id as string))
    }
  })

  it('count a task due later in amber', async () => {
    const [task] = await kit.db
      .insert(t.task)
      .values({ kind: 'test.soon', role: 'compliance', dueAt: new Date(Date.now() + 3_600_000) })
      .returning({ id: t.task.id })
    try {
      const after = await counts('backoffice', 'staff-compliance')
      expect(after.sections.queue?.kinds['test.soon']).toBe(1)
      expect(after.sections.compliance?.kinds['test.soon']).toBe(1)
      expect(after.sections.compliance?.todo).toBeGreaterThanOrEqual(1)
    } finally {
      await kit.db.delete(t.task).where(eq(t.task.id, task?.id as string))
    }
  })

  it("keep compliance's section to compliance: a restriction for the middle office counts in its queue only", async () => {
    const [task] = await kit.db
      .insert(t.task)
      .values({ kind: RESTRICTION_TASK, role: 'middle_office', dueAt: null })
      .returning({ id: t.task.id })
    try {
      const after = await counts('backoffice', 'staff-middle-office')
      expect(after.sections.queue?.kinds[RESTRICTION_TASK]).toBe(1)
      expect(after.sections.compliance?.kinds[RESTRICTION_TASK]).toBe(undefined)
    } finally {
      await kit.db.delete(t.task).where(eq(t.task.id, task?.id as string))
    }
  })

  it("give the bell only the caller's own unread notifications", async () => {
    const before = await counts('investor', 'client-1')
    const [other] = await kit.db
      .insert(t.notification)
      .values({ recipientUserId: seedId('user', 'lp2-admin'), code: 'N1', category: 'action' })
      .returning({ id: t.notification.id })
    try {
      expect((await counts('investor', 'client-1')).unread).toBe(before.unread)
    } finally {
      await kit.db.delete(t.notification).where(eq(t.notification.id, other?.id as string))
    }
  })

  it("count a firm's escalations for its advisers only, never another firm's or the middle office's", async () => {
    const firm = seedId('organisation', 'other-firm-of-the-test')
    await kit.db.insert(t.organisation).values({
      id: firm,
      kind: 'adviser_firm',
      legalName: 'Cabinet du test',
      jurisdiction: 'FR',
    })
    const before = await counts('partner', 'adviser')
    const tasks = await kit.db
      .insert(t.task)
      .values([
        { kind: ESCALATION_TASK, adviserFirmId: firm, dueAt: null },
        { kind: ESCALATION_TASK, role: 'middle_office', dueAt: null },
      ])
      .returning({ id: t.task.id })
    try {
      const after = await counts('partner', 'adviser')
      const escalations = (c: typeof after) =>
        Object.values(c.sections).reduce<number>(
          (n, s) => n + Number(s.kinds[ESCALATION_TASK] ?? 0),
          0,
        )
      expect(escalations(after)).toBe(escalations(before))
    } finally {
      await kit.db.delete(t.task).where(
        inArray(
          t.task.id,
          tasks.map((x) => x.id),
        ),
      )
      await kit.db.delete(t.organisation).where(eq(t.organisation.id, firm))
    }
  })

  it("count the adviser's own firm's escalations: in « Clients » without a subscription, red once late", async () => {
    const before = await counts('partner', 'adviser')
    const [task] = await kit.db
      .insert(t.task)
      .values({
        kind: ESCALATION_TASK,
        adviserFirmId: seedId('organisation', 'firm-helianthe'),
        dueAt: new Date(Date.now() - 60_000),
      })
      .returning({ id: t.task.id })
    try {
      const after = await counts('partner', 'adviser')
      expect(after.sections.clients?.kinds[ESCALATION_TASK]).toBe(
        Number(before.sections.clients?.kinds[ESCALATION_TASK] ?? 0) + 1,
      )
      expect(after.sections.clients?.block).toBe((before.sections.clients?.block ?? 0) + 1)
    } finally {
      await kit.db.delete(t.task).where(eq(t.task.id, task?.id as string))
    }
  })

  // A task is given within its team (BO-10): one of another role still assigned to the profile
  // is a role since revoked, and stops counting with it (backoffice-writes ADR).
  it('do not count a task of another role assigned to the profile', async () => {
    const [task] = await kit.db
      .insert(t.task)
      .values({
        kind: 'test.assigned',
        role: 'compliance',
        assigneeUserId: seedId('user', 'staff-sales'),
        dueAt: null,
      })
      .returning({ id: t.task.id })
    try {
      const sales = await counts('backoffice', 'staff-sales')
      expect(sales.sections.queue?.kinds['test.assigned']).toBe(undefined)
    } finally {
      await kit.db.delete(t.task).where(eq(t.task.id, task?.id as string))
    }
  })

  it('give the bell the unread notifications, and never lower a section by reading', async () => {
    const user = seedId('user', 'client-1')
    const before = await counts('investor', 'client-1')
    const [n] = await kit.db
      .insert(t.notification)
      .values({ recipientUserId: user, code: 'N1', category: 'action' })
      .returning({ id: t.notification.id })
    const unread = await counts('investor', 'client-1')
    expect(unread.unread).toBe(before.unread + 1)
    await kit.db
      .update(t.notification)
      .set({ readAt: new Date() })
      .where(eq(t.notification.id, n?.id as string))
    const read = await counts('investor', 'client-1')
    expect(read.unread).toBe(before.unread)
    expect(total(read.sections.portfolio)).toBe(total(before.sections.portfolio))
  })

  it("count the subscription where it waits: the adviser's draft, then the client's", async () => {
    const adviser = await open('partner', 'adviser')
    const partnerBefore = await counts('partner', 'adviser')
    const clientBefore = await counts('investor', 'client-1')
    const created = await kit.call(
      'POST',
      '[audience]/subscriptions',
      { audience: 'partner' },
      {
        token: adviser.token,
        body: {
          holderId: seedId('holder', 'client-1'),
          shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
          amount: 2_500_000,
          entryFeeBp: 300,
        },
      },
    )
    expect(created.status).toBe(201)
    const id = created.body.id as string
    const draft = await counts('partner', 'adviser')
    expect(draft.sections.subscriptions?.todo).toBe(
      (partnerBefore.sections.subscriptions?.todo ?? 0) + 1,
    )
    expect(draft.sections.subscriptions?.kinds['subscription.draft']).toBeGreaterThanOrEqual(1)
    // The client does not count the adviser's draft.
    expect(total((await counts('investor', 'client-1')).sections.portfolio)).toBe(
      total(clientBefore.sections.portfolio),
    )
    const sent = await kit.call(
      'POST',
      '[audience]/subscriptions/[id]/actions/[action]',
      { audience: 'partner', id, action: 'send_to_client' },
      { token: adviser.token, body: {} },
    )
    expect(sent.status).toBe(200)
    const client = await counts('investor', 'client-1')
    expect(client.sections.portfolio?.todo).toBe((clientBefore.sections.portfolio?.todo ?? 0) + 1)
    expect(client.sections.portfolio?.kinds['subscription.awaiting_investor']).toBe(1)
    expect(Object.keys(client.sections).sort()).toEqual(['commitments', 'documents', 'portfolio'])
    // Sent, it no longer waits on the adviser; another investor never counts it.
    expect(total((await counts('partner', 'adviser')).sections.subscriptions)).toBe(
      total(partnerBefore.sections.subscriptions),
    )
    const lp = await counts('investor', 'lp2-admin')
    expect(lp.sections.portfolio?.kinds).not.toHaveProperty('subscription.awaiting_investor')
  })

  it('count for an administrator the messages that failed to leave', async () => {
    const before = await counts('backoffice', 'staff-admin')
    const [failed] = await kit.db
      .insert(t.outboxMessage)
      .values({
        channel: 'email',
        recipientAddress: 'demo.mailbox+bo-admin@example.test',
        template: 'sign-in.backoffice',
        sendingApp: 'backoffice',
        status: 'failed',
      })
      .returning({ id: t.outboxMessage.id })
    try {
      const after = await counts('backoffice', 'staff-admin')
      expect(after.sections.admin?.block).toBe((before.sections.admin?.block ?? 0) + 1)
      const middle = await counts('backoffice', 'staff-middle-office')
      expect(middle.sections.admin?.block ?? 0).toBe(0)
    } finally {
      await kit.db.delete(t.outboxMessage).where(eq(t.outboxMessage.id, failed?.id as string))
    }
  })
})
