import { join } from 'node:path'
import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { MONTCLAR, prepareMontclar } from '../demo/montclar'
import { parisDay } from '../documents/received'
import { listCalendar } from '../events/calendar'
import { menuCounts } from '../reads/counts'
import { listPositions } from '../reads/positions'
import { dayPlus } from '../seed/events'
import { seedId } from '../seed/ids'
import { lastQuarterEnd } from '../seed/institutional'
import { type Kit, openKit, refusal, TEST_SECRET, user, value } from '../test-kit'
import { INSTITUTIONAL_DECLARATION_GROUPS, INSTITUTIONAL_DECLARATIONS_VERSION } from './commitment'
import { basisOf, exportGroup, getGroup } from './group'

/**
 * INV-70 « Vue du groupe » and INV-24 « Engagements » (D1 v236 `Groupe`, `Engagements`): Groupe
 * Montclar as its team reads it, at the figures D1 prints for SC Montclar Patrimoine, then with
 * BO-94's third checkpoint and Scale-up IV in its signatures.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const GROUP = MONTCLAR.group
const SC = seedId('holder', 'montclar-sc')
const SAS = seedId('holder', 'montclar-sas')
const LP3 = seedId('holder', 'lp3-entity')
const HUGUES = seedId('user', 'montclar-hugues')
const NADEGE = seedId('user', 'montclar-nadege')
const GROWTH = seedId('fund', 'onevest-scale-up-fund-iv')

/** The register's reader (`scripts/register-check.mjs`), which reads back what `workbook` writes. */
const checker = join(__dirname, '../../../../../scripts/register-check.mjs')
async function rowsOf(bytes: Buffer): Promise<string[][]> {
  const { sheets } = (await import(checker)) as {
    sheets: (file: Buffer) => Map<string, string[][]>
  }
  return [...sheets(bytes).values()][0] ?? []
}

