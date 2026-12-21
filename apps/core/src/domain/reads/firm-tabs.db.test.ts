import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { seed } from '../seed'
import { seedId } from '../seed/ids'
import { listFirmAdvisers, listFirmClients, listFirmIssued } from './firm-tabs'
import { getStaffFirm, listStaffFirms } from './firms'

/**
 * BO-51's tabs « Profil », « Conseillers », « Clients » and « Souscriptions » (D3 v176), as the
 * back office reads them on the seed of 12 November 2026.
 */
const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
const NOW = new Date('2026-11-12T09:40:00Z')
const HELIANTHE = seedId('organisation', 'firm-helianthe')
const REFUSED = { ok: false, status: 404 }

let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const rightsOf = (key: string, audience: Audience = 'backoffice') =>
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

const advisers = async (
  key = 'staff-middle-office',
  mailbox: string | undefined = env.DEMO_MAILBOX,
) => {
  const out = await listFirmAdvisers(conn.db, await rightsOf(key), HELIANTHE, mailbox)
  if (!out.ok) throw new Error(`refused ${out.status}`)
  return out.value
}
const clients = async (key = 'staff-middle-office') => {
  const out = await listFirmClients(conn.db, await rightsOf(key), HELIANTHE)
  if (!out.ok) throw new Error(`refused ${out.status}`)
  return out.value
}

describe('getStaffFirm, « Profil »', () => {
  it('gives the identity the firm gave, and counts persons as its clients', async () => {
    const out = await getStaffFirm(conn.db, await rightsOf('staff-sales'), HELIANTHE, NOW)
    if (!out.ok) throw new Error('refused')
    expect(out.value.profile).toEqual({
      legalForm: 'SAS',
      registrationNumber: '999 000 001',
      regulatedStatus: 'Conseiller en investissements financiers (CIF)',
      email: 'contact@helianthe-patrimoine.example',
      contact: { name: 'Grégoire Aubertin-Lesueur', civility: 'M.', role: 'sales' },
    })
    // 14 persons in 13 households; Alcyon Invest and Santerre Participations are holders.
    expect([out.value.clients, out.value.households]).toEqual([14, 13])
  })
})

