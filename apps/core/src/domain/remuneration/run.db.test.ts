import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { launchedQuarterRows } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { attestationSent } from './attestation-sent'
import { approveStatement, payStatement } from './backoffice'
import { firmCode, issueRun, previewRun, runChoices } from './run'
import { getStatement, validateInvoice } from './service'

/**
 * BO-84 « Lancer un trimestre », steps 1 to 3: the quarters and funds offered, the preview by firm
 * with its anomalies, the issue of one statement per firm and its notice, then steps 4 and 5
 * unchanged. The seed holds 2026 Q1 and Q2; Q3 is launched here, as in the demo.
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')
const NADIA = seedId('user', 'adviser-admin')
const Q3_RUN = seedId('retro_run', '2026-T3')
const Q3_STATEMENT = seedId('retro_statement', 'firm-helianthe:2026-T3')
const VCE_A = shareClassId('onevest-capital-europe-3', 'A')
const CLIENT_1 = seedId('holder', 'client-1')
const NOW = new Date('2026-12-01T10:00:00.000Z')
// BO-84's seeded cases (`seed/retro-cases.ts`, D3 v145 `BO-84-apercu`).
const TESSIER = seedId('organisation', 'firm-tessier')
const VAUCLAIR = seedId('organisation', 'firm-vauclair')
const TESSIER_HEAD = seedId('user', 'tessier-head')
const VAUCLAIR_HEAD = seedId('user', 'vauclair-head')
const LORMEL = seedId('organisation', 'firm-lormel')
const LORMEL_HEAD = seedId('user', 'lormel-head')
let seeded: { amount: number; lines: number }
let funds: string[]

const middle = () => kit.as(PEOPLE.middle, 'backoffice', NOW)
const Q3 = () => ({ start: '2026-07-01', end: '2026-09-30', fundIds: funds })

beforeAll(async () => {
  kit = await openKit()
  // The seed leaves 2026 Q3 to the demo (#438, option b); what the seed computed for it, by the
  // same function, is what the launch must find.
  const [, [, statements], [, lines]] = launchedQuarterRows({
    DEMO_MAILBOX: 'demo.mailbox@example.test',
  }) as [
    unknown,
    [unknown, { id?: string; amountBeforeTax?: number }[]],
    [unknown, { statementId?: string | null }[]],
  ]
  const s = statements.find((x) => x.id === Q3_STATEMENT)
  seeded = {
    amount: s?.amountBeforeTax ?? -1,
    lines: lines.filter((l) => l.statementId === Q3_STATEMENT).length,
  }
  expect(await kit.db.select().from(t.retroRun).where(eq(t.retroRun.id, Q3_RUN))).toEqual([])
}, 180_000)
afterAll(async () => kit?.close())

describe('step 1, « Choisir »', () => {
  it('offers the quarters and the funds with a rule, to the retrocession staff only', async () => {
    const choices = value(await runChoices(kit.db, (await middle()).rights, NOW))
    // Quarters run in order: none before the last one issued, 2026 Q2.
    expect(choices.quarters.map((q) => [q.start, q.state])).toEqual([
      ['2026-10-01', 'not_ended'],
      ['2026-07-01', 'open'],
      ['2026-04-01', 'issued'],
    ])
    expect(choices.funds.map((f) => f.shortName).sort()).toEqual(['QFC', 'VCE 3', 'VFO 3'])
    funds = choices.funds.map((f) => f.id)
    for (const [who, audience] of [
      [NADIA, 'partner'],
      [PEOPLE.client, 'investor'],
      [PEOPLE.compliance, 'backoffice'],
      [PEOPLE.sales, 'backoffice'],
    ] as const) {
      const w = await kit.as(who, audience, NOW)
      const got = [
        await runChoices(kit.db, w.rights, NOW),
        await previewRun(kit.db, w.rights, Q3(), NOW),
        await issueRun(kit.db, w, Q3()),
      ].map((o) => (o.ok ? 'ok' : o.status))
      expect([who, got]).toEqual([who, [404, 404, 404]])
    }
  })
})

describe('step 2, « Aperçu »', () => {
  it('refuses what is not a quarter ended and not run, or no fund', async () => {
    const { rights } = await middle()
    const ask = (input: Record<string, unknown>) => previewRun(kit.db, rights, input, NOW)
    expect(refusal(await ask({ ...Q3(), start: '2026-07-02' }))).toMatchObject({
      status: 400,
      fields: { start: 'not_a_quarter' },
    })
    expect(refusal(await ask({ ...Q3(), end: '2026-12-31' }))).toMatchObject({ status: 400 })
    expect(refusal(await ask({ ...Q3(), fundIds: [] }))).toMatchObject({
      fields: { fundIds: 'required' },
    })
    expect(refusal(await ask({ ...Q3(), fundIds: [CLIENT_1] }))).toMatchObject({
      fields: { fundIds: 'unknown' },
    })
    expect(
      refusal(await ask({ start: '2026-10-01', end: '2026-12-31', fundIds: funds })),
    ).toMatchObject({ status: 409, gate: 'not_ended' })
    expect(
      refusal(await ask({ start: '2026-04-01', end: '2026-06-30', fundIds: funds })),
    ).toMatchObject({ status: 409, current: 'issued' })
    // A fund left out: a period is issued once, so the run covers them all (interim, #438).
    expect(refusal(await ask({ ...Q3(), fundIds: funds.slice(1) }))).toMatchObject({
      status: 409,
      gate: 'all_funds',
    })
    // Past the next quarter: on 15/01/2027, Q4 waits for Q3, the oldest not run.
    const later = new Date('2027-01-15T10:00:00.000Z')
    const choices = value(await runChoices(kit.db, rights, later))
    expect(choices.quarters.map((q) => [q.start, q.state])).toEqual([
      ['2027-01-01', 'not_ended'],
      ['2026-10-01', 'not_next'],
      ['2026-07-01', 'open'],
      ['2026-04-01', 'issued'],
    ])
    expect(
      refusal(
        await previewRun(
          kit.db,
          rights,
          { start: '2026-10-01', end: '2026-12-31', fundIds: funds },
          later,
        ),
      ),
    ).toMatchObject({ status: 409, gate: 'not_next' })
    // Before the last quarter issued: not run afterwards, though nothing was issued for it.
    expect(
      refusal(await ask({ start: '2025-10-01', end: '2025-12-31', fundIds: funds })),
    ).toMatchObject({ status: 409, gate: 'not_next' })
  })

  it('computes the quarter as the seed did, with what will hold it', async () => {
    const preview = value(await previewRun(kit.db, (await middle()).rights, Q3(), NOW))
    expect(preview.period).toMatchObject({ year: 2026, q: 3, days: 92 })
    const helianthe = preview.firms.find((f) => f.id === FIRM)
    // Hélianthe's statement as the seed computed it, held for the yearly attestation 2026.
    expect(helianthe).toEqual({
      id: FIRM,
      name: 'Hélianthe Patrimoine',
      lines: seeded.lines,
      amount: seeded.amount,
      holdReasons: ['attestation_missing'],
      billing: null,
      agreement: null,
    })
    // Largest first; three firms wait for one reason each, Lormel's is ready (D3 « Prêt »).
    expect(preview.firms.map((f) => [f.name, f.lines, f.holdReasons])).toEqual([
      ['Hélianthe Patrimoine', seeded.lines, ['attestation_missing']],
      ['Cabinet Vauclair Finance', 3, ['bank_details_unverified']],
      ['Cabinet Tessier Conseil', 2, ['agreement_not_in_force']],
      ['Cabinet Lormel Conseil', 2, []],
    ])
    const sum = preview.firms.reduce((n, f) => n + f.amount, 0)
    const lormel = preview.firms.find((f) => f.id === LORMEL)?.amount ?? 0
    expect(lormel > 0).toBe(true)
    expect(preview.totals).toEqual({
      firms: 4,
      lines: seeded.lines + 7,
      amount: sum,
      held: { amount: sum - lormel, count: 3 },
    })
    // S-G: the Mercadiers' quarter split after their change of firm, 46 days each (D3 v145).
    expect(
      preview.shared.map((x) => [
        x.name,
        x.fundShortName,
        x.changedOn,
        x.firms.map((f) => [f.name, f.days]),
      ]),
    ).toEqual([
      [
        'Antoine Mercadier',
        'VCE 3',
        '2026-08-16',
        [
          ['Cabinet Lormel Conseil', 46],
          ['Hélianthe Patrimoine', 46],
        ],
      ],
      [
        'Corentin Mercadier',
        'VFO 3',
        '2026-08-16',
        [
          ['Cabinet Lormel Conseil', 46],
          ['Hélianthe Patrimoine', 46],
        ],
      ],
    ])
    expect(preview.ratesAboveMax).toEqual([])
    expect(preview.bases.map((b) => [b.fundShortName, b.base, b.navDate !== null])).toEqual(
      expect.arrayContaining([
        ['VCE 3', 'nav_share', true],
        ['QFC', 'subscriptions_net', false],
      ]),
    )
    // Nothing written.
    expect(
      await kit.db.select().from(t.retroRun).where(eq(t.retroRun.periodStart, '2026-07-01')),
    ).toEqual([])
  })

  it('reports each anomaly kind on its seeded case', async () => {
    const { rights } = await middle()
    const preview = value(await previewRun(kit.db, rights, Q3(), NOW))
    // « Compte de facturation non vérifié », changed on 02/10/2026.
    expect(preview.firms.find((f) => f.id === VAUCLAIR)).toMatchObject({
      billing: { changedOn: '2026-10-02', missing: false },
      agreement: null,
    })
    // « Convention terminée le 30/06/2026 ».
    expect(preview.firms.find((f) => f.id === TESSIER)).toMatchObject({
      billing: null,
      agreement: { status: 'ended', endsOn: '2026-06-30' },
    })
    // Two holdings whose units no attribution carries: priced at their firm's rate, in no
    // statement and out of the totals.
    expect(
      preview.withoutFirm.map((x) => [x.name, x.fundShortName, x.classCode, x.unitsScaled]),
    ).toEqual([
      ['Firmin Delcourt', 'QFC', 'A', 10_000],
      ['Honorine Castel', 'QFC', 'A', 10_000],
    ])
    for (const x of preview.withoutFirm) expect((x.amount ?? 0) > 0).toBe(true)
    // A firm with no account at all: « Compte de facturation manquant ».
    await kit.db
      .update(t.organisation)
      .set({ billingIban: null })
      .where(eq(t.organisation.id, VAUCLAIR))
    try {
      const again = value(await previewRun(kit.db, rights, Q3(), NOW))
      expect(again.firms.find((f) => f.id === VAUCLAIR)?.billing).toEqual({
        changedOn: '2026-10-02',
        missing: true,
      })
    } finally {
      await kit.db
        .update(t.organisation)
        .set({ billingIban: 'FR00 0000 0000 0000 0000 0000 044' })
        .where(eq(t.organisation.id, VAUCLAIR))
    }
    // Terms in force that end within the quarter hold the statement too.
    await kit.db
      .update(t.distributionTerms)
      .set({ endsOn: '2026-08-31' })
      .where(eq(t.distributionTerms.adviserFirmId, VAUCLAIR))
    try {
      const again = value(await previewRun(kit.db, rights, Q3(), NOW))
      expect(again.firms.find((f) => f.id === VAUCLAIR)?.holdReasons).toEqual([
        'bank_details_unverified',
        'agreement_not_in_force',
      ])
      // Ended after the quarter (in force all through it): no hold.
      await kit.db
        .update(t.distributionTerms)
        .set({ endsOn: '2026-11-15', status: 'ended' })
        .where(eq(t.distributionTerms.adviserFirmId, VAUCLAIR))
      const ended = value(await previewRun(kit.db, rights, Q3(), NOW))
      expect(ended.firms.find((f) => f.id === VAUCLAIR)?.holdReasons).toEqual([
        'bank_details_unverified',
      ])
      // Signed after the quarter: not in force during it.
      await kit.db
        .update(t.distributionTerms)
        .set({ startsOn: '2026-10-01', endsOn: '2028-02-29', status: 'in_force' })
        .where(eq(t.distributionTerms.adviserFirmId, VAUCLAIR))
      const late = value(await previewRun(kit.db, rights, Q3(), NOW))
      expect(late.firms.find((f) => f.id === VAUCLAIR)?.holdReasons).toEqual([
        'bank_details_unverified',
        'agreement_not_in_force',
      ])
    } finally {
      await kit.db
        .update(t.distributionTerms)
        .set({ startsOn: '2025-03-01', endsOn: '2028-02-29', status: 'in_force' })
        .where(eq(t.distributionTerms.adviserFirmId, VAUCLAIR))
    }
    // Only the period's year counts: Hélianthe's attestation 2025, sent, does not lift its hold.
    const [lormelAttestation] = await kit.db
      .select()
      .from(t.qualityAttestation)
      .where(eq(t.qualityAttestation.adviserFirmId, LORMEL))
    await kit.db.insert(t.qualityAttestation).values({
      ...lormelAttestation,
      id: seedId('quality_attestation', 'test:helianthe:2025'),
      adviserFirmId: FIRM,
      year: 2025,
      startedBy: NADIA,
      signedBy: NADIA,
    } as typeof t.qualityAttestation.$inferInsert)
    const lastYear = value(await previewRun(kit.db, rights, Q3(), NOW))
    expect(lastYear.firms.find((f) => f.id === FIRM)?.holdReasons).toEqual(['attestation_missing'])
    // A direct order stays outside the run, even of a holder a firm follows ([D], BO-84).
    const [order] = await kit.db
      .insert(t.subscription)
      .values({
        reference: 'SOUS-RUN-DIRECT',
        holderId: CLIENT_1,
        fundId: seedId('fund', 'onevest-capital-europe-3'),
        shareClassId: VCE_A,
        channel: 'direct',
        amount: 1_500_000,
        status: 'units_issued',
        ownerRole: 'none',
        initiatorUserId: PEOPLE.client,
      })
      .returning({ id: t.subscription.id })
    const [direct] = await kit.db
      .insert(t.operation)
      .values({
        holderId: CLIENT_1,
        shareClassId: VCE_A,
        type: 'subscription',
        unitsScaled: 10_000,
        amount: 1_500_000,
        valueDate: '2026-08-01',
        subscriptionId: order?.id as string,
      })
      .returning({ id: t.operation.id })
    try {
      const again = value(await previewRun(kit.db, rights, Q3(), NOW))
      expect(again.withoutFirm.some((x) => x.holderId === CLIENT_1)).toBe(false)
    } finally {
      await kit.db.delete(t.operation).where(eq(t.operation.id, direct?.id as string))
      await kit.db.delete(t.subscription).where(eq(t.subscription.id, order?.id as string))
    }
    // A unit transfer with no attribution, of a holder of Hélianthe, joins them.
    const [op] = await kit.db
      .insert(t.operation)
      .values({
        holderId: CLIENT_1,
        shareClassId: VCE_A,
        type: 'transfer',
        unitsScaled: 10_000,
        amount: 1_500_000,
        valueDate: '2026-08-01',
      })
      .returning({ id: t.operation.id })
    try {
      const again = value(await previewRun(kit.db, rights, Q3(), NOW))
      const loose = again.withoutFirm.find((x) => x.holderId === CLIENT_1)
      expect(loose).toMatchObject({ name: 'Camille Vasseur', fundShortName: 'VCE 3' })
      // What the holder's firm would earn on them from 01/08 to 30/09, never in a statement.
      expect((loose?.amount ?? 0) > 0).toBe(true)
      expect(again.totals.amount).toBe(preview.totals.amount)
      expect(loose?.unitsScaled).toBe(10_000)
      // Beside 10 direct units, 5 units her adviser's firm redeemed on 01/09 (#562): they leave
      // the firm's units, the loose ones among them, never her direct ones first.
      const extra = await redeemedByFirm()
      try {
        const after = value(await previewRun(kit.db, rights, Q3(), NOW))
        const lighter = after.withoutFirm.find((x) => x.holderId === CLIENT_1)
        // 10 000 × (1 − 5 000 / 341 000), rounded.
        expect(lighter?.unitsScaled).toBe(9_853)
      } finally {
        await extra()
      }
    } finally {
      await kit.db.delete(t.operation).where(eq(t.operation.id, op?.id as string))
    }
  })
})

/**
 * A fixture: 10 direct units of her bought on 01/08/2026, and 5 units redeemed on 01/09/2026 by a
 * request her adviser's firm prepared, executed by a run; removed by the function it returns.
 */
