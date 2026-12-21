import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights, type Rights } from '../access/authorize'
import { agreedClasses } from '../access/firm-classes'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { parisDay } from '../files/fields'
import type { Outcome } from '../outcome'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { createDraft } from '../subscriptions/service'
import { CLIENT_HOLDER } from '../test-kit'
import { writer } from '../write'
import { fundClients } from './fund-clients'
import { getFund, listFunds } from './funds'

/**
 * What INV-30 and INV-31 read of a fund beyond its classes (issue 238), on the seed: the facts
 * its published documents give, the fees of its classes, the companies and the sectors of its
 * latest report, the next dealing; and what the schema refuses, so a published fund carries only what
 * is published (AGENTS.md rule 9).
 */

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>
const rights = (key: string, audience: Audience): Promise<Rights> =>
  loadRights(conn.db, { sessionId: 'test', userId: seedId('user', key), audience })
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
const fundId = (code: string) => seedId('fund', code)
const VCE3 = fundId('onevest-capital-europe-3')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

/** The constraint a write broke, or null when it passed. */
const refusedBy = async (run: () => Promise<unknown>) => {
  try {
    await run()
    return null
  } catch (error) {
    let e: unknown = error
    while (e && typeof e === 'object') {
      const c = (e as { constraint?: unknown }).constraint
      if (typeof c === 'string') return c
      e = (e as { cause?: unknown }).cause
    }
    return 'no constraint'
  }
}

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

describe('the catalogue (INV-30)', () => {
  it("lists the open funds in D1's order, each with its published facts", async () => {
    const funds = value(await listFunds(conn.db, await rights('client-1', 'investor'))).items
    expect(funds.slice(0, 5).map((f) => [f.shortName, f.catalogueRank])).toEqual([
      ['VCE 3', 1],
      ['VFC 3', 2],
      ['Momentum Europe 2026', 3],
      ['VYC', 4],
      ['VYO', 5],
    ])
    const by = (short: string) => funds.find((f) => f.shortName === short)
    expect(
      ['VCE 3', 'VFC 3', 'Momentum Europe 2026', 'VYC', 'VYO'].map((s) => {
        const f = by(s)
        return [f?.assetClass, f?.riskIndicator, f?.horizonYears, f?.lockUpYears, f?.isEltif]
      }),
    ).toEqual([
      ['private_equity', 3, 8, null, false],
      ['private_equity', 6, 10, 10, true],
      ['venture', 6, 10, 10, false],
      ['private_debt', 4, null, null, true],
      ['secondaries', 4, null, null, false],
    ])
    expect([by('VYC')?.name, by('VYC')?.liquidity, by('VYO')?.adviserOnly]).toEqual([
      '1vest Yield Credit',
      // #585's other terms: VYC's rules publish none of them (#238).
      {
        redemption: 'quarterly',
        capBp: 500,
        from: '2027-10-01',
        cutOff: null,
        notice: null,
        execution: null,
        paymentMonths: null,
      },
      true,
    ])
    expect(by('VCE 3')?.texts.card).toEqual({
      fr: 'Capital-investissement européen, accessible en continu.',
      en: 'European private equity, open to subscription at all times.',
    })
    expect([by('VCE 3')?.valuationFrequency, by('VCE 3')?.liquidity.redemption]).toEqual([
      'weekly',
      'monthly',
    ])
    // Only VCE 3's regulation sets a dealing rule: a Thursday, at 12:00 in Paris.
    expect(by('VCE 3')?.dealing?.rule).toEqual({
      weekday: 4,
      time: '12:00',
      timeZone: 'Europe/Paris',
    })
    expect(by('VYC')?.dealing).toBeNull()
    // VFC 3 is an ELTIF (its rules' cover: approved as one on 10 April 2025), and its rules,
    // article 9.1, let a holder cancel within two weeks of subscribing; VCE 3 is not one.
    expect(
      ['VFC 3', 'VYC', 'VCE 3', 'Momentum Europe 2026'].map((s) => by(s)?.withdrawalPeriodDays),
    ).toEqual([14, 14, null, null])
    // The seed holds no video: the block appears once the back office files an address (BO-61).
    expect(funds.filter((f) => f.video)).toEqual([])
    // Nothing invented on a published fund: only the simulated institutional funds hold a
    // demonstration example, the asset class D1 gives them.
    expect(funds.every((f) => f.examples.length === 0 || f.simulated)).toBe(true)
    const marked = await conn.db
      .select({ code: t.fund.code, fields: t.fund.exampleFields, simulated: t.fund.simulated })
      .from(t.fund)
      .where(sql`cardinality(${t.fund.exampleFields}) > 0`)
      .orderBy(t.fund.code)
    expect(marked).toEqual(
      [
        'onevest-climate-transition-fund',
        'onevest-direct-lending-viii',
        'onevest-scale-up-fund-iv',
      ].map((code) => ({ code, fields: ['assetClass'], simulated: true })),
    )
    // The ELTIFs are the funds whose own documents say so (#619): VFC 3 and VYC, open; QFC,
    // VFC 2 and the real estate fund, closed. A withdrawal period only on an ELTIF.
    const eltifs = await conn.db
      .select({ code: t.fund.code, days: t.fund.withdrawalPeriodDays, since: t.fund.eltifSince })
      .from(t.fund)
      .where(eq(t.fund.isEltif, true))
      .orderBy(t.fund.code)
    // The day of approval only where the rules read print it (#622): VFC 3's and QFC's covers.
    expect(eltifs.map((f) => [f.code, f.days, f.since])).toEqual([
      ['onevest-european-property-ii-eltif-private-fund', 14, null],
      ['onevest-founders-club-2', 14, null],
      ['onevest-founders-club-3', 14, '2025-04-10'],
      ['qorval-founders-club', 14, '2020-06-02'],
      ['vyc-onevest-yield-credit', 14, null],
    ])
    expect(by('VFC 3')?.eltifSince).toBe('2025-04-10')
    expect(by('VCE 3')?.eltifSince).toBeNull()
    // A fund no longer an ELTIF (BO-61) says no day of approval, though the column keeps it.
    const vfc3 = by('VFC 3')
    if (!vfc3) throw new Error('no VFC 3')
    await conn.db.update(t.fund).set({ isEltif: false }).where(eq(t.fund.id, vfc3.id))
    try {
      const again = value(await listFunds(conn.db, await rights('client-1', 'investor'))).items
      expect(again.find((f) => f.id === vfc3.id)?.eltifSince).toBeNull()
    } finally {
      await conn.db.update(t.fund).set({ isEltif: true }).where(eq(t.fund.id, vfc3.id))
    }
  })

  it('gives each class the fees its fund publishes, the entry fee as the cap', async () => {
    const funds = value(await listFunds(conn.db, await rights('client-1', 'investor'))).items
    const a = funds.find((f) => f.id === VCE3)?.shareClasses.find((c) => c.id === VCE3_A)
    const regulation = seedId('document', 'onevest-capital-europe-3/reglement-du-fonds.pdf')
    expect(a?.entryFeeCapBp).toBe(400)
    expect(a?.fees.map((f) => [f.kind, f.rateBp, f.basis, f.perYear, f.documentId])).toEqual([
      ['entry', 400, 'amount_subscribed', false, regulation],
      ['management', 180, 'net_assets', true, regulation],
      ['performance', 1000, 'net_asset_increase', true, regulation],
    ])
    // In the order of the kinds, whatever the order the rows were written in.
    const operating = randomUUID()
    await conn.db.insert(t.shareClassFee).values({
      id: operating,
      shareClassId: VCE3_A,
      kind: 'operating',
      rateBp: 10,
      basis: 'net_assets',
      hurdleBp: null,
      perYear: true,
      source: 'test',
    })
    const again = value(await listFunds(conn.db, await rights('client-1', 'investor'))).items
    expect(
      again
        .find((f) => f.id === VCE3)
        ?.shareClasses.find((c) => c.id === VCE3_A)
        ?.fees.map((f) => f.kind),
    ).toEqual(['entry', 'management', 'operating', 'performance'])
    await conn.db.delete(t.shareClassFee).where(eq(t.shareClassFee.id, operating))
    const vyc = funds.find((f) => f.shortName === 'VYC')?.shareClasses[0]
    expect(vyc?.fees.map((f) => [f.kind, f.rateBp, f.documentId])).toEqual([['entry', 200, null]])
  })
})