describe('a client group, as its team reads it', () => {
  it('gives SC Montclar Patrimoine the figures of D1 `Groupe`, by fund, entity and group', async () => {
    const today = parisDay(new Date())
    const view = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(view.group.name).toBe('Groupe Montclar')
    expect(view.reader).toEqual({ groupRole: 'team_admin' })
    expect(view.figuresAt).toEqual({ from: lastQuarterEnd(today), to: lastQuarterEnd(today) })
    // D1 v286 « Valeur des parts et montants payés » (#721 point 23): from the quarter end before
    // the first call to the last NAV, the frame's series to the euro (606,4 / 600,0 k€ … 1 412,0 /
    // 1 323,0 k€).
    expect(view.history.map((p) => [p.value, p.paidNet])).toEqual([
      [0, 0],
      [60_635_564, 60_000_000],
      [61_178_029, 60_000_000],
      [107_537_939, 105_000_000],
      [109_734_726, 105_000_000],
      [141_200_000, 132_300_000],
    ])
    expect(view.history.at(-1)?.date).toBe(lastQuarterEnd(today))
    expect(view.history.every((p) => /^\d{4}-(03-31|06-30|09-30|12-31)$/.test(p.date))).toBe(true)
    // « SC Montclar Patrimoine | 3 000 000 € | 1 350 000 € | 1 650 000 € | 27 000 € |
    // 1 412 000 € | 0,02x | 1,05x | 1,07x | 8,3 % »: the line, the entity and the group.
    const figures = {
      committed: 300_000_000,
      called: 135_000_000,
      uncalled: 165_000_000,
      paidIn: 135_000_000,
      distributed: 2_700_000,
      value: 141_200_000,
      dpi: 0.02,
      rvpi: 1.05,
      tvpi: 1.07,
    }
    expect(view.lines).toHaveLength(1)
    expect(view.lines[0]).toMatchObject({ holderId: SC, ...figures })
    expect(view.lines[0]?.fund.name).toBe('1vest Direct Lending VIII')
    // INV-21 for the entity (D1 v257 `PositionInstit`): « 3 appels payés », « 1 distribution reçue ».
    expect(view.lines[0]).toMatchObject({ calls: 3, distributions: 1, unvalued: [] })
    expect(view.byEntity).toEqual([expect.objectContaining({ holderId: SC, ...figures })])
    expect(view.total).toMatchObject(figures)
    for (const level of [view.lines[0], view.byEntity[0], view.total]) {
      expect(Math.round((level?.yearlyReturnBp ?? 0) / 10)).toBe(83)
    }
    // The entity's card: « Société civile · SIREN (fictif) 900 000 025 · Lyon », its file, its
    // commitment confirmed, its value, the people who reach it (Hugues on the group, Nadège on it).
    // Before it, the SAS the group knows by its register only (D1 v269 `Groupe`, « Corbélie
    // Participations SAS · À compléter, Dossier à constituer »): no commitment, a draft file.
    expect(view.entities).toEqual([
      expect.objectContaining({
        holderId: SAS,
        name: 'Corbélie Participations SAS',
        registration: { number: '900000017', siren: true },
        committed: 0,
        pending: [],
        unitsHeld: false,
        file: { status: 'draft', approvedAt: null, nextReviewAt: null },
      }),
      expect.objectContaining({
        holderId: SC,
        name: 'SC Montclar Patrimoine',
        registration: { number: '900000025', siren: true },
        city: 'Lyon',
        committed: 300_000_000,
        pending: [],
        value: 141_200_000,
        unitsHeld: true,
        people: 2,
      }),
    ])
    // The group's team administrator reads the file's status and dates, as D1 `Groupe` prints
    // them (`file.status`, #643); so does an entity's reader (`viewer`, #721 point 10 b).
    const sc = (entities: { holderId: string; file: unknown }[]) =>
      entities.find((e) => e.holderId === SC)
    expect(sc(view.entities)?.file).toEqual({
      status: 'approved',
      approvedAt: expect.anything(),
      nextReviewAt: expect.anything(),
    })
    const nadege = value(await getGroup(kit.db, await kit.rights(NADEGE, 'investor'), GROUP))
    // Nadège reads the SC alone, not the SAS.
    expect(nadege.entities.map((e) => e.holderId)).toEqual([SC])
    expect(sc(nadege.entities)?.file).toEqual({
      status: 'approved',
      approvedAt: expect.anything(),
      nextReviewAt: expect.anything(),
    })
    expect(view.contact).toMatchObject({ role: 'investor_relations' })
    // Direct Lending VIII's NAVs are simulated (rule 9): the line and the view say so.
    expect(view.lines[0]?.simulated).toBe(true)
    expect(view.simulated).toBe(true)
  })

  it('shows an entity’s reader that entity, and nothing to another team or a firm', async () => {
    const nadege = value(await getGroup(kit.db, await kit.rights(NADEGE, 'investor'), GROUP))
    expect(nadege.reader).toEqual({ groupRole: null })
    expect(nadege.entities.map((e) => e.holderId)).toEqual([SC])
    const other = await kit.rights(user('lp2-admin'), 'investor')
    expect(refusal(await getGroup(kit.db, other, GROUP))).toMatchObject({ status: 404 })
    const adviser = (await kit.adviser()).rights
    expect(refusal(await getGroup(kit.db, adviser, GROUP))).toMatchObject({ status: 404 })
    // An entity is not a group; an id that is none answers as a group no one reads.
    const hugues = await kit.rights(HUGUES, 'investor')
    expect(refusal(await getGroup(kit.db, hugues, SC))).toMatchObject({ status: 404 })
    expect(refusal(await getGroup(kit.db, hugues, 'not-an-id'))).toMatchObject({ status: 404 })
    // Nor does the back office or a firm, in step 2b (BO-32 comes with step 4).
    const middle = (await kit.middle()).rights
    expect(refusal(await getGroup(kit.db, middle, GROUP))).toMatchObject({ status: 404 })
  })

  it('filters by entity and fund, the totals with them, and refuses an entity it does not read', async () => {
    const hugues = await kit.rights(HUGUES, 'investor')
    const sc = value(await getGroup(kit.db, hugues, GROUP, { holder: SC }))
    expect(sc.lines.map((l) => l.holderId)).toEqual([SC])
    const none = value(await getGroup(kit.db, hugues, GROUP, { fund: GROWTH }))
    expect(none.lines).toEqual([])
    expect(none.byEntity).toEqual([])
    // The chart follows the same filters: no line kept, no point (#721 point 23).
    expect(none.history).toEqual([])
    expect(sc.history.length > 0).toBe(true)
    // No line, no value communicated: none, not 0,00 € (D1 v257 `GroupeSansValeur`).
    expect(none.total).toMatchObject({
      committed: 0,
      paidIn: 0,
      value: null,
      unvalued: [],
      tvpi: null,
    })
    // The entities stay listed: the filter is of the figures.
    expect(none.entities.map((e) => e.holderId)).toEqual([SAS, SC])
    expect(refusal(await getGroup(kit.db, hugues, GROUP, { holder: LP3 }))).toMatchObject({
      status: 400,
      fields: { holder: 'invalid' },
    })
    expect(refusal(await getGroup(kit.db, hugues, GROUP, { fund: 'x' }))).toMatchObject({
      status: 400,
      fields: { fund: 'invalid' },
    })
  })

  it('takes a call and a distribution paid after the last NAV, as the position does (4.4)', async () => {
    const hugues = await kit.rights(HUGUES, 'investor')
    const shareClassId = (
      await kit.db
        .select({ id: t.position.shareClassId })
        .from(t.position)
        .where(eq(t.position.holderId, SC))
    )[0]?.id as string
    const after = dayPlus(lastQuarterEnd(parisDay(new Date())), 1)
    const ops = await kit.db
      .insert(t.operation)
      .values(
        [
          { holderId: SC, shareClassId, type: 'capital_call' as const, amount: 30_000_000 },
          { holderId: SC, shareClassId, type: 'distribution' as const, amount: 5_000_000 },
        ]
          .map((o) => ({ ...o, unitsScaled: 0, valueDate: after }))
          // A call paid on the NAV's own day is in its figures, as the positions count it.
          .concat({
            holderId: SC,
            shareClassId,
            type: 'capital_call' as const,
            amount: 10_000_000,
            unitsScaled: 0,
            valueDate: lastQuarterEnd(parisDay(new Date())),
          }),
      )
      .returning({ id: t.operation.id })
    try {
      const view = value(await getGroup(kit.db, hugues, GROUP))
      // Every flow up to today: the call of the NAV's day and those after it, the distribution
      // after it; the value is rolled forward from the NAV (+30 M€ called, −5 M€ distributed).
      expect(view.total).toMatchObject({
        called: 175_000_000,
        paidIn: 175_000_000,
        distributed: 7_700_000,
      })
      expect(view.lines[0]).toMatchObject({ calls: 5, distributions: 2 })
      const [held] = value(await listPositions(kit.db, hugues, SC)).positions
      expect(view.total.value).toBe(held?.value)
      expect(held?.distributedSinceNav).toBe(5_000_000)
      // The net IRR on the same flows as the position's.
      const [read] = value(await listPositions(kit.db, hugues, SC)).positions
      expect(view.total.yearlyReturnBp).toBe(read?.yearlyReturnBp)
    } finally {
      for (const op of ops) await kit.db.delete(t.operation).where(eq(t.operation.id, op.id))
    }
  })

  it('waits for no value on a commitment with nothing called yet', async () => {
    const before = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    const [c] = await kit.db
      .insert(t.commitment)
      .values({ holderId: SC, fundId: GROWTH, committedAmount: 200_000_000, currency: 'EUR' })
      .returning({ id: t.commitment.id })
    try {
      const view = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
      // Nothing called, nothing paid in: nothing to value, so nothing waits for a value, and
      // the group's ratios stand (between 1vest's acceptance and the first call, S-C).
      expect(view.lines.find((l) => l.fund.id === GROWTH)).toMatchObject({
        committed: 200_000_000,
        called: 0,
        paidIn: 0,
        value: 0,
        unvalued: [],
        calls: 0,
      })
      expect(view.total).toMatchObject({
        committed: before.total.committed + 200_000_000,
        value: before.total.value,
        unvalued: [],
        rvpi: before.total.rvpi,
        tvpi: before.total.tvpi,
        yearlyReturnBp: before.total.yearlyReturnBp,
      })
    } finally {
      await kit.db.delete(t.commitment).where(eq(t.commitment.id, c?.id as string))
    }
  })

  it('pays in a call of a class with no NAV, though no position holds it (4.4, #596)', async () => {
    const [growthClass] = await kit.db
      .select({ id: t.shareClass.id })
      .from(t.shareClass)
      .where(and(eq(t.shareClass.fundId, GROWTH), eq(t.shareClass.currency, 'EUR')))
    const [op] = await kit.db
      .insert(t.operation)
      .values({
        holderId: SC,
        shareClassId: growthClass?.id as string,
        type: 'capital_call',
        unitsScaled: 0,
        amount: 30_000_000,
        valueDate: dayPlus(lastQuarterEnd(parisDay(new Date())), -30),
      })
      .returning({ id: t.operation.id })
    try {
      const view = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
      const growth = view.lines.find((l) => l.fund.id === GROWTH)
      // No value communicated (D1 v257 `GroupeSansValeur`): « Non communiquée », never 0,00 €;
      // RVPI, TVPI and the net IRR wait for it, DPI does not.
      const fund = { id: GROWTH, name: '1vest Scale-up Fund IV' }
      expect(growth).toMatchObject({
        called: 30_000_000,
        paidIn: 30_000_000,
        value: null,
        unvalued: [fund],
        dpi: 0,
        rvpi: null,
        tvpi: null,
        yearlyReturnBp: null,
        figuresAt: null,
      })
      expect(view.total).toMatchObject({ called: 165_000_000, paidIn: 165_000_000 })
      // « Non appelé » is added from the lines: a call above its line's commitment leaves the
      // other lines' amounts as they are.
      expect(view.total.uncalled).toBe(view.lines.reduce((n, l) => n + l.uncalled, 0))
      expect(view.total.uncalled).toBe(165_000_000)
      // The group's value is Direct Lending VIII's alone, « sans 1vest Scale-up Fund IV », and its
      // ratios wait for every fund's; the SC's likewise, the other line keeps its own.
      const debt = view.lines.find((l) => l.fund.id !== GROWTH)
      expect(debt).toMatchObject({ unvalued: [], value: 141_200_000 })
      expect(debt?.tvpi === null).toBe(false)
      for (const level of [view.total, view.byEntity[0]]) {
        expect(level).toMatchObject({
          value: 141_200_000,
          unvalued: [fund],
          rvpi: null,
          tvpi: null,
          yearlyReturnBp: null,
        })
      }
      // Scale-up IV alone: nothing communicated yet, the sums of the day (D1 v257).
      const alone = value(
        await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP, { fund: GROWTH }),
      )
      expect(alone.total).toMatchObject({ value: null, unvalued: [fund], called: 30_000_000 })
      expect([alone.figuresAt, alone.today]).toEqual([null, parisDay(new Date())])
      // The spreadsheet leaves the value empty and says why under the table.
      const sheet = await rowsOf(
        value(await exportGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP, {}, 'fr'))
          .bytes,
      )
      const growthRow = sheet.find((r) => r[1] === '1vest Scale-up Fund IV')
      expect(growthRow?.slice(2, 8)).toEqual(['0', '300000', '0', '0', '', '0'])
      const day = (d: string) => d.split('-').reverse().join('/')
      expect(sheet.flat().filter((c) => c.startsWith('Chiffres nets de frais'))).toEqual([
        `Chiffres nets de frais. Valeurs\u00a0: la dernière communiquée par chaque fonds, datée du\u00a0${day(lastQuarterEnd(parisDay(new Date())))}. 1vest Scale-up Fund IV n’a pas encore communiqué de valeur\u00a0: la valeur restante du groupe ne le compte pas, et le RVPI, le TVPI et le TRI net du groupe s’affichent quand chaque fonds a communiqué la sienne.`,
      ])
      const empty = await rowsOf(
        value(
          await exportGroup(
            kit.db,
            await kit.rights(HUGUES, 'investor'),
            GROUP,
            { fund: GROWTH },
            'fr',
          ),
        ).bytes,
      )
      expect(empty.flat().filter((c) => c.startsWith('Chiffres nets de frais'))).toEqual([
        `Chiffres nets de frais, au\u00a0${day(parisDay(new Date()))}. Aucun fonds n’a encore communiqué de valeur\u00a0: la valeur restante, le RVPI, le TVPI et le TRI net s’affichent avec la première valeur communiquée. Les autres chiffres reposent sur les sommes appelées et distribuées.`,
      ])
      expect(empty.flat().some((c) => c.startsWith('Les rendements sont à date'))).toBe(false)
    } finally {
      await kit.db.delete(t.operation).where(eq(t.operation.id, op?.id as string))
    }
  })

  it('has no value for a line while one of its classes has no NAV (D1 v257, #647)', async () => {
    const hugues = await kit.rights(HUGUES, 'investor')
    const before = value(await getGroup(kit.db, hugues, GROUP))
    const debt = before.lines[0]
    expect(debt?.unvalued).toEqual([])
    // A second class of Direct Lending VIII, with no NAV yet.
    const [other] = await kit.db
      .insert(t.shareClass)
      .values({ fundId: debt?.fund.id as string, code: 'ZT', currency: 'EUR' })
      .returning({ id: t.shareClass.id })
    const day = dayPlus(lastQuarterEnd(parisDay(new Date())), -10)
    const unvalued = { id: debt?.fund.id, name: debt?.fund.name }
    try {
      const check = async () => {
        const view = value(await getGroup(kit.db, hugues, GROUP))
        expect(view.lines[0]).toMatchObject({
          value: null,
          unvalued: [unvalued],
          tvpi: null,
          figuresAt: debt?.figuresAt,
        })
      }
      // A call of it, no position holding it (#596)…
      const [op] = await kit.db
        .insert(t.operation)
        .values({
          holderId: SC,
          shareClassId: other?.id as string,
          type: 'capital_call',
          unitsScaled: 0,
          amount: 1_000_000,
          valueDate: day,
        })
        .returning({ id: t.operation.id })
      try {
        await check()
      } finally {
        await kit.db.delete(t.operation).where(eq(t.operation.id, op?.id as string))
      }
      // … or units of it, held with no NAV to value them.
      const [held] = await kit.db
        .insert(t.position)
        .values({
          holderId: SC,
          shareClassId: other?.id as string,
          unitsScaled: 1_000_000,
          cost: 0,
        })
        .returning({ id: t.position.id })
      try {
        await check()
      } finally {
        await kit.db.delete(t.position).where(eq(t.position.id, held?.id as string))
      }
    } finally {
      await kit.db.delete(t.shareClass).where(eq(t.shareClass.id, other?.id as string))
    }
  })

  it('writes the net basis, not « no value », under a filter that keeps no line', () => {
    const empty = {
      figuresAt: null,
      today: '2026-12-02',
      total: { value: null, unvalued: [] },
    } as unknown as Parameters<typeof basisOf>[0]
    expect(basisOf(empty, 'fr', (d) => d)).toBe(
      'Chiffres nets de frais. Un engagement compte une fois signé et accepté par 1vest.',
    )
  })

  it('counts an order’s entry fee and a redemption as the positions do (4.4)', async () => {
    const hugues = await kit.rights(HUGUES, 'investor')
    const [position] = await kit.db
      .select({ classId: t.position.shareClassId })
      .from(t.position)
      .where(eq(t.position.holderId, SC))
    const fundId = seedId('fund', 'onevest-direct-lending-viii')
    const [order] = await kit.db
      .insert(t.subscription)
      .values({
        reference: 'SOUS-TEST-FEE',
        holderId: SC,
        fundId,
        shareClassId: position?.classId,
        channel: 'institutional',
        status: 'commitment_confirmed',
        ownerRole: 'sales',
        initiatorUserId: HUGUES,
        amount: 10_000_000,
        entryFeeBp: 500,
      })
      .returning({ id: t.subscription.id })
    const [op] = await kit.db
      .insert(t.operation)
      .values({
        holderId: SC,
        shareClassId: position?.classId as string,
        type: 'subscription',
        subscriptionId: order?.id,
        unitsScaled: 0,
        amount: 10_000_000,
        valueDate: dayPlus(lastQuarterEnd(parisDay(new Date())), -400),
      })
      .returning({ id: t.operation.id })
    // A redemption received counts as distributed (« Distributions and redemptions received »).
    const [redemption] = await kit.db
      .insert(t.operation)
      .values({
        holderId: SC,
        shareClassId: position?.classId as string,
        type: 'redemption',
        unitsScaled: 0,
        amount: 1_000_000,
        valueDate: dayPlus(lastQuarterEnd(parisDay(new Date())), -10),
      })
      .returning({ id: t.operation.id })
    try {
      const view = value(await getGroup(kit.db, hugues, GROUP))
      const [read] = value(await listPositions(kit.db, hugues, SC)).positions
      expect(view.lines[0]?.paidIn).toBe(135_000_000 + 10_500_000)
      expect(view.lines[0]?.yearlyReturnBp).toBe(read?.yearlyReturnBp)
      expect(view.lines[0]?.distributed).toBe(2_700_000 + 1_000_000)
      // Counted as « Distribué » holds it: « 2 distributions reçues » under its amount.
      expect(view.lines[0]?.distributions).toBe(2)
    } finally {
      await kit.db.delete(t.operation).where(eq(t.operation.id, redemption?.id as string))
      await kit.db.delete(t.operation).where(eq(t.operation.id, op?.id as string))
      await kit.db.delete(t.subscription).where(eq(t.subscription.id, order?.id as string))
    }
  })

  it('gives no approval date of a file approved once, its second look pending (#643)', async () => {
    const [file] = await kit.db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, SC))
      .orderBy(desc(t.investorFile.createdAt))
      .limit(1)
    // The first look done, the second to come: the date would tell the enhanced level.
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review', secondLookBy: null, secondLookAt: null })
      .where(eq(t.investorFile.id, file?.id as string))
    try {
      const view = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
      expect(view.entities.find((e) => e.holderId === SC)?.file).toMatchObject({
        status: 'in_review',
        approvedAt: null,
      })
      expect(file?.approvedAt).not.toBeNull()
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({
          status: file?.status,
          secondLookBy: file?.secondLookBy,
          secondLookAt: file?.secondLookAt,
        })
        .where(eq(t.investorFile.id, file?.id as string))
    }
  })

  it('exports the figures as a spreadsheet, its filters applied, in French or English', async () => {
    const hugues = await kit.rights(HUGUES, 'investor')
    const today = parisDay(new Date())
    const at = lastQuarterEnd(today)
    const file = value(await exportGroup(kit.db, hugues, GROUP, {}, 'fr'))
    expect(file.bytes.subarray(0, 2).toString()).toBe('PK')
    expect(file.filename).toMatch(/^chiffres-du-groupe-\d{4}-\d{2}-\d{2}\.xlsx$/)
    const rows = await rowsOf(file.bytes)
    expect(rows[0]?.slice(0, 4)).toEqual(['Entité', 'Fonds', 'Engagé (€)', 'Appelé (€)'])
    // The line, the entity's total, the group's: amounts in euros, the IRR in percent.
    const line = ['3000000', '1350000', '1650000', '27000', '1412000', '0.02', '1.05', '1.07']
    expect(rows[1]?.slice(0, 2)).toEqual(['SC Montclar Patrimoine', '1vest Direct Lending VIII'])
    expect(rows[1]?.slice(2, 10)).toEqual(line)
    expect(Math.round(Number(rows[1]?.[10]) * 10)).toBe(83)
    expect(rows[1]?.[11]).toBe(at)
    expect(rows[2]?.slice(0, 2)).toEqual(['SC Montclar Patrimoine', 'Total de l’entité'])
    expect(rows[2]?.slice(2, 10)).toEqual(line)
    expect(rows[3]?.[0]).toBe('Total du groupe')
    expect(rows[3]?.slice(2, 10)).toEqual(line)
    // Under the table, as D1 prints it: the basis, « à date », R2, the simulated NAVs.
    const notes = rows
      .slice(4)
      .flat()
      .filter((c) => c !== '')
    const day = at.split('-').reverse().join('/')
    expect(notes).toEqual([
      `Chiffres nets de frais, calculés avec la dernière valeur communiquée par chaque fonds, datée du ${day}. Un engagement compte une fois signé et accepté par 1vest.`,
      'Les rendements sont à date tant qu’un fonds n’a pas tout distribué\u00a0: ils reposent en partie sur une valeur, pas seulement sur des sommes versées.',
      'Les performances passées ne préjugent pas des performances futures.',
      'Exemple de démonstration\u00a0: valeurs de part simulées pour 1vest Direct Lending VIII.',
    ])
    // A filter keeps its lines only; in English, the same table in English.
    const en = await rowsOf(
      value(await exportGroup(kit.db, hugues, GROUP, { fund: GROWTH }, 'en')).bytes,
    )
    expect(en[0]?.slice(0, 2)).toEqual(['Entity', 'Fund'])
    expect(en[1]?.[0]).toBe('Group total')
    // No line: no value, an empty cell, not 0 (D1 v257 `GroupeSansValeur`).
    expect(en[1]?.slice(2, 7)).toEqual(['0', '0', '0', '0'])
    expect(en.flat()).toContain('Past performance is not indicative of future results.')
    expect(en.flat().some((c) => c.includes('Direct Lending VIII'))).toBe(false)
    const other = await kit.rights(user('lp2-admin'), 'investor')
    expect(refusal(await exportGroup(kit.db, other, GROUP, {}, 'fr'))).toMatchObject({
      status: 404,
    })
  })
})