describe('listFirmAdvisers', () => {
  it('lists the active members with their clients, households, assets and orders', async () => {
    const lines = await advisers()
    expect(
      lines.map((a) => [a.name, a.role, a.head, a.civility, a.clients, a.households, a.held]),
    ).toEqual([
      ['Julien Abadie', 'adviser', false, 'M.', 8, 7, true],
      // Alcyon Invest and Santerre Participations are hers: their units count, not as clients.
      ['Nadia Ferrand', 'firm_admin', true, 'Mme', 5, 5, true],
    ])
    expect(lines.map((a) => a.assets?.amount)).toEqual([114799152, 53602375])
    // Both books add up to the firm's, but for Solène Marquèze, who has no referent and no unit.
    expect(lines.reduce((n, a) => n + (a.assets?.amount ?? 0), 0)).toBe(168401527)
    expect(lines.map((a) => a.inProgress)).toEqual([0, 0])
    // « Compte créé le … » under « Jamais » (D3 v179, 15): the account's own creation, not its
    // membership's (the seed writes both in one transaction, at one instant).
    const nadia = eq(t.appUser.id, seedId('user', 'adviser-admin'))
    const [was] = await conn.db.select({ at: t.appUser.createdAt }).from(t.appUser).where(nadia)
    expect(lines[1]?.accountCreatedAt).toBe(was?.at.toISOString())
    const made = new Date('2026-09-14T08:00:00.000Z')
    await conn.db.update(t.appUser).set({ createdAt: made }).where(nadia)
    try {
      expect((await advisers())[1]?.accountCreatedAt).toBe(made.toISOString())
    } finally {
      if (was) await conn.db.update(t.appUser).set({ createdAt: was.at }).where(nadia)
    }
  })

  it('shows the demo mailbox’s addresses in clear and masks any other', async () => {
    expect((await advisers()).map((a) => a.email)).toEqual([
      'demo.mailbox+cgp-conseillere@example.test',
      'demo.mailbox+cgp-admin@example.test',
    ])
    expect(
      (await advisers('staff-middle-office', 'other@example.test')).map((a) => a.email),
    ).toEqual(['•••@example.test', '•••@example.test'])
  })

  it('counts the orders in progress an adviser carries, and leaves out a revoked or disabled member', async () => {
    const julien = (await advisers())[0]
    if (!julien) throw new Error('no adviser')
    const [order] = await conn.db
      .select({
        id: t.subscription.id,
        status: t.subscription.status,
        channel: t.subscription.channel,
      })
      .from(t.subscription)
      .where(
        and(
          eq(t.subscription.adviserFirmId, HELIANTHE),
          eq(t.subscription.adviserUserId, julien.id),
        ),
      )
      .limit(1)
    if (!order) throw new Error('no order of Julien')
    try {
      await conn.db
        .update(t.subscription)
        .set({ status: 'under_review' })
        .where(eq(t.subscription.id, order.id))
      expect((await advisers()).map((a) => a.inProgress)).toEqual([1, 0])
      const holder = (await clients()).clients.filter((c) => c.inProgress > 0)
      expect(holder.length).toBe(1)
      // Its holder moved to another firm (BO-85): no longer this firm's, as on BO-50.
      const [moved] = await conn.db
        .select({ id: t.holder.id, firm: t.holder.adviserFirmId, home: t.holder.householdId })
        .from(t.holder)
        .innerJoin(t.subscription, eq(t.subscription.holderId, t.holder.id))
        .where(eq(t.subscription.id, order.id))
      if (!moved) throw new Error('no holder')
      const other = seedId('organisation', 'firm-lormel')
      await conn.db
        .update(t.holder)
        .set({ adviserFirmId: other, householdId: null })
        .where(eq(t.holder.id, moved.id))
      try {
        expect((await advisers()).map((a) => a.inProgress)).toEqual([0, 0])
      } finally {
        await conn.db
          .update(t.holder)
          .set({ adviserFirmId: moved.firm, householdId: moved.home })
          .where(eq(t.holder.id, moved.id))
      }
      // A draft is not in progress, nor a client's own order, whatever firm the row carries.
      const set = (v: Partial<typeof t.subscription.$inferInsert>) =>
        conn.db.update(t.subscription).set(v).where(eq(t.subscription.id, order.id))
      await set({ status: 'draft' })
      expect((await advisers()).map((a) => a.inProgress)).toEqual([0, 0])
      const firmInProgress = async () => {
        const out = await listStaffFirms(conn.db, await rightsOf('staff-sales'), NOW)
        return out.ok ? out.value.find((l) => l.id === HELIANTHE)?.inProgress : null
      }
      await set({ status: 'under_review' })
      expect(await firmInProgress()).toBe(1)
      await set({ channel: 'direct' })
      expect((await advisers()).map((a) => a.inProgress)).toEqual([0, 0])
      expect((await clients()).clients.some((c) => c.inProgress > 0)).toBe(false)
      expect(await firmInProgress()).toBe(0)
      await set({ channel: order.channel })
      // Two administrators: neither is « la dirigeante ».
      await conn.db
        .update(t.firmMembership)
        .set({ role: 'firm_admin' })
        .where(eq(t.firmMembership.userId, julien.id))
      expect((await advisers()).map((a) => a.head)).toEqual([false, false])
      await conn.db
        .update(t.firmMembership)
        .set({ role: 'adviser' })
        .where(eq(t.firmMembership.userId, julien.id))
      await conn.db
        .update(t.firmMembership)
        .set({ revokedAt: NOW })
        .where(eq(t.firmMembership.userId, julien.id))
      expect((await advisers()).map((a) => a.name)).toEqual(['Nadia Ferrand'])
      await conn.db
        .update(t.firmMembership)
        .set({ revokedAt: null })
        .where(eq(t.firmMembership.userId, julien.id))
      await conn.db.update(t.appUser).set({ disabledAt: NOW }).where(eq(t.appUser.id, julien.id))
      expect((await advisers()).map((a) => a.name)).toEqual(['Nadia Ferrand'])
    } finally {
      await conn.db
        .update(t.subscription)
        .set({ status: order.status, channel: order.channel })
        .where(eq(t.subscription.id, order.id))
      await conn.db
        .update(t.firmMembership)
        .set({ revokedAt: null, role: 'adviser' })
        .where(eq(t.firmMembership.userId, julien.id))
      await conn.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, julien.id))
    }
  })
})

