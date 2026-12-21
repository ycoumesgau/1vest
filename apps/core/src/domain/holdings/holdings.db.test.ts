import { and, eq, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { READ_TOOLS } from '../assistant/tools'
import * as t from '../db/schema'
import { setLimit } from '../demo/limit-testing'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import {
  addHolding,
  correctHolding,
  deleteHolding,
  fundHoldings,
  HOLDING_ADDED,
  HOLDING_CORRECTED,
  HOLDING_DELETED,
} from './holdings'
import { IMPORT_KEPT } from './import'
import { ESTIMATED_BASES, estimate, lookThrough } from './look-through'

/**
 * BO-63 « Participations du fonds » and INV-22 « Vue par transparence » (#437, step 2) on the
 * seed: the lines of a fund's latest report, read and corrected by `fund.manage` only, each
 * correction logged with its author; and client 1's look-through, whose estimates follow the
 * weight's basis.
 */
let kit: Kit
const QP2020 = seedId('fund', 'qorval-patrimoine-2020')
const QFC = seedId('fund', 'qorval-founders-club')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const middle = () => kit.rights(PEOPLE.middle, 'backoffice')
const lineOf = async (fundId: string, name: string) => {
  const [row] = await kit.db
    .select()
    .from(t.fundHolding)
    .where(and(eq(t.fundHolding.fundId, fundId), eq(t.fundHolding.name, name)))
  if (!row) throw new Error(`no line ${name}`)
  return row
}

describe('BO-63: the lines of a fund', () => {
  it('lists the latest report, in its order, for the middle office and the administrator', async () => {
    const read = value(await fundHoldings(kit.db, await middle(), QP2020))
    expect(read.fund.name).toContain('2020')
    expect(read.asOf).toBe('2026-06-30')
    expect(read.items.length).toBe(24)
    expect(read.items[0]?.name).toBe('Wilavald')
    expect(read.items[0]?.weightBp).toBe(1850)
    expect(read.items[0]?.activity?.fr.length).toBeGreaterThan(0)
    expect(read.items.every((i) => i.corrected === null)).toBe(true)
    expect(read.countries.includes('France')).toBe(true)
    expect(read.documents.some((d) => d.id === read.items[0]?.sourceDocumentId)).toBe(true)
    // The caption names the report with its own date, not the list's (a date added by hand).
    const report = read.documents.find((d) => d.id === read.items[0]?.sourceDocumentId)
    expect(report?.periodEnd).toBe('2026-06-30')
    const admin = await fundHoldings(kit.db, await kit.rights(PEOPLE.admin, 'backoffice'), QP2020)
    expect(admin.ok).toBe(true)
  })

  it('is 404 for compliance, sales, an investor and an adviser, and for an unknown fund', async () => {
    for (const [who, audience] of [
      [PEOPLE.compliance, 'backoffice'],
      [PEOPLE.sales, 'backoffice'],
      [PEOPLE.client, 'investor'],
      [PEOPLE.adviser, 'partner'],
    ] as const) {
      expect(refusal(await fundHoldings(kit.db, await kit.rights(who, audience), QP2020))).toEqual({
        ok: false,
        status: 404,
      })
    }
    expect(
      refusal(await fundHoldings(kit.db, await middle(), seedId('fund', 'none'))),
    ).toMatchObject({ status: 404 })
    expect(refusal(await fundHoldings(kit.db, await middle(), 'not-a-uuid'))).toMatchObject({
      status: 404,
    })
  })
})

describe('BO-63: « Corriger »', () => {
  it('saves the fields that change and logs them once, staff only, with their author', async () => {
    const line = await lineOf(QP2020, 'Wilavald')
    const w = await kit.middle()
    const saved = value(
      await correctHolding(kit.db, w, line.id, {
        sector: '  Mobilité  ',
        weightBp: 1850,
        activity: { fr: 'Mobilité autonome', en: 'Autonomous mobility' },
      }),
    )
    expect(saved.sector).toBe('Mobilité')
    expect(saved.activity).toEqual({ fr: 'Mobilité autonome', en: 'Autonomous mobility' })
    expect(saved.corrected?.by).toBeTruthy()
    const lines = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, line.id), eq(t.timelineEvent.action, HOLDING_CORRECTED)),
      )
    expect(lines.length).toBe(1)
    expect(lines[0]?.visibleToClient).toBe('no')
    expect(lines[0]?.actorUserId).toBe(PEOPLE.middle)
    // The weight did not change: it is not logged.
    // The English given is a person's, logged with the activity (#533).
    expect(Object.keys(lines[0]?.after ?? {}).sort()).toEqual([
      'activity',
      'activityEnByHand',
      'sector',
    ])
    expect(lines[0]?.before).toMatchObject({ sector: 'Smart City' })
    const read = value(await fundHoldings(kit.db, await middle(), QP2020))
    expect(read.items.find((i) => i.id === line.id)?.corrected?.at).toBeTruthy()

    // Nothing that changes writes nothing.
    value(await correctHolding(kit.db, await kit.middle(), line.id, { sector: 'Mobilité' }))
    const again = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, line.id), eq(t.timelineEvent.action, HOLDING_CORRECTED)),
      )
    expect(again.length).toBe(1)
  })

  it('refuses unknown or invalid fields, an activity too long or without its French', async () => {
    const line = await lineOf(QP2020, 'Elvecland')
    const w = await kit.middle()
    expect(refusal(await correctHolding(kit.db, w, line.id, {}))).toMatchObject({ status: 400 })
    expect(refusal(await correctHolding(kit.db, w, line.id, { rank: 1 }))).toMatchObject({
      status: 400,
    })
    for (const body of [
      { name: '  ' },
      { weightBp: 10_001 },
      { weightBp: 12.5 },
      { asOf: '2026-02-30' },
      { sourcePage: 0 },
      { activity: { fr: 'x'.repeat(121), en: 'y' } },
      // The French alone is an activity whose English the machine translates (#533).
      { activity: { en: 'Living' } },
      { activity: { fr: 'Lieux de vie', en: 'Living', de: 'Wohnen' } },
      { weightBp: -1 },
      { name: 'n'.repeat(121) },
      { sector: 's'.repeat(81) },
      { country: 'c'.repeat(61) },
      { activity: { fr: 'Lieux de vie', en: 'e'.repeat(201) } },
      { sourcePage: 2001 },
    ]) {
      expect(refusal(await correctHolding(kit.db, w, line.id, body))).toMatchObject({ status: 400 })
    }
    // A line stays in a report of its fund: no date its fund's lines do not hold.
    expect(refusal(await correctHolding(kit.db, w, line.id, { asOf: '2026-07-01' }))).toMatchObject(
      { status: 400, fields: { asOf: 'not_a_report' } },
    )
    // A document of another fund is not a source of this one.
    const [other] = await kit.db
      .select({ id: t.fundHolding.sourceDocumentId })
      .from(t.fundHolding)
      .where(eq(t.fundHolding.fundId, VCE3))
      .limit(1)
    expect(
      refusal(await correctHolding(kit.db, w, line.id, { sourceDocumentId: other?.id ?? null })),
    ).toMatchObject({ status: 400, fields: { sourceDocumentId: 'not_of_fund' } })
  })

  it('keeps an activity published longer than the caps, sent back as it was', async () => {
    const [long] = await kit.db
      .select()
      .from(t.fundHolding)
      .where(sql`length(${t.fundHolding.activity}->>'fr') > 120`)
      .limit(1)
    if (!long?.activity) throw new Error('no long activity in the seed')
    const w = await kit.middle()
    // The whole panel, as the back office sends it: only the weight changed.
    const body = {
      name: long.name,
      weightBp: (long.weightBp ?? 0) + 10,
      sector: long.sector,
      country: long.country,
      activity: { fr: long.activity.fr, en: long.activity.en },
      asOf: long.asOf,
      sourceDocumentId: long.sourceDocumentId,
      sourcePage: long.sourcePage,
    }
    value(await correctHolding(kit.db, w, long.id, body))
    const logged = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, long.id), eq(t.timelineEvent.action, HOLDING_CORRECTED)),
      )
    expect(logged.length).toBe(1)
    expect(Object.keys(logged[0]?.after ?? {})).toEqual(['weightBp'])
    // A new text is held to the caps.
    expect(
      refusal(
        await correctHolding(kit.db, w, long.id, {
          activity: { fr: `${long.activity.fr}.`, en: long.activity.en },
        }),
      ),
    ).toMatchObject({ status: 400, fields: { activity: 'invalid' } })
  })

  it('clears a weight with no amount beside it, and keeps a code-named line without activity', async () => {
    // A line may hold neither a weight nor an amount (D3 v155, #521): its basis goes too.
    const line = await lineOf(QP2020, 'Elvecland')
    expect(line.amount).toBeNull()
    try {
      const bare = value(
        await correctHolding(kit.db, await kit.middle(), line.id, { weightBp: null }),
      )
      expect(bare.weightBp).toBeNull()
      expect(bare.weightBasis).toBeNull()
    } finally {
      await kit.db
        .update(t.fundHolding)
        .set({ weightBp: line.weightBp, weightBasis: line.weightBasis })
        .where(eq(t.fundHolding.id, line.id))
    }
    // The seed's reports name every line: a secondary fund's code name is made here.
    const [coded] = await kit.db
      .update(t.fundHolding)
      .set({ isCodeName: true, activity: null })
      .where(eq(t.fundHolding.id, (await lineOf(VCE3, 'Vorudrim')).id))
      .returning()
    if (!coded) throw new Error('no line to code-name')
    expect(
      refusal(
        await correctHolding(kit.db, await kit.middle(), coded.id, {
          activity: { fr: 'Une activité', en: 'An activity' },
        }),
      ),
    ).toMatchObject({ status: 400, fields: { activity: 'code_name' } })
  })

  it('gives a weight added to a line the basis of its report', async () => {
    const line = await lineOf(QP2020, 'Tanouvix')
    await kit.db
      .update(t.fundHolding)
      .set({ weightBp: null, weightBasis: null, amount: 100_000 })
      .where(eq(t.fundHolding.id, line.id))
    const saved = value(
      await correctHolding(kit.db, await kit.middle(), line.id, { weightBp: 500 }),
    )
    expect(saved.weightBp).toBe(500)
    expect(saved.weightBasis).toBe(line.weightBasis)
    // Taken off again beside its amount: the basis goes with it, as the table's check holds.
    const bare = value(
      await correctHolding(kit.db, await kit.middle(), line.id, { weightBp: null }),
    )
    expect(bare.weightBp).toBeNull()
    expect(bare.weightBasis).toBeNull()
  })

  it('is 404 for compliance, an investor and an unknown line', async () => {
    const line = await lineOf(QP2020, 'Tanizor')
    expect(
      refusal(await correctHolding(kit.db, await kit.compliance(), line.id, { sector: 'X' })),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(await correctHolding(kit.db, await kit.client(), line.id, { sector: 'X' })),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(
        await correctHolding(kit.db, await kit.middle(), seedId('fund_holding', 'none'), {
          sector: 'X',
        }),
      ),
    ).toMatchObject({ status: 404 })
  })
})