describe('one fund (INV-31)', () => {
  it("gives the companies and the sectors of the fund's latest report", async () => {
    // An older report's lines, which the read leaves aside.
    const [sectorOf] = await conn.db
      .select({ id: t.fundSector.sourceDocumentId })
      .from(t.fundSector)
      .where(eq(t.fundSector.fundId, VCE3))
      .limit(1)
    if (!sectorOf) throw new Error('no sector seeded for VCE 3')
    const older = { holding: randomUUID(), sector: randomUUID() }
    await conn.db.insert(t.fundHolding).values({
      id: older.holding,
      fundId: VCE3,
      name: 'Ligne d’un rapport plus ancien',
      weightBp: 9000,
      weightBasis: 'nav',
      asOf: '2025-12-31',
      position: 1,
    })
    await conn.db.insert(t.fundSector).values({
      id: older.sector,
      fundId: VCE3,
      asOf: '2025-12-31',
      label: { fr: 'Secteur ancien', en: 'Older sector' },
      weightBp: 9000,
      weightBasis: 'nav',
      position: 1,
      sourceDocumentId: sectorOf.id,
    })
    const fund = value(await getFund(conn.db, await rights('client-1', 'investor'), VCE3))
    await conn.db.delete(t.fundHolding).where(eq(t.fundHolding.id, older.holding))
    await conn.db.delete(t.fundSector).where(eq(t.fundSector.id, older.sector))
    expect(fund.holdings?.asOf).toBe('2026-06-30')
    // In the order of the report's table, as D1 draws the first four.
    expect(fund.holdings?.items.slice(0, 4).map((h) => h.name)).toEqual([
      'Vorudrim',
      'Naraequis Group',
      'Voracland',
      'Ravonyx',
    ])
    expect(fund.holdings?.items[0]).toMatchObject({ country: 'Allemagne', page: 11 })
    expect(fund.sectors?.items.map((s) => [s.label.fr, s.weightBp])).toEqual([
      ['Industrie', 2600],
      ["Technologies de l'information", 2500],
      ['Soins de santé', 1800],
      ['Finance', 900],
      ['Consommation discrétionnaire', 900],
      ['Services de communication', 800],
      ['Biens de consommation de base', 400],
      ['Autres', 200],
    ])
    expect([fund.sectors?.asOf, fund.sectors?.basis, fund.sectors?.page]).toEqual([
      '2026-06-30',
      'nav',
      12,
    ])
    // Camille holds VCE 3: the report is hers to open, and its id goes with its figures.
    const report = fund.documents.find((d) => d.id === fund.holdings?.documentId)
    expect(report?.periodEnd).toBe('2026-06-30')
    // #615, #617: C alone is held through contracts the platform does not register.
    expect(fund.reservedClassCodes).toEqual(['C'])
  })

  it('names the report only to a session that may open it', async () => {
    // An adviser of another firm holds no client in VCE 3: the figures, not the report.
    const fund = value(await getFund(conn.db, await rights('other-adviser', 'partner'), VCE3))
    expect([
      (fund.holdings?.items.length ?? 0) > 0,
      fund.holdings?.documentId,
      fund.sectors?.documentId,
    ]).toEqual([true, null, null])
  })

  it('gives no figures for a fund whose reports the seed has not read', async () => {
    const fund = value(
      await getFund(
        conn.db,
        await rights('client-1', 'investor'),
        fundId('vyc-onevest-yield-credit'),
      ),
    )
    expect([fund.holdings, fund.sectors]).toEqual([null, null])
  })
})

