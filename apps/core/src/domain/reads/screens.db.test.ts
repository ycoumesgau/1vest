import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights, type Rights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import type { Outcome } from '../outcome'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { SIMULATED_NAV_SOURCE } from '../seed/institutional'
import { listClients } from './clients'
import { clientsHolding, getDashboard } from './dashboard'
import { getFund, listFunds } from './funds'
import { listBook, listPositions, readBook } from './positions'
import { yearlyReturnBp } from './returns'

/**
 * The reads of the S-A screens (#139) on the seed: the catalogue and one fund (PAR-31, INV-51),
 * Camille Vasseur's positions as D2 draws them (PAR-25, `design/passes/D2/camille-vasseur.md`),
 * and the adviser's dashboard (PAR-10). Who may read what is the isolation matrix's.
 */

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
const FIRM = seedId('organisation', 'firm-helianthe')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const NOW = new Date('2026-11-29T09:00:00Z')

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

describe('the fund catalogue (PAR-31, INV-51)', () => {
  it('lists the open funds with the classes the session sees and their latest NAV', async () => {
    const adviser = await rights('adviser', 'partner')
    const funds = value(await listFunds(conn.db, adviser, { limit: 100 })).items
    expect(funds.length).toBeGreaterThan(0)
    expect(funds.every((f) => f.openForSubscription)).toBe(true)
    const vce3 = funds.find((f) => f.id === VCE3)
    expect(vce3?.shareClasses.find((c) => c.id === VCE3_A)?.nav).toEqual({
      date: '2026-11-13',
      value: '158.510000',
    })
    // Hélianthe's clients are retail: no professional class in its portal, only counted.
    expect(funds.every((f) => f.shareClasses.every((c) => c.retailJourneys))).toBe(true)
    const wider = value(await listFunds(conn.db, adviser, { open: false, limit: 100 })).items
    expect(wider.length).toBeGreaterThan(funds.length)
    expect(wider.some((f) => f.reservedClasses > 0)).toBe(true)
  })

  it('pages the catalogue by cursor', async () => {
    const adviser = await rights('adviser', 'partner')
    const all = value(await listFunds(conn.db, adviser, { open: false, limit: 100 })).items
    const first = value(await listFunds(conn.db, adviser, { open: false, limit: 5 }))
    expect(first.items.map((f) => f.id)).toEqual(all.slice(0, 5).map((f) => f.id))
    const second = value(
      await listFunds(conn.db, adviser, { open: false, limit: 5, cursor: first.next }),
    )
    expect(second.items.map((f) => f.id)).toEqual(all.slice(5, 10).map((f) => f.id))
    const last = value(await listFunds(conn.db, adviser, { open: false, limit: 100 }))
    expect(last.next).toBeNull()
  })

  it('gives one fund with its classes, their NAV history and its documents', async () => {
    const fund = value(await getFund(conn.db, await rights('client-1', 'investor'), VCE3))
    expect(fund.id).toBe(VCE3)
    const a = fund.shareClasses.find((c) => c.id === VCE3_A)
    expect(a?.navHistory.length).toBeGreaterThan(0)
    const dates = a?.navHistory.map((n) => n.date) ?? []
    expect([...dates].sort()).toEqual(dates)
    expect(fund.documents.every((d) => d.class === 'generic')).toBe(true)
    // A fund's documents say nothing of who filed them: that is a holder's document's (#240).
    expect(fund.documents.some((d) => 'uploadedBySide' in d)).toBe(false)
  })

  it("shows a class's own document with its class only", async () => {
    // A professional class of a fund that also has a retail one.
    const classes = await conn.db.select().from(t.shareClass)
    const pro = classes.find(
      (c) =>
        !c.subscriberKinds.includes('natural_person') &&
        classes.some((o) => o.fundId === c.fundId && o.subscriberKinds.includes('natural_person')),
    )
    if (!pro) throw new Error('the seed has no fund with a retail and a professional class')
    const docId = randomUUID()
    await conn.db.insert(t.document).values({
      id: docId,
      class: 'generic',
      fundId: pro.fundId,
      shareClassId: pro.id,
      category: 'kid',
      title: 'DIC de la part professionnelle',
      storageKey: `test/${docId}`,
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'test',
      visibility: 'catalogue',
    })
    const partner = value(await getFund(conn.db, await rights('adviser', 'partner'), pro.fundId))
    expect(partner.documents.some((d) => d.id === docId)).toBe(false)
    expect(partner.reservedClasses).toBeGreaterThan(0)
    const staff = value(
      await getFund(conn.db, await rights('staff-middle-office', 'backoffice'), pro.fundId),
    )
    expect(staff.documents.find((d) => d.id === docId)?.shareClassId).toBe(pro.id)
  })

  it('does not find a fund that does not exist', async () => {
    const outcome = await getFund(conn.db, await rights('adviser', 'partner'), randomUUID())
    expect(outcome).toEqual({ ok: false, status: 404 })
  })
})

