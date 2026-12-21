import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights, type Rights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { markRead } from '../notifications/service'
import type { Outcome } from '../outcome'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act } from '../subscriptions/service'
import { writer } from '../write'
import {
  getFile,
  getHolder,
  getSubscription,
  listNotifications,
  listSubscriptions,
  listTasks,
  timeline,
} from '.'

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>
const user = (key: string) => seedId('user', key)
const rights = (key: string, audience: Audience): Promise<Rights> =>
  loadRights(conn.db, { sessionId: 'test', userId: user(key), audience })
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
const HOLDER = seedId('holder', 'client-1')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

/** A signed order waiting for the middle office, as a fixture. */
async function underReview() {
  const id = randomUUID()
  const [cls] = await conn.db.select().from(t.shareClass).where(eq(t.shareClass.id, VCE3_A))
  await conn.db.insert(t.subscription).values({
    id,
    reference: `SOUS-${id.slice(0, 8)}`,
    holderId: HOLDER,
    fundId: cls?.fundId as string,
    shareClassId: VCE3_A,
    channel: 'advised',
    amount: 2_500_000,
    status: 'under_review',
    ownerRole: 'middle_office',
    initiatorUserId: user('adviser'),
    adviserFirmId: seedId('organisation', 'firm-helianthe'),
    adviserUserId: user('adviser'),
  })
  return id
}

describe('reads by audience', () => {
  it('keeps the internal reason of a refusal for the back office, in the order and its timeline', async () => {
    const id = await underReview()
    value(
      await act(
        conn.db,
        writer(await rights('staff-middle-office', 'backoffice')),
        id,
        'take_over',
        {
          reason: 'Relance interne avant refus',
        },
      ),
    )
    // The shared reason is read in two spaces: no longer than any other reason (BO-21).
    const long = await act(
      conn.db,
      writer(await rights('staff-middle-office', 'backoffice')),
      id,
      'reject',
      { reason: 'Origine des fonds douteuse', sharedReason: 'x'.repeat(1001) },
    )
    expect(long.ok ? null : [long.status, 'fields' in long ? long.fields : null]).toEqual([
      400,
      { sharedReason: 'too_long' },
    ])
    value(
      await act(conn.db, writer(await rights('staff-middle-office', 'backoffice')), id, 'reject', {
        reason: 'Origine des fonds douteuse',
        sharedReason: 'Dossier incomplet',
      }),
    )
    const client = value(await getSubscription(conn.db, await rights('client-1', 'investor'), id))
    expect('rejectionReasonInternal' in client).toBe(false)
    expect(client.rejectionReasonShared).toBe('Dossier incomplet')
    expect(client.statusKey).toBe('status.investor.rejected')
    expect(client.actions).toEqual([])
    const staff = value(
      await getSubscription(conn.db, await rights('staff-middle-office', 'backoffice'), id),
    )
    expect(staff.rejectionReasonInternal).toBe('Origine des fonds douteuse')
    const lines = value(
      await timeline(conn.db, await rights('client-1', 'investor'), { kind: 'subscription', id }),
    )
    expect(JSON.stringify(lines).includes('douteuse')).toBe(false)
    // A take-over's reason is the staff's: the line is shown, its reason is not.
    const taken = lines.find((l) => l.action === 'subscription.taken_over')
    expect(Boolean(taken) && taken?.reason === null).toBe(true)
    expect(lines.find((l) => l.action === 'subscription.rejected')?.reason).toBe(
      'Dossier incomplet',
    )
  })

  it('lists only what the session reads, and a draft to its initiator only', async () => {
    const id = await underReview()
    const other = value(await listSubscriptions(conn.db, await rights('lp3-contact', 'investor')))
    expect(other.items.some((s) => s.id === id)).toBe(false)
    const mine = value(await listSubscriptions(conn.db, await rights('client-1', 'investor')))
    expect(mine.items.some((s) => s.id === id)).toBe(true)
    await conn.db
      .update(t.subscription)
      .set({ status: 'draft', ownerRole: 'initiator' })
      .where(eq(t.subscription.id, id))
    const hidden = value(await listSubscriptions(conn.db, await rights('client-1', 'investor')))
    expect(hidden.items.some((s) => s.id === id)).toBe(false)
    const adviser = value(await listSubscriptions(conn.db, await rights('adviser', 'partner')))
    expect(adviser.items.some((s) => s.id === id)).toBe(true)
    expect((await getSubscription(conn.db, await rights('lp3-contact', 'investor'), id)).ok).toBe(
      false,
    )
  })

  it('pages a list by cursor, 100 at most', async () => {
    const r = await rights('staff-middle-office', 'backoffice')
    const first = value(await listSubscriptions(conn.db, r, { limit: 1 }))
    expect(first.items.length <= 1).toBe(true)
    expect(typeof first.next).toBe('string')
    const second = value(await listSubscriptions(conn.db, r, { limit: 1, cursor: first.next }))
    expect(second.items[0]?.id === first.items[0]?.id).toBe(false)
    const capped = value(await listSubscriptions(conn.db, r, { limit: 10_000 }))
    expect(capped.items.length <= 100).toBe(true)
  })

  it('shows the screening and the compliance fields of a file to compliance only', async () => {
    const fileId = seedId('investor_file', 'client-1')
    const client = value(await getFile(conn.db, await rights('client-1', 'investor'), fileId))
    expect('vigilanceLevel' in client || 'riskScore' in client).toBe(false)
    expect(client.screening).toBe(null)
    expect(client.blocks.length > 0).toBe(true)
    const middle = value(
      await getFile(conn.db, await rights('staff-middle-office', 'backoffice'), fileId),
    )
    expect(middle.screening).toBe(null)
    const compliance = value(
      await getFile(conn.db, await rights('staff-compliance', 'backoffice'), fileId),
    )
    expect(compliance.vigilanceLevel).toBe('standard')
    expect(Array.isArray(compliance.screening)).toBe(true)
    expect((await getFile(conn.db, await rights('lp3-contact', 'investor'), fileId)).ok).toBe(false)
  })

  it('serves each user its own notifications and the queue of its roles', async () => {
    const r = await rights('client-1', 'investor')
    const own = value(await listNotifications(conn.db, r))
    expect(own.items.every((n) => n.recipientUserId === user('client-1'))).toBe(true)
    const [theirs] = await conn.db
      .select({ id: t.notification.id })
      .from(t.notification)
      .where(eq(t.notification.recipientUserId, user('adviser')))
    if (theirs) expect(value(await markRead(conn.db, r, [theirs.id])).read).toBe(0)
    const tasks = value(await listTasks(conn.db, await rights('staff-middle-office', 'backoffice')))
    expect(
      tasks.every(
        (task) =>
          task.role === 'middle_office' || task.assigneeUserId === user('staff-middle-office'),
      ),
    ).toBe(true)
    expect(value(await listTasks(conn.db, r))).toEqual([])
  })
})