async function redeemedByFirm() {
  const [order] = await kit.db
    .insert(t.subscription)
    .values({
      reference: 'SOUS-RUN-DIRECT-2',
      holderId: CLIENT_1,
      fundId: seedId('fund', 'onevest-capital-europe-3'),
      shareClassId: VCE_A,
      channel: 'direct',
      amount: 1_500_000,
      status: 'units_issued',
      ownerRole: 'none',
      initiatorUserId: PEOPLE.client,
    })
    .returning({ id: t.subscription.id })
  const [direct] = await kit.db
    .insert(t.operation)
    .values({
      holderId: CLIENT_1,
      shareClassId: VCE_A,
      type: 'subscription',
      unitsScaled: 10_000,
      amount: 1_500_000,
      valueDate: '2026-08-01',
      subscriptionId: order?.id as string,
    })
    .returning({ id: t.operation.id })
  const [out] = await kit.db
    .insert(t.operation)
    .values({
      holderId: CLIENT_1,
      shareClassId: VCE_A,
      type: 'redemption',
      unitsScaled: 5_000,
      amount: 750_000,
      valueDate: '2026-09-01',
    })
    .returning({ id: t.operation.id })
  const [nav] = await kit.db
    .select({ id: t.nav.id })
    .from(t.nav)
    .where(eq(t.nav.shareClassId, VCE_A))
    .limit(1)
  const [run] = await kit.db
    .insert(t.redemptionRun)
    .values({
      fundId: seedId('fund', 'onevest-capital-europe-3'),
      centralisationDate: '2026-08-31',
      status: 'executed',
      centralisedAt: NOW,
      centralisedBy: PEOPLE.middle,
      navDate: '2026-09-01',
      executedAt: NOW,
      executedBy: PEOPLE.middle,
    })
    .returning({ id: t.redemptionRun.id })
  const [request] = await kit.db
    .insert(t.redemptionRequest)
    .values({
      holderId: CLIENT_1,
      shareClassId: VCE_A,
      kind: 'units',
      unitsScaled: 5_000,
      status: 'executed',
      adviserFirmId: FIRM,
      requestedBy: PEOPLE.adviser,
      requestedAt: NOW,
      confirmedAt: NOW,
      cutOffDate: '2026-08-31',
      runId: run?.id,
      servedScaled: 5_000,
      paidAmount: 750_000,
      navId: nav?.id,
      operationId: out?.id,
      executedAt: NOW,
    })
    .returning({ id: t.redemptionRequest.id })
  return async () => {
    await kit.db
      .delete(t.redemptionRequest)
      .where(eq(t.redemptionRequest.id, request?.id as string))
    await kit.db.delete(t.redemptionRun).where(eq(t.redemptionRun.id, run?.id as string))
    await kit.db
      .delete(t.operation)
      .where(inArray(t.operation.id, [direct?.id as string, out?.id as string]))
    await kit.db.delete(t.subscription).where(eq(t.subscription.id, order?.id as string))
  }
}

