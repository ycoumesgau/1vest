import { desc, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { refuseBillingAccount } from '../remuneration/backoffice'
import { seed } from '../seed'
import { seedId } from '../seed/ids'
import { writer } from '../write'
import { getStaffFirm, listStaffFirms, staffAgreementPdf } from './firms'

/**
 * BO-50 « Cabinets » and BO-51 « Convention et taux » (D3 v145): the partner firms as sales, the
 * middle office and the administrator read them, on the seed of 12 November 2026.
 */
const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
const NOW = new Date('2026-11-12T09:40:00Z')
const HELIANTHE = seedId('organisation', 'firm-helianthe')
const REFUSED = { ok: false, status: 404 }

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

const list = async (key = 'staff-middle-office') => {
  const out = await listStaffFirms(conn.db, await rightsOf(key, 'backoffice'), NOW)
  if (!out.ok) throw new Error(`refused ${out.status}`)
  return out.value
}
const firm = async (id = HELIANTHE, key = 'staff-middle-office') => {
  const out = await getStaffFirm(conn.db, await rightsOf(key, 'backoffice'), id, NOW)
  if (!out.ok) throw new Error(`refused ${out.status}`)
  return out.value
}

describe('listStaffFirms', () => {
  it('lists the six firms by name, with their clients, assets and agreement', async () => {
    const lines = await list()
    expect(lines.map((l) => [l.name, l.city, l.clients, l.agreement.status])).toEqual([
      ['Brevandel Patrimoine', 'Toulouse', 0, 'in_force'],
      ['Cabinet Lormel Conseil', 'Lyon', 0, 'in_force'],
      // No agreement yet (D3 v178 `BO-50-partenaires-etats`, « Aucune »).
      ['Cabinet Telvorin Conseil', 'Dijon', 0, 'none'],
      ['Cabinet Tessier Conseil', 'Nantes', 3, 'ended'],
      ['Cabinet Vauclair Finance', 'Bordeaux', 5, 'in_force'],
      // 14 persons; its two companies are holders, not clients (D3 v176 `BO-51-clients`).
      ['Hélianthe Patrimoine', 'Lyon', 14, 'in_force'],
    ])
    const helianthe = lines.find((l) => l.id === HELIANTHE)
    // The (i) of BO-51 (D3 v231): the files compliance counts, its persons and its two companies.
    expect(helianthe?.holders).toBe(16)
    // D3 v145 `BO-50-partenaires`: 1 684 015 €, at the NAVs of 13/11/2026 the seed carries.
    expect(helianthe?.assets).toEqual({ amount: 168401527, currency: 'EUR', navTo: '2026-11-13' })
    expect(helianthe?.agreement).toEqual({
      status: 'in_force',
      since: '2026-01-15',
      endsOn: '2029-01-14',
      version: 1,
    })
    // Brevandel has rates and no terms: its state comes from its rows.
    expect(lines[0]?.agreement).toEqual({
      status: 'in_force',
      since: '2024-09-12',
      endsOn: null,
      version: null,
    })
    expect(lines.find((l) => l.name === 'Cabinet Tessier Conseil')?.agreement).toEqual({
      status: 'ended',
      since: '2023-07-01',
      endsOn: '2026-06-30',
      version: 1,
    })
    expect(lines.find((l) => l.clients === 0 && l.assets !== null)).toBe(undefined)
  })

  it('counts a client’s order in progress, never a draft nor a closed one', async () => {
    const [order] = await conn.db
      .select({ id: t.subscription.id, status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.adviserFirmId, HELIANTHE))
      .limit(1)
    if (!order) throw new Error('no order of the firm')
    const count = async () => (await list()).find((l) => l.id === HELIANTHE)?.inProgress
    // The seed's orders are all issued on 12/11/2026.
    expect(await count()).toBe(0)
    try {
      for (const [status, n] of [
        ['under_review', 1],
        ['draft', 0],
        ['rejected', 0],
        ['units_issued', 0],
      ] as const) {
        await conn.db.update(t.subscription).set({ status }).where(eq(t.subscription.id, order.id))
        expect(await count(), status).toBe(n)
      }
    } finally {
      await conn.db
        .update(t.subscription)
        .set({ status: order.status })
        .where(eq(t.subscription.id, order.id))
    }
  })

  it('counts the statements on hold for the middle office only', async () => {
    // The seed's statements are paid, none on hold.
    expect((await list()).every((l) => l.held === 0)).toBe(true)
    const [statement] = await conn.db
      .select()
      .from(t.retroStatement)
      .where(eq(t.retroStatement.adviserFirmId, HELIANTHE))
      .orderBy(desc(t.retroStatement.periodEnd))
      .limit(1)
    if (!statement) throw new Error('no statement of the firm')
    try {
      await conn.db
        .update(t.retroStatement)
        // Unpaid, with no reason stored: held by derivation alone, its year's attestation (the
        // seed's 2026 one) still a draft (#770).
        .set({
          status: 'invoice_received',
          holdReasons: [],
          approvedAt: null,
          approvedBy: null,
          secondApprovedBy: null,
          paidOn: null,
        })
        .where(eq(t.retroStatement.id, statement.id))
      const held = (await list()).map((l) => [l.id === HELIANTHE, l.held])
      expect(held.filter(([mine]) => mine)).toEqual([[true, 1]])
      expect(held.filter(([mine]) => !mine).every(([, n]) => n === 0)).toBe(true)
      for (const key of ['staff-sales', 'staff-admin'])
        expect((await list(key)).every((l) => l.held === null)).toBe(true)
      // The record: the middle office's task; sales reads the count plainly (D3 v180, state 8).
      expect(await firm()).toMatchObject({ held: 1, accountToCheck: false, runsRemuneration: true })
      expect(await firm(HELIANTHE, 'staff-sales')).toMatchObject({
        held: 1,
        accountToCheck: null,
        runsRemuneration: false,
      })
    } finally {
      await conn.db
        .update(t.retroStatement)
        .set(statement)
        .where(eq(t.retroStatement.id, statement.id))
    }
  })

  it('says the account alone waits to be checked, to the middle office only (D3 v182)', async () => {
    const one = eq(t.organisation.id, HELIANTHE)
    const [was] = await conn.db
      .select({
        iban: t.organisation.billingIban,
        on: t.organisation.billingIbanVerifiedOn,
        by: t.organisation.billingIbanVerifiedBy,
      })
      .from(t.organisation)
      .where(one)
    try {
      await conn.db
        .update(t.organisation)
        .set({ billingIbanVerifiedOn: null, billingIbanVerifiedBy: null })
        .where(one)
      expect(await firm()).toMatchObject({ held: 0, accountToCheck: true })
      expect((await firm(HELIANTHE, 'staff-sales')).accountToCheck).toBeNull()
      // Refused, it waits for another account from the firm, not for a check (state 6).
      const mo = writer(await rightsOf('staff-middle-office', 'backoffice'), { now: NOW })
      const out = await refuseBillingAccount(conn.db, mo, HELIANTHE, {
        iban: was?.iban ?? '',
        reason: 'Le RIB ne porte pas le nom du cabinet.',
      })
      expect(out.ok).toBe(true)
      expect(await firm()).toMatchObject({ held: 0, accountToCheck: false })
    } finally {
      await conn.db
        .update(t.organisation)
        .set({ billingIbanVerifiedOn: was?.on ?? null, billingIbanVerifiedBy: was?.by ?? null })
        .where(one)
    }
  })

  it('answers 404 to compliance, a firm and an investor', async () => {
    const cases: [string, Audience][] = [
      ['staff-compliance', 'backoffice'],
      ['adviser-admin', 'partner'],
      ['client-1', 'investor'],
    ]
    for (const [key, audience] of cases) {
      const rights = await rightsOf(key, audience)
      expect(await listStaffFirms(conn.db, rights, NOW), key).toMatchObject(REFUSED)
      expect(await getStaffFirm(conn.db, rights, HELIANTHE, NOW), key).toMatchObject(REFUSED)
    }
  })
})

describe('getStaffFirm', () => {
  it('gives the head, advisers, households and terms of Hélianthe', async () => {
    const f = await firm()
    expect(f.head).toEqual({ name: 'Nadia Ferrand', civility: 'Mme' })
    expect([f.advisers, f.households, f.regulatoryNumber]).toEqual([2, 13, '00 000 000'])
    expect(f.terms).toEqual({
      version: 1,
      model: 'retrocession',
      frequency: 'quarterly',
      minimumAmount: null,
      invoicingMode: 'self_billing',
    })
    expect(f.versions.map((v) => [v.version, v.signedOn, v.startsOn, v.endsOn, v.state])).toEqual([
      [1, '2026-01-15', '2026-01-15', '2029-01-14', 'in_force'],
    ])
  })

  it('lists the open classes, retrocession first, then the closed ones still paid', async () => {
    const f = await firm()
    expect(
      f.rates.map((r) => [
        r.fund.name,
        r.classCode,
        r.open,
        r.entryFeeBp,
        r.retrocessionBp,
        r.rule?.maxBp ?? null,
        r.check,
      ]),
    ).toEqual([
      ['1vest Capital Europe 3', 'A', true, 400, 81, 5000, 'below'],
      ['1vest Founders Club 3', 'A', true, 400, null, null, 'at'],
      ['1vest Momentum Europe 2026', 'A', true, 500, null, null, 'at'],
      ['1vest Yield Credit', 'A1', true, 200, null, null, 'at'],
      // The pure registered maximum (36 %), which the demo runs.
      ['1vest Flexible Opportunities 3', 'A', false, null, 90, 3600, 'at'],
      ['Qorval Founders Club', 'A', false, null, 80, 3600, 'below'],
    ])
    expect(f.rates[0]?.rule?.source).toBe('VCE 3 rules of 20/10/2026, art. 22.1 and 22.4')
  })

  it('gives the firm’s e-mail and its contact at 1vest, while their account is active', async () => {
    const sales = seedId('user', 'staff-sales')
    const contact = { name: 'Grégoire Aubertin-Lesueur', civility: 'M.', role: 'sales' }
    expect((await firm()).profile).toMatchObject({
      email: 'contact@helianthe-patrimoine.example',
      contact,
    })
    // Every seeded firm has the demo's sales user as its contact; only Hélianthe has an e-mail.
    for (const l of await list()) {
      const f = await firm(l.id)
      expect([l.name, f.profile.email !== null, f.profile.contact?.name ?? null]).toEqual([
        l.name,
        l.id === HELIANTHE,
        contact.name,
      ])
    }
    // One role is served: sales while held, else the first held in the roles' order; none after.
    const role = seedId('staff_role', 'staff-sales')
    const more = await conn.db
      .insert(t.staffRole)
      .values([
        { userId: sales, role: 'compliance' },
        { userId: sales, role: 'admin' },
      ])
      .returning({ id: t.staffRole.id })
    expect((await firm()).profile.contact?.role).toBe('sales')
    await conn.db.update(t.staffRole).set({ revokedAt: NOW }).where(eq(t.staffRole.id, role))
    expect((await firm()).profile.contact?.role).toBe('compliance')
    await conn.db.delete(t.staffRole).where(
      inArray(
        t.staffRole.id,
        more.map((r) => r.id),
      ),
    )
    expect((await firm()).profile.contact?.role).toBeNull()
    await conn.db.update(t.staffRole).set({ revokedAt: null }).where(eq(t.staffRole.id, role))
    // An account switched off, or a portal's user, is no contact.
    await conn.db.update(t.appUser).set({ disabledAt: NOW }).where(eq(t.appUser.id, sales))
    expect((await firm()).profile.contact).toBeNull()
    await conn.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, sales))
    const julien = seedId('user', 'adviser')
    await conn.db
      .update(t.organisation)
      .set({ ownerUserId: julien })
      .where(eq(t.organisation.id, HELIANTHE))
    expect((await firm()).profile.contact).toBeNull()
    await conn.db
      .update(t.organisation)
      .set({ ownerUserId: sales })
      .where(eq(t.organisation.id, HELIANTHE))
    expect((await firm()).profile.contact).toEqual(contact)
  })

  it('names the heads of the retrocession cases with their civility', async () => {
    const tessier = (await list()).find((l) => l.name === 'Cabinet Tessier Conseil')
    expect((await firm(tessier?.id)).head).toEqual({ name: 'Gaspard Tessier', civility: 'M.' })
  })

  it('answers 404 to an organisation that is not a firm, and to an unknown id', async () => {
    const lp = seedId('organisation', 'lp2-vie')
    for (const id of [lp, '00000000-0000-4000-8000-000000000000'])
      expect(
        await getStaffFirm(conn.db, await rightsOf('staff-sales', 'backoffice'), id, NOW),
      ).toMatchObject(REFUSED)
  })
})