describe("Camille Vasseur's positions (PAR-25, INV-20)", () => {
  it('values her six positions at the latest NAV as D2 draws them', async () => {
    const read = value(await listPositions(conn.db, await rights('adviser', 'partner'), HOLDER))
    expect(read.positions).toHaveLength(6)
    expect(read.totals.positions).toBe(6)
    expect(read.totals.funds).toBe(6)
    // camille-vasseur.md: value 184 300,26 €, distributed 7 875,00 €.
    expect(read.totals.value).toBe(18_430_026)
    expect(read.totals.distributed).toBe(787_500)
    const vce3 = read.positions.find((p) => p.shareClass.id === VCE3_A)
    expect(vce3?.value).toBe(5_246_681)
    expect(vce3?.nav).toEqual({ date: '2026-11-13', value: '158.510000' })
    expect(vce3?.firstInvestedOn).toBe('2025-11-14')
    // More than one year since 14/11/2025: a yearly return is told.
    expect(vce3?.yearlyReturnBp).not.toBeNull()
    expect(vce3?.operations.map((o) => o.type)).toEqual(['subscription'])
    const byCode = (code: string) => read.positions.find((p) => p.fund.code === code)
    // VFO 3: 319 units at 128,20 € on 30/10/2026, and its published NAVs, oldest first.
    const vfo3 = byCode('onevest-flexible-opportunities-3')
    expect(vfo3?.value).toBe(4_089_580)
    expect(vfo3?.navHistory.length).toBeGreaterThan(1)
    expect(vfo3?.navHistory.at(-1)).toEqual(vfo3?.nav)
    // CI 2018: 150 € per unit distributed at the report of 30/06/2026, 37 units.
    const ci2018 = byCode('cap-innovation-2018')
    expect(ci2018?.distributed).toBe(555_000)
    expect(ci2018?.operations.map((o) => [o.type, o.valueDate])).toEqual([
      ['subscription', '2018-12-20'],
      ['distribution', '2026-06-30'],
    ])
    expect(byCode('cap-innovation-patrimoine-n-10')?.distributed).toBe(232_500)
    expect(byCode('qorval-patrimoine-2020')?.value).toBe(1_874_601)
  })

  it('totals what she paid in, the gain and the multiples from the ledger', async () => {
    const read = value(await listPositions(conn.db, await rights('client-1', 'investor'), HOLDER))
    const { totals } = read
    expect(totals.paidIn).toBe(totals.invested + totals.entryFees)
    expect(totals.gain).toBe(totals.value + totals.distributed + totals.redeemed - totals.paidIn)
    expect(totals.multiple).toBe(
      Math.round(((totals.value + totals.distributed) / totals.paidIn) * 100) / 100,
    )
    // The canvas's figures (D2, `camille-vasseur.md`): 185 555,84 € paid in with the past
    // orders' entry fees, a gain of 6 619,42 €, 1,04x, DPI 0,04 and RVPI 0,99.
    expect([
      totals.invested,
      totals.entryFees,
      totals.paidIn,
      totals.gain,
      totals.multiple,
      totals.dpi,
      totals.rvpi,
    ]).toEqual([17_912_072, 643_512, 18_555_584, 661_942, 1.04, 0.04, 0.99])
    const byFund = new Map(read.positions.map((p) => [p.shareClass.id, p]))
    // Each fund's fee is its past order's: amount × fee (« 331 × 151,12 + 3 % », « 319 × 103 »…).
    const fees: [string, number, number][] = [
      ['onevest-capital-europe-3', 150_062, 5_152_134],
      ['onevest-flexible-opportunities-3', 95_700, 3_285_700],
      ['qorval-founders-club', 88_250, 3_618_250],
      ['cap-innovation-2018', 92_500, 1_942_500],
      ['qorval-patrimoine-2020', 139_500, 2_929_500],
      ['cap-innovation-patrimoine-n-10', 77_500, 1_627_500],
    ]
    expect(
      fees.map(([fund]) => {
        const p = byFund.get(shareClassId(fund, 'A'))
        return [fund, p?.entryFees, p?.paidIn]
      }),
    ).toEqual(fees)
    // The yearly returns, in basis points. VCE 3, QFC and QP 2020 are the canvas's 1,1 %, 0,4 %
    // and −7,7 %; VFO 3, CI 2018, CIP 10 and the total differ (the canvas's 5,3 %, 5,0 %,
    // −0,4 % and 0,7 %: the pull request of the past orders).
    expect([
      ...[
        'onevest-capital-europe-3',
        'qorval-founders-club',
        'qorval-patrimoine-2020',
        'onevest-flexible-opportunities-3',
        'cap-innovation-2018',
        'cap-innovation-patrimoine-n-10',
      ].map((fund) => byFund.get(shareClassId(fund, 'A'))?.yearlyReturnBp),
      totals.yearlyReturnBp,
    ]).toEqual([184, 40, -774, 545, 473, -46, 78])
  })

  it('counts a distribution paid after the last NAV, taken off the value (foundations 4.4)', async () => {
    const oi = shareClassId('cap-innovation-2018', 'A')
    const before = value(await listPositions(conn.db, await rights('client-1', 'investor'), HOLDER))
    const was = before.positions.find((p) => p.shareClass.id === oi)
    if (!was) throw new Error('she holds Cap Innovation 2018')
    const adviser = async () => {
      const r = await rights('adviser', 'partner')
      const assets = value(await getDashboard(conn.db, r, { now: NOW })).assets
      const camille = value(await listClients(conn.db, r, { now: NOW })).items.find(
        (c) => c.id === HOLDER,
      )
      return { total: assets.total, client: camille?.value?.amount }
    }
    const encours = await adviser()
    await conn.db.insert(t.operation).values({
      holderId: HOLDER,
      shareClassId: oi,
      type: 'distribution',
      unitsScaled: 0,
      amount: 370_000,
      valueDate: '2026-09-15',
    })
    try {
      const after = value(
        await listPositions(conn.db, await rights('client-1', 'investor'), HOLDER),
      )
      const line = after.positions.find((p) => p.shareClass.id === oi)
      // Units valued at the NAV of 30/06/2026, rolled forward to the distribution's day: in
      // « Distribué », and out of the value, which still held it. Never counted twice.
      expect(line).toMatchObject({
        figuresAt: '2026-06-30',
        valueOn: '2026-09-15',
        distributedSinceNav: 370_000,
        distributed: was.distributed + 370_000,
        value: was.value - 370_000,
        paidIn: was.paidIn,
        gain: was.gain,
        multiple: was.multiple,
      })
      expect(line?.dpi).toBeGreaterThan(was.dpi ?? 0)
      expect(after.totals.distributed).toBe(before.totals.distributed + 370_000)
      expect(after.totals.value).toBe(before.totals.value - 370_000)
      expect(after.totals.multiple).toBe(before.totals.multiple)
      // The adviser's « Encours » (PAR-10, PAR-20) rolls the same value forward: her client
      // list and the dashboard move with her sheet, never apart from it.
      expect(await adviser()).toEqual({
        total: encours.total - 370_000,
        client: (encours.client ?? 0) - 370_000,
      })
    } finally {
      await conn.db
        .delete(t.operation)
        .where(and(eq(t.operation.holderId, HOLDER), eq(t.operation.valueDate, '2026-09-15')))
    }
  })

  it('adds a call paid after the last NAV that issued no unit at its amount (foundations 4.4)', async () => {
    const oi = shareClassId('cap-innovation-2018', 'A')
    const before = value(await listPositions(conn.db, await rights('client-1', 'investor'), HOLDER))
    const was = before.positions.find((p) => p.shareClass.id === oi)
    await conn.db.insert(t.operation).values({
      holderId: HOLDER,
      shareClassId: oi,
      type: 'capital_call',
      unitsScaled: 0,
      amount: 250_000,
      valueDate: '2026-09-16',
    })
    try {
      const after = value(
        await listPositions(conn.db, await rights('client-1', 'investor'), HOLDER),
      )
      const line = after.positions.find((p) => p.shareClass.id === oi)
      // Paid in, and still in the value at its amount until a NAV values it.
      expect([line?.paidIn, line?.value]).toEqual([
        (was?.paidIn ?? 0) + 250_000,
        (was?.value ?? 0) + 250_000,
      ])
    } finally {
      await conn.db
        .delete(t.operation)
        .where(and(eq(t.operation.holderId, HOLDER), eq(t.operation.valueDate, '2026-09-16')))
    }
  })

  it('values the units held today, not those a redemption dated later takes out (4.4)', async () => {
    const oi = shareClassId('cap-innovation-2018', 'A')
    const before = value(await listPositions(conn.db, await rights('client-1', 'investor'), HOLDER))
    const [held] = await conn.db
      .select({ units: t.position.unitsScaled })
      .from(t.position)
      .where(and(eq(t.position.holderId, HOLDER), eq(t.position.shareClassId, oi)))
    const half = Math.floor((held?.units ?? 0) / 2)
    await conn.db.insert(t.operation).values({
      holderId: HOLDER,
      shareClassId: oi,
      type: 'redemption',
      unitsScaled: half,
      amount: 1_000_000,
      valueDate: '2099-02-15',
    })
    await conn.db
      .update(t.position)
      .set({ unitsScaled: (held?.units ?? 0) - half })
      .where(and(eq(t.position.holderId, HOLDER), eq(t.position.shareClassId, oi)))
    try {
      const after = value(
        await listPositions(conn.db, await rights('client-1', 'investor'), HOLDER),
      )
      expect(after.totals).toEqual(before.totals)
    } finally {
      await conn.db
        .delete(t.operation)
        .where(and(eq(t.operation.holderId, HOLDER), eq(t.operation.valueDate, '2099-02-15')))
      await conn.db
        .update(t.position)
        .set({ unitsScaled: held?.units ?? 0 })
        .where(and(eq(t.position.holderId, HOLDER), eq(t.position.shareClassId, oi)))
    }
  })

  it('takes a flow dated after today in no figure (foundations 4.4)', async () => {
    const oi = shareClassId('cap-innovation-2018', 'A')
    const before = value(await listPositions(conn.db, await rights('client-1', 'investor'), HOLDER))
    await conn.db.insert(t.operation).values({
      holderId: HOLDER,
      shareClassId: oi,
      type: 'distribution',
      unitsScaled: 0,
      amount: 370_000,
      valueDate: '2099-01-15',
    })
    try {
      const after = value(
        await listPositions(conn.db, await rights('client-1', 'investor'), HOLDER),
      )
      expect(after.totals).toEqual(before.totals)
    } finally {
      await conn.db
        .delete(t.operation)
        .where(and(eq(t.operation.holderId, HOLDER), eq(t.operation.valueDate, '2099-01-15')))
    }
  })

  it("draws each of her funds' curves from published NAVs, ending at the NAV that values it (#241)", async () => {
    const read = value(await listPositions(conn.db, await rights('client-1', 'investor'), HOLDER))
    const curve = (code: string) => {
      const p = read.positions.find((x) => x.fund.code === code)
      const h = p?.navHistory ?? []
      return { points: h.length, from: h[0]?.date, to: h.at(-1)?.date, last: h.at(-1)?.value }
    }
    // the public register’s weekly chart (VCE 3, VFO 3), quarterly (QFC), and the reports' charts before it.
    expect(curve('onevest-capital-europe-3')).toEqual({
      points: 153,
      from: '2023-12-01',
      to: '2026-11-13',
      last: '158.510000',
    })
    expect(curve('onevest-flexible-opportunities-3')).toEqual({
      points: 71,
      from: '2022-12-31',
      to: '2026-10-30',
      last: '128.200000',
    })
    expect(curve('qorval-founders-club')).toEqual({
      points: 12,
      from: '2023-12-31',
      to: '2026-09-30',
      last: '104.640000',
    })
    expect(curve('qorval-patrimoine-2020')).toEqual({
      points: 8,
      from: '2021-12-31',
      to: '2026-06-30',
      last: '67.190000',
    })
    expect(curve('cap-innovation-2018')).toEqual({
      points: 9,
      from: '2019-12-31',
      to: '2026-06-30',
      last: '593.840000',
    })
    expect(curve('cap-innovation-patrimoine-n-10')).toEqual({
      points: 11,
      from: '2017-12-31',
      to: '2026-06-30',
      last: '428.440000',
    })
    // VCE 3 A's whole curve is the register’s chart: its end point too, which the register also draws.
    const rows = await conn.db
      .select({ source: t.nav.source })
      .from(t.nav)
      .where(eq(t.nav.shareClassId, VCE3_A))
    expect([...new Set(rows.map((r) => r.source))]).toEqual([
      'Public register, NAV chart of part A',
    ])
  })
})