describe('step 3, « Émettre »', () => {
  it('issues one statement per firm, tells its head with no amount, once', async () => {
    const w = await middle()
    // Tessier under the VAT franchise: its statement carries no VAT.
    await kit.db
      .update(t.organisation)
      .set({ vatRegime: 'franchise' })
      .where(eq(t.organisation.id, TESSIER))
    const issued = value(await issueRun(kit.db, w, Q3()))
    expect(issued.statements.map((s) => [s.firmId, s.number])).toEqual([
      [FIRM, 'HEL-2026-T3'],
      [VAUCLAIR, 'VAU-2026-T3'],
      [TESSIER, 'TES-2026-T3'],
      [LORMEL, 'LOR-2026-T3'],
    ])
    const id = issued.statements[0]?.id as string
    const [s] = await kit.db.select().from(t.retroStatement).where(eq(t.retroStatement.id, id))
    expect(s).toMatchObject({
      status: 'issued',
      holdReasons: ['attestation_missing'],
      amountBeforeTax: seeded.amount,
      vatBp: 2000,
      invoiceNumber: 'AF-2026-T3-0042',
      invoiceIssuer: 'onevest',
      issuedOn: '2026-12-01',
    })
    const [run] = await kit.db.select().from(t.retroRun).where(eq(t.retroRun.id, issued.runId))
    expect(run).toMatchObject({
      status: 'issued',
      authorUserId: PEOPLE.middle,
      totals: { lines: seeded.lines + 7 },
    })
    expect(
      (await kit.db.select().from(t.retroLine).where(eq(t.retroLine.statementId, id))).length,
    ).toBe(seeded.lines)
    // The firm's head: in the app, and by e-mail through the outbox, with no amount.
    const [notice] = await kit.db
      .select()
      .from(t.notification)
      .where(and(eq(t.notification.recipientUserId, NADIA), eq(t.notification.code, 'N20')))
    expect(notice).toBeTruthy()
    const mails = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientUserId, NADIA),
          eq(t.outboxMessage.notificationId, notice?.id as string),
        ),
      )
    expect(mails.map((m) => [m.channel, m.template])).toEqual([['email', 'notice.E11']])
    const text = JSON.stringify(mails[0]?.params)
    // No amount in any form: in cents, in euros, or written as a sum (« 2 719,28 € »).
    for (const amount of [seeded.amount, s?.amountWithTax ?? 0]) {
      expect(text.includes(String(amount))).toBe(false)
      expect(text.includes((amount / 100).toFixed(2))).toBe(false)
    }
    expect(/€|\d,\d{2}\b/.test(text)).toBe(false)
    expect(notice?.target).toBe('/cabinet/remuneration')
    // Each firm's head is told; the other firms' statements wait for their own reason.
    for (const head of [VAUCLAIR_HEAD, TESSIER_HEAD, LORMEL_HEAD]) {
      const told = await kit.db
        .select()
        .from(t.notification)
        .where(and(eq(t.notification.recipientUserId, head), eq(t.notification.code, 'N20')))
      expect([head, told.length]).toEqual([head, 1])
    }
    // Lormel held the Mercadiers from the quarter's first day: no « depuis » on its lines.
    const lormelId = issued.statements.find((x) => x.firmId === LORMEL)?.id as string
    const sabine = await kit.as(LORMEL_HEAD, 'partner', NOW)
    const lormel = value(await getStatement(kit.db, sabine.rights, lormelId))
    const lines = lormel.groups.flatMap((g) => g.lines)
    expect(lines.map((l) => [l.name, l.days, l.since])).toEqual(
      expect.arrayContaining([
        ['Antoine Mercadier', 46, null],
        ['Corentin Mercadier', 46, null],
      ]),
    )
    expect(lines.length).toBe(2)
    // Only a head is told: Hélianthe's adviser, a member but not its head, gets nothing.
    const adviserTold = await kit.db
      .select()
      .from(t.notification)
      .where(
        and(eq(t.notification.recipientUserId, PEOPLE.adviser), eq(t.notification.code, 'N20')),
      )
    const adviserMails = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientUserId, PEOPLE.adviser),
          eq(t.outboxMessage.template, 'notice.E11'),
        ),
      )
    expect(['adviser N20', adviserTold.length, adviserMails.length]).toEqual(['adviser N20', 0, 0])
    const others = await kit.db
      .select({ firm: t.retroStatement.adviserFirmId, hold: t.retroStatement.holdReasons })
      .from(t.retroStatement)
      .where(
        and(
          eq(t.retroStatement.runId, issued.runId),
          inArray(t.retroStatement.adviserFirmId, [VAUCLAIR, TESSIER]),
        ),
      )
    // Each firm its own self-billing number: Hélianthe's sequence kept, the others the next ones.
    const invoices = await kit.db
      .select({
        firm: t.retroStatement.adviserFirmId,
        invoice: t.retroStatement.invoiceNumber,
        vatBp: t.retroStatement.vatBp,
        vat: t.retroStatement.vat,
      })
      .from(t.retroStatement)
      .where(eq(t.retroStatement.runId, issued.runId))
    expect(new Set(invoices.map((i) => i.invoice)).size).toBe(4)
    expect(
      invoices.filter((i) => i.firm !== FIRM).every((i) => i.invoice !== 'AF-2026-T3-0042'),
    ).toBe(true)
    expect(invoices.find((i) => i.firm === TESSIER)).toMatchObject({ vatBp: 0, vat: 0 })
    expect(invoices.find((i) => i.firm === VAUCLAIR)?.vatBp).toBe(2000)
    expect(new Map(others.map((o) => [o.firm, o.hold]))).toEqual(
      new Map([
        [VAUCLAIR, ['bank_details_unverified']],
        [TESSIER, ['agreement_not_in_force']],
      ]),
    )
    // The timeline: the run, staff only, and Hélianthe's statement.
    const events = await kit.db
      .select({
        action: t.timelineEvent.action,
        actor: t.timelineEvent.actorUserId,
        visible: t.timelineEvent.visibleToClient,
      })
      .from(t.timelineEvent)
      .where(inArray(t.timelineEvent.subjectId, [issued.runId, id]))
    expect(events.map((e) => [e.action, e.visible]).sort()).toEqual([
      // The run carries every firm's totals: the staff's alone.
      ['retro_run.issued', 'no'],
      ['retro_statement.issued', 'yes'],
    ])
    // Not undone, not issued twice.
    expect(refusal(await issueRun(kit.db, w, Q3()))).toMatchObject({
      status: 409,
      current: 'issued',
    })
  })

  it("flows into the firm's validation, the approval and the payment unchanged", async () => {
    const [s] = await kit.db
      .select()
      .from(t.retroStatement)
      .where(
        and(
          eq(t.retroStatement.adviserFirmId, FIRM),
          eq(t.retroStatement.periodStart, '2026-07-01'),
        ),
      )
    const id = s?.id as string
    const nadia = await kit.as(NADIA, 'partner', NOW)
    expect(value(await getStatement(kit.db, nadia.rights, id))).toMatchObject({
      number: 'HEL-2026-T3',
      lineCount: seeded.lines,
    })
    // The yearly attestation signed and sent lifts its hold (PAR-62): the holds are derived from
    // it (#770), the run's record lifted with it.
    await attestationSent(kit.db, FIRM, 2026, NADIA, NOW)
    await kit.db
      .update(t.retroStatement)
      .set({ holdReasons: [] })
      .where(eq(t.retroStatement.id, id))
    value(await validateInvoice(kit.db, nadia, id))
    const mo = await middle()
    expect(value(await approveStatement(kit.db, mo, id)).status).toBe('approved')
    expect(value(await payStatement(kit.db, mo, id)).status).toBe('paid')
  })
})

describe('the day a quarter can be launched', () => {
  it('is the day after its last, in Paris', async () => {
    const { rights } = await middle()
    const q4 = { start: '2026-10-01', end: '2026-12-31', fundIds: funds }
    // 31/12/2026 at 23:59 in Paris: not ended yet (D3 v145: « se lance après le 31/12/2026 »).
    expect(
      refusal(await previewRun(kit.db, rights, q4, new Date('2026-12-31T22:59:59.000Z'))),
    ).toMatchObject({ status: 409, gate: 'not_ended' })
    // 01/01/2027 at midnight in Paris: Q4 is the next quarter after Q3, issued above.
    const ok = value(await previewRun(kit.db, rights, q4, new Date('2026-12-31T23:00:00.000Z')))
    expect(ok.period).toMatchObject({ year: 2026, q: 4 })
  })
})

describe('the statement number', () => {
  it('takes the first three letters of the firm, « Cabinet » left out', () => {
    expect(firmCode('Hélianthe Patrimoine')).toBe('HEL')
    expect(firmCode('Cabinet Lormel Conseil')).toBe('LOR')
    expect(firmCode('Estuaire Gestion Privée')).toBe('EST')
  })
})