describe('the classes open to the firm (PAR-40, PAR-41, D2 v137)', () => {
  /** « VCE 3 A » and whether the session's firm may sell it, for every class it sees. */
  const open = async (key: string, audience: Audience) =>
    value(
      await listFunds(conn.db, await rights(key, audience), { open: false, limit: 100 }),
    ).items.flatMap((f) =>
      f.shareClasses.map((c) => [`${f.shortName} ${c.code}`, c.openToFirm] as const),
    )
  const pick = (rows: (readonly [string, boolean | undefined])[], names: string[]) =>
    names.map((n) => rows.find(([name]) => name === n)?.[1])

  it('opens to each firm the classes its agreement covers that day, and says nothing to an investor', async () => {
    const names = [
      'VCE 3 A',
      'VCE 3 D',
      'VFC 3 A',
      'Momentum Europe 2026 A',
      'VYC A1',
      'VYC A2',
      'VYO A1',
    ]
    expect(pick(await open('adviser', 'partner'), names)).toEqual([
      true,
      false,
      true,
      true,
      true,
      false,
      false,
    ])
    expect(pick(await open('other-adviser', 'partner'), names)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      true,
    ])
    expect(pick(await open('client-1', 'investor'), names)).toEqual(names.map(() => undefined))
  })

  it('closes a class whose agreement has ended or not begun', async () => {
    // The day in Paris, as the agreement is read (the UTC day differs an hour or two a night),
    // moved by whole calendar days, so a change of hour never shifts it.
    const day = (offset: number) => {
      const [y, m, d] = parisDay(new Date()).split('-').map(Number)
      return new Date(Date.UTC(y as number, (m as number) - 1, (d as number) + offset))
        .toISOString()
        .slice(0, 10)
    }
    const [lormel] = await conn.db
      .select({ firm: t.firmMembership.adviserFirmId })
      .from(t.firmMembership)
      .where(eq(t.firmMembership.userId, seedId('user', 'other-adviser')))
    const ids = [randomUUID(), randomUUID()]
    await conn.db.insert(t.distributionAgreement).values([
      {
        id: ids[0] as string,
        adviserFirmId: lormel?.firm as string,
        shareClassId: VCE3_A,
        startsOn: day(-30),
        endsOn: day(-1),
      },
      {
        id: ids[1] as string,
        adviserFirmId: lormel?.firm as string,
        shareClassId: VCE3_A,
        startsOn: day(1),
      },
    ])
    try {
      expect(pick(await open('other-adviser', 'partner'), ['VCE 3 A'])).toEqual([false])
      const fund = value(await getFund(conn.db, await rights('other-adviser', 'partner'), VCE3))
      expect(fund.shareClasses.find((c) => c.id === VCE3_A)?.openToFirm).toBe(false)
    } finally {
      await conn.db.delete(t.distributionAgreement).where(
        sql`id IN (${sql.join(
          ids.map((i) => sql`${i}`),
          sql`, `,
        )})`,
      )
    }
  })

  it('puts first, in « Tous les fonds », the funds the firm’s clients hold', async () => {
    const funds = value(
      await listFunds(conn.db, await rights('adviser', 'partner'), { open: false, limit: 100 }),
    ).items
    const held = (short: string) => funds.find((f) => f.shortName === short)?.heldByClients
    expect([held('VCE 3'), held('VYC')]).toEqual([true, false])
    // Only an adviser's catalogue says it: never an investor's, nor the back office's.
    for (const [key, audience] of [
      ['client-1', 'investor'],
      ['staff-middle-office', 'backoffice'],
    ] as const) {
      const items = value(
        await listFunds(conn.db, await rights(key, audience), { open: false, limit: 100 }),
      ).items
      expect(items.some((f) => 'heldByClients' in f)).toBe(false)
    }
  })

  it('reads the agreement’s day in Paris, as the back office does', async () => {
    const [helianthe] = (await rights('adviser', 'partner')).firms
    const ids = [randomUUID(), randomUUID()]
    const vycA2 = shareClassId('vyc-onevest-yield-credit', 'A2')
    const vceD = shareClassId('onevest-capital-europe-3', 'D')
    await conn.db.insert(t.distributionAgreement).values([
      {
        id: ids[0] as string,
        adviserFirmId: helianthe?.adviserFirmId as string,
        shareClassId: vycA2,
        startsOn: '2026-12-01',
      },
      // Its last day is 30/11 in Paris, that day included.
      {
        id: ids[1] as string,
        adviserFirmId: helianthe?.adviserFirmId as string,
        shareClassId: vceD,
        startsOn: '2026-01-01',
        endsOn: '2026-11-30',
      },
    ])
    try {
      // 23:30 UTC on 30/11 is 00:30 on 01/12 in Paris.
      const at = async (iso: string) => {
        const open = await agreedClasses(
          conn.db,
          [helianthe?.adviserFirmId as string],
          new Date(iso),
        )
        return [open.has(vycA2), open.has(vceD)]
      }
      expect(await at('2026-11-30T22:30:00Z')).toEqual([false, true])
      expect(await at('2026-11-30T23:30:00Z')).toEqual([true, false])
    } finally {
      await conn.db.delete(t.distributionAgreement).where(
        sql`id IN (${sql.join(
          ids.map((i) => sql`${i}`),
          sql`, `,
        )})`,
      )
    }
  })

  it('refuses an adviser’s order on a class outside the firm’s agreement', async () => {
    const w = writer(await rights('adviser', 'partner'))
    const refused = await createDraft(conn.db, w, {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('vyc-onevest-yield-credit', 'A2'),
      amount: 2_000_000,
      entryFeeBp: 0,
    })
    expect(refused.ok ? null : refused).toMatchObject({
      status: 400,
      fields: { shareClassId: 'not_in_agreement' },
    })
  })

  it('holds an advised client to the firm’s agreement, from the investor portal too', async () => {
    const w = writer(await rights('client-1', 'investor'))
    const draft = (code: string) =>
      createDraft(conn.db, w, {
        holderId: CLIENT_HOLDER,
        shareClassId: shareClassId('onevest-capital-europe-3', code),
        amount: 2_000_000,
      })
    const refused = await draft('D')
    expect(refused.ok ? null : refused).toMatchObject({
      status: 400,
      fields: { shareClassId: 'not_in_agreement' },
    })
    expect((await draft('A')).ok).toBe(true)
  })

  it('checks the client’s own firm, never another firm the adviser belongs to', async () => {
    // Julien also joins Lormel, whose agreement opens VYO A1; his client is Hélianthe's.
    const [lormel] = await conn.db
      .select({ firm: t.firmMembership.adviserFirmId })
      .from(t.firmMembership)
      .where(eq(t.firmMembership.userId, seedId('user', 'other-adviser')))
    const id = randomUUID()
    await conn.db.insert(t.firmMembership).values({
      id,
      userId: seedId('user', 'adviser'),
      adviserFirmId: lormel?.firm as string,
      role: 'adviser',
    })
    try {
      const w = writer(await rights('adviser', 'partner'))
      expect(w.rights.firms.length).toBe(2)
      const refused = await createDraft(conn.db, w, {
        holderId: CLIENT_HOLDER,
        shareClassId: shareClassId('vyo-onevest-yield-opportunities', 'A1'),
        amount: 2_500_000,
        entryFeeBp: 0,
      })
      expect(refused.ok ? null : refused).toMatchObject({
        status: 400,
        fields: { shareClassId: 'not_in_agreement' },
      })
    } finally {
      await conn.db.delete(t.firmMembership).where(eq(t.firmMembership.id, id))
    }
  })
})