describe('a commitment in its signatures', () => {
  it('names the entity, the signatures done and left, and the people of each entity', async () => {
    const subscriptionId = await kit.db.transaction((tx) =>
      prepareMontclar(tx, new Date(), {
        DEMO_MAILBOX: 'demo.mailbox@example.test',
        AUTH_SECRET: TEST_SECRET,
      }),
    )
    // The menu (D1 v236 `Engagements`, #650): the commitment waits on the team under
    // « Engagements », never « Portefeuille »; a retail client counts under « Portefeuille » as
    // before (`api/portal-foundation.db.test.ts`).
    const menu = value(await menuCounts(kit.db, await kit.rights(HUGUES, 'investor')))
    const waiting = (key: string) =>
      Object.entries(menu.sections[key]?.kinds ?? {}).filter(([k]) => k.startsWith('subscription.'))
    expect(waiting('commitments').length > 0).toBe(true)
    expect([menu.sections.portfolio?.todo, waiting('portfolio')]).toEqual([0, []])
    // D1 v286, #721 point 23: each call the team's entities still have to pay counts under the
    // section of its one « Portefeuille » entry, as many as its calendar shows « À payer »; a
    // member whose right is on one entity (no team) counts none.
    const calendar = value(await listCalendar(kit.db, await kit.rights(HUGUES, 'investor'), {}))
    const toPay = calendar.items.filter((i) => i.kind === 'capital_call' && i.status === 'to_pay')
    expect(toPay.length > 0).toBe(true)
    expect(menu.sections.commitments?.kinds['capital_call.to_pay']).toBe(toPay.length)
    const nadegeMenu = value(await menuCounts(kit.db, await kit.rights(NADEGE, 'investor')))
    expect(Object.values(nadegeMenu.sections).some((x) => 'capital_call.to_pay' in x.kinds)).toBe(
      false,
    )

    // Nadège reads the SC only: the SAS, its card, its commitment and its figures are not hers,
    // nor may she filter on it, though both are in her group.
    const hers = value(await getGroup(kit.db, await kit.rights(NADEGE, 'investor'), GROUP))
    expect(hers.entities.map((e) => e.holderId)).toEqual([SC])
    expect(hers.lines.every((l) => l.holderId === SC)).toBe(true)
    expect(hers.byEntity.map((e) => e.holderId)).toEqual([SC])
    expect(
      refusal(
        await getGroup(kit.db, await kit.rights(NADEGE, 'investor'), GROUP, {
          holder: MONTCLAR.holder,
        }),
      ),
    ).toMatchObject({ status: 400 })

    // The file approved and the commitment not yet complete (INV-67): phase 4 is not open,
    // nobody can sign, the order is « à compléter avant signature » with what it lacks (D1 v257
    // `GroupeEngagementEtats`, #644).
    await kit.db
      .update(t.subscription)
      .set({ status: 'compliance_approved' })
      .where(eq(t.subscription.id, subscriptionId))
    const before = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(before.entities.find((e) => e.holderId === MONTCLAR.holder)?.pending).toEqual([
      expect.objectContaining({
        subscriptionId,
        state: 'to_complete',
        missing: {
          documents: 2,
          declarations: INSTITUTIONAL_DECLARATION_GROUPS.length,
          shareClass: false,
          amount: false,
          // 1vest's amount, not confirmed by the team yet (#721 point 26).
          amountConfirmation: true,
        },
        signatures: expect.objectContaining({ done: 0, lastAt: null, lastBy: null }),
      }),
    ])
    // The amount not yet set (D1 v258 `GroupeEngagementCas`): « montant à confirmer », and no
    // amount, so that none is written or counted. (An approved order always has its class:
    // `subscription_holder_and_class`.)
    const [kept] = await kit.db
      .select({ amount: t.subscription.amount })
      .from(t.subscription)
      .where(eq(t.subscription.id, subscriptionId))
    await kit.db
      .update(t.subscription)
      .set({ amount: null })
      .where(eq(t.subscription.id, subscriptionId))
    try {
      const unset = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
      expect(unset.entities.find((e) => e.holderId === MONTCLAR.holder)?.pending).toEqual([
        expect.objectContaining({
          state: 'to_complete',
          amount: null,
          missing: expect.objectContaining({ shareClass: false, amount: true }),
        }),
      ])
    } finally {
      await kit.db
        .update(t.subscription)
        .set({ amount: kept?.amount })
        .where(eq(t.subscription.id, subscriptionId))
    }
    // Phase 4 open: the commitment complete, two joint signatories of whom Hugues Montclar
    // signed.
    const at = new Date().toISOString()
    await kit.db
      .update(t.subscription)
      .set({
        status: 'compliance_approved',
        answers: {
          fundDocumentsOpened: {
            regulation: { version: 'v1', at, userId: MONTCLAR.preparer },
            kid: { version: 'v1', at, userId: MONTCLAR.preparer },
          },
        },
        declarationsAccepted: INSTITUTIONAL_DECLARATION_GROUPS.map((key) => ({
          key,
          version: INSTITUTIONAL_DECLARATIONS_VERSION,
          userId: MONTCLAR.preparer,
          acceptedAt: at,
        })),
      })
      .where(eq(t.subscription.id, subscriptionId))
    // 1vest's amount confirmed by the preparer (#721 point 26), a test's shortcut to the line.
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'subscription',
      subjectId: subscriptionId,
      actorUserId: MONTCLAR.preparer,
      source: 'in_app',
      action: 'subscription.amount_confirmed',
      occurredAt: new Date(at),
    })
    await kit.db.insert(t.accessGrant).values(
      [HUGUES, NADEGE].map((userId) => ({
        userId,
        scope: 'holder' as const,
        holderId: MONTCLAR.holder,
        role: 'signatory' as const,
        startsAt: new Date('2025-01-01T00:00:00Z'),
      })),
    )
    // Nadège's rights are on entities only, now a signatory of the SAS: no « Engagements » in her
    // menu (#650), the commitment waiting on her counts under « Portefeuille ».
    const herMenu = value(await menuCounts(kit.db, await kit.rights(NADEGE, 'investor')))
    const kinds = (key: string) =>
      Object.keys(herMenu.sections[key]?.kinds ?? {}).filter((k) => k.startsWith('subscription.'))
    expect([kinds('portfolio').length > 0, kinds('commitments')]).toEqual([true, []])
    // Signatures open, none given (D1 v258): what is left to give, the reader's own apart.
    const open = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(open.entities[0]?.pending[0]).toMatchObject({
      state: 'to_sign',
      signatures: { needed: 2, done: 0, youLeft: true, left: ['Nadège Fournel'], lastBy: null },
    })
    const signedAt = new Date('2026-12-01T10:00:00Z')
    await kit.db.insert(t.signature).values({
      subscriptionId,
      subject: 'subscription_form',
      signatoryUserId: HUGUES,
      method: 'email_code',
      documentFingerprint: 'test',
      signedAt,
    })
    const view = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(view.entities.map((e) => e.name)).toEqual([
      'Corbélie Participations SAS',
      'SC Montclar Patrimoine',
    ])
    const [sas, sc] = view.entities
    // « À signer : 1 signature sur 2 … Vous avez signé le … Il reste la signature de … »
    expect(sas).toMatchObject({
      holderId: MONTCLAR.holder,
      committed: 0,
      value: 0,
      unitsHeld: false,
      pending: [
        {
          subscriptionId,
          fund: { id: MONTCLAR.growthIv, name: '1vest Scale-up Fund IV' },
          amount: MONTCLAR.amount,
          state: 'to_sign',
          missing: null,
          signatures: {
            needed: 2,
            done: 1,
            yoursAt: signedAt,
            youLeft: false,
            left: ['Nadège Fournel'],
            lastAt: signedAt,
            lastBy: { name: 'Hugues Montclar', you: true },
          },
        },
      ],
    })
    // Hugues and Paul Estève on the group, Nadège on the SC, then on the SAS as signatory.
    expect([sas?.people, sc?.people]).toEqual([3, 3])
    // Hugues reads both files' status and dates, as the group's team administrator (#643).
    expect(typeof sas?.file?.status).toBe('string')
    expect(sc?.file).toMatchObject({ status: 'approved' })
    // A commitment counts once signed and accepted: none in the figures yet.
    expect(view.byEntity.map((e) => e.holderId)).toEqual([SC])
    // Filtered on the SAS, which has no line yet, the figures hold none of the SC's.
    const onSas = value(
      await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP, {
        holder: MONTCLAR.holder,
      }),
    )
    expect([onSas.lines, onSas.byEntity, onSas.total.committed]).toEqual([[], [], 0])
    const nadege = value(await getGroup(kit.db, await kit.rights(NADEGE, 'investor'), GROUP))
    // Nadège is left to sign, Hugues signed: her own signature, nobody else's (D1 v258).
    expect(nadege.entities[0]?.pending[0]?.signatures).toMatchObject({
      yoursAt: null,
      youLeft: true,
      left: [],
      lastBy: { name: 'Hugues Montclar', you: false },
    })

    // A viewer on the whole group is no team administrator, and reads each entity's file status
    // all the same (#721 point 10 b), not the file. LP 3's contact holds no other right in
    // Groupe Montclar.
    const outsider = seedId('user', 'lp3-contact')
    const [viewer] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: outsider,
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'viewer',
        startsAt: new Date('2025-01-01T00:00:00Z'),
      })
      .returning()
    try {
      const wide = value(await getGroup(kit.db, await kit.rights(outsider, 'investor'), GROUP))
      expect(wide.reader).toEqual({ groupRole: 'viewer' })
      expect(wide.entities.map((e) => typeof e.file?.status)).toEqual(['string', 'string'])
    } finally {
      await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, viewer?.id as string))
    }

    // A viewer acts on no capital call: a retail client given only a viewer's right on the group
    // counts none of its calls (D1 v286, #721 point 23).
    const retail = seedId('user', 'client-1')
    const [looking] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: retail,
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'viewer',
        startsAt: new Date('2025-01-01T00:00:00Z'),
      })
      .returning()
    try {
      const looks = value(await menuCounts(kit.db, await kit.rights(retail, 'investor')))
      expect(Object.values(looks.sections).some((x) => 'capital_call.to_pay' in x.kinds)).toBe(
        false,
      )
    } finally {
      await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, looking?.id as string))
    }

    // A signature counts while its signatory still is one, as the gate counts it: Nadège signs,
    // then her right to sign is revoked.
    await kit.db.insert(t.signature).values({
      subscriptionId,
      subject: 'subscription_form',
      signatoryUserId: NADEGE,
      method: 'email_code',
      documentFingerprint: 'test',
      signedAt: new Date('2026-12-01T11:00:00Z'),
    })
    const both = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(both.entities[0]?.pending[0]?.signatures).toMatchObject({
      done: 2,
      youLeft: false,
      left: [],
      lastAt: new Date('2026-12-01T11:00:00Z'),
      lastBy: { name: 'Nadège Fournel', you: false },
    })
    const revokedAt = new Date()
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt })
      .where(
        and(
          eq(t.accessGrant.userId, NADEGE),
          eq(t.accessGrant.holderId, MONTCLAR.holder),
          eq(t.accessGrant.role, 'signatory'),
        ),
      )
    try {
      const gone = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
      // Her signature no longer counts, nor its date.
      expect(gone.entities[0]?.pending[0]?.signatures).toMatchObject({
        done: 1,
        lastAt: new Date('2026-12-01T10:00:00Z'),
        lastBy: { name: 'Hugues Montclar', you: true },
      })
    } finally {
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: null })
        .where(and(eq(t.accessGrant.userId, NADEGE), eq(t.accessGrant.revokedAt, revokedAt)))
    }

    // A right on one subscription reaches no entity: neither the figures nor the group.
    const lp3 = seedId('user', 'lp3-contact')
    await kit.db.insert(t.accessGrant).values({
      userId: lp3,
      scope: 'subscription',
      subscriptionId,
      role: 'viewer',
      startsAt: new Date('2025-01-01T00:00:00Z'),
    })
    expect(refusal(await getGroup(kit.db, await kit.rights(lp3, 'investor'), GROUP))).toMatchObject(
      { status: 404 },
    )
    // And counts among the people who reach its entity.
    const after = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(after.entities.map((e) => e.people)).toEqual([4, 3])
    // A right revoked, ended or not yet begun reaches no one.
    const past = new Date('2025-06-01T00:00:00Z')
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: past })
      .where(and(eq(t.accessGrant.userId, lp3), eq(t.accessGrant.subscriptionId, subscriptionId)))
    await kit.db
      .update(t.accessGrant)
      .set({ endsAt: past })
      .where(and(eq(t.accessGrant.userId, NADEGE), eq(t.accessGrant.holderId, MONTCLAR.holder)))
    const lp2 = user('lp2-admin')
    await kit.db.insert(t.accessGrant).values({
      userId: lp2,
      scope: 'holder',
      holderId: MONTCLAR.holder,
      role: 'viewer',
      startsAt: new Date(Date.now() + 86_400_000),
    })
    const inForce = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(inForce.entities.map((e) => e.people)).toEqual([2, 3])
    // A disabled user counts for none, whatever right still names them.
    const [again] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: lp3,
        scope: 'holder',
        holderId: MONTCLAR.holder,
        role: 'viewer',
        startsAt: new Date('2025-01-01T00:00:00Z'),
      })
      .returning({ id: t.accessGrant.id })
    const counted = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    expect(counted.entities.map((e) => e.people)).toEqual([3, 3])
    await kit.db.update(t.appUser).set({ disabledAt: new Date() }).where(eq(t.appUser.id, lp3))
    try {
      const disabled = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
      expect(disabled.entities.map((e) => e.people)).toEqual([2, 3])
    } finally {
      await kit.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, lp3))
      await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, again?.id as string))
    }

    // Signed by both, it waits for 1vest's acceptance (« À accepter »).
    await kit.db
      .update(t.subscription)
      .set({ status: 'signed' })
      .where(eq(t.subscription.id, subscriptionId))
    const signed = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    // Signed, the gate passed: both signatures stay counted, though Nadège's right has ended
    // since (« 2 signatures sur 2, la dernière le … », D1 v257).
    expect(signed.entities[0]?.pending).toEqual([
      expect.objectContaining({
        subscriptionId,
        state: 'to_accept',
        missing: null,
        signatures: expect.objectContaining({
          needed: 2,
          done: 2,
          left: [],
          lastAt: new Date('2026-12-01T11:00:00Z'),
        }),
      }),
    ])
    // A form signed on paper, entered by the back office, holds every signature the gate needs.
    await kit.db.insert(t.signature).values({
      subscriptionId,
      subject: 'subscription_form',
      signatoryUserId: null,
      method: 'offline_paper',
      documentFingerprint: 'test',
      signedAt: new Date(),
    })
    const paper = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
    // Nobody's in the app: no name for it (« signé le … »).
    expect(paper.entities[0]?.pending[0]?.signatures).toMatchObject({
      done: 2,
      left: [],
      lastBy: null,
    })
    // The form holds every signature: a signatory in force who did not sign in the app has none
    // left to give (`youLeft`).
    const [late] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: lp3,
        scope: 'holder',
        holderId: MONTCLAR.holder,
        role: 'signatory',
        startsAt: new Date('2025-01-01T00:00:00Z'),
      })
      .returning({ id: t.accessGrant.id })
    try {
      const unsigned = value(await getGroup(kit.db, await kit.rights(lp3, 'investor'), GROUP))
      expect(unsigned.entities[0]?.pending[0]?.signatures).toMatchObject({
        done: 2,
        youLeft: false,
        yoursAt: null,
        left: [],
      })
    } finally {
      await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, late?.id as string))
    }

    // Only euros are added (as the positions' totals), and only an institutional order is a
    // commitment to sign: a commitment in dollars and the same order made retail count nowhere.
    const [usd] = await kit.db
      .insert(t.commitment)
      .values({ holderId: SC, fundId: GROWTH, committedAmount: 100_000_000, currency: 'USD' })
      .returning()
    await kit.db
      .update(t.subscription)
      .set({ channel: 'direct' })
      .where(eq(t.subscription.id, subscriptionId))
    try {
      const other = value(await getGroup(kit.db, await kit.rights(HUGUES, 'investor'), GROUP))
      expect(other.total.committed).toBe(paper.total.committed)
      expect(other.lines.map((l) => l.fund.id)).toEqual(paper.lines.map((l) => l.fund.id))
      expect(other.entities.map((e) => [e.committed, e.pending.length])).toEqual([
        [0, 0],
        [300_000_000, 0],
      ])
    } finally {
      await kit.db.delete(t.commitment).where(eq(t.commitment.id, usd?.id as string))
      await kit.db
        .update(t.subscription)
        .set({ channel: 'institutional' })
        .where(eq(t.subscription.id, subscriptionId))
    }
  })
})