describe("the adviser's dashboard (PAR-10)", () => {
  /** An order of Camille in a status, owned as the machine owns it, changed at `at`. */
  async function order(
    status: string,
    ownerRole: string,
    at: Date,
    amount = 2_000_000,
    initiator = 'adviser',
  ) {
    const id = randomUUID()
    await conn.db.insert(t.subscription).values({
      id,
      reference: `SOUS-${id.slice(0, 8)}`,
      holderId: HOLDER,
      fundId: VCE3,
      shareClassId: VCE3_A,
      channel: 'advised',
      amount,
      status: status as typeof t.subscription.$inferInsert.status,
      ownerRole: ownerRole as typeof t.subscription.$inferInsert.ownerRole,
      initiatorUserId: user(initiator),
      adviserFirmId: FIRM,
      adviserUserId: user('adviser'),
      statusChangedAt: at,
    })
    return id
  }

  it('is the partner portal only', async () => {
    for (const [key, audience] of [
      ['client-1', 'investor'],
      ['staff-middle-office', 'backoffice'],
    ] as const) {
      const outcome = await getDashboard(conn.db, await rights(key, audience), { now: NOW })
      expect(outcome.ok).toBe(false)
    }
  })

  const JULIEN = 112_801_561 + 1_997_591
  it('tells what waits on the adviser, the pipeline, the files due, the assets and the activity', async () => {
    const toAct = await order('awaiting_adviser', 'adviser', new Date('2026-11-28T10:00:00Z'))
    const toRemind = await order('awaiting_investor', 'investor', new Date('2026-11-24T10:00:00Z'))
    const fresh = await order('awaiting_investor', 'investor', new Date('2026-11-29T08:00:00Z'))
    const issued = await order('units_issued', 'none', new Date('2026-11-20T10:00:00Z'), 1_500_000)
    const old = await order('units_issued', 'none', new Date('2026-09-01T10:00:00Z'))
    // A draft is its initiator's alone (7.1): Nadia Ferrand's is not Julien Abadie's to count.
    await order('draft', 'initiator', new Date('2026-11-27T10:00:00Z'), 900_000, 'adviser-admin')
    const [file] = await conn.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, HOLDER))
    // The timeline: a line the dashboard tells, one only staff read, one it does not tell.
    const line = (action: string, visibleToClient: 'yes' | 'no') => ({
      subjectType: 'subscription',
      subjectId: issued,
      holderId: HOLDER,
      actorUserId: user('staff-middle-office'),
      source: 'system' as const,
      action,
      visibleToClient,
      occurredAt: new Date('2026-11-20T10:00:00Z'),
    })
    await conn.db
      .insert(t.timelineEvent)
      .values([
        line('subscription.units_issued', 'yes'),
        line('subscription.funded', 'no'),
        line('subscription.kid_opened', 'yes'),
      ])
    // An identity document replaced since: its old validity no longer counts.
    await conn.db.insert(t.fileBlock).values({
      investorFileId: file?.id as string,
      kind: 'identity',
      version: 99,
      data: {},
      validUntil: '2026-12-01',
      source: 'holder',
      supersededAt: new Date('2026-11-01T10:00:00Z'),
    })
    const requestId = randomUUID()
    await conn.db.insert(t.request).values({
      id: requestId,
      investorFileId: file?.id as string,
      subject: 'Justificatif de domicile à redéposer',
      addresseeRole: 'adviser',
      createdBy: user('staff-middle-office'),
      createdAt: new Date('2026-11-26T10:00:00Z'),
    })
    // A request addressed by name to the firm head: not Julien Abadie's to answer.
    const toNadia = randomUUID()
    await conn.db.insert(t.request).values({
      id: toNadia,
      investorFileId: file?.id as string,
      subject: 'Attestation à signer par la dirigeante',
      addresseeRole: 'adviser',
      addresseeUserId: user('adviser-admin'),
      createdBy: user('staff-middle-office'),
      createdAt: new Date('2026-11-26T11:00:00Z'),
    })
    const board = value(
      await getDashboard(conn.db, await rights('adviser', 'partner'), {
        now: NOW,
        since: new Date('2026-01-01T00:00:00Z'),
      }),
    )
    expect(board.scope).toBe('mine')
    const kinds = (id: string) =>
      board.waiting.filter((w) => w.subscriptionId === id).map((w) => w.kind)
    expect(kinds(toAct)).toEqual(['subscription_to_act'])
    expect(kinds(toRemind)).toEqual(['client_to_remind'])
    // Less than 48 hours waiting on the client: not yet a reminder.
    expect(kinds(fresh)).toEqual([])
    const asked = board.waiting.find((w) => 'requestId' in w && w.requestId === requestId)
    expect(asked?.kind).toBe('request_from_onevest')
    expect(asked?.holderName).toBe('Camille Vasseur')
    expect(board.waiting.some((w) => 'requestId' in w && w.requestId === toNadia)).toBe(false)
    // Units issued within 30 days stay in the pipeline (this one and Florent Vételay's 20 000 € of
    // 27/11/2026); older ones leave it.
    const issuedLine = board.pipeline.find((p) => p.status === 'units_issued')
    expect(issuedLine).toEqual({
      status: 'units_issued',
      count: 2,
      amount: 3_500_000,
      currency: 'EUR',
    })
    expect(board.pipeline.find((p) => p.status === 'awaiting_investor')?.count).toBe(2)
    expect(board.pipeline.some((p) => p.status === 'draft')).toBe(false)
    expect(issued).not.toBe(old)
    // Her identity card is valid until 14/02/2027, within 90 days of 29/11/2026; the seed's
    // three others of keeping files up to date: Thibault Lescure's passport ended on 23/11/2026,
    // Margaux Delorme's update sent and in review, Florent Vételay's review on 29/12/2026.
    expect(board.updatesDue.clients.map((c) => [c.holderId, c.dueOn, c.bucket]).sort()).toEqual(
      [
        [HOLDER, '2027-02-14', 'within90Days'],
        [seedId('holder', 'client-lescure'), '2026-11-23', 'overdue'],
        [seedId('holder', 'client-delorme'), '2026-11-20', 'within30Days'],
        [seedId('holder', 'client-vetelay'), '2026-12-29', 'within30Days'],
      ].sort(),
    )
    expect(board.updatesDue.within90Days).toBe(1)
    // Julien Abadie's eight clients at the NAVs of 13/11/2026 (`helianthe-positions.md`, « Main »:
    // 1 128 016 € in D2 v130, 8 clients, 6 funds), and Florent Vételay's 126,023 units of
    // 27/11/2026 at 158,51 € (D2 v141 draws 126 units).
    expect(board.assets.total).toBe(JULIEN)
    expect(board.assets.clients).toBe(8)
    expect(board.assets.funds).toBe(6)
    expect(board.assets.navTo).toBe('2026-11-13')
    expect(
      board.activity.filter((a) => a.kind === 'line').map((a) => [a.action, a.subjectId]),
    ).toEqual([['subscription.units_issued', issued]])
    expect(board.activity.find((a) => a.kind === 'line')?.holderName).toBe('Camille Vasseur')
  })

  it("tells a fund's new document, and not one of a class the adviser does not see", async () => {
    // A professional class of VCE 3, which Camille holds, with its own document, beside a
    // document of the fund itself, both published within the week.
    const [retailClass] = await conn.db
      .select()
      .from(t.shareClass)
      .where(eq(t.shareClass.id, VCE3_A))
    if (!retailClass) throw new Error('the seed has no VCE 3 part A')
    const proId = randomUUID()
    await conn.db.insert(t.shareClass).values({
      ...retailClass,
      id: proId,
      code: 'TEST-I',
      isin: null,
      subscriberKinds: ['legal_person'],
    })
    const doc = (title: string, shareClassId: string | null) => {
      const id = randomUUID()
      return {
        id,
        class: 'generic' as const,
        fundId: VCE3,
        shareClassId,
        category: 'kid' as const,
        title,
        storageKey: `test/${id}`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'test',
        visibility: 'catalogue' as const,
        publishedAt: new Date(NOW.getTime() - 3_600_000),
      }
    }
    const fundDoc = doc('Rapport du fonds', null)
    const proDoc = doc('DIC de la part professionnelle', proId)
    await conn.db.insert(t.document).values([fundDoc, proDoc])
    const board = value(
      await getDashboard(conn.db, await rights('adviser', 'partner'), { now: NOW }),
    )
    const told = board.activity.filter((a) => a.kind === 'fund_document').map((a) => a.id)
    expect([told.includes(fundDoc.id), told.includes(proDoc.id)]).toEqual([true, false])
    await conn.db.delete(t.document).where(inArray(t.document.id, [fundDoc.id, proDoc.id]))
    await conn.db.delete(t.shareClass).where(eq(t.shareClass.id, proId))
  })

  it('counts as clients the persons whose household holds units, never a company (D2 v210)', async () => {
    const holder = (key: string) => seedId('holder', key)
    const olivier = holder('client-olivier-santerre')
    const alcyon = holder('company-alcyon-invest')
    const santerre = [olivier, alcyon, holder('company-santerre-participations')]
    // Units held through a company of the household: its person is a client holding them.
    expect(await clientsHolding(conn.db, santerre, new Set([alcyon]))).toBe(1)
    // The companies alone: no client.
    expect(await clientsHolding(conn.db, [alcyon], new Set([alcyon]))).toBe(0)
    expect(await clientsHolding(conn.db, santerre, new Set())).toBe(0)
    // A person who holds nothing, beside another person of the household who does: both clients.
    const antoine = holder('client-antoine-mercadier')
    const corentin = holder('client-corentin-mercadier')
    expect(await clientsHolding(conn.db, [antoine, corentin], new Set([antoine]))).toBe(2)
  })

  it("keeps an adviser's own clients apart from the firm's, and another firm out", async () => {
    // Nadia Ferrand heads the firm and is no referent of Julien Abadie's clients: her own scope
    // holds her five clients and two companies (D2 v130), which count under their client, not as
    // clients of their own (D2 v209, its InfoTip); by default she sees the firm (PAR-10).
    const nadia = await rights('adviser-admin', 'partner')
    const mine = value(await getDashboard(conn.db, nadia, { now: NOW, scope: 'mine' }))
    expect([mine.assets.total, mine.assets.clients]).toEqual([53_602_375, 5])
    expect(mine.waiting).toEqual([])
    const firm = value(await getDashboard(conn.db, nadia, { now: NOW }))
    expect(firm.scope).toBe('firm')
    expect(firm.assets.total).toBe(JULIEN + 53_602_375)
    // Julien Abadie's eight and Nadia Ferrand's five.
    expect(firm.assets.clients).toBe(13)
    // An adviser of another firm sees none of it, in either scope.
    for (const scope of ['mine', 'firm'] as const) {
      const other = value(
        await getDashboard(conn.db, await rights('other-adviser', 'partner'), { now: NOW, scope }),
      )
      expect(other.assets.total).toBe(0)
      expect(other.waiting).toEqual([])
      expect(other.pipeline).toEqual([])
      expect(other.updatesDue.clients).toEqual([])
      expect(other.activity).toEqual([])
    }
  })
})