describe('staffAgreementPdf', () => {
  it('prints a version of the firm’s agreement, never another firm’s nor to compliance', async () => {
    const f = await firm()
    const v1 = f.versions[0]?.id as string
    const sales = await rightsOf('staff-sales', 'backoffice')
    const out = await staffAgreementPdf(conn.db, sales, HELIANTHE, v1)
    if (!out.ok) throw new Error(`refused ${out.status}`)
    expect(out.value.fileName.endsWith('.pdf')).toBe(true)
    expect(Buffer.from(out.value.bytes).subarray(0, 5).toString()).toBe('%PDF-')
    const tessier = (await list()).find((l) => l.name === 'Cabinet Tessier Conseil')?.id as string
    expect(await staffAgreementPdf(conn.db, sales, tessier, v1)).toMatchObject(REFUSED)
    const cases: [string, Audience][] = [
      ['staff-compliance', 'backoffice'],
      ['adviser-admin', 'partner'],
      ['client-1', 'investor'],
    ]
    for (const [key, audience] of cases)
      expect(
        await staffAgreementPdf(conn.db, await rightsOf(key, audience), HELIANTHE, v1),
        key,
      ).toMatchObject(REFUSED)
  })

  it('never shows nor prints a draft as the agreement', async () => {
    const tessier = (await list()).find((l) => l.name === 'Cabinet Tessier Conseil')?.id as string
    const [v1] = await conn.db
      .select()
      .from(t.distributionTerms)
      .where(eq(t.distributionTerms.adviserFirmId, tessier))
    if (!v1) throw new Error('no terms of the firm')
    const draftId = seedId('distribution-terms', 'test-draft-tessier')
    const { id: _, ...rest } = v1
    try {
      await conn.db.insert(t.distributionTerms).values({
        ...rest,
        id: draftId,
        version: v1.version + 1,
        status: 'draft',
        minimumAmount: 12345,
        startsOn: '2027-01-01',
        endsOn: null,
      })
      const f = await firm(tessier, 'staff-sales')
      // The terms box and the rates stay the signed version's, as the agreement's state does.
      expect([f.terms?.version, f.terms?.minimumAmount, f.agreement.status]).toEqual([
        1,
        v1.minimumAmount,
        'ended',
      ])
      expect(f.versions.map((v) => [v.version, v.state])).toEqual([
        [2, 'draft'],
        [1, 'ended'],
      ])
      const sales = await rightsOf('staff-sales', 'backoffice')
      expect(await staffAgreementPdf(conn.db, sales, tessier, draftId)).toMatchObject(REFUSED)
    } finally {
      await conn.db.delete(t.distributionTerms).where(eq(t.distributionTerms.id, draftId))
    }
  })
})