describe('a fund for the firm (PAR-41 on a closed fund, D2 v138)', () => {
  const VFO3 = fundId('onevest-flexible-opportunities-3')
  const lines = async (key: string) =>
    ((await fundClients(conn.db, await rights(key, 'partner'), VFO3))?.lines ?? []).map((l) => [
      l.name,
      l.code,
      l.unitsScaled / 10 ** l.unitDecimals,
      l.value,
    ])

  it('gives an adviser their own clients’ positions, valued at the latest NAV', async () => {
    // Julien Abadie's six clients in VFO 3 (`helianthe-positions.md`; Camille Vasseur, D2 v138:
    // 319 units, 40 895,80 €), at 128,20 €.
    expect(await lines('adviser')).toEqual([
      ['Léonie Barthès', 'A', 700, 8_974_000],
      ['Florent Vételay', 'A', 650, 8_333_000],
      ['Albane Ravier', 'A', 500, 6_410_000],
      ['Camille Vasseur', 'A', 319, 4_089_580],
      ['Corentin Mercadier', 'A', 200, 2_564_000],
      ['Thibault Lescure', 'A', 150, 1_923_000],
    ])
    const read = await fundClients(conn.db, await rights('adviser', 'partner'), VFO3)
    expect(read?.lines[0]?.nav).toEqual({ value: '128.200000', date: '2026-10-30' })
    // Nadia Ferrand's Alcyon Invest holds VFO 3: the note names her.
    expect(read?.otherAdvisers).toEqual(['Nadia Ferrand'])
  })

  it('leaves out the units her hidden direct orders bought (#253)', async () => {
    // Camille Vasseur's VFO 3 order turned into one she placed alone, which she does not show.
    const [op] = await conn.db
      .select({ sub: t.operation.subscriptionId })
      .from(t.operation)
      .where(
        and(
          eq(t.operation.holderId, CLIENT_HOLDER),
          eq(t.operation.shareClassId, shareClassId('onevest-flexible-opportunities-3', 'A')),
          eq(t.operation.type, 'subscription'),
        ),
      )
    const sub = op?.sub as string
    const [before] = await conn.db
      .select({ channel: t.subscription.channel })
      .from(t.subscription)
      .where(eq(t.subscription.id, sub))
    await conn.db
      .update(t.subscription)
      .set({ channel: 'direct' })
      .where(eq(t.subscription.id, sub))
    // Alcyon Invest, Nadia Ferrand's client in VFO 3, made Julien Abadie's for the test: only
    // Camille Vasseur could then name Nadia.
    const alcyon = seedId('holder', 'company-alcyon-invest')
    await conn.db
      .update(t.holder)
      .set({ referentAdviserId: seedId('user', 'adviser') })
      .where(eq(t.holder.id, alcyon))
    try {
      expect((await lines('adviser')).some((l) => l[0] === 'Camille Vasseur')).toBe(false)
      // Made Nadia Ferrand's client, she holds no unit the firm reads: Nadia is not named.
      await conn.db
        .update(t.holder)
        .set({ referentAdviserId: seedId('user', 'adviser-admin') })
        .where(eq(t.holder.id, CLIENT_HOLDER))
      const read = await fundClients(conn.db, await rights('adviser', 'partner'), VFO3)
      expect(read?.otherAdvisers).toEqual([])
    } finally {
      await conn.db
        .update(t.holder)
        .set({ referentAdviserId: seedId('user', 'adviser-admin') })
        .where(eq(t.holder.id, alcyon))
      await conn.db
        .update(t.holder)
        .set({ referentAdviserId: seedId('user', 'adviser') })
        .where(eq(t.holder.id, CLIENT_HOLDER))
      await conn.db
        .update(t.subscription)
        .set({ channel: before?.channel as 'advised' })
        .where(eq(t.subscription.id, sub))
    }
  })

  it('names the firm’s other advisers whose clients hold the fund', async () => {
    // Nadia Ferrand made referent of Camille Vasseur, whose orders Julien Abadie advised.
    const [before] = await conn.db
      .select({ referent: t.holder.referentAdviserId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    await conn.db
      .update(t.holder)
      .set({ referentAdviserId: seedId('user', 'adviser-admin') })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    try {
      const read = await fundClients(conn.db, await rights('adviser', 'partner'), VFO3)
      expect(read?.otherAdvisers).toEqual(['Nadia Ferrand'])
      // Not in a fund her clients do not hold.
      const other = await fundClients(
        conn.db,
        await rights('adviser', 'partner'),
        fundId('onevest-founders-club-3'),
      )
      expect(other?.otherAdvisers).toEqual([])
      // Nor once her account is disabled, nor once she has left the firm.
      const nadia = seedId('user', 'adviser-admin')
      await conn.db.update(t.appUser).set({ disabledAt: new Date() }).where(eq(t.appUser.id, nadia))
      const disabled = await fundClients(conn.db, await rights('adviser', 'partner'), VFO3)
      await conn.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, nadia))
      expect(disabled?.otherAdvisers).toEqual([])
      await conn.db
        .update(t.firmMembership)
        .set({ revokedAt: new Date() })
        .where(eq(t.firmMembership.userId, nadia))
      const left = await fundClients(conn.db, await rights('adviser', 'partner'), VFO3)
      await conn.db
        .update(t.firmMembership)
        .set({ revokedAt: null })
        .where(eq(t.firmMembership.userId, nadia))
      expect(left?.otherAdvisers).toEqual([])
    } finally {
      await conn.db
        .update(t.holder)
        .set({ referentAdviserId: before?.referent ?? null })
        .where(eq(t.holder.id, CLIENT_HOLDER))
    }
  })

  it('leaves out the clients of the firm’s other advisers, and answers no other audience', async () => {
    // Nadia Ferrand heads the firm: she reads her Alcyon Invest, not Julien Abadie's clients.
    expect(await lines('adviser-admin')).toEqual([['Alcyon Invest', 'A', 967, 12_396_940]])
    expect(await lines('other-adviser')).toEqual([])
    expect(await fundClients(conn.db, await rights('client-1', 'investor'), VFO3)).toBeNull()
  })

  it('never names a client of another firm, even one whose referent the adviser is', async () => {
    // Benoît Lormel (Cabinet Lormel Conseil) made referent of Hélianthe's Camille Vasseur: he
    // still does not read her (rule 6).
    const [before] = await conn.db
      .select({ referent: t.holder.referentAdviserId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    await conn.db
      .update(t.holder)
      .set({ referentAdviserId: seedId('user', 'other-adviser') })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    try {
      expect(await lines('other-adviser')).toEqual([])
    } finally {
      await conn.db
        .update(t.holder)
        .set({ referentAdviserId: before?.referent ?? null })
        .where(eq(t.holder.id, CLIENT_HOLDER))
    }
  })

  it('gives each class the retrocession the firm’s agreement sets, to an adviser only', async () => {
    const rate = async (key: string, audience: Audience, fund: string) =>
      value(await getFund(conn.db, await rights(key, audience), fundId(fund))).shareClasses.map(
        (c) => [c.code, c.retrocessionBp],
      )[0]
    expect(await rate('adviser', 'partner', 'onevest-flexible-opportunities-3')).toEqual(['A', 90])
    expect(await rate('adviser', 'partner', 'onevest-capital-europe-3')).toEqual(['A', 81])
    expect(await rate('adviser', 'partner', 'qorval-founders-club')).toEqual(['A', 80])
    expect(await rate('adviser', 'partner', 'onevest-founders-club-3')).toEqual(['A', null])
    expect(await rate('client-1', 'investor', 'onevest-flexible-opportunities-3')).toEqual([
      'A',
      undefined,
    ])
  })

  it('gives a database seeded before the column the same rates, by migration 0017', () => {
    const sql = readFileSync(
      new URL('../db/migrations/0017_agreement_retrocession.sql', import.meta.url),
      'utf8',
    )
    for (const [fund, bp] of [
      ['onevest-capital-europe-3', 81],
      ['qorval-founders-club', 80],
      ['onevest-flexible-opportunities-3', 90],
    ] as const) {
      const id = seedId('distribution_agreement', `firm-helianthe:${fund}:A`)
      expect(sql.includes(`"retrocession_bp" = ${bp} WHERE "id" = '${id}'`)).toBe(true)
    }
  })

  it('keeps the higher rate of two agreements on one class', async () => {
    // Lormel's agreement on VYO A1 at 50 bp, a second one of Lormel at 70 bp, in force too.
    const vyoA1 = shareClassId('vyo-onevest-yield-opportunities', 'A1')
    const [lormel] = await conn.db
      .select({ firm: t.firmMembership.adviserFirmId })
      .from(t.firmMembership)
      .where(eq(t.firmMembership.userId, seedId('user', 'other-adviser')))
    const firm = lormel?.firm as string
    const [row] = await conn.db
      .select({ id: t.distributionAgreement.id })
      .from(t.distributionAgreement)
      .where(
        and(
          eq(t.distributionAgreement.adviserFirmId, firm),
          eq(t.distributionAgreement.shareClassId, vyoA1),
        ),
      )
    const id = randomUUID()
    await conn.db
      .update(t.distributionAgreement)
      .set({ retrocessionBp: 50 })
      .where(eq(t.distributionAgreement.id, row?.id as string))
    await conn.db.insert(t.distributionAgreement).values({
      id,
      adviserFirmId: firm,
      shareClassId: vyoA1,
      startsOn: '2025-06-01',
      retrocessionBp: 70,
    })
    try {
      expect((await agreedClasses(conn.db, [firm], new Date())).get(vyoA1)).toBe(70)
    } finally {
      await conn.db.delete(t.distributionAgreement).where(eq(t.distributionAgreement.id, id))
      await conn.db
        .update(t.distributionAgreement)
        .set({ retrocessionBp: null })
        .where(eq(t.distributionAgreement.id, row?.id as string))
    }
  })
})

describe('the schema', () => {
  /** The constraint a write broke, null when it went through: a refusal for its own reason. */

  it('keeps demonstration examples off a published fund, and a text in both languages', async () => {
    const real = (set: Partial<typeof t.fund.$inferInsert>) =>
      refusedBy(() => conn.db.update(t.fund).set(set).where(eq(t.fund.id, VCE3)))
    expect([
      await real({ exampleFields: ['riskIndicator'] }),
      await real({ texts: { card: { fr: 'Une phrase.', en: ' ' } } }),
      await real({ texts: { card: { fr: 'Une phrase.' } as never } }),
      await real({ texts: { other: { fr: 'a', en: 'b' } } as never }),
      await real({ redemptionCapBp: 500, redemptionFrequency: null }),
      await real({ redemptionCapBp: 0, redemptionFrequency: 'monthly' }),
      await real({ redemptionCapBp: 10_001, redemptionFrequency: 'monthly' }),
      await real({ lockUpYears: 0 }),
      await real({ horizonYears: 0 }),
      await real({ videoUrl: 'https://example.com/76979871' }),
      await real({ videoUrl: 'https://vimeo.com/76979871?share=copy' }),
    ]).toEqual([
      'fund_example_fields',
      'fund_texts',
      'fund_texts',
      'fund_texts',
      'fund_redemption_cap',
      'fund_redemption_cap',
      'fund_redemption_cap',
      'fund_years',
      'fund_years',
      'fund_video_url',
      'fund_video_url',
    ])
    // A simulated fund may say which of its values are examples, from the closed list only.
    const growth = fundId('onevest-scale-up-fund-iv')
    const simulated = (exampleFields: string[]) =>
      refusedBy(() => conn.db.update(t.fund).set({ exampleFields }).where(eq(t.fund.id, growth)))
    expect([
      await simulated(['name']),
      await simulated(['riskIndicator']),
      await simulated(['assetClass']),
    ]).toEqual(['fund_example_fields', null, null])
  })

  it('refuses a fee out of bounds, or whose hurdle does not match its basis', async () => {
    const fee = (
      basis: 'net_asset_increase' | 'performance_above_hurdle',
      hurdleBp: number | null,
      rateBp = 100,
      on: { code: string; kind: 'exit' | 'entry' } = { code: 'D', kind: 'exit' },
    ) =>
      refusedBy(() =>
        conn.db.insert(t.shareClassFee).values({
          id: randomUUID(),
          shareClassId: shareClassId('onevest-capital-europe-3', on.code),
          kind: on.kind,
          rateBp,
          basis,
          hurdleBp,
          perYear: false,
          source: 'test',
        }),
      )
    expect([
      await fee('net_asset_increase', 500),
      await fee('performance_above_hurdle', null),
      await fee('net_asset_increase', null, 10_001),
      await fee('net_asset_increase', null, -1),
      await fee('performance_above_hurdle', 0),
      // One fee of a kind per class: VCE 3 A has its entry fee already.
      await fee('net_asset_increase', null, 100, { code: 'A', kind: 'entry' }),
    ]).toEqual([
      'share_class_fee_hurdle',
      'share_class_fee_hurdle',
      'share_class_fee_rate',
      'share_class_fee_rate',
      'share_class_fee_hurdle',
      'share_class_fee_class_kind_key',
    ])
  })

  it('refuses a retrocession rate below 0 % or above 100 %', async () => {
    const [row] = await conn.db
      .select({ id: t.distributionAgreement.id })
      .from(t.distributionAgreement)
      .limit(1)
    const rate = (bp: number | null) => () =>
      conn.db
        .update(t.distributionAgreement)
        .set({ retrocessionBp: bp })
        .where(eq(t.distributionAgreement.id, row?.id as string))
    const [before] = await conn.db
      .select({ bp: t.distributionAgreement.retrocessionBp })
      .from(t.distributionAgreement)
      .where(eq(t.distributionAgreement.id, row?.id as string))
    try {
      expect(await refusedBy(rate(-1))).toBe('distribution_agreement_retrocession')
      expect(await refusedBy(rate(10_001))).toBe('distribution_agreement_retrocession')
      expect(await refusedBy(rate(0))).toBeNull()
      expect(await refusedBy(rate(null))).toBeNull()
    } finally {
      await rate(before?.bp ?? null)()
    }
  })

  it('refuses a sector without both languages, or out of bounds', async () => {
    const [report] = await conn.db
      .select({ id: t.fundSector.sourceDocumentId, asOf: t.fundSector.asOf })
      .from(t.fundSector)
      .where(eq(t.fundSector.fundId, VCE3))
      .limit(1)
    if (!report) throw new Error('no sector seeded for VCE 3')
    const sector = (label: { fr: string; en: string }, weightBp: number, position = 999) =>
      refusedBy(() =>
        conn.db.insert(t.fundSector).values({
          fundId: VCE3,
          asOf: report.asOf,
          label,
          weightBp,
          weightBasis: 'nav',
          position,
          sourceDocumentId: report.id,
        }),
      )
    expect([
      await sector({ fr: 'Santé', en: ' ' }, 100),
      await sector({ fr: 'Santé', en: 'Health' }, 10_001),
      await sector({ fr: ' ', en: 'Health' }, 100),
      await sector({ fr: 'Santé', en: 'Health' }, -1),
      // One line per place of the report's table.
      await sector({ fr: 'Santé', en: 'Health' }, 100, 1),
    ]).toEqual([
      'fund_sector_label',
      'fund_sector_weight',
      'fund_sector_label',
      'fund_sector_weight',
      'fund_sector_fund_date_position_key',
    ])
  })
})

describe('a fund in liquidation (PAR-41, D2 v139)', () => {
  const QP2015 = fundId('qorval-patrimoine-2015')

  it('says where its liquidation stands, as its half-year report prints it', async () => {
    const fund = value(await getFund(conn.db, await rights('adviser', 'partner'), QP2015))
    expect(fund.status).toBe('liquidation')
    // Page 1 of `qorval-patrimoine-2015/rapport-semestriel-au-30-06-2026.pdf`; the source stays in the row.
    expect(fund.liquidation).toEqual({
      asOf: '2026-06-30',
      since: '2024-11-27',
      regulatorApprovedOn: '2024-11-20',
      companiesLeft: 31,
      estimatedValue: 1_950_000_000,
      paidPerUnit: 3_500,
      paidGross: true,
      payments: 2,
      netAssets: 2_007_227_874,
      returnSinceOriginBp: 750,
    })
    const [row] = await conn.db
      .select({ liquidation: t.fund.liquidation })
      .from(t.fund)
      .where(eq(t.fund.id, QP2015))
    expect(
      row?.liquidation?.source.startsWith(
        'qorval-patrimoine-2015/rapport-semestriel-au-30-06-2026.pdf: ',
      ),
    ).toBe(true)
    // Its report stays with the fund's holders and their advisers (foundations 10): no client of
    // Hélianthe holds the fund, so its adviser reads the values, not the report.
    expect(fund.documents).toEqual([])
  })

  it('gives every fund in liquidation its values, and no other fund any', async () => {
    const rows = await conn.db
      .select({ code: t.fund.code, status: t.fund.status, liquidation: t.fund.liquidation })
      .from(t.fund)
    const withValues = rows.filter((r) => r.liquidation !== null)
    expect(withValues.every((r) => r.status === 'liquidation')).toBe(true)
    // Qorval Flexible Opportunities 1's report prints none of them in this form.
    expect(
      rows.filter((r) => r.status === 'liquidation' && r.liquidation === null).map((r) => r.code),
    ).toEqual(['qorval-flexible-opportunities-1'])
    expect(withValues.length).toBe(10)
    const open = value(await getFund(conn.db, await rights('adviser', 'partner'), VCE3))
    expect(open.liquidation).toBeNull()
  })

  it('refuses a liquidation on a fund that is not in liquidation', async () => {
    const [row] = await conn.db
      .select({ liquidation: t.fund.liquidation })
      .from(t.fund)
      .where(eq(t.fund.id, fundId('qorval-patrimoine-2015')))
    const set = (id: string) => () =>
      conn.db
        .update(t.fund)
        .set({ liquidation: row?.liquidation ?? null })
        .where(eq(t.fund.id, id))
    expect(await refusedBy(set(VCE3))).toBe('fund_liquidation')
    // Its nearest neighbours: a fund in pre-liquidation, a fund closed to subscription.
    expect(await refusedBy(set(fundId('qorval-patrimoine-2020')))).toBe('fund_liquidation')
    expect(await refusedBy(set(fundId('onevest-flexible-opportunities-3')))).toBe(
      'fund_liquidation',
    )
    // Not an object: refused on a fund in liquidation too.
    expect(
      await refusedBy(() =>
        conn.db.execute(
          sql`UPDATE app.fund SET liquidation = '[]'::jsonb WHERE id = ${fundId('qorval-patrimoine-2015')}`,
        ),
      ),
    ).toBe('fund_liquidation')
    try {
      expect(await refusedBy(set(fundId('qorval-croissance')))).toBeNull()
    } finally {
      await conn.db
        .update(t.fund)
        .set({ liquidation: null })
        .where(eq(t.fund.id, fundId('qorval-croissance')))
    }
  })

  it('says no liquidation date for a fund whose report prints none', async () => {
    // Qorval Patrimoine n°5's page 1 dates its « dissolution » (20/07/2024), not a liquidation.
    const ip5 = value(
      await getFund(conn.db, await rights('adviser', 'partner'), fundId('qorval-patrimoine-n-5')),
    )
    expect(ip5.liquidation?.since).toBeNull()
    expect(ip5.liquidation?.regulatorApprovedOn).toBeNull()
    expect(ip5.liquidation?.paidGross).toBe(false)
  })

  it('gives a database seeded before #619 the rows the seed now writes, by migration 0041', async () => {
    const statements = (file: string) =>
      readFileSync(new URL(`../db/migrations/${file}`, import.meta.url), 'utf8')
        .split('--> statement-breakpoint')
        .map((s) =>
          s
            .split('\n')
            .filter((line) => !line.startsWith('--'))
            .join('\n')
            .trim()
            .replace(/;$/, ''),
        )
    const updates = statements('0041_fund_eltif_since.sql').filter((s) => s.startsWith('UPDATE'))
    // 0040 derived the access from `is_eltif`, then still false on these three funds.
    const access = statements('0040_share_class_eligibility.sql').find((s) =>
      s.startsWith('UPDATE "app"."fund" SET "investor_access"'),
    )
    const ids = ['onevest-founders-club-3', 'qorval-founders-club', 'onevest-founders-club-2'].map(
      (code) => seedId('fund', code),
    )
    // The whole row, so a column 0041 forgets cannot pass unseen; `updated_at` is the clock's.
    const rows = async () =>
      (await conn.db.select().from(t.fund).where(inArray(t.fund.id, ids)).orderBy(t.fund.id)).map(
        ({ updatedAt: _, ...row }) => row,
      )
    const seeded = await rows()
    expect(seeded.length).toBe(3)
    expect(updates.length).toBe(3)
    expect(access).toBeTruthy()
    const restore = async () => {
      for (const { id: rowId, createdAt: _, ...row } of seeded)
        await conn.db.update(t.fund).set(row).where(eq(t.fund.id, rowId))
    }
    const idList = ids.map((i) => `'${i}'`).join(', ')
    try {
      // As a database seeded before #619 had them, after 0040: none an ELTIF, no day, `retail`.
      await conn.db
        .update(t.fund)
        .set({ isEltif: false, withdrawalPeriodDays: null, eltifSince: null })
        .where(inArray(t.fund.id, ids))
      await conn.db.execute(sql.raw(`${access} WHERE "id" IN (${idList})`))
      expect((await rows()).map((r) => r.investorAccess)).toEqual(['retail', 'retail', 'retail'])
      for (const update of updates) await conn.db.execute(sql.raw(update))
      expect(await rows()).toEqual(seeded)
      // Each guard on its own: a row 0041 already brought is never written again.
      await conn.db
        .update(t.fund)
        .set({ withdrawalPeriodDays: 30, investorAccess: 'retail' })
        .where(inArray(t.fund.id, ids))
      for (const update of updates) await conn.db.execute(sql.raw(update))
      const again = await rows()
      expect(again.every((r) => r.withdrawalPeriodDays === 30)).toBe(true)
      expect(again.every((r) => r.investorAccess === 'retail')).toBe(true)
    } finally {
      await restore()
    }
  })

  it('gives a database seeded before the column the same values, by migration 0019', async () => {
    const updates = readFileSync(
      new URL('../db/migrations/0019_fund_liquidation.sql', import.meta.url),
      'utf8',
    )
      .split('--> statement-breakpoint')
      .map((s) =>
        s
          .split('\n')
          .filter((line) => !line.startsWith('--'))
          .join('\n')
          .trim(),
      )
      .filter((s) => s.startsWith('UPDATE'))
    const before = await conn.db
      .select({ id: t.fund.id, liquidation: t.fund.liquidation })
      .from(t.fund)
      .orderBy(t.fund.id)
    try {
      await conn.db.update(t.fund).set({ liquidation: null })
      for (const update of updates) await conn.db.execute(sql.raw(update))
      const after = await conn.db
        .select({ id: t.fund.id, liquidation: t.fund.liquidation })
        .from(t.fund)
        .orderBy(t.fund.id)
      expect(updates.length).toBe(10)
      expect(after).toEqual(before)

      // Every UPDATE writes only a fund still in liquidation (what protects the deployed build: the
      // CHECK refuses values on another status), and only a row still without values.
      const targets = before.filter((r) => r.liquidation !== null)
      await conn.db.update(t.fund).set({ liquidation: null })
      await conn.db
        .update(t.fund)
        .set({ status: 'liquidated' })
        .where(
          inArray(
            t.fund.id,
            targets.map((r) => r.id),
          ),
        )
      for (const update of updates) await conn.db.execute(sql.raw(update))
      const moved = await conn.db
        .select({ liquidation: t.fund.liquidation })
        .from(t.fund)
        .where(
          inArray(
            t.fund.id,
            targets.map((r) => r.id),
          ),
        )
      expect(moved.every((r) => r.liquidation === null)).toBe(true)
      await conn.db
        .update(t.fund)
        .set({ status: 'liquidation' })
        .where(
          inArray(
            t.fund.id,
            targets.map((r) => r.id),
          ),
        )
      for (const r of targets) {
        if (!r.liquidation) continue
        await conn.db
          .update(t.fund)
          .set({ liquidation: { ...r.liquidation, companiesLeft: 0 } })
          .where(eq(t.fund.id, r.id))
      }
      for (const update of updates) await conn.db.execute(sql.raw(update))
      const kept = await conn.db
        .select({ liquidation: t.fund.liquidation })
        .from(t.fund)
        .where(
          inArray(
            t.fund.id,
            targets.map((r) => r.id),
          ),
        )
      expect(kept.length).toBe(10)
      expect(kept.every((r) => r.liquidation?.companiesLeft === 0)).toBe(true)
    } finally {
      for (const row of before) {
        await conn.db.update(t.fund).set({ liquidation: null }).where(eq(t.fund.id, row.id))
      }
      await conn.db
        .update(t.fund)
        .set({ status: 'liquidation' })
        .where(
          inArray(
            t.fund.id,
            before.filter((r) => r.liquidation !== null).map((r) => r.id),
          ),
        )
      for (const row of before) {
        await conn.db
          .update(t.fund)
          .set({ liquidation: row.liquidation })
          .where(eq(t.fund.id, row.id))
      }
    }
  })
})