describe('BO-63: « Ajouter une participation »', () => {
  it('adds a line after the report, with its basis, and logs it', async () => {
    const before = value(await fundHoldings(kit.db, await middle(), QP2020))
    const doc = before.items[0]?.sourceDocumentId as string
    const made = value(
      await addHolding(kit.db, await kit.middle(), QP2020, {
        name: 'Société ajoutée',
        weightBp: 120,
        asOf: '2026-06-30',
        sourceDocumentId: doc,
        sourcePage: 6,
        country: 'France',
      }),
    )
    expect(made.weightBasis).toBe('portfolio_value')
    expect(made.position).toBe(before.items.length + 1)
    const after = value(await fundHoldings(kit.db, await middle(), QP2020))
    expect(after.items.at(-1)?.id).toBe(made.id)
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, made.id), eq(t.timelineEvent.action, HOLDING_ADDED)))
    expect(line?.visibleToClient).toBe('no')
    expect(line?.actorUserId).toBe(PEOPLE.middle)
  })

  it('requires the company, the date and a document of the fund, not the weight', async () => {
    const r = refusal(await addHolding(kit.db, await kit.middle(), QP2020, { sector: 'Santé' }))
    expect(r).toMatchObject({
      status: 400,
      fields: { name: 'required', asOf: 'required', sourceDocumentId: 'required' },
    })
    expect(Object.hasOwn((r as { fields: object }).fields, 'weightBp')).toBe(false)
    const [other] = await kit.db
      .select({ id: t.fundHolding.sourceDocumentId })
      .from(t.fundHolding)
      .where(eq(t.fundHolding.fundId, VCE3))
      .limit(1)
    expect(
      refusal(
        await addHolding(kit.db, await kit.middle(), QP2020, {
          name: 'X',
          weightBp: 10,
          asOf: '2026-06-30',
          sourceDocumentId: other?.id,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { sourceDocumentId: 'not_of_fund' } })
    const [own] = await kit.db
      .select({ id: t.fundHolding.sourceDocumentId })
      .from(t.fundHolding)
      .where(eq(t.fundHolding.fundId, QP2020))
      .limit(1)
    const base = { name: 'X', asOf: '2026-06-30', sourceDocumentId: own?.id }
    expect(
      refusal(await addHolding(kit.db, await kit.middle(), QP2020, { ...base, weightBp: -1 })),
    ).toMatchObject({ status: 400, fields: { weightBp: 'invalid' } })
    for (const activity of [
      { fr: 'x'.repeat(121), en: 'An activity' },
      { fr: 'Une activité', en: 'e'.repeat(201) },
    ]) {
      expect(
        refusal(
          await addHolding(kit.db, await kit.middle(), QP2020, { ...base, weightBp: 10, activity }),
        ),
      ).toMatchObject({ status: 400, fields: { activity: 'invalid' } })
    }
    // No line at that date tells what the weight is a share of.
    expect(
      refusal(
        await addHolding(kit.db, await kit.middle(), QP2020, {
          ...base,
          asOf: '2026-10-31',
          weightBp: 10,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { weightBp: 'basis_unknown' } })
    expect(
      refusal(
        await addHolding(kit.db, await kit.compliance(), QP2020, {
          name: 'X',
          weightBp: 10,
          asOf: '2026-06-30',
          sourceDocumentId: other?.id,
        }),
      ),
    ).toMatchObject({ status: 404 })
  })

  it('takes as a source only a published document of the fund, and never clears one', async () => {
    const paper = {
      category: 'statement',
      title: 'Document à écarter',
      fundId: QP2020,
      language: 'fr' as const,
      storageKey: 'test/holdings-source.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'test',
    }
    const [personal] = await kit.db
      .insert(t.document)
      .values({ ...paper, class: 'personal', holderId: CLIENT_HOLDER, visibility: 'holder' })
      .returning({ id: t.document.id })
    const [deleted] = await kit.db
      .insert(t.document)
      .values({ ...paper, class: 'generic', visibility: 'catalogue', deletedAt: new Date() })
      .returning({ id: t.document.id })
    const ids = [personal?.id, deleted?.id] as string[]
    const read = value(await fundHoldings(kit.db, await middle(), QP2020))
    expect(read.documents.some((d) => ids.includes(d.id))).toBe(false)
    const line = await lineOf(QP2020, 'Tanizor')
    for (const id of ids) {
      expect(
        refusal(
          await correctHolding(kit.db, await kit.middle(), line.id, { sourceDocumentId: id }),
        ),
      ).toMatchObject({ status: 400, fields: { sourceDocumentId: 'not_of_fund' } })
      expect(
        refusal(
          await addHolding(kit.db, await kit.middle(), QP2020, {
            name: 'X',
            weightBp: 10,
            asOf: '2026-06-30',
            sourceDocumentId: id,
          }),
        ),
      ).toMatchObject({ status: 400, fields: { sourceDocumentId: 'not_of_fund' } })
    }
    expect(
      refusal(
        await correctHolding(kit.db, await kit.middle(), line.id, { sourceDocumentId: null }),
      ),
    ).toMatchObject({ status: 400, fields: { sourceDocumentId: 'required' } })
  })
})

describe('BO-63: pages and bases (D3 v152)', () => {
  it('keeps a last page after the first one', async () => {
    const line = await lineOf(QP2020, 'Tanizor')
    const saved = value(
      await correctHolding(kit.db, await kit.middle(), line.id, {
        sourcePage: 3,
        sourcePageLast: 4,
      }),
    )
    expect([saved.sourcePage, saved.sourcePageLast]).toEqual([3, 4])
    for (const body of [
      { sourcePage: 4, sourcePageLast: 4 },
      { sourcePage: 5 },
      { sourcePage: null },
      { sourcePageLast: 1 },
      { sourcePage: 3, sourcePageLast: 2001 },
    ]) {
      expect(
        refusal(await correctHolding(kit.db, await kit.middle(), line.id, body)),
      ).toMatchObject({ status: 400, fields: { sourcePageLast: 'invalid' } })
    }
    const one = value(
      await correctHolding(kit.db, await kit.middle(), line.id, { sourcePageLast: null }),
    )
    expect(one.sourcePageLast).toBeNull()
  })

  it('is held by the table too: no last page without a first one, nor before it', async () => {
    const line = await lineOf(QP2020, 'Tanizor')
    for (const [first, last] of [
      [5, 5],
      [5, 4],
      [null, 4],
    ] as const) {
      const write = kit.db
        .update(t.fundHolding)
        .set({ sourcePage: first, sourcePageLast: last })
        .where(eq(t.fundHolding.id, line.id))
      await expect(write).rejects.toThrow()
    }
    const [kept] = await kit.db
      .select({ last: t.fundHolding.sourcePageLast })
      .from(t.fundHolding)
      .where(eq(t.fundHolding.id, line.id))
    expect(kept?.last).toBeNull()
  })

  it('takes the basis of the date, asks it on a new one, and never adds before the report', async () => {
    const read = value(await fundHoldings(kit.db, await middle(), QP2020))
    expect(read.reports[0]).toMatchObject({ asOf: '2026-06-30', basis: 'portfolio_value' })
    const doc = read.items[0]?.sourceDocumentId as string
    const base = { name: 'Ligne de la date', weightBp: 50, sourceDocumentId: doc }
    expect(
      refusal(
        await addHolding(kit.db, await kit.middle(), QP2020, {
          ...base,
          asOf: '2026-06-30',
          basis: 'nav',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { basis: 'mismatch' } })
    expect(
      refusal(
        await addHolding(kit.db, await kit.middle(), QP2020, { ...base, asOf: '2026-09-30' }),
      ),
    ).toMatchObject({ status: 400, fields: { weightBp: 'basis_unknown' } })
    // A date before the latest report is refused first, before a basis is asked of it.
    expect(
      refusal(
        await addHolding(kit.db, await kit.middle(), QP2020, { ...base, asOf: '2026-03-31' }),
      ),
    ).toMatchObject({ status: 400, fields: { asOf: 'before_report' } })
    // Nor after today: a first line there would become every holder's report.
    expect(
      refusal(
        await addHolding(
          kit.db,
          await kit.middle(),
          QP2020,
          { ...base, asOf: '2026-12-02', basis: 'nav' },
          { today: '2026-12-01' },
        ),
      ),
    ).toMatchObject({ status: 400, fields: { asOf: 'future' } })
    expect(
      refusal(
        await addHolding(kit.db, await kit.middle(), QP2020, {
          ...base,
          asOf: '2026-03-31',
          basis: 'nav',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { asOf: 'before_report' } })
    expect(
      refusal(
        await addHolding(kit.db, await kit.middle(), QP2020, {
          ...base,
          asOf: '2026-09-30',
          basis: 'cost',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { basis: 'invalid' } })
    expect(
      refusal(
        await addHolding(kit.db, await kit.middle(), QP2020, {
          ...base,
          asOf: '2026-09-30',
          basis: 'nav',
          sourcePage: 4,
          sourcePageLast: 3,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { sourcePageLast: 'invalid' } })
    // A new report date takes the basis the panel names, and the lines after it follow it.
    const made = value(
      await addHolding(kit.db, await kit.middle(), QP2020, {
        ...base,
        asOf: '2026-09-30',
        basis: 'nav',
        sourcePage: 3,
        sourcePageLast: 4,
      }),
    )
    try {
      expect([made.weightBasis, made.sourcePage, made.sourcePageLast]).toEqual(['nav', 3, 4])
      const next = value(
        await addHolding(kit.db, await kit.middle(), QP2020, {
          ...base,
          name: 'Deuxième ligne',
          asOf: '2026-09-30',
        }),
      )
      expect(next.weightBasis).toBe('nav')
      const [logged] = await kit.db
        .select({ after: t.timelineEvent.after })
        .from(t.timelineEvent)
        .where(
          and(eq(t.timelineEvent.subjectId, made.id), eq(t.timelineEvent.action, HOLDING_ADDED)),
        )
      expect((logged?.after as { weightBasis?: string } | null)?.weightBasis).toBe('nav')
      // A line on one basis never moves to a date whose weights are on another.
      expect(
        refusal(await correctHolding(kit.db, await kit.middle(), made.id, { asOf: '2026-06-30' })),
      ).toMatchObject({ status: 400, fields: { asOf: 'other_basis' } })
    } finally {
      await kit.db
        .delete(t.fundHolding)
        .where(and(eq(t.fundHolding.fundId, QP2020), eq(t.fundHolding.asOf, '2026-09-30')))
    }
  })

  it('adds up to today, and never moves a line out of the latest report', async () => {
    const read = value(await fundHoldings(kit.db, await middle(), QP2020))
    const doc = read.items[0]?.sourceDocumentId as string
    const base = { weightBp: 50, sourceDocumentId: doc, basis: 'portfolio_value' }
    try {
      const made = value(
        await addHolding(
          kit.db,
          await kit.middle(),
          QP2020,
          { ...base, name: 'Ligne du jour', asOf: '2026-08-31' },
          { today: '2026-08-31' },
        ),
      )
      expect(made.asOf).toBe('2026-08-31')
      // On the same basis as the report before it, still no move back into that report.
      expect(
        refusal(await correctHolding(kit.db, await kit.middle(), made.id, { asOf: '2026-06-30' })),
      ).toMatchObject({ status: 400, fields: { asOf: 'before_report' } })
    } finally {
      await kit.db
        .delete(t.fundHolding)
        .where(and(eq(t.fundHolding.fundId, QP2020), eq(t.fundHolding.asOf, '2026-08-31')))
    }
  })

  it('gives a date the basis of its weights, however many lines give an amount only', async () => {
    const read = value(await fundHoldings(kit.db, await middle(), QP2020))
    const doc = read.items[0]?.sourceDocumentId as string
    const day = '2026-08-31'
    try {
      // Two lines published as an amount (no weight, so no basis), as a report may print them.
      await kit.db.insert(t.fundHolding).values(
        ['Montant A', 'Montant B'].map((name) => ({
          fundId: QP2020,
          name,
          amount: 100_000,
          asOf: day,
          sourceDocumentId: doc,
        })),
      )
      const base = { weightBp: 50, sourceDocumentId: doc, asOf: day }
      value(
        await addHolding(
          kit.db,
          await kit.middle(),
          QP2020,
          { ...base, name: 'Poids A', basis: 'portfolio_value' },
          { today: day },
        ),
      )
      const reports = value(await fundHoldings(kit.db, await middle(), QP2020)).reports
      expect(reports.find((r) => r.asOf === day)?.basis).toBe('portfolio_value')
      // So the panel asks no basis there, and `core` takes the weights' one.
      const next = value(
        await addHolding(
          kit.db,
          await kit.middle(),
          QP2020,
          { ...base, name: 'Poids B' },
          { today: day },
        ),
      )
      expect(next.weightBasis).toBe('portfolio_value')
    } finally {
      await kit.db
        .delete(t.fundHolding)
        .where(and(eq(t.fundHolding.fundId, QP2020), eq(t.fundHolding.asOf, day)))
    }
  })
})

describe('BO-63: a line added by hand, deleted or rebased (D3 v154)', () => {
  const day = '2026-08-31'
  const clear = () =>
    kit.db
      .delete(t.fundHolding)
      .where(and(eq(t.fundHolding.fundId, QP2020), eq(t.fundHolding.asOf, day)))
  const events = (id: string, action: string) =>
    kit.db
      .select()
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, action)))
  const otherBasis = (basis: string | null) => (basis === 'nav' ? 'portfolio_value' : 'nav')
  const addTwo = async () => {
    const read = value(await fundHoldings(kit.db, await middle(), QP2020))
    const doc = read.items[0]?.sourceDocumentId as string
    const base = { sourceDocumentId: doc, asOf: day }
    const first = value(
      await addHolding(
        kit.db,
        await kit.middle(),
        QP2020,
        { ...base, name: 'Main A', weightBp: 120, basis: 'portfolio_value' },
        { today: day },
      ),
    )
    const second = value(
      await addHolding(
        kit.db,
        await kit.middle(),
        QP2020,
        { ...base, name: 'Main B', weightBp: 80 },
        { today: day },
      ),
    )
    return { first, second }
  }

  it("adds a line without a weight, then asks for the basis at its date's first weighted line", async () => {
    const read = value(await fundHoldings(kit.db, await middle(), QP2020))
    const base = { sourceDocumentId: read.items[0]?.sourceDocumentId, asOf: day }
    try {
      // No weight, no basis: one sent with it is ignored, and not logged (D3 v155, #521).
      const bare = value(
        await addHolding(
          kit.db,
          await kit.middle(),
          QP2020,
          // The back office sends the key, empty.
          { ...base, name: 'Main sans poids', weightBp: null, basis: 'nav' },
          { today: day },
        ),
      )
      expect(bare.weightBp).toBeNull()
      expect(bare.weightBasis).toBeNull()
      const [added] = await events(bare.id, HOLDING_ADDED)
      expect(added?.after).toMatchObject({ name: 'Main sans poids', weightBasis: null })
      expect(Object.hasOwn(added?.after as object, 'basis')).toBe(false)
      // An unknown basis is still a malformed field, weight or not.
      expect(
        refusal(
          await addHolding(
            kit.db,
            await kit.middle(),
            QP2020,
            { ...base, name: 'Main mal dite', weightBp: null, basis: 'cost' },
            { today: day },
          ),
        ),
      ).toMatchObject({ status: 400, fields: { basis: 'invalid' } })
      // The date has no basis yet: its first weighted line names one, or is refused.
      const weighted = { ...base, name: 'Main pesée', weightBp: 75 }
      expect(
        refusal(await addHolding(kit.db, await kit.middle(), QP2020, weighted, { today: day })),
      ).toMatchObject({ status: 400, fields: { weightBp: 'basis_unknown' } })
      const named = value(
        await addHolding(
          kit.db,
          await kit.middle(),
          QP2020,
          { ...weighted, name: 'Main nommée', basis: 'nav' },
          { today: day },
        ),
      )
      expect(named.weightBasis).toBe('nav')
      await kit.db.delete(t.fundHolding).where(eq(t.fundHolding.id, named.id))
      // Nor by « Corriger », which names it too.
      expect(
        refusal(await correctHolding(kit.db, await kit.middle(), bare.id, { weightBp: 40 })),
      ).toMatchObject({ status: 400, fields: { weightBp: 'basis_unknown' } })
      const first = value(
        await correctHolding(kit.db, await kit.middle(), bare.id, {
          weightBp: 40,
          basis: 'portfolio_value',
        }),
      )
      expect(first.weightBasis).toBe('portfolio_value')
      // The date has a basis now: the next weighted line takes it.
      const next = value(
        await addHolding(kit.db, await kit.middle(), QP2020, weighted, { today: day }),
      )
      expect(next.weightBasis).toBe('portfolio_value')
    } finally {
      await clear()
    }
    // At a date that has a basis, a line without a weight ignores another one: no mismatch.
    const report = read.asOf as string
    const reported = (await lineOf(QP2020, 'Tanizor')).weightBasis
    const loose = value(
      await addHolding(
        kit.db,
        await kit.middle(),
        QP2020,
        {
          ...base,
          asOf: report,
          name: 'Main au rapport',
          weightBp: null,
          basis: otherBasis(reported),
        },
        { today: day },
      ),
    )
    try {
      expect(loose.asOf).toBe(report)
      expect(loose.weightBasis).toBeNull()
    } finally {
      await kit.db.delete(t.fundHolding).where(eq(t.fundHolding.id, loose.id))
    }
  })

  it('weights an imported date again once every weight was cleared, from the basis sent', async () => {
    const read = value(await fundHoldings(kit.db, await middle(), VCE3))
    const report = read.asOf as string
    const rows = await kit.db
      .select()
      .from(t.fundHolding)
      .where(and(eq(t.fundHolding.fundId, VCE3), eq(t.fundHolding.asOf, report)))
    const [first, second] = rows
    expect(first !== undefined && second !== undefined).toBe(true)
    if (!first || !second) return
    // The document's basis is VCE 3's `nav`; the date keeps none once its weights are cleared.
    expect(first.weightBasis).toBe('nav')
    await kit.db
      .update(t.fundHolding)
      .set({ weightBp: null, weightBasis: null })
      .where(and(eq(t.fundHolding.fundId, VCE3), eq(t.fundHolding.asOf, report)))
    let hand: string | undefined
    try {
      // No weighted line, no basis to change: the basis sent is the first one, not a 409.
      expect(
        refusal(await correctHolding(kit.db, await kit.middle(), first.id, { weightBp: 100 })),
      ).toMatchObject({ status: 400, fields: { weightBp: 'basis_unknown' } })
      const weighted = value(
        await correctHolding(kit.db, await kit.middle(), first.id, {
          weightBp: 100,
          basis: 'portfolio_value',
        }),
      )
      expect(weighted.weightBasis).toBe('portfolio_value')
      // Cleared again: the date's only weighted line will be one added by hand.
      value(await correctHolding(kit.db, await kit.middle(), first.id, { weightBp: null }))
      const named = value(
        await addHolding(
          kit.db,
          await kit.middle(),
          VCE3,
          {
            name: 'Main sur le rapport',
            weightBp: 30,
            basis: 'portfolio_value',
            asOf: report,
            sourceDocumentId: first.sourceDocumentId,
          },
          { today: '2026-12-02' },
        ),
      )
      hand = named.id
      expect(named.weightBasis).toBe('portfolio_value')
      // A weighted line now moves: the date holds imported lines, weighted or not, so 409.
      expect(
        refusal(await correctHolding(kit.db, await kit.middle(), named.id, { basis: 'nav' })),
      ).toMatchObject({ status: 409, current: 'imported' })
      expect(
        refusal(
          await correctHolding(kit.db, await kit.middle(), second.id, {
            weightBp: 50,
            basis: 'nav',
          }),
        ),
      ).toMatchObject({ status: 409, current: 'imported' })
      // A weight given then takes the date's basis.
      const again = value(
        await correctHolding(kit.db, await kit.middle(), first.id, { weightBp: 100 }),
      )
      expect(again.weightBasis).toBe('portfolio_value')
    } finally {
      if (hand) await kit.db.delete(t.fundHolding).where(eq(t.fundHolding.id, hand))
      for (const r of rows)
        await kit.db
          .update(t.fundHolding)
          .set({ weightBp: r.weightBp, weightBasis: r.weightBasis })
          .where(eq(t.fundHolding.id, r.id))
    }
  })

  it('says which lines were added by hand, and never deletes an imported one', async () => {
    const imported = await lineOf(QP2020, 'Tanizor')
    const before = value(await fundHoldings(kit.db, await middle(), QP2020))
    expect(before.items.find((i) => i.id === imported.id)?.added).toBe(null)
    expect(refusal(await deleteHolding(kit.db, await kit.middle(), imported.id))).toMatchObject({
      status: 409,
      current: 'imported',
    })
    expect((await lineOf(QP2020, 'Tanizor')).id).toBe(imported.id)
    expect((await events(imported.id, HOLDING_DELETED)).length).toBe(0)
    // Nor anyone without `fund.manage`, nor an unknown line.
    try {
      const { first } = await addTwo()
      for (const w of [await kit.compliance(), await kit.client()])
        expect(refusal(await deleteHolding(kit.db, w, first.id))).toMatchObject({ status: 404 })
      expect(
        refusal(await deleteHolding(kit.db, await kit.middle(), seedId('fund_holding', 'none'))),
      ).toMatchObject({ status: 404 })
      const read = value(await fundHoldings(kit.db, await middle(), QP2020))
      expect(read.asOf).toBe(day)
      expect(read.items.length).toBe(2)
      expect(read.items.every((i) => i.added !== null && i.added.by !== null)).toBe(true)
      expect(first.added?.at).toBe(read.items[0]?.added?.at)
    } finally {
      await clear()
    }
  })

  it('changes the basis of a date added by hand on all its lines, never an imported one', async () => {
    // Another fund's line added by hand at the same date: a rebase stays inside its own fund.
    const vce = value(await fundHoldings(kit.db, await middle(), VCE3))
    const neighbour = value(
      await addHolding(
        kit.db,
        await kit.middle(),
        VCE3,
        {
          name: 'Main voisine',
          weightBp: 90,
          basis: 'portfolio_value',
          asOf: day,
          sourceDocumentId: vce.items[0]?.sourceDocumentId,
        },
        { today: day },
      ),
    )
    try {
      const { first, second } = await addTwo()
      const rebased = value(
        await correctHolding(kit.db, await kit.middle(), second.id, { basis: 'nav' }),
      )
      expect(rebased.weightBasis).toBe('nav')
      expect((await lineOf(QP2020, 'Main A')).weightBasis).toBe('nav')
      expect((await lineOf(VCE3, 'Main voisine')).weightBasis).toBe('portfolio_value')
      expect((await events(neighbour.id, HOLDING_CORRECTED)).length).toBe(0)
      for (const id of [first.id, second.id]) {
        const [line] = await events(id, HOLDING_CORRECTED)
        expect(line?.before).toEqual({ weightBasis: 'portfolio_value' })
        expect(line?.after).toEqual({ weightBasis: 'nav' })
        expect(line?.visibleToClient).toBe('no')
      }
      // The same basis again changes nothing, and logs nothing.
      value(await correctHolding(kit.db, await kit.middle(), first.id, { basis: 'nav' }))
      expect((await events(first.id, HOLDING_CORRECTED)).length).toBe(1)
      expect(
        refusal(await correctHolding(kit.db, await kit.middle(), first.id, { basis: 'cost' })),
      ).toMatchObject({ status: 400, fields: { basis: 'invalid' } })
    } finally {
      await clear()
      await kit.db.delete(t.fundHolding).where(eq(t.fundHolding.id, neighbour.id))
    }
    // A report's date keeps the document's basis.
    const imported = await lineOf(QP2020, 'Tanizor')
    expect(
      refusal(
        await correctHolding(kit.db, await kit.middle(), imported.id, {
          basis: 'portfolio_cost',
        }),
      ),
    ).toMatchObject({ status: 409, current: 'imported' })
    expect((await lineOf(QP2020, 'Tanizor')).weightBasis).toBe(imported.weightBasis)
    // A line added by hand to the imported report's date: the date is not all by hand, so its
    // basis stays the document's, asked from the hand line too.
    const read = value(await fundHoldings(kit.db, await middle(), QP2020))
    const hand = value(
      await addHolding(
        kit.db,
        await kit.middle(),
        QP2020,
        {
          name: 'Main C',
          weightBp: 50,
          asOf: '2026-06-30',
          sourceDocumentId: read.items[0]?.sourceDocumentId,
        },
        { today: day },
      ),
    )
    try {
      const other = otherBasis(imported.weightBasis)
      expect(
        refusal(await correctHolding(kit.db, await kit.middle(), hand.id, { basis: other })),
      ).toMatchObject({ status: 409, current: 'imported' })
      expect((await lineOf(QP2020, 'Tanizor')).weightBasis).toBe(imported.weightBasis)
      expect((await lineOf(QP2020, 'Main C')).weightBasis).toBe(imported.weightBasis)
    } finally {
      await kit.db.delete(t.fundHolding).where(eq(t.fundHolding.id, hand.id))
    }
  })

  it('deletes a line added by hand, keeps what it held in the log, then the date goes with its last line', async () => {
    try {
      const { first, second } = await addTwo()
      const gone = value(await deleteHolding(kit.db, await kit.middle(), first.id))
      expect(gone).toEqual({ id: first.id, fundId: QP2020, asOf: day })
      const [line] = await events(first.id, HOLDING_DELETED)
      expect(line?.visibleToClient).toBe('no')
      expect(line?.before).toMatchObject({
        name: 'Main A',
        weightBp: 120,
        weightBasis: 'portfolio_value',
        asOf: day,
      })
      // The other line keeps its weight and its basis; the date stays.
      const kept = await lineOf(QP2020, 'Main B')
      expect([kept.weightBp, kept.weightBasis]).toEqual([80, 'portfolio_value'])
      expect(value(await fundHoldings(kit.db, await middle(), QP2020)).asOf).toBe(day)
      // Once more: gone already.
      expect(refusal(await deleteHolding(kit.db, await kit.middle(), first.id))).toMatchObject({
        status: 404,
      })
      value(await deleteHolding(kit.db, await kit.middle(), second.id))
      const back = value(await fundHoldings(kit.db, await middle(), QP2020))
      expect(back.asOf).toBe('2026-06-30')
      expect(back.reports.some((r) => r.asOf === day)).toBe(false)
    } finally {
      await clear()
    }
  })
})

describe('BO-63: what D3 v157 says of the import and the English', () => {
  it('gives the day’s readings of the account, from the house parameter', async () => {
    const read = value(await fundHoldings(kit.db, await middle(), QP2020))
    expect(read.readings).toEqual({ cap: 30, reached: false })
    await setLimit(kit.db, 'demo.readings_per_day', 0)
    try {
      const capped = value(await fundHoldings(kit.db, await middle(), QP2020))
      expect(capped.readings).toEqual({ cap: 0, reached: true })
    } finally {
      await setLimit(kit.db, 'demo.readings_per_day', null)
    }
  })

  it('says who wrote an English by hand, until the field is emptied', async () => {
    // A line whose English no test wrote: the machine's.
    const [row] = await kit.db
      .select()
      .from(t.fundHolding)
      .where(
        and(
          eq(t.fundHolding.fundId, QP2020),
          eq(t.fundHolding.activityEnByHand, false),
          sql`${t.fundHolding.activity} IS NOT NULL`,
          sql`NOT ${t.fundHolding.isCodeName}`,
        ),
      )
      .limit(1)
    if (!row) throw new Error('no line')
    const fr = row.activity?.fr as string
    const byOf = async () =>
      value(await fundHoldings(kit.db, await middle(), QP2020)).items.find((i) => i.id === row.id)
        ?.activityEnBy
    try {
      expect(await byOf()).toBeNull()
      value(
        await correctHolding(kit.db, await kit.middle(), row.id, {
          activity: { fr, en: 'Autonomous vehicles' },
        }),
      )
      const by = await byOf()
      expect(by?.by).not.toBeNull()
      expect(typeof by?.at).toBe('string')
      // A change of the French alone keeps the person's English, and who wrote it.
      value(
        await correctHolding(kit.db, await kit.middle(), row.id, {
          sector: 'Mobilité',
          activity: { fr: `${fr}.`, en: 'Autonomous vehicles' },
        }),
      )
      expect(await byOf()).toEqual(by)
      // Rewritten by someone else: the last who wrote it, in the read and in the write's answer.
      const rewritten = value(
        await correctHolding(kit.db, await kit.as(PEOPLE.admin, 'backoffice'), row.id, {
          activity: { fr: `${fr}.`, en: 'Self-driving vehicles' },
        }),
      )
      const admin = await byOf()
      expect(admin?.by).not.toBe(by?.by)
      expect(rewritten.activityEnBy).toEqual(admin)
      // Emptied, it is the machine's again: no one wrote it.
      const emptied = value(
        await correctHolding(kit.db, await kit.middle(), row.id, { activity: { fr } }),
      )
      expect(emptied.activityEnByHand).toBe(false)
      expect(emptied.activityEnBy).toBeNull()
      expect(await byOf()).toBeNull()
    } finally {
      await kit.db
        .update(t.fundHolding)
        .set({ activity: row.activity, activityEnByHand: row.activityEnByHand, sector: row.sector })
        .where(eq(t.fundHolding.id, row.id))
    }
  })

  it('gives a date whose weights were cleared the basis its report gave', async () => {
    const rows = await kit.db
      .select()
      .from(t.fundHolding)
      .where(and(eq(t.fundHolding.fundId, QP2020), eq(t.fundHolding.asOf, '2026-06-30')))
    const weighted = rows.find((r) => r.weightBp !== null)
    if (!weighted) throw new Error('no weight')
    try {
      // A weight cleared by « Corriger » keeps the report's basis in the log.
      value(await correctHolding(kit.db, await kit.middle(), weighted.id, { weightBp: null }))
      await kit.db
        .update(t.fundHolding)
        .set({ weightBp: null, weightBasis: null })
        .where(and(eq(t.fundHolding.fundId, QP2020), eq(t.fundHolding.asOf, '2026-06-30')))
      const date = value(await fundHoldings(kit.db, await middle(), QP2020)).reports[0]
      expect(date).toEqual({ asOf: '2026-06-30', basis: null, basisRead: 'portfolio_value' })
      // A keep logged before step 2f holds no basis: it does not hide the cleared one.
      await kit.db.insert(t.timelineEvent).values({
        subjectType: 'fund',
        subjectId: QP2020,
        source: 'in_app',
        action: IMPORT_KEPT,
        after: { readingId: crypto.randomUUID(), asOf: '2026-06-30', kept: 8, replaced: 8 },
        visibleToClient: 'no',
        actorUserId: PEOPLE.middle,
      })
      const before2f = value(await fundHoldings(kit.db, await middle(), QP2020)).reports[0]
      expect(before2f?.basisRead).toBe('portfolio_value')
      // A basis a person then gives an imported line, and clears, is not the report's.
      const other = rows.find((r) => r.id !== weighted.id) ?? weighted
      value(
        await correctHolding(kit.db, await kit.middle(), other.id, {
          weightBp: 400,
          basis: 'portfolio_cost',
        }),
      )
      value(await correctHolding(kit.db, await kit.middle(), other.id, { weightBp: null }))
      const still = value(await fundHoldings(kit.db, await middle(), QP2020)).reports[0]
      expect(still?.basisRead).toBe('portfolio_value')
    } finally {
      for (const r of rows)
        await kit.db
          .update(t.fundHolding)
          .set({ weightBp: r.weightBp, weightBasis: r.weightBasis })
          .where(eq(t.fundHolding.id, r.id))
    }
  })
})

describe('BO-63: a basis a person gave is never the report’s (D3 v157)', () => {
  it('does not take the basis of a line added by hand and cleared', async () => {
    const rows = await kit.db
      .select()
      .from(t.fundHolding)
      .where(and(eq(t.fundHolding.fundId, QP2020), eq(t.fundHolding.asOf, '2026-06-30')))
    const [doc] = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(eq(t.document.fundId, QP2020), eq(t.document.category, 'periodic_report')))
    // The date's weights cleared out of the log: no basis read from them.
    await kit.db
      .update(t.fundHolding)
      .set({ weightBp: null, weightBasis: null })
      .where(and(eq(t.fundHolding.fundId, QP2020), eq(t.fundHolding.asOf, '2026-06-30')))
    let made: string | undefined
    try {
      // What earlier corrections of the date's imported lines left, if anything.
      const was = value(await fundHoldings(kit.db, await middle(), QP2020)).reports[0]?.basisRead
      const basis = was === 'nav' ? 'portfolio_cost' : 'nav'
      const added = value(
        await addHolding(kit.db, await kit.middle(), QP2020, {
          name: 'Ajoutée pour la base',
          asOf: '2026-06-30',
          sourceDocumentId: doc?.id,
          weightBp: 250,
          basis,
        }),
      )
      made = added.id
      value(await correctHolding(kit.db, await kit.middle(), added.id, { weightBp: null }))
      const date = value(await fundHoldings(kit.db, await middle(), QP2020)).reports[0]
      expect(date).toEqual({ asOf: '2026-06-30', basis: null, basisRead: was })
    } finally {
      if (made) await kit.db.delete(t.fundHolding).where(eq(t.fundHolding.id, made))
      for (const r of rows)
        await kit.db
          .update(t.fundHolding)
          .set({ weightBp: r.weightBp, weightBasis: r.weightBasis })
          .where(eq(t.fundHolding.id, r.id))
    }
  })
})

describe('INV-22: the look-through of client 1', () => {
  it('estimates on a share of net assets or of the portfolio’s value, not of its cost (option C)', () => {
    expect([...ESTIMATED_BASES].sort()).toEqual(['nav', 'portfolio_value'])
    expect(estimate(1_000_000, 1850, 'nav')).toBe(185_000)
    expect(estimate(1_000_000, 1850, 'portfolio_value')).toBe(185_000)
    expect(estimate(1_000_000, 1850, 'portfolio_cost')).toBeNull()
    expect(estimate(1_000_000, null, 'nav')).toBeNull()
  })

  it('lists every fund held, groups a company held through two funds, and sorts by exposure', async () => {
    const read = value(
      await lookThrough(kit.db, await kit.rights(PEOPLE.client, 'investor'), CLIENT_HOLDER, {
        today: '2026-12-01',
      }),
    )
    expect(read.coverage.length).toBe(6)
    expect(read.coverage.every((c) => c.lines > 0)).toBe(true)
    expect(read.coverage.every((c) => c.sectorsAsOf === null && c.reportAsOf === null)).toBe(true)
    const exposures = read.lines.map((l) => l.exposureCents)
    const known = exposures.filter((e): e is number => e !== null)
    expect(known.length).toBeGreaterThan(0)
    expect([...known].sort((a, b) => b - a)).toEqual(known)
    // The lines with no estimate come after every estimated one.
    const firstNull = exposures.indexOf(null)
    if (firstNull >= 0) expect(exposures.slice(firstNull).every((e) => e === null)).toBe(true)
    // Founders Club weighs on cost: its lines keep their weight and give no estimate (option C).
    const qfc = read.lines.flatMap((l) => l.funds.filter((f) => f.fund.id === QFC))
    expect(qfc.length).toBeGreaterThan(0)
    expect(
      qfc.every(
        (f) =>
          f.exposureCents === null && f.weightBp !== null && f.weightBasis === 'portfolio_cost',
      ),
    ).toBe(true)
    // A line held through a fund on cost and another on value sums the estimated ones only.
    const mixed = read.lines.find(
      (l) => l.funds.some((f) => f.fund.id === QFC) && l.funds.some((f) => f.fund.id !== QFC),
    )
    if (mixed) {
      const valued = mixed.funds.filter((f) => f.exposureCents !== null)
      expect(mixed.exposureCents).toBe(
        valued.length ? valued.reduce((n, f) => n + (f.exposureCents ?? 0), 0) : null,
      )
    }
    // A code name is its fund's own: VCE 3's « Vorudrim », made a code name above, is not VFO 3's.
    const raith = read.lines.filter((l) => l.name === 'Vorudrim')
    expect(raith.length).toBe(2)
    expect(raith.every((l) => l.funds.length === 1)).toBe(true)
    // A name in two funds is one line with both.
    const twice = read.lines.find((l) => l.funds.length > 1)
    expect(twice).toBeTruthy()
    const sum = (twice?.funds ?? []).reduce((n, f) => n + (f.exposureCents ?? 0), 0)
    if (twice?.exposureCents !== null) expect(twice?.exposureCents).toBe(sum)
    expect(read.weightsAsOf?.to).toBe('2026-06-30')
    expect(read.valuesAsOf).not.toBeNull()
  })

  it('says what a held fund publishes when its report names no line (D1 v241)', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const [held] = await kit.db
      .select({ id: t.fundHolding.id })
      .from(t.fundHolding)
      .where(eq(t.fundHolding.fundId, QFC))
    expect(held).toBeTruthy()
    const lines = await kit.db.select().from(t.fundHolding).where(eq(t.fundHolding.fundId, QFC))
    await kit.db.delete(t.fundHolding).where(eq(t.fundHolding.fundId, QFC))
    // Two later reports the holder may not read: staff only, and deleted. Neither dates the view.
    const later = {
      class: 'generic' as const,
      category: 'periodic_report',
      fundId: QFC,
      periodEnd: '2026-11-30',
      storageKey: 'test/hidden-report.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'import',
    }
    // Another class of the fund, which the holder does not hold: a copy of its own.
    const { rows: copied } = await kit.db.execute<{ id: string }>(sql`
      INSERT INTO app.share_class
      SELECT (jsonb_populate_record(NULL::app.share_class, to_jsonb(c) || jsonb_build_object(
        'id', gen_random_uuid(), 'code', 'Z868', 'isin', 'FR0000086800'))).*
      FROM app.share_class c WHERE c.fund_id = ${QFC} LIMIT 1
      RETURNING id`)
    const other = copied[0]
    const [mine] = await kit.db
      .select({ shareClassId: t.position.shareClassId })
      .from(t.position)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
      .where(and(eq(t.position.holderId, CLIENT_HOLDER), eq(t.shareClass.fundId, QFC)))
    expect(mine).toBeDefined()
    expect(other).toBeDefined()
    const hidden = await kit.db
      .insert(t.document)
      .values([
        { ...later, title: 'Hidden report', visibility: 'staff_only' },
        { ...later, title: 'Deleted report', visibility: 'catalogue', deletedAt: new Date() },
        // Not a report: a later key information document does not date the reports either.
        { ...later, category: 'kid', title: 'Later KID', visibility: 'catalogue' },
        // A report on the class she holds, later than the others but the hidden: it dates the
        // view (#868).
        {
          ...later,
          periodEnd: '2026-11-29',
          title: 'Her class’s report',
          visibility: 'fund_holders',
          shareClassId: mine?.shareClassId,
          publishedAt: new Date(),
        },
        // A report on a class the holder does not hold: hers to read only on that class (#868).
        {
          ...later,
          title: 'Another class’s report',
          visibility: 'fund_holders',
          shareClassId: other?.id,
          publishedAt: new Date(),
        },
      ])
      .returning({ id: t.document.id })
    try {
      const read = value(await lookThrough(kit.db, rights, CLIENT_HOLDER, { today: '2026-12-01' }))
      const qfc = read.coverage.find((c) => c.fund.id === QFC)
      expect(qfc?.lines).toBe(0)
      const [sector] = await kit.db
        .select({ asOf: sql<string | null>`max(${t.fundSector.asOf})` })
        .from(t.fundSector)
        .where(eq(t.fundSector.fundId, QFC))
      expect(qfc?.sectorsAsOf).toBe(sector?.asOf ?? null)
      expect(qfc?.reportAsOf).toBe('2026-11-29')
      expect(read.lines.some((l) => l.funds.some((f) => f.fund.id === QFC))).toBe(false)
    } finally {
      await kit.db.delete(t.document).where(
        inArray(
          t.document.id,
          hidden.map((h) => h.id),
        ),
      )
      await kit.db.insert(t.fundHolding).values(lines)
      if (other) await kit.db.delete(t.shareClass).where(eq(t.shareClass.id, other.id))
    }
  })

  it('gives Claire the same estimates as the page', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const page = value(await lookThrough(kit.db, rights, CLIENT_HOLDER, { today: '2026-12-01' }))
    const tool = READ_TOOLS.get_look_through
    if (!tool) throw new Error('no look-through tool')
    const out = (await tool.run(
      { db: kit.db, rights, locale: 'fr', lexicon: async () => [], today: '2026-12-01' },
      {},
    )) as {
      funds: {
        fund: string
        companies: { name: string; estimatedExposureEur: number | null }[]
        sectors: { basis: string | null; items: { estimatedExposureEur: number | null }[] } | null
      }[]
    }
    // Sectors follow the same rule (option C): none estimated on cost, every one on net assets.
    const sectored = out.funds.flatMap((f) => (f.sectors ? [f.sectors] : []))
    expect(sectored.some((s) => s.basis === 'portfolio_cost')).toBe(true)
    expect(sectored.some((s) => s.basis === 'nav')).toBe(true)
    for (const s of sectored)
      for (const i of s.items)
        expect(i.estimatedExposureEur === null).toBe(s.basis === 'portfolio_cost')
    for (const f of out.funds) {
      for (const c of f.companies) {
        const key = (n: string) => n.trim().toLocaleLowerCase('fr')
        // One line per name across funds, whatever its case in each report.
        const held = page.lines
          .filter((l) => key(l.name) === key(c.name))
          .flatMap((l) => l.funds)
          .find((x) => x.fund.name === f.fund)
        expect(c.estimatedExposureEur).toBe(
          held?.exposureCents === null || held === undefined ? null : held.exposureCents / 100,
        )
      }
    }
    expect(out.funds.some((f) => f.companies.some((c) => c.estimatedExposureEur !== null))).toBe(
      true,
    )
  })

  it('gives a source only where the session may read it', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const sources = await kit.db
      .selectDistinct({ id: t.fundHolding.sourceDocumentId })
      .from(t.fundHolding)
      .where(eq(t.fundHolding.fundId, VCE3))
    const ids = sources.map((s) => s.id).filter((id): id is string => id !== null)
    expect(ids.length).toBeGreaterThan(0)
    const kept = await kit.db
      .select({ id: t.document.id, visibility: t.document.visibility })
      .from(t.document)
      .where(inArray(t.document.id, ids))
    const before = value(await lookThrough(kit.db, rights, CLIENT_HOLDER, { today: '2026-12-01' }))
    const vce = (r: typeof before) =>
      r.lines.flatMap((l) => l.funds.filter((f) => f.fund.id === VCE3))
    expect(vce(before).some((f) => f.documentId !== null)).toBe(true)
    for (const id of ids) {
      await kit.db.update(t.document).set({ visibility: 'staff_only' }).where(eq(t.document.id, id))
    }
    try {
      const after = value(await lookThrough(kit.db, rights, CLIENT_HOLDER, { today: '2026-12-01' }))
      expect(vce(after).length).toBeGreaterThan(0)
      expect(vce(after).every((f) => f.documentId === null)).toBe(true)
      expect(after.coverage.find((c) => c.fund.id === VCE3)?.document).toBeNull()
      expect(after.documents.some((d) => ids.includes(d.id))).toBe(false)
    } finally {
      for (const d of kept) {
        await kit.db
          .update(t.document)
          .set({ visibility: d.visibility })
          .where(eq(t.document.id, d.id))
      }
    }
  })

  it('is 404 for a holder the session does not read', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    // Another client's holder, with positions of its own: it exists, and is not client 1's.
    const [other] = await kit.db
      .selectDistinct({ id: t.position.holderId })
      .from(t.position)
      .where(sql`${t.position.holderId} <> ${CLIENT_HOLDER}`)
      .limit(1)
    if (!other) throw new Error('no other holder with a position')
    expect(refusal(await lookThrough(kit.db, rights, other.id))).toMatchObject({ status: 404 })
    expect(refusal(await lookThrough(kit.db, rights, seedId('holder', 'none')))).toMatchObject({
      status: 404,
    })
  })
})