describe('a line without a value beside the others', () => {
  it('leaves a line without a value out of its levels’ value, even its valued classes (D1 v257)', async () => {
    const hugues = await kit.rights(HUGUES, 'investor')
    const before = value(await getGroup(kit.db, hugues, GROUP))
    const debt = before.lines[0]
    const fund = { id: debt?.fund.id, name: debt?.fund.name }
    const [held] = await kit.db
      .select({ classId: t.position.shareClassId, units: t.position.unitsScaled })
      .from(t.position)
      .where(eq(t.position.holderId, SC))
    // SC's Direct Lending VIII gets a class with no NAV (its line waits); the SAS holds the class
    // with one (its line is valued and dated).
    const made: { table: 'commitment' | 'position' | 'operation' | 'shareClass'; id: string }[] = []
    try {
      const [other] = await kit.db
        .insert(t.shareClass)
        .values({ fundId: debt?.fund.id as string, code: 'ZT', currency: 'EUR' })
        .returning({ id: t.shareClass.id })
      made.unshift({ table: 'shareClass', id: other?.id as string })
      const [op] = await kit.db
        .insert(t.operation)
        .values({
          holderId: SC,
          shareClassId: other?.id as string,
          type: 'capital_call',
          unitsScaled: 0,
          amount: 1_000_000,
          valueDate: dayPlus(lastQuarterEnd(parisDay(new Date())), -10),
        })
        .returning({ id: t.operation.id })
      made.unshift({ table: 'operation', id: op?.id as string })
      const [sas] = await kit.db
        .insert(t.position)
        .values({
          holderId: MONTCLAR.holder,
          shareClassId: held?.classId as string,
          unitsScaled: held?.units as number,
          cost: 0,
        })
        .returning({ id: t.position.id })
      made.unshift({ table: 'position', id: sas?.id as string })
      // Two commitments on SC's Scale-up IV line: its head says the latest's day, in Paris (D1 v260
      // `PositionInstitEtats`); 23:30 UTC on 27 November is the 28th there.
      for (const at of ['2026-10-01T10:00:00Z', '2026-11-27T23:30:00Z']) {
        const [growth] = await kit.db
          .insert(t.commitment)
          .values({
            holderId: SC,
            fundId: GROWTH,
            committedAmount: 100_000_000,
            currency: 'EUR',
            createdAt: new Date(at),
          })
          .returning({ id: t.commitment.id })
        made.unshift({ table: 'commitment', id: growth?.id as string })
      }
      const view = value(await getGroup(kit.db, hugues, GROUP))
      const sc = view.lines.find((l) => l.holderId === SC && l.fund.id === fund.id)
      const theirs = view.lines.find((l) => l.holderId === MONTCLAR.holder)
      expect(sc).toMatchObject({ value: null, unvalued: [fund] })
      expect(theirs?.value).toBe(141_200_000)
      // The group's value is the sum of the lines that have one, « sans » SC's Direct Lending VIII:
      // nothing of that line, though one of its classes has a NAV.
      const valued = view.lines.reduce((n, l) => n + (l.value ?? 0), 0)
      expect([view.total.value, view.total.tvpi]).toEqual([valued, null])
      expect(view.total.unvalued.some((f) => f.id === fund.id)).toBe(true)
      // SC: its Direct Lending VIII waits and its Scale-up IV has nothing called. No value of a fund
      // yet, so « Non communiquée », never 0,00 €; the basis says the day of the sums.
      const scLevel = view.byEntity.find((e) => e.holderId === SC)
      expect(scLevel).toMatchObject({ value: null, unvalued: [fund] })
      const alone = value(await getGroup(kit.db, hugues, GROUP, { holder: SC }))
      expect(alone.total).toMatchObject({ value: null, unvalued: [fund] })
      expect(alone.lines.find((l) => l.fund.id === GROWTH)?.value).toBe(0)
      expect(alone.lines.find((l) => l.fund.id === GROWTH)?.confirmedAt).toBe('2026-11-28')
      expect(basisOf(alone, 'fr', (d) => d).startsWith('Chiffres nets de frais, au')).toBe(true)
    } finally {
      const tables = {
        commitment: t.commitment,
        position: t.position,
        operation: t.operation,
        shareClass: t.shareClass,
      }
      for (const { table, id } of made) {
        await kit.db.delete(tables[table]).where(eq(tables[table].id, id))
      }
    }
  })
})