describe('listFirmClients', () => {
  it('lists the holders by name, with household, referent, file and assets', async () => {
    const { readsFiles, clients: lines } = await clients()
    expect(readsFiles).toBe(true)
    expect(lines.length).toBe(16)
    expect(lines.slice(0, 3).map((c) => c.name)).toEqual([
      'Alcyon Invest',
      'Léonie Barthès',
      'Rémi Castagnet',
    ])
    const santerre = lines.filter((c) => c.household?.name === 'Foyer Santerre')
    expect(santerre.map((c) => [c.name, c.type, c.household?.holders])).toEqual([
      ['Alcyon Invest', 'legal_entity', 3],
      ['Olivier Santerre', 'person', 3],
      ['Santerre Participations', 'legal_entity', 3],
    ])
    const alone = lines.find((c) => c.name === 'Léonie Barthès')
    expect([alone?.household?.name, alone?.household?.holders]).toEqual([null, 1])
    expect(lines.find((c) => c.name === 'Santerre Participations')?.fileStatus).toBe('restricted')
    const marqueze = lines.find((c) => c.name === 'Solène Marquèze')
    expect([marqueze?.referent, marqueze?.held, marqueze?.assets]).toEqual([null, false, null])
    expect(lines.reduce((n, c) => n + (c.assets?.amount ?? 0), 0)).toBe(168401527)
  })

  it('gives no file status to a caller who reads no file', async () => {
    for (const key of ['staff-sales', 'staff-admin']) {
      const { readsFiles, clients: lines } = await clients(key)
      expect(readsFiles).toBe(false)
      expect(lines.some((c) => 'fileStatus' in c)).toBe(false)
    }
  })

  it('keeps a client’s direct units out of the firm’s assets, shown apart', async () => {
    const albane = seedId('holder', 'client-ravier')
    const before = (await clients()).clients.find((c) => c.id === albane)
    const firmBefore = await listStaffFirms(conn.db, await rightsOf('staff-sales'), NOW)
    if (!firmBefore.ok || !before?.assets) throw new Error('no line')
    const [order] = await conn.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.subscription.shareClassId))
      .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
      .where(and(eq(t.subscription.holderId, albane), eq(t.fund.shortName, 'VCE 3')))
    if (!order) throw new Error('no order')
    const firmAssets = async () => {
      const out = await listStaffFirms(conn.db, await rightsOf('staff-sales'), NOW)
      return out.ok ? out.value.find((l) => l.id === HELIANTHE)?.assets?.amount : null
    }
    try {
      // Her VCE 3 order becomes one she placed alone, that she does not show. The service
      // copies the holder's firm onto a direct order too: the channel alone keeps it out.
      await conn.db
        .update(t.subscription)
        .set({ channel: 'direct' })
        .where(eq(t.subscription.id, order.id))
      const hidden = (await clients()).clients.find((c) => c.id === albane)
      const value = before.assets.amount - (hidden?.assets?.amount ?? 0)
      expect(value).toBeGreaterThan(0)
      expect(hidden?.direct).toBeNull()
      expect(await firmAssets()).toBe(
        (firmBefore.value.find((l) => l.id === HELIANTHE)?.assets?.amount ?? 0) - value,
      )
      // She shows it: the firm reads it, apart, never in its assets.
      await conn.db.update(t.holder).set({ directOrdersShown: true }).where(eq(t.holder.id, albane))
      const shown = (await clients()).clients.find((c) => c.id === albane)
      expect(shown?.assets?.amount).toBe(hidden?.assets?.amount)
      expect(shown?.direct?.amount).toBe(value)
      expect(await firmAssets()).toBe(
        (firmBefore.value.find((l) => l.id === HELIANTHE)?.assets?.amount ?? 0) - value,
      )
      expect((await listFirmIssued(conn.db, await rightsOf('staff-sales'), HELIANTHE)).ok).toBe(
        true,
      )
      const issued = await listFirmIssued(conn.db, await rightsOf('staff-sales'), HELIANTHE)
      expect(issued.ok && issued.value.some((i) => i.subscriptionId === order.id)).toBe(false)
    } finally {
      await conn.db
        .update(t.subscription)
        .set({ channel: 'advised', adviserFirmId: HELIANTHE })
        .where(eq(t.subscription.id, order.id))
      await conn.db
        .update(t.holder)
        .set({ directOrdersShown: false })
        .where(eq(t.holder.id, albane))
    }
  })
})

describe('listFirmIssued', () => {
  it('lists the firm’s issued orders, the latest first, with units and NAV', async () => {
    const out = await listFirmIssued(conn.db, await rightsOf('staff-admin'), HELIANTHE)
    if (!out.ok) throw new Error('refused')
    expect(out.value.length).toBe(28)
    expect(out.value.map((i) => i.issuedOn)).toEqual(
      [...out.value.map((i) => i.issuedOn)].sort().reverse(),
    )
    const quintrel = out.value.find((i) => i.holder.name === 'Maëlle Quintrel')
    // D3 v176 `BO-51-onglets-etats`: « 39 535,00 € · 250 parts à 158,14 € · Le 16/10/2026 ».
    expect(quintrel).toMatchObject({
      amount: 3953500,
      unitsScaled: 250000,
      unitDecimals: 3,
      nav: '158.140000',
      issuedOn: '2026-10-16',
      adviser: 'Nadia Ferrand',
      classCode: 'A',
    })
  })
})

describe('who reads the tabs', () => {
  it('answers 404 to compliance, a partner, an investor and an id that is not a firm', async () => {
    const reads = [listFirmAdvisers, listFirmClients, listFirmIssued]
    for (const read of reads) {
      expect(await read(conn.db, await rightsOf('staff-compliance'), HELIANTHE)).toEqual(REFUSED)
      expect(await read(conn.db, await rightsOf('adviser-admin', 'partner'), HELIANTHE)).toEqual(
        REFUSED,
      )
      expect(await read(conn.db, await rightsOf('client-1', 'investor'), HELIANTHE)).toEqual(
        REFUSED,
      )
      const fund = seedId('organisation', 'lp2-vie')
      expect(await read(conn.db, await rightsOf('staff-sales'), fund)).toEqual(REFUSED)
      expect((await read(conn.db, await rightsOf('staff-admin'), HELIANTHE)).ok).toBe(true)
    }
  })
})