describe('the published NAV curves (#241)', () => {
  const navOf = async (fund: string, share: string, date: string) => {
    const rows = await conn.db
      .select({ value: t.nav.value, source: t.nav.source })
      .from(t.nav)
      .where(and(eq(t.nav.shareClassId, shareClassId(fund, share)), eq(t.nav.date, date)))
    return rows[0] ?? null
  }
  const datesOf = async (fund: string, share: string) =>
    (
      await conn.db
        .select({ date: t.nav.date })
        .from(t.nav)
        .where(eq(t.nav.shareClassId, shareClassId(fund, share)))
    )
      .map((r) => r.date)
      .sort()

  it('holds the values the register and the reports print, inside each curve', async () => {
    // the register’s weekly NAV, where the report's « 31/12/2023 » gives way to it.
    expect(await navOf('onevest-flexible-opportunities-3', 'A', '2023-12-29')).toEqual({
      value: '110.160000',
      source: 'Public register, NAV chart of part A',
    })
    expect(await navOf('onevest-flexible-opportunities-3', 'A', '2023-12-31')).toBeNull()
    // Before the register’s three years, the report's chart, by its page and label.
    expect(await navOf('onevest-flexible-opportunities-3', 'A', '2022-12-31')).toEqual({
      value: '99.840000',
      source:
        'Report of 30/06/2026 (onevest-flexible-opportunities-3/rapport-semestriel-au-30-06-2026-parts-a.pdf), page 7, NAV chart, label « 31/12/2022 »',
    })
    expect(await navOf('cap-innovation-patrimoine-n-10', 'A', '2021-12-31')).toEqual({
      value: '798.410000',
      source:
        'Report of 30/06/2026 (cap-innovation-patrimoine-n-10/rapport-semestriel-au-30-06-2026.pdf), page 2, NAV chart, label « Déc-21 »',
    })
    // L's own chart, not A's: they part between 26/09 and 26/12/2025.
    expect((await navOf('onevest-capital-europe-3', 'L', '2025-12-26'))?.value).toBe('151.540000')
    expect((await navOf('onevest-capital-europe-3', 'A', '2025-12-26'))?.value).toBe('151.640000')
    // The NAV of Camille's VCE 3 purchase (D2 v126): 331 units at 151,12 €.
    expect((await navOf('onevest-capital-europe-3', 'A', '2025-11-14'))?.value).toBe('151.120000')
  })

  it("dates the platform's price by the register, and keeps it only when the register does not draw it", async () => {
    // VCE 3 C: 158,36 € is the register’s NAV of 30/10/2026; its curve runs on to 20/11.
    const c = await datesOf('onevest-capital-europe-3', 'C')
    expect(c.at(-1)).toBe('2026-11-20')
    expect(c.includes('2026-11-24')).toBe(false)
    expect((await navOf('onevest-capital-europe-3', 'C', '2026-10-30'))?.value).toBe('158.360000')
    // VFC 3 A: the register stops at 30/09/2026 (99,72 €); the platform's later 100,02 € stays.
    const eec = await datesOf('onevest-founders-club-3', 'A')
    expect(eec.slice(-2)).toEqual(['2026-09-30', '2026-11-24'])
    // CVF B: the platform's 100 € is the nominal; the register’s NAV ends its curve.
    expect((await datesOf('qorval-campus-venture-fund', 'B')).at(-1)).toBe('2026-06-30')
    // No chart on the register: the class keeps its single price.
    expect(await datesOf('onevest-capital-europe-3', 'E')).toEqual(['2026-11-24'])
    expect(await datesOf('onevest-flexible-opportunities-3', 'D2')).toEqual(['2026-11-24'])
  })

  it('names, on every row, the document it was read from, or the simulated fund it is', async () => {
    const rows = await conn.db
      .select({
        source: t.nav.source,
        simulated: t.fund.simulated,
        kinds: t.shareClass.subscriberKinds,
      })
      .from(t.nav)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.nav.shareClassId))
      .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    const named = (s: string) =>
      s.startsWith('Public register, NAV chart of part ') ||
      /^Report of \d{2}\/\d{2}\/\d{4} \([^/)]+\/[^)]+\.pdf\), page \d+/.test(s) ||
      s.startsWith('Fund page, last NAV shown')
    // A NAV is read from a document, but a simulated institutional fund's own, which says so
    // (foundations 14; #601). Only an institutional class of a simulated fund has one, a class
    // no natural person subscribes (#615): VYC and VYO, retail and partly simulated, keep the
    // last NAV their page shows.
    const ownSimulated = (r: (typeof rows)[number]) =>
      r.simulated && r.kinds.includes('legal_person') && !r.kinds.includes('natural_person')
    expect(
      rows.filter((r) => (r.source === SIMULATED_NAV_SOURCE ? !ownSimulated(r) : !named(r.source))),
    ).toEqual([])
    expect(rows.some((r) => r.source === SIMULATED_NAV_SOURCE)).toBe(true)
  })
})

