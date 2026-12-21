import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import { insertLaunchedQuarter } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { invoiceDocument, statementDocument } from './pdf'
import {
  getRemuneration,
  getStatement,
  ledgerLines,
  sheetCell,
  statementPdf,
  statementSheet,
  validateInvoice,
} from './service'

/**
 * PAR-52 and PAR-53 in `core` (D2 v145; foundations 4.5 and 6.7): Hélianthe's statements of
 * 2026, computed from the seeded ledger to the cent the canvas prints, read by the firm head
 * only, and the invoice validated in one click.
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')
const OTHER_FIRM = seedId('organisation', 'firm-lormel')
const ADMIN = seedId('user', 'adviser-admin')
const LORMEL = seedId('user', 'other-adviser')
const Q3 = seedId('retro_statement', 'firm-helianthe:2026-T3')
const Q1 = seedId('retro_statement', 'firm-helianthe:2026-T1')
const head = async () => (await kit.as(ADMIN, 'partner')).rights

beforeAll(async () => {
  kit = await openKit()
  // 2026 Q3 as BO-84 launches it: the seed leaves it to the demo (#438).
  await insertLaunchedQuarter(kit.db)
}, 180_000)
afterAll(async () => kit?.close())

describe('the statements of 2026', () => {
  it('total what D2 prints, quarter by quarter (PAR-52, PAR-53)', async () => {
    const view = value(
      await getRemuneration(kit.db, await head(), null, new Date('2026-12-01T10:00:00Z')),
    )
    expect(
      view.statements.map((s) => [s.number, s.amountBeforeTax, s.status, s.holdReasons, s.paidOn]),
    ).toEqual([
      ['HEL-2026-T3', 271_928, 'issued', ['attestation_missing'], null],
      ['HEL-2026-T2', 262_302, 'paid', [], '2026-08-20'],
      ['HEL-2026-T1', 217_410, 'paid', [], '2026-05-20'],
    ])
    // « Depuis le 15/01/2026, date de la convention » on the first quarter only.
    expect(view.statements.map((s) => s.startsOn)).toEqual([null, null, '2026-01-15'])
    expect(view.paidThisYear).toEqual({
      year: 2026,
      amount: 479_712,
      quarters: [
        { year: 2026, q: 1 },
        { year: 2026, q: 2 },
      ],
    })
    expect(view.waiting.attestation).toEqual({ year: 2026 })
    expect(view.waiting.invoices).toEqual([{ statementId: Q3, period: { year: 2026, q: 3 } }])
    expect(view.agreement).toEqual({ startsOn: '2026-01-15', status: 'in_force' })
    expect(view.bankToConfirm).toBeNull()
    expect(view.nextStatement).toEqual({ period: { year: 2026, q: 4 }, issuedOn: '2027-01-15' })
  })

  it("leaves another visitor's client out of the quarter's estimate, as the firm's lists do", async () => {
    const NOW = new Date('2026-12-01T10:00:00Z')
    const CAMILLE = seedId('holder', 'client-1')
    const read = async (others: boolean) =>
      withVisitor({ visitor: randomUUID(), run: null, others }, async () => {
        const view = value(await getRemuneration(kit.db, await head(), null, NOW))
        return {
          amount: view.current.amount,
          base: view.assets.reduce((s, a) => s + a.baseAmount, 0),
        }
      })
    const all = await read(true)
    // Her holder made by another visitor's guided journey: hidden from this visitor's lists.
    await kit.db.update(t.holder).set({ visitorId: randomUUID() }).where(eq(t.holder.id, CAMILLE))
    try {
      const mine = await read(false)
      expect(mine.amount).toBeLessThan(all.amount)
      expect(mine.base).toBeLessThan(all.base)
      // With « Afficher les dossiers des autres visiteurs », everything again.
      expect(await read(true)).toEqual(all)
    } finally {
      await kit.db.update(t.holder).set({ visitorId: null }).where(eq(t.holder.id, CAMILLE))
    }
  })

  it('give the third quarter its 19 lines, subtotals, VAT and invoice (PAR-53)', async () => {
    const s = value(await getStatement(kit.db, await head(), Q3))
    expect(s.lineCount).toBe(19)
    expect(s.periodDays).toBe(92)
    expect(s.groups.map((g) => [g.classCode, g.subtotal, g.rateBp, g.navDate])).toEqual([
      ['A', 128_113, 81, '2026-09-25'],
      ['A', 76_809, 90, '2026-09-30'],
      ['A', 67_006, 80, null],
    ])
    // D2 v147 (j, k): by full fund name, then by last and first name, accents ignored.
    expect(s.groups.map((g) => g.fundShortName)).toEqual(['VCE 3', 'VFO 3', 'QFC'])
    for (const g of s.groups) {
      const last = g.lines.map((l) => l.name.split(' ').at(-1) as string)
      const sorted = [...last].sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }))
      expect(last).toEqual(sorted)
    }
    expect([s.amountBeforeTax, s.vat, s.amountWithTax]).toEqual([271_928, 54_386, 326_314])
    expect(s.invoice).toMatchObject({
      number: 'AF-2026-T3-0042',
      issuer: 'onevest',
      receivedAt: null,
    })
    // The Mercadier household came from its former firm on 16/08/2026: 46 days.
    const mercadier = s.groups.flatMap((g) => g.lines).filter((l) => l.since === '2026-08-16')
    expect(mercadier.map((l) => [l.name, l.days, l.amount])).toEqual(
      expect.arrayContaining([
        ['Antoine Mercadier', 46, 3_231],
        ['Corentin Mercadier', 46, 2_268],
      ]),
    )
    expect(mercadier).toHaveLength(2)
    // A company's line names its owner, through the company: Alcyon Invest is Anne's (D2 v148).
    const via = s.groups.flatMap((g) => g.lines).filter((l) => l.via !== null)
    expect(via.map((l) => l.via).sort()).toEqual([
      'Alcyon Invest SAS',
      'Santerre Participations SAS',
    ])
    expect(via.map((l) => l.name)).toEqual(['Olivier Santerre', 'Anne Santerre'])
    // Only the account's end, never the whole IBAN.
    expect(s.payment).toEqual({
      ibanEnd: '0042',
      country: 'FR00',
      verifiedOn: '2026-01-20',
      vatRegime: 'standard',
      refusedAt: null,
    })
    expect(JSON.stringify(s).includes('0000 0000 0000')).toBe(false)
  })

  it('never counts a direct client’s own subscription shown to the firm (foundations 4.5)', async () => {
    const [albane] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .innerJoin(t.person, eq(t.person.id, t.holder.personId))
      .where(eq(t.person.lastName, 'Ravier'))
    const s = value(await getStatement(kit.db, await head(), Q3))
    const hers = s.groups.filter((g) => g.lines.some((l) => l.holderId === albane?.id))
    // VCE 3 and VFO 3 through the firm; her own QFC is not there.
    expect(hers.map((g) => g.rateBp).sort()).toEqual([81, 90])
  })

  it('estimates the current quarter from the ledger, and the entry fees of the year', async () => {
    const view = value(
      await getRemuneration(kit.db, await head(), null, new Date('2026-11-27T10:00:00Z')),
    )
    expect(view.current.start).toBe('2026-10-01')
    expect(view.current.end).toBe('2026-11-27')
    expect(view.assets.map((a) => [a.fundShortName, a.rateBp, a.rule.maxBp])).toEqual([
      ['VCE 3', 81, 5000],
      ['VFO 3', 90, 4000],
      ['QFC', 80, 4000],
    ])
    expect(view.current.amount).toBe(view.assets.reduce((s, a) => s + a.amount, 0))
    expect(view.entryFees.count).toBeGreaterThan(0)
  })

  it('pays nothing on a class whose rules set no retrocession, its rule and agreement kept (#654)', async () => {
    const VFO3_A = shareClassId('onevest-flexible-opportunities-3', 'A')
    const q3 = { start: '2026-07-01', end: '2026-09-30', firmId: FIRM }
    const on = async () =>
      (await ledgerLines(kit.db, q3)).filter((l) => l.shareClassId === VFO3_A).length
    expect((await on()) > 0).toBe(true)
    const [cls] = await kit.db
      .select({ retro: t.shareClass.retrocessionKind })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, VFO3_A))
    await kit.db
      .update(t.shareClass)
      .set({ retrocessionKind: 'none' })
      .where(eq(t.shareClass.id, VFO3_A))
    try {
      expect(await on()).toBe(0)
    } finally {
      await kit.db
        .update(t.shareClass)
        .set({ retrocessionKind: cls?.retro ?? null })
        .where(eq(t.shareClass.id, VFO3_A))
    }
  })

  it("exports the lines as a spreadsheet, in the reader's language", async () => {
    const sheet = value(await statementSheet(kit.db, await head(), Q3))
    expect(sheet.fileName).toBe('HEL-2026-T3.csv')
    const rows = sheet.csv.trim().split('\r\n')
    expect(rows).toHaveLength(20)
    expect(rows[0]).toBe('Fonds;Part;Client;Via;Assiette (€);Taux annuel (%);Jours;Montant HT (€)')
    expect(sheet.csv.includes('Antoine Mercadier')).toBe(true)
    // A decimal comma in French, a point in English.
    expect(rows[1]?.split(';')[5]).toBe('0,81')
    const en = value(await statementSheet(kit.db, await head(), Q3, 'en'))
    expect(en.csv.split('\r\n')[0]?.startsWith('Fund;Class;Client')).toBe(true)
    expect(en.csv.split('\r\n')[1]?.split(';')[5]).toBe('0.81')
  })

  it('keeps a cell that a spreadsheet would run as a formula as text', () => {
    expect(['=1+1', '+33', '-2', '@SUM(A1)', 'Dupont'].map(sheetCell)).toEqual([
      "'=1+1",
      "'+33",
      "'-2",
      "'@SUM(A1)",
      'Dupont',
    ])
    expect(sheetCell('a;b')).toBe('"a;b"')
    expect(sheetCell('a\rb')).toBe('"a\rb"')
    expect(sheetCell('say "hi"')).toBe('"say ""hi"""')
    // A comma splits a cell where the reader's spreadsheet takes it as the separator.
    expect(sheetCell('Dupont,=1+2,')).toBe('"Dupont,=1+2,"')
    expect(sheetCell('0,81')).toBe('0,81')
  })
})

describe('the PDFs (D2 v147 `PAR-53-releve`, `PAR-53-facture`)', () => {
  it('print the statement and its invoice from the seed, to the totals D2 prints', async () => {
    for (const kind of ['statement', 'invoice'] as const) {
      const pdf = value(await statementPdf(kit.db, await head(), Q3, kind))
      expect(Buffer.from(pdf.bytes).subarray(0, 5).toString()).toBe('%PDF-')
      expect(pdf.fileName).toBe(
        kind === 'statement'
          ? 'Releve-retrocessions-HEL-2026-T3.pdf'
          : `Facture-${value(await getStatement(kit.db, await head(), Q3)).invoice.number}.pdf`,
      )
    }
    const v = value(await getStatement(kit.db, await head(), Q3))
    const firm = {
      name: v.firm.name,
      legalForm: 'SAS',
      regulatedStatus: null,
      regulatoryNumber: null,
      registrationNumber: null,
      address: null,
    }
    const rows = (doc: ReturnType<typeof statementDocument>) =>
      doc.blocks.flatMap((b) => (b.kind === 'table' ? b.rows : []))
    const statement = rows(statementDocument({ locale: 'fr', view: v, firm, lockUpUntil: {} }))
    expect(statement.at(-3)?.at(-1)?.text.replace(/\s/g, ' ')).toBe('2 719,28 €')
    expect(statement.at(-3)?.[0]?.text).toBe('Total hors taxes, 19 lignes')
    const invoice = rows(invoiceDocument({ locale: 'fr', view: v, firm, lockUpUntil: {} }))
    expect(invoice.length).toBe(v.groups.length + 3)
  })

  it('has no 1vest invoice to show once the firm deposited its own', async () => {
    const q3 = eq(t.retroStatement.id, Q3)
    const [doc] = await kit.db.select({ id: t.document.id }).from(t.document).limit(1)
    await kit.db
      .update(t.retroStatement)
      .set({ invoiceIssuer: 'firm', invoiceDocumentId: doc?.id })
      .where(q3)
    try {
      expect(refusal(await statementPdf(kit.db, await head(), Q3, 'invoice'))).toMatchObject({
        status: 404,
      })
      value(await statementPdf(kit.db, await head(), Q3, 'statement'))
    } finally {
      await kit.db
        .update(t.retroStatement)
        .set({ invoiceIssuer: 'onevest', invoiceDocumentId: null })
        .where(q3)
    }
  })
})

describe('who reads them', () => {
  it('refuses an adviser of the firm who is not its head (PAR-52 · États, state 5)', async () => {
    const julien = (await kit.as(PEOPLE.adviser, 'partner')).rights
    expect(refusal(await getRemuneration(kit.db, julien))).toMatchObject({ status: 403 })
    expect(refusal(await getStatement(kit.db, julien, Q3))).toMatchObject({ status: 403 })
    expect(refusal(await statementSheet(kit.db, julien, Q3))).toMatchObject({ status: 403 })
    expect(refusal(await statementPdf(kit.db, julien, Q3, 'invoice'))).toMatchObject({
      status: 403,
    })
  })

  it('hides a firm’s statement from another firm, as if it did not exist', async () => {
    const other = (await kit.as(LORMEL, 'partner')).rights
    expect(refusal(await getStatement(kit.db, other, Q3))).toMatchObject({ status: 404 })
    expect(refusal(await statementPdf(kit.db, other, Q3, 'statement'))).toMatchObject({
      status: 404,
    })
    const w = await kit.as(LORMEL, 'partner')
    expect(refusal(await validateInvoice(kit.db, w, Q3))).toMatchObject({ status: 404 })
    expect(other.firms.map((f) => f.adviserFirmId)).toEqual([OTHER_FIRM])
  })

  it('answers 404 to an investor or the back office through the partner route', async () => {
    const client = (await kit.as(PEOPLE.client, 'investor')).rights
    expect(refusal(await getRemuneration(kit.db, client))).toMatchObject({ status: 404 })
    expect(refusal(await getStatement(kit.db, client, Q3))).toMatchObject({ status: 404 })
  })
})

describe('« Valider la facture »', () => {
  it('moves the statement to « Facture reçue », keeps it held, and records who', async () => {
    const julien = await kit.as(PEOPLE.adviser, 'partner')
    expect(refusal(await validateInvoice(kit.db, julien, Q3))).toMatchObject({ status: 403 })
    const nadia = await kit.as(ADMIN, 'partner')
    const row = value(await validateInvoice(kit.db, nadia, Q3))
    expect([row.status, row.holdReasons]).toEqual(['invoice_received', ['attestation_missing']])
    const s = value(await getStatement(kit.db, nadia.rights, Q3))
    expect(s.invoice.receivedBy).toBe('Nadia Ferrand')
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, Q3))
    expect(line).toMatchObject({ action: 'retro_statement.invoice_validated', actorUserId: ADMIN })
    // Once only: a statement past « Émis » answers 409.
    expect(refusal(await validateInvoice(kit.db, nadia, Q3))).toMatchObject({
      status: 409,
      current: 'invoice_received',
    })
    expect(refusal(await validateInvoice(kit.db, nadia, Q1))).toMatchObject({
      status: 409,
      current: 'paid',
    })
    await kit.db
      .update(t.retroStatement)
      .set({ status: 'issued', invoiceReceivedAt: null, invoiceReceivedBy: null })
      .where(eq(t.retroStatement.id, Q3))
  })

  it('refuses an invoice the firm deposited itself, or a firm with no VAT regime (D2 v147)', async () => {
    const nadia = await kit.as(ADMIN, 'partner')
    const q3 = eq(t.retroStatement.id, Q3)
    const [doc] = await kit.db.select({ id: t.document.id }).from(t.document).limit(1)
    await kit.db
      .update(t.retroStatement)
      .set({ invoiceIssuer: 'firm', invoiceDocumentId: doc?.id })
      .where(q3)
    try {
      expect(refusal(await validateInvoice(kit.db, nadia, Q3))).toMatchObject({
        status: 409,
        gate: 'firm_invoice',
      })
    } finally {
      await kit.db
        .update(t.retroStatement)
        .set({ invoiceIssuer: 'onevest', invoiceDocumentId: null })
        .where(q3)
    }
    // A firm that bills 1vest itself has no self-billed invoice to validate, even before it
    // deposits its own.
    const terms = eq(t.distributionTerms.adviserFirmId, FIRM)
    await kit.db.update(t.distributionTerms).set({ invoicingMode: 'firm_invoice' }).where(terms)
    try {
      expect(refusal(await validateInvoice(kit.db, nadia, Q3))).toMatchObject({
        status: 409,
        gate: 'firm_invoice',
      })
    } finally {
      await kit.db.update(t.distributionTerms).set({ invoicingMode: 'self_billing' }).where(terms)
    }
    const firm = eq(t.organisation.id, FIRM)
    await kit.db.update(t.organisation).set({ vatRegime: null }).where(firm)
    try {
      expect(refusal(await validateInvoice(kit.db, nadia, Q3))).toMatchObject({
        status: 409,
        gate: 'billing_missing',
      })
    } finally {
      await kit.db.update(t.organisation).set({ vatRegime: 'standard' }).where(firm)
    }
    const [after] = await kit.db
      .select({ status: t.retroStatement.status })
      .from(t.retroStatement)
      .where(q3)
    expect(after?.status).toBe('issued')
  })
})

describe('the seed', () => {
  it('pays no class above what its rules allow (foundations 4.5, `agreement_rate`)', async () => {
    const rows = await kit.db
      .select({ rate: t.distributionAgreement.retrocessionBp, rule: t.shareClassRetroRule })
      .from(t.distributionAgreement)
      .innerJoin(
        t.shareClassRetroRule,
        eq(t.shareClassRetroRule.shareClassId, t.distributionAgreement.shareClassId),
      )
    expect(rows.length).toBeGreaterThan(0)
    for (const { rate, rule } of rows) {
      // Pure registered holdings only: the reduced rate where the rules set one.
      const cap = (rule.feeBp * (rule.pureRegisteredBp ?? rule.maxBp)) / 10_000
      expect((rate ?? 0) <= cap, `${rule.shareClassId} ${rate} > ${cap}`).toBe(true)
    }
  })

  it('pays its firms on an account visibly fictitious (rule 9)', async () => {
    const firms = await kit.db
      .select({ iban: t.organisation.billingIban })
      .from(t.organisation)
      .where(eq(t.organisation.kind, 'adviser_firm'))
    const ibans = firms.flatMap((f) => (f.iban ? [f.iban.replaceAll(' ', '')] : []))
    expect(ibans.length).toBeGreaterThan(0)
    for (const iban of ibans) {
      expect(/^[A-Z]{2}00/.test(iban), iban).toBe(true)
      const digits = `${iban.slice(4)}${iban.slice(0, 4)}`.replace(/[A-Z]/g, (c) =>
        String(c.charCodeAt(0) - 55),
      )
      expect(BigInt(digits) % 97n === 1n, iban).toBe(false)
    }
  })
})

describe('the schema', () => {
  it('refuses a statement whose total is not its parts, and an approved one still held', async () => {
    const [q1] = await kit.db.select().from(t.retroStatement).where(eq(t.retroStatement.id, Q1))
    if (!q1) throw new Error('no Q1')
    await expect(
      kit.db
        .update(t.retroStatement)
        .set({ vat: q1.vat + 1 })
        .where(eq(t.retroStatement.id, Q1)),
    ).rejects.toMatchObject({ cause: { constraint: 'retro_statement_amounts' } })
    await expect(
      kit.db
        .update(t.retroStatement)
        .set({ holdReasons: ['attestation_missing'] })
        .where(eq(t.retroStatement.id, Q1)),
    ).rejects.toMatchObject({ cause: { constraint: 'retro_statement_hold' } })
  })

  it("refuses a line of one firm on another firm's statement", async () => {
    const [line] = await kit.db
      .select()
      .from(t.retroLine)
      .where(eq(t.retroLine.statementId, Q3))
      .limit(1)
    if (!line) throw new Error('no line of Q3')
    await expect(
      kit.db
        .update(t.retroLine)
        .set({ adviserFirmId: OTHER_FIRM })
        .where(eq(t.retroLine.id, line.id)),
    ).rejects.toMatchObject({ cause: { constraint: 'retro_line_statement_firm_fk' } })
  })

  it('refuses a payment of a statement that comes in, or one with two subjects', async () => {
    const [paid] = await kit.db.select().from(t.payment).where(eq(t.payment.retroStatementId, Q1))
    if (!paid) throw new Error('no payment of Q1')
    await expect(
      kit.db
        .update(t.payment)
        // Sent, it would meet `payment_sent` first: put back to expected, only the direction fails.
        .set({ direction: 'incoming', status: 'expected', sentAt: null })
        .where(eq(t.payment.id, paid.id)),
    ).rejects.toMatchObject({ cause: { constraint: 'payment_statement_outgoing' } })
    const [order] = await kit.db.select({ id: t.subscription.id }).from(t.subscription).limit(1)
    await expect(
      kit.db.update(t.payment).set({ subscriptionId: order?.id }).where(eq(t.payment.id, paid.id)),
    ).rejects.toMatchObject({ cause: { constraint: 'payment_one_subject' } })
  })

  it('keeps the attributions as history: one per order, closed once, never changed', async () => {
    const [a] = await kit.db
      .select()
      .from(t.distributionAttribution)
      .where(eq(t.distributionAttribution.adviserFirmId, FIRM))
      .limit(1)
    if (!a?.subscriptionId) throw new Error('no attribution of an order')
    const row = eq(t.distributionAttribution.id, a.id)
    await expect(
      kit.db.insert(t.distributionAttribution).values({ ...a, id: undefined }),
    ).rejects.toMatchObject({ cause: { constraint: 'distribution_attribution_subscription_key' } })
    await expect(kit.db.delete(t.distributionAttribution).where(row)).rejects.toMatchObject({
      cause: { message: expect.stringContaining('append-only') },
    })
    await expect(
      kit.db
        .update(t.distributionAttribution)
        .set({ unitsScaled: a.unitsScaled + 1 })
        .where(row),
    ).rejects.toMatchObject({ cause: { message: expect.stringContaining('last day') } })
    // Closing an open row is the one change; a closed row stays as it is.
    const closed = new Error('rolled back')
    await expect(
      kit.db.transaction(async (tx) => {
        await tx.update(t.distributionAttribution).set({ endsOn: '2026-11-30' }).where(row)
        await tx.update(t.distributionAttribution).set({ endsOn: '2026-12-31' }).where(row)
      }),
    ).rejects.toMatchObject({ cause: { message: expect.stringContaining('last day') } })
    await expect(
      kit.db.transaction(async (tx) => {
        await tx.update(t.distributionAttribution).set({ endsOn: '2026-11-30' }).where(row)
        throw closed
      }),
    ).rejects.toBe(closed)
  })

  it("refuses a firm's rate above what the class's rules allow", async () => {
    const vce = seedId('share_class', 'onevest-capital-europe-3:A')
    const agreement = and(
      eq(t.distributionAgreement.adviserFirmId, FIRM),
      eq(t.distributionAgreement.shareClassId, vce),
    )
    // 50 % of the 1,80 % fee: 90 bp at most.
    await expect(
      kit.db.update(t.distributionAgreement).set({ retrocessionBp: 91 }).where(agreement),
    ).rejects.toMatchObject({ cause: { message: expect.stringContaining('above the rules') } })
    await expect(
      kit.db
        .update(t.shareClassRetroRule)
        .set({ maxBp: 4000 })
        .where(eq(t.shareClassRetroRule.shareClassId, vce)),
    ).rejects.toMatchObject({ cause: { message: expect.stringContaining('pays more than') } })
  })
})