describe('the 1vest contact of an LP team (#471)', () => {
  it('is the group’s sales owner, read by the team only, with what clients are shown', async () => {
    const holder = seedId('holder', 'lp2-vie')
    const lp = value(await getHolder(conn.db, await rights('lp2-signatory-1', 'investor'), holder))
    expect(lp.onevestContact).toEqual({
      name: 'Grégoire Aubertin-Lesueur',
      role: 'investor_relations',
      position: null,
      email: 'g.aubertin-lesueur@exemple.fr',
      phone: '01 00 00 00 17',
    })
    // A retail client has no group, so no such contact; staff read no such field.
    const retail = value(await getHolder(conn.db, await rights('client-1', 'investor'), HOLDER))
    expect(retail.onevestContact).toBe(null)
    const staff = value(await getHolder(conn.db, await rights('staff-sales', 'backoffice'), holder))
    expect('onevestContact' in staff).toBe(false)
    // A disabled owner is no one's contact.
    await conn.db
      .update(t.appUser)
      .set({ disabledAt: new Date() })
      .where(eq(t.appUser.id, user('staff-sales')))
    const after = value(
      await getHolder(conn.db, await rights('lp2-signatory-1', 'investor'), holder),
    )
    expect(after.onevestContact).toBe(null)
    await conn.db
      .update(t.appUser)
      .set({ disabledAt: null })
      .where(eq(t.appUser.id, user('staff-sales')))
  })
})