describe('one book of several holders (D1 (suite) v64 4 c, « Titulaire : Tout »)', () => {
  const OTHER = seedId('holder', 'client-ravier')
  it('sums the holders’ amounts, says each position’s holder, and takes one yearly return', async () => {
    const r = await rights('adviser', 'partner')
    const one = value(await listPositions(conn.db, r, HOLDER))
    const two = value(await listPositions(conn.db, r, OTHER))
    expect(two.positions.length > 0).toBe(true)
    const both = value(await listBook(conn.db, r, [HOLDER, OTHER]))
    expect(both.positions).toHaveLength(one.positions.length + two.positions.length)
    expect(both.positions.filter((p) => p.holderId === OTHER)).toHaveLength(two.positions.length)
    expect(both.totals.value).toBe(one.totals.value + two.totals.value)
    expect(both.totals.paidIn).toBe(one.totals.paidIn + two.totals.paidIn)
    expect(both.totals.distributed).toBe(one.totals.distributed + two.totals.distributed)
    expect(both.totals.gain).toBe(one.totals.gain + two.totals.gain)
    expect(both.totals.positions).toBe(one.totals.positions + two.totals.positions)
    const held = (p: (typeof both.positions)[number]) => p.unitsScaled > 0 && p.currency === 'EUR'
    // Distinct funds over both books, not the sum of each book's count.
    expect(both.totals.funds).toBe(new Set(both.positions.filter(held).map((p) => p.fund.id)).size)
    expect(both.totals.funds < one.totals.funds + two.totals.funds).toBe(true)
    expect(both.commitments.filter((c) => c.holderId === OTHER)).toHaveLength(
      two.commitments.length,
    )
    expect(both.commitments).toHaveLength(one.commitments.length + two.commitments.length)
    // One yearly return on every flow of both books, never an average of the two.
    const today = '2026-12-16'
    const a = value(await readBook(conn.db, r, HOLDER, { today }))
    const b = value(await readBook(conn.db, r, OTHER, { today }))
    const once = value(await listBook(conn.db, r, [HOLDER, OTHER], { today }))
    expect(once.totals.yearlyReturnBp).not.toBeNull()
    expect(once.totals.yearlyReturnBp).toBe(yearlyReturnBp([...a.flows, ...b.flows], today))
    // Named twice, read once.
    expect(value(await listBook(conn.db, r, [HOLDER, HOLDER])).positions).toHaveLength(
      one.positions.length,
    )
  })

  it('is refused whole when one holder is not the caller’s', async () => {
    const r = await rights('client-1', 'investor')
    expect((await listBook(conn.db, r, [HOLDER, OTHER])).ok).toBe(false)
    expect((await listBook(conn.db, r, [HOLDER])).ok).toBe(true)
    expect((await listBook(conn.db, r, [])).ok).toBe(false)
  })
})
