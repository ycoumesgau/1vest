import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { seed } from '../seed'
import { seedId } from '../seed/ids'
import { listStaffAccounts } from './accounts'

/**
 * BO-90 « Utilisateurs et rôles » (D3 `BO-90-utilisateurs`, v167): the staff accounts, their
 * roles held now, since when, and their last sign-in, for the administrator only.
 */
const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
const SARAH = seedId('user', 'staff-middle-office')
const CAMILLE = seedId('user', 'staff-admin')

let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const rightsOf = (key: string, audience: Audience) =>
  loadRights(conn.db, { sessionId: 'test', userId: seedId('user', key), audience })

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

const read = async () => {
  const out = await listStaffAccounts(conn.db, await rightsOf('staff-admin', 'backoffice'))
  if (!out.ok) throw new Error('refused')
  return out.value.items
}

describe('listStaffAccounts', () => {
  it('lists the six accounts of the team, administration first, with « Vous » on one', async () => {
    const items = await read()
    expect(items.map((a) => [a.name, a.roles])).toEqual([
      ['Camille Rochebrune', ['admin']],
      ['Sarah Benali', ['middle_office']],
      ['Théo Mallet', ['middle_office']],
      ['Isabelle Kerjean', ['compliance']],
      ['Thomas Lemaire-Dutour', ['compliance']],
      ['Grégoire Aubertin-Lesueur', ['sales']],
    ])
    expect(items.filter((a) => a.you).map((a) => a.id)).toEqual([CAMILLE])
  })

  it('orders the colleagues of one role by name, not by the rows’ order', async () => {
    const theo = seedId('user', 'staff-middle-office-second')
    const [before] = await conn.db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, theo))
    // A name sorting before Sarah's, on the account seeded after hers.
    await conn.db
      .update(t.appUser)
      .set({ displayName: 'Adrien Mallet' })
      .where(eq(t.appUser.id, theo))
    const names = (await read()).map((a) => a.name)
    await conn.db
      .update(t.appUser)
      .set({ displayName: before?.name ?? '' })
      .where(eq(t.appUser.id, theo))
    expect(names.slice(1, 3)).toEqual(['Adrien Mallet', 'Sarah Benali'])
  })

  it('gives the last sign-in, and the roles held now since the newest was given', async () => {
    const [kept] = await conn.db
      .select({ lastSignInAt: t.appUser.lastSignInAt })
      .from(t.appUser)
      .where(eq(t.appUser.id, SARAH))
    const [role] = await conn.db
      .select({ createdAt: t.staffRole.createdAt })
      .from(t.staffRole)
      .where(eq(t.staffRole.userId, SARAH))
    const signedIn = new Date('2026-11-12T07:41:00Z')
    await conn.db.update(t.appUser).set({ lastSignInAt: signedIn }).where(eq(t.appUser.id, SARAH))
    const given = new Date('2026-11-02T09:00:00Z')
    await conn.db.update(t.staffRole).set({ createdAt: given }).where(eq(t.staffRole.userId, SARAH))
    // A role given later, then taken back: neither listed nor counted in « depuis ».
    await conn.db.insert(t.staffRole).values({
      userId: SARAH,
      role: 'sales',
      createdAt: new Date('2026-11-20T09:00:00Z'),
      revokedAt: new Date('2026-11-21T09:00:00Z'),
    })
    // A second role held now, given after hers but ranking first: listed in the table's order.
    await conn.db.insert(t.staffRole).values({
      userId: SARAH,
      role: 'admin',
      createdAt: new Date('2026-11-05T09:00:00Z'),
    })
    const sarah = (await read()).find((a) => a.id === SARAH)
    expect(sarah).toMatchObject({
      roles: ['admin', 'middle_office'],
      since: '2026-11-05T09:00:00.000Z',
      lastSignInAt: signedIn.toISOString(),
      you: false,
    })
    await conn.db
      .delete(t.staffRole)
      .where(and(eq(t.staffRole.userId, SARAH), inArray(t.staffRole.role, ['admin', 'sales'])))
    await conn.db
      .update(t.appUser)
      .set({ lastSignInAt: kept?.lastSignInAt ?? null })
      .where(eq(t.appUser.id, SARAH))
    if (role) {
      await conn.db
        .update(t.staffRole)
        .set({ createdAt: role.createdAt })
        .where(eq(t.staffRole.userId, SARAH))
    }
  })

  it('leaves out a disabled account, and one with no role held now', async () => {
    const theo = seedId('user', 'staff-middle-office-second')
    await conn.db.update(t.appUser).set({ disabledAt: new Date() }).where(eq(t.appUser.id, theo))
    const thomas = seedId('user', 'staff-compliance-second')
    await conn.db
      .update(t.staffRole)
      .set({ revokedAt: new Date() })
      .where(eq(t.staffRole.userId, thomas))
    // A role row on an adviser's account does not make the adviser staff.
    const adviser = seedId('user', 'adviser')
    await conn.db.insert(t.staffRole).values({ userId: adviser, role: 'compliance' })
    const ids = (await read()).map((a) => a.id)
    await conn.db.delete(t.staffRole).where(eq(t.staffRole.userId, adviser))
    expect([ids.includes(theo), ids.includes(thomas), ids.includes(adviser), ids.length]).toEqual([
      false,
      false,
      false,
      4,
    ])
    await conn.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, theo))
    await conn.db.update(t.staffRole).set({ revokedAt: null }).where(eq(t.staffRole.userId, thomas))
  })

  it('is read by the administrator only', async () => {
    for (const [key, audience] of [
      ['staff-middle-office', 'backoffice'],
      ['staff-compliance', 'backoffice'],
      ['staff-sales', 'backoffice'],
      ['adviser', 'partner'],
      ['client-1', 'investor'],
    ] as const) {
      const out = await listStaffAccounts(conn.db, await rightsOf(key, audience))
      // As `authorize` answers a house right the caller lacks: no such list, for anyone else.
      expect([key, out.ok, out.ok ? null : out.status]).toEqual([key, false, 404])
    }
  })
})
